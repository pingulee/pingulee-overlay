/**
 * 진행 중인 게임 창: 단축키를 누르면 게임 위에 '진행 중인 게임' 화면을 띄우고, 다시 누르면 숨긴다.
 * League Akari(MIT, Hanxven)의 ongoing-game-window 를 옮겼다. Akari 는 키를 누르고 있는 동안만 보여 주지만
 * (키보드 후킹 필요), Electron 전역 단축키는 키를 뗀 것을 알 수 없어 누를 때마다 켜고 끄는 방식으로 했다.
 * 창은 포커스를 가져가지 않아서 게임 입력이 끊기지 않는다. 마우스 휠로 카드 목록을 내릴 수 있다.
 * 위쪽 막대를 끌어 옮기고 가장자리를 끌어 크기를 바꾼다. 위치·크기는 저장해 두고 닫았다 열어도, 앱을 다시 켜도 그대로 연다.
 * (포커스를 받지 않는 창이라 운영체제의 끌기·크기 조절이 없어, 누른 동안 커서를 따라 직접 옮긴다.)
 */
import { BrowserWindow, globalShortcut, ipcMain, screen } from 'electron'
import { join } from 'path'
import { readFileSync, writeFileSync } from 'fs'
import { markAuxWindow } from './overlay'
import { keyDown } from './overlay/win32'
import { stateFile, visible } from './windowState'

const DEFAULT_SIZE = { width: 1340, height: 720 }
const MIN_SIZE = { width: 760, height: 380 }
const VK_LBUTTON = 0x01
const VK_RBUTTON = 0x02 // 마우스 좌우 버튼을 바꿔 쓰는 설정이면 이쪽이 주 버튼이다

export interface OngoingWindowSettings {
  enabled: boolean
  shortcut: string | null // Electron accelerator
}

let win: BrowserWindow | null = null
let registered: string | null = null

// ---------------- 위치·크기 기억 ----------------

let saved: Electron.Rectangle | null | undefined // undefined: 아직 안 읽음

function loadBounds(): Electron.Rectangle | null {
  if (saved !== undefined) return saved
  saved = null
  try {
    const b = JSON.parse(readFileSync(stateFile('ongoing-window.json'), 'utf8')) as Partial<Electron.Rectangle>
    if ([b.x, b.y, b.width, b.height].every((v) => Number.isFinite(v)))
      saved = { x: Math.round(b.x!), y: Math.round(b.y!), width: Math.round(b.width!), height: Math.round(b.height!) }
  } catch {
    /* 저장한 적 없음 */
  }
  return saved
}

function saveBounds(b: Electron.Rectangle): void {
  saved = { x: b.x, y: b.y, width: b.width, height: b.height }
  try {
    writeFileSync(stateFile('ongoing-window.json'), JSON.stringify(saved))
  } catch {
    /* 저장 실패는 무시 */
  }
}

function createWindow(): BrowserWindow {
  const created = new BrowserWindow({
    width: DEFAULT_SIZE.width,
    height: DEFAULT_SIZE.height,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    focusable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    title: 'pinglee ongoing',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })
  markAuxWindow(created)
  created.setSkipTaskbar(true)
  created.setAlwaysOnTop(true, 'screen-saver')
  if (process.env['ELECTRON_RENDERER_URL']) created.loadURL(process.env['ELECTRON_RENDERER_URL'] + '#ongoing')
  else created.loadFile(join(__dirname, '../renderer/index.html'), { hash: 'ongoing' })
  // 숨겨져 있을 때는 화면이 조회를 멈추도록 보이는지 알려 준다.
  created.webContents.on('did-finish-load', () => sendVisible(created))
  created.on('closed', () => {
    if (win === created) win = null
  })
  return created
}

function sendVisible(target: BrowserWindow): void {
  if (!target.isDestroyed() && !target.webContents.isLoading()) {
    target.webContents.send('ongoing-window:visible', target.isVisible())
  }
}

/**
 * 저장해 둔 자리·크기로 연다. 처음이거나 모니터 구성이 바뀌어 그 자리가 화면 밖이면
 * 마우스가 있는 모니터(게임이 떠 있는 화면) 가운데에 기본 크기로 둔다.
 */
function place(target: BrowserWindow): void {
  const b = loadBounds()
  if (b && visible(b.x, b.y, b.width)) {
    const area = screen.getDisplayMatching(b).workArea
    target.setBounds({
      x: b.x,
      y: b.y,
      width: Math.max(MIN_SIZE.width, Math.min(b.width, area.width)),
      height: Math.max(MIN_SIZE.height, Math.min(b.height, area.height))
    })
    return
  }
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  const width = Math.min(DEFAULT_SIZE.width, area.width - 40)
  const height = Math.min(DEFAULT_SIZE.height, area.height - 40)
  target.setBounds({
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + (area.height - height) / 2),
    width,
    height
  })
}

// ---------------- 끌어서 옮기기·크기 바꾸기 ----------------

/** 끌기 시작 때의 커서·창 자리. dir 이 'move' 면 옮기기, 아니면 그 가장자리(n·s·e·w 조합)로 크기 바꾸기. */
let grab: { dir: string; x: number; y: number; bounds: Electron.Rectangle; timer: NodeJS.Timeout } | null = null

function grabbedBounds(): Electron.Rectangle | null {
  if (!grab) return null
  const cursor = screen.getCursorScreenPoint()
  const dx = cursor.x - grab.x
  const dy = cursor.y - grab.y
  const b = grab.bounds
  if (grab.dir === 'move') return { x: b.x + dx, y: b.y + dy, width: b.width, height: b.height }
  // 끄는 쪽 가장자리만 움직이고 반대쪽은 고정한다
  let { x, y, width, height } = b
  if (grab.dir.includes('e')) width = Math.max(MIN_SIZE.width, b.width + dx)
  if (grab.dir.includes('s')) height = Math.max(MIN_SIZE.height, b.height + dy)
  if (grab.dir.includes('w')) {
    width = Math.max(MIN_SIZE.width, b.width - dx)
    x = b.x + b.width - width
  }
  if (grab.dir.includes('n')) {
    height = Math.max(MIN_SIZE.height, b.height - dy)
    y = b.y + b.height - height
  }
  return { x, y, width, height }
}

function endGrab(): void {
  if (!grab) return
  clearInterval(grab.timer)
  const final = grabbedBounds()
  grab = null
  if (!win || win.isDestroyed() || !final) return
  win.setBounds(final)
  // 위쪽 막대가 화면 밖으로 나가 다시 잡을 수 없게 되면 가운데로 되돌린다
  if (!visible(final.x, final.y, final.width)) {
    saved = null
    place(win)
  }
  saveBounds(win.getBounds())
}

/**
 * 누른 동안 커서를 따라 창을 옮기거나 크기를 바꾼다. 마우스 이동을 화면에서 받아 오지 않고 여기서 직접 읽는다
 * (커서가 창 밖으로 빨리 나가도 끊기지 않게). 마우스 버튼을 떼면 끝내고 저장한다.
 */
function startGrab(direction: string): void {
  if (!win || win.isDestroyed() || !win.isVisible()) return
  endGrab()
  const dir = /^(move|n|s|e|w|ne|nw|se|sw)$/.test(direction) ? direction : 'move'
  const cursor = screen.getCursorScreenPoint()
  const timer = setInterval(() => {
    if (!win || win.isDestroyed() || !win.isVisible() || !(keyDown(VK_LBUTTON) || keyDown(VK_RBUTTON))) return endGrab()
    const next = grabbedBounds()
    if (next) win.setBounds(next)
  }, 16)
  grab = { dir, x: cursor.x, y: cursor.y, bounds: win.getBounds(), timer }
}

export function toggleOngoingWindow(): void {
  if (!win || win.isDestroyed()) win = createWindow()
  const target = win
  if (target.isVisible()) {
    endGrab()
    target.hide()
  } else {
    place(target)
    target.showInactive()
  }
  sendVisible(target)
}

export function hideOngoingWindow(): void {
  if (!win || win.isDestroyed()) return
  endGrab()
  win.hide()
  sendVisible(win)
}

/** 단축키를 다시 등록한다. 등록하지 못하면(다른 프로그램이 쓰는 중 등) false. */
export function configureOngoingWindow(s: OngoingWindowSettings): boolean {
  if (registered) {
    globalShortcut.unregister(registered)
    registered = null
  }
  if (!s.enabled) {
    if (win && !win.isDestroyed()) win.destroy()
    win = null
    return true
  }
  if (!s.shortcut) return true
  try {
    const ok = globalShortcut.register(s.shortcut, toggleOngoingWindow)
    if (ok) registered = s.shortcut
    return ok
  } catch {
    return false
  }
}

export function registerOngoingWindow(): void {
  ipcMain.handle('ongoing-window:configure', (_e, s: OngoingWindowSettings) => configureOngoingWindow(s))
  ipcMain.on('ongoing-window:hide', () => hideOngoingWindow())
  ipcMain.on('ongoing-window:toggle', () => toggleOngoingWindow()) // 설정의 '열어 보기'
  // 위쪽 막대('move')나 가장자리(n·s·e·w 조합)를 누르면 시작하고, 떼면 끝난다
  ipcMain.on('ongoing-window:grab', (e, direction: string) => {
    if (win && !win.isDestroyed() && e.sender === win.webContents) startGrab(String(direction))
  })
  ipcMain.on('ongoing-window:grab-end', () => endGrab())
  // 화면이 늦게 준비되면 load 때 보낸 알림을 놓칠 수 있어, 준비되면 직접 묻는다.
  ipcMain.handle('ongoing-window:visible-get', (e) => BrowserWindow.fromWebContents(e.sender)?.isVisible() ?? false)
}
