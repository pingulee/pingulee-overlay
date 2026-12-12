/**
 * 진행 중인 게임 창: 단축키를 누르면 게임 위에 '진행 중인 게임' 화면을 띄우고, 다시 누르면 숨긴다.
 * League Akari(MIT, Hanxven)의 ongoing-game-window 를 옮겼다. Akari 는 키를 누르고 있는 동안만 보여 주지만
 * (키보드 후킹 필요), Electron 전역 단축키는 키를 뗀 것을 알 수 없어 누를 때마다 켜고 끄는 방식으로 했다.
 * 창은 포커스를 가져가지 않아서 게임 입력이 끊기지 않는다. 마우스 휠로 카드 목록을 내릴 수 있다.
 */
import { BrowserWindow, globalShortcut, ipcMain, screen } from 'electron'
import { join } from 'path'
import { markAuxWindow } from './overlay'

export interface OngoingWindowSettings {
  enabled: boolean
  shortcut: string | null // Electron accelerator
}

let win: BrowserWindow | null = null
let registered: string | null = null

function createWindow(): BrowserWindow {
  const created = new BrowserWindow({
    width: 1340,
    height: 720,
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

/** 마우스가 있는 모니터 가운데에 둔다 (게임이 떠 있는 화면). */
function place(target: BrowserWindow): void {
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  const width = Math.min(1340, area.width - 40)
  const height = Math.min(720, area.height - 40)
  target.setBounds({
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + (area.height - height) / 2),
    width,
    height
  })
}

export function toggleOngoingWindow(): void {
  if (!win || win.isDestroyed()) win = createWindow()
  const target = win
  if (target.isVisible()) {
    target.hide()
  } else {
    place(target)
    target.showInactive()
  }
  sendVisible(target)
}

export function hideOngoingWindow(): void {
  if (!win || win.isDestroyed()) return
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
  // 화면이 늦게 준비되면 load 때 보낸 알림을 놓칠 수 있어, 준비되면 직접 묻는다.
  ipcMain.handle('ongoing-window:visible-get', (e) => BrowserWindow.fromWebContents(e.sender)?.isVisible() ?? false)
}
