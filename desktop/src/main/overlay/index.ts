/**
 * 게임 오버레이: 적 소환사 주문·궁극기 쿨타임 카드를 롤 게임 미니맵 왼쪽에 띄운다.
 * Python 판 main.py(OverlayApp), data_source.py, minimal_ui.py, minimap_dock.py, game_focus.py,
 * mouse_passthrough.py, capture_exclusion.py 가 하던 일을 메인 프로세스에서 한다.
 */
import { app, BrowserWindow, ipcMain, screen } from 'electron'
import { join } from 'path'
import { fetchAllGameData, parse, SpellLoadouts, type LcaSnapshot } from './livedata'
import { TimerEngine, rAvailable, ultIcon } from './timer'
import * as win32 from './win32'
import { settings as automationSettings } from '../automation/shared'
import { loadFeatures, saveFeatures, loadPrefs, savePrefs, type Features, type OverlayPrefs } from './settings'
import {
  readyCells,
  contains,
  portraitRect,
  gearRect,
  windowSize,
  type OverlayFrame,
  type OverlayPlayer,
  type SpellKind
} from '../../shared/overlay'

const POLL_MS = 400
const TICK_MS = 50
// 시험용: 롤 게임 창이 없어도 오버레이를 띄운다.
const ALWAYS_SHOW = process.env['PINGLEE_OVERLAY_ALWAYS'] === '1'

let win: BrowserWindow | null = null
let pollTimer: NodeJS.Timeout | null = null
let tickTimer: NodeJS.Timeout | null = null
let running = false

let features: Features = loadFeatures()
let prefs: OverlayPrefs = loadPrefs()
let editing = false

let engine = new TimerEngine()
const loadouts = new SpellLoadouts()
let lastGameTime: number | null = null
let lastMyTeam = ''
let snapshot: LcaSnapshot | null = null
const manualCosmic = new Map<string, boolean>()

let frame: OverlayFrame = { at: Date.now(), scale: 1, rows: [], gear: false, editing: false, lang: 'ko' }
let ignoring: boolean | null = null
let lastBounds = ''
let lastForeground: number | bigint = 0
let shown = false

// ---------------- 게임 정보 ----------------

function observe(snap: LcaSnapshot): void {
  // 게임 시간이 5초 넘게 뒤로 가면 새 경기로 보고 타이머·수동 룬 설정을 모두 지운다.
  if (lastGameTime !== null && snap.gameTime < lastGameTime - 5) {
    engine = new TimerEngine()
    manualCosmic.clear()
  }
  lastGameTime = snap.gameTime
  if (lastMyTeam && lastMyTeam !== snap.myTeam) engine = new TimerEngine()
  lastMyTeam = snap.myTeam

  const active = new Set(snap.players.map((p) => p.slot + '|' + p.championId))
  for (const key of [...manualCosmic.keys()]) if (!active.has(key)) manualCosmic.delete(key)

  for (const p of snap.players) {
    if (!p.team || !p.championId) continue
    let state = engine.players.get(p.slot)
    if (!state || state.championId !== p.championId) state = engine.register(p.slot, p.championId)
    state.setLevel(p.level)
    state.items = p.items.filter(Boolean)
    // 처음 잡힌 스펠을 경기 내내 쓴다.
    if (p.spellD && !state.spellD) state.spellD = p.spellD
    if (p.spellF && !state.spellF) state.spellF = p.spellF
  }
  // 우주적 통찰: 손으로 고른 값 > 룬으로 확인한 값
  for (const [slot, state] of engine.players) {
    const key = slot + '|' + state.championId
    const value = manualCosmic.has(key) ? manualCosmic.get(key) : snap.cosmicKnown.get(key)
    if (value !== undefined) state.setCosmic(value)
  }
}

function buildFrame(scale: number): OverlayFrame {
  const now = Date.now()
  const rows: OverlayPlayer[] = []
  const snap = snapshot
  if (snap && snap.spellTrackingEnabled && features.spell_overlay) {
    const enemies = snap.players
      .filter((p) => p.team && p.team !== snap.myTeam && p.championId)
      .sort((a, b) => (a.slot < b.slot ? -1 : a.slot > b.slot ? 1 : 0))
      .slice(0, 5)
    for (const p of enemies) {
      const state = engine.players.get(p.slot)
      if (!state) continue
      const t = now / 1000
      rows.push({
        slot: p.slot,
        championId: state.championId,
        level: state.level,
        spellD: state.spellD,
        spellF: state.spellF,
        remaining: { D: state.spellRemaining('D', t), F: state.spellRemaining('F', t), R: state.ultRemaining(t) },
        // 적 궁극기 칸은 스펠 체크기와 늘 함께 보인다(따로 끄는 설정 없앰)
        showUlt: rAvailable(state.championId, state.level),
        ultIcon: ultIcon(state.championId),
        cosmic: state.cosmic
      })
    }
  }
  if (!rows.length && editing) rows.push(...sampleRows())
  return { at: now, scale, rows, gear: false, editing, lang: automationSettings.lang }
}

/** 게임이 없을 때 위치 편집용으로 보여 줄 견본 카드. */
function sampleRows(): OverlayPlayer[] {
  const sample: [string, string, string][] = [
    ['Ahri', 'SummonerFlash', 'SummonerDot'],
    ['LeeSin', 'SummonerFlash', 'SummonerSmite'],
    ['Darius', 'SummonerFlash', 'SummonerTeleport'],
    ['Jinx', 'SummonerFlash', 'SummonerHeal'],
    ['Thresh', 'SummonerFlash', 'SummonerExhaust']
  ]
  return sample.map(([championId, spellD, spellF], i) => ({
    slot: 'SAMPLE_' + (i + 1),
    championId,
    level: 11,
    spellD,
    spellF,
    remaining: { D: i === 0 ? 254 : 0, F: i === 1 ? 45 : 0, R: i === 2 ? 72 : 0 },
    showUlt: true,
    ultIcon: ultIcon(championId),
    cosmic: i === 3
  }))
}

async function poll(): Promise<void> {
  if (!running) return
  try {
    const data = await fetchAllGameData()
    if (!running) return
    emitGameData(data)
    if (data) {
      const snap = parse(data)
      loadouts.apply(snap.gameTime, snap.players)
      observe(snap)
      snapshot = snap
    } else {
      snapshot = null
    }
  } catch (error) {
    console.error('[overlay] 게임 정보를 처리하지 못했습니다', error)
    snapshot = null
  }
  if (running) pollTimer = setTimeout(poll, POLL_MS)
}

// ---------------- 창 위치·표시 ----------------

interface Area {
  x: number
  y: number
  width: number
  height: number
}

/** 롤 게임 클라이언트 영역(DIP). 게임이 없으면 null. */
function gameArea(): Area | null {
  const rect = win32.gameRect()
  if (!rect) return null
  return screen.screenToDipRect(null, rect)
}

function referenceArea(game: Area | null): Area {
  if (game) return game
  return screen.getPrimaryDisplay().bounds
}

function place(area: Area, scale: number, count: number): Electron.Rectangle {
  const size = windowSize(count, editing)
  const width = Math.round(size.width * scale)
  const height = Math.round(size.height * scale)
  let x: number
  let y: number
  if (prefs.position) {
    x = area.x + prefs.position.x * area.width
    y = area.y + prefs.position.y * area.height
  } else {
    // minimap_dock.py: 기본 미니맵(화면 높이의 28.5%) 바로 왼쪽, 아래에서 44.
    const side = area.height * 0.285
    x = area.x + area.width - side - width - 10
    y = area.y + area.height - height - 44
  }
  // 게임 화면 밖으로 나가지 않게
  x = Math.min(Math.max(x, area.x), area.x + area.width - width)
  y = Math.min(Math.max(y, area.y), area.y + area.height - height)
  return { x: Math.round(x), y: Math.round(y), width, height }
}

function tick(): void {
  if (!win || win.isDestroyed()) return
  const game = gameArea()
  const area = referenceArea(game)
  // display_profile.ui_scale: 게임 높이 1080 을 1배로, 0.5~3배
  const scale = Math.max(0.5, Math.min(3, area.height / 1080)) * prefs.size
  frame = buildFrame(scale)
  const visible = (Boolean(game) || ALWAYS_SHOW || editing) && frame.rows.length > 0

  if (!visible) {
    if (shown) {
      win.hide()
      shown = false
    }
    return
  }
  const bounds = place(area, scale, frame.rows.length)
  const key = JSON.stringify(bounds)
  if (key !== lastBounds) {
    win.setBounds(bounds)
    lastBounds = key
  }
  // 마우스가 오버레이 근처(사방 40px)에 오면 톱니를 보여 준다
  const cursor = screen.getCursorScreenPoint()
  const near = 40 * scale
  frame.gear =
    editing ||
    (cursor.x >= bounds.x - near &&
      cursor.x <= bounds.x + bounds.width + near &&
      cursor.y >= bounds.y - near &&
      cursor.y <= bounds.y + bounds.height + near)
  send('overlay:frame', frame)
  if (!shown) {
    win.showInactive()
    win.setAlwaysOnTop(true, 'screen-saver')
    shown = true
  }

  // 게임이 앞으로 올 때마다 맨 위로 다시 올린다 (전체 화면 전환 뒤 가려지는 문제 대비).
  const foreground = win32.foregroundWindow()
  const gameHwnd = win32.findGame()
  if (gameHwnd && foreground === gameHwnd && lastForeground !== gameHwnd) win.moveTop()
  lastForeground = foreground

  updatePassthrough(bounds, scale)
}

/** 평소에는 클릭을 게임으로 넘기고, 멈춘 칸 위·Alt 누름·위치 편집 중에만 클릭을 받는다. */
function updatePassthrough(bounds: Electron.Rectangle, scale: number): void {
  if (!win) return
  let interactive = editing || win32.keyDown(win32.VK_MENU)
  if (!interactive) {
    const cursor = screen.getCursorScreenPoint()
    const x = (cursor.x - bounds.x) / scale
    const y = (cursor.y - bounds.y) / scale
    // 멈춘 칸과 오른쪽 위 톱니 위에서만 클릭을 받는다.
    interactive = (frame.gear && contains(gearRect(), x, y)) || readyCells(frame).some((cell) => contains(cell.rect, x, y))
  }
  const ignore = !interactive
  if (ignore !== ignoring) {
    win.setIgnoreMouseEvents(ignore, { forward: true })
    ignoring = ignore
  }
}

/** 오버레이 화면에 보낸다. 화면이 다시 뜨는 중이면(렌더 프레임이 없으면) 건너뛴다. */
function send(channel: string, value: unknown): void {
  const contents = win && !win.isDestroyed() ? win.webContents : null
  if (!contents || contents.isDestroyed() || contents.isLoading() || contents.isCrashed()) return
  try {
    contents.send(channel, value)
  } catch {
    // 다음 tick 에 다시 보낸다.
  }
}

const OVERLAY_TITLE = 'pinglee overlay'

// 늘 작업 표시줄에 안 나오는 보조 창(진행 중인 게임 창 등). 스트리머 모드가 작업 표시줄 표시를 건드리지 않는다.
const auxWindows = new WeakSet<BrowserWindow>()
export function markAuxWindow(target: BrowserWindow): void {
  auxWindows.add(target)
}

// 게임 데이터(allgamedata)를 받아 쓰는 곳(부활 타이머 등). 게임이 없으면 null.
type GameDataListener = (data: Record<string, any> | null) => void
const gameDataListeners = new Set<GameDataListener>()
export function onGameData(listener: GameDataListener): void {
  gameDataListeners.add(listener)
}
function emitGameData(data: Record<string, any> | null): void {
  for (const listener of gameDataListeners) {
    try {
      listener(data)
    } catch (error) {
      console.error('[overlay] 게임 데이터 처리 오류', error)
    }
  }
}

// 스트리머 모드(capture_protection): 오버레이뿐 아니라 핑구리의 모든 창을 녹화·방송에서 숨기고,
// 오버레이가 아닌 창(메인·로그인)은 작업 표시줄에서도 뺀다. 트레이 아이콘으로 열 수 있다.
// Windows 10 2004 이상은 WDA_EXCLUDEFROMCAPTURE 로 녹화·방송에서 아예 빠진다.
function applyStreamerMode(target: BrowserWindow): void {
  if (target.isDestroyed()) return
  const on = prefs.capture_protection
  target.setContentProtection(on)
  // 오버레이는 늘 작업 표시줄에 안 나온다. 만들어지는 중에는 win 이 아직 비어 있어 제목으로 가린다.
  if (target !== win && !auxWindows.has(target) && target.getTitle() !== OVERLAY_TITLE) target.setSkipTaskbar(on)
}

function applyCaptureProtection(): void {
  for (const target of BrowserWindow.getAllWindows()) applyStreamerMode(target)
}

// 나중에 만들어지는 창(메인 창 다시 열기, 로그인 창)에도 적용한다.
// 화면에 뜨기 전에 건 캡처 차단은 풀려 버리므로, 창이 보일 때마다 다시 건다.
app.on('browser-window-created', (_e, created) => {
  applyStreamerMode(created)
  created.on('show', () => applyStreamerMode(created))
})

function createOverlayWindow(): BrowserWindow {
  const overlay = new BrowserWindow({
    width: 1,
    height: 1,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    alwaysOnTop: true,
    title: OVERLAY_TITLE,
    webPreferences: {
      preload: join(__dirname, '../preload/overlay.js'),
      sandbox: false,
      backgroundThrottling: false
    }
  })
  overlay.setAlwaysOnTop(true, 'screen-saver')
  overlay.setIgnoreMouseEvents(true, { forward: true })
  ignoring = true
  overlay.setContentProtection(prefs.capture_protection)
  if (process.env['ELECTRON_RENDERER_URL']) overlay.loadURL(process.env['ELECTRON_RENDERER_URL'] + '/overlay.html')
  else overlay.loadFile(join(__dirname, '../renderer/overlay.html'))
  // 오버레이 화면이 죽으면 다시 띄운다.
  overlay.webContents.on('render-process-gone', () => {
    if (!overlay.isDestroyed()) setTimeout(() => !overlay.isDestroyed() && overlay.webContents.reload(), 1000)
  })
  overlay.webContents.on('did-finish-load', () => send('overlay:editing', editing))
  overlay.on('closed', () => {
    if (win === overlay) win = null
  })
  return overlay
}

export function startOverlay(): void {
  if (running) return
  running = true
  win = createOverlayWindow()
  shown = false
  lastBounds = ''
  poll()
  tickTimer = setInterval(tick, TICK_MS)
}

export function stopOverlay(): void {
  running = false
  if (pollTimer) clearTimeout(pollTimer)
  if (tickTimer) clearInterval(tickTimer)
  pollTimer = tickTimer = null
  editing = false
  const overlay = win
  win = null
  if (overlay && !overlay.isDestroyed()) overlay.destroy()
}

// ---------------- 채팅 알림 (chatOcr.ts) ----------------

/** 채팅 OCR 이 쓰는 지금 게임 상태. 스펠 추적이 꺼져 있거나 게임이 없으면 null. */
export function chatContext(): {
  gameTime: number
  enemies: { slot: string; championId: string; name: string; level: number; spellD: string | null; spellF: string | null }[]
} | null {
  const snap = snapshot
  if (!snap || !snap.spellTrackingEnabled || !features.spell_overlay) return null
  const enemies = snap.players
    .filter((p) => p.team && p.team !== snap.myTeam && p.championId)
    .map((p) => ({ slot: p.slot, championId: p.championId, name: p.championName, level: p.level, spellD: p.spellD, spellF: p.spellF }))
  return enemies.length ? { gameTime: snap.gameTime, enemies } : null
}

/** 채팅 알림으로 확인한 적 스펠·궁 사용을 age 초 전으로 표시한다(Python ChatOcr.apply). 이미 2초 안에 표시했으면 그대로 둔다. */
export function markFromChat(slot: string, kind: SpellKind, age: number): boolean {
  const player = engine.players.get(slot)
  if (!player || !snapshot?.spellTrackingEnabled) return false
  const at = Date.now() / 1000 - age
  if (kind === 'R' && !rAvailable(player.championId, player.level)) return false
  const previous = kind === 'R' ? player.ultUsedAt : kind === 'D' ? player.spellDUsedAt : player.spellFUsedAt
  if (previous !== null && previous >= at - 2) return false
  if (kind === 'R') engine.markUlt(slot, at)
  else engine.markSpell(slot, kind, at)
  tick()
  return true
}

// ---------------- 클릭 ----------------

function markUsed(slot: string, kind: SpellKind): boolean {
  if (!snapshot?.spellTrackingEnabled) return false
  const player = engine.players.get(slot)
  if (!player) return false
  const now = Date.now() / 1000
  if (kind === 'R') {
    if (!rAvailable(player.championId, player.level) || player.ultRemaining(now) > 0) return false
    engine.markUlt(slot, now)
  } else {
    if (player.spellRemaining(kind, now) > 0) return false
    engine.markSpell(slot, kind, now)
  }
  return true
}

function toggleCosmic(slot: string): void {
  const player = engine.players.get(slot)
  if (!player) return
  const enabled = !player.cosmic
  manualCosmic.set(slot + '|' + player.championId, enabled)
  player.setCosmic(enabled)
}

ipcMain.on('overlay:click', (_e, slot: string, kind: SpellKind | 'portrait', alt: boolean) => {
  if (editing) return
  if (kind === 'portrait') {
    // Alt 를 누른 채 초상화를 누르면 우주적 통찰 켜기/끄기
    if (alt || win32.keyDown(win32.VK_MENU)) toggleCosmic(slot)
  } else if (kind === 'D' || kind === 'F' || kind === 'R') {
    markUsed(slot, kind)
  }
  tick()
})

// ---------------- 위치 편집 ----------------

let dragStart: { x: number; y: number; bounds: Electron.Rectangle } | null = null

ipcMain.on('overlay:drag', (_e, phase: 'start' | 'move' | 'end') => {
  if (!editing || !win) return
  const cursor = screen.getCursorScreenPoint()
  if (phase === 'start') {
    dragStart = { x: cursor.x, y: cursor.y, bounds: win.getBounds() }
    return
  }
  if (!dragStart) return
  const area = referenceArea(gameArea())
  const x = dragStart.bounds.x + cursor.x - dragStart.x
  const y = dragStart.bounds.y + cursor.y - dragStart.y
  prefs.position = { x: (x - area.x) / area.width, y: (y - area.y) / area.height }
  if (phase === 'end') {
    dragStart = null
    prefs = savePrefs({ position: prefs.position })
  }
  tick()
})

/** 게임 화면 크기와 사용자 크기를 곱한 그리기 배율 (tick 과 같은 계산) */
function currentScale(area: Area, size = prefs.size): number {
  return Math.max(0.5, Math.min(3, area.height / 1080)) * size
}

// 위치 조정 중 사방 옆선·모서리를 끌어 크기 바꾸기. 반대쪽 옆선을 고정한다.
let gripStart: {
  x: number
  y: number
  size: number
  dir: string
  bounds: Electron.Rectangle
} | null = null

ipcMain.on('overlay:grip', (_e, phase: 'start' | 'move' | 'end', direction: string = 'se') => {
  if (!editing || !win) return
  const cursor = screen.getCursorScreenPoint()
  const area = referenceArea(gameArea())
  if (phase === 'start') {
    const b = win.getBounds()
    const dir = /^(n|s|e|w|ne|nw|se|sw)$/.test(direction) ? direction : 'se'
    gripStart = { x: cursor.x, y: cursor.y, size: prefs.size, dir, bounds: b }
    // 기본 위치(미니맵 옆)였다면 지금 자리를 위치로 잡아 둔다
    if (!prefs.position)
      prefs.position = { x: (b.x - area.x) / area.width, y: (b.y - area.y) / area.height }
    return
  }
  if (!gripStart) return
  const start = gripStart
  const { dir, bounds: b } = start
  // 끄는 쪽으로 늘어난 비율. 가로·세로를 함께 끌면 더 많이 끈 쪽을 따른다(가로세로 비는 그대로)
  const ratios: number[] = []
  if (dir.includes('e')) ratios.push((b.width + cursor.x - start.x) / b.width)
  if (dir.includes('w')) ratios.push((b.width + start.x - cursor.x) / b.width)
  if (dir.includes('s')) ratios.push((b.height + cursor.y - start.y) / b.height)
  if (dir.includes('n')) ratios.push((b.height + start.y - cursor.y) / b.height)
  const ratio = Math.max(...ratios)
  prefs.size = Math.round(Math.max(0.5, Math.min(2, start.size * ratio)) * 100) / 100
  const scale = currentScale(area)
  const size = windowSize(frame?.rows.length || 1, true)
  const width = Math.round(size.width * scale)
  const height = Math.round(size.height * scale)
  // 반대쪽 옆선을 고정한다. 한 방향만 끌면 다른 축은 가운데를 고정한다.
  const x = dir.includes('w') ? b.x + b.width - width : dir.includes('e') ? b.x : b.x + (b.width - width) / 2
  const y = dir.includes('n') ? b.y + b.height - height : dir.includes('s') ? b.y : b.y + (b.height - height) / 2
  prefs.position = { x: (x - area.x) / area.width, y: (y - area.y) / area.height }
  if (phase === 'end') {
    gripStart = null
    prefs = savePrefs({ size: prefs.size, position: prefs.position })
  }
  tick()
})

// 오버레이 오른쪽 위 톱니: 위치 조정 모드 켜기/끄기. 끌 때 위치·크기를 저장한다.
ipcMain.on('overlay:toggle-edit', () => {
  if (editing) prefs = savePrefs({ position: prefs.position, size: prefs.size })
  setEditing(!editing)
})

ipcMain.on('overlay:resize', (_e, delta: number) => {
  if (!editing) return
  const size = Math.round(Math.max(0.5, Math.min(2, prefs.size + delta)) * 100) / 100
  prefs = savePrefs({ size })
  tick()
})

function setEditing(value: boolean): void {
  editing = value
  send('overlay:editing', editing)
  tick()
}

// ---------------- 설정 화면 ----------------

ipcMain.handle('overlay:settings', () => ({ features, prefs, editing }))
ipcMain.handle('overlay:set-features', (_e, changes: Partial<Features>) => {
  features = saveFeatures(changes)
  tick()
  return features
})
ipcMain.handle('overlay:set-prefs', (_e, changes: Partial<OverlayPrefs>) => {
  const allowed: Partial<OverlayPrefs> = {}
  if (typeof changes.capture_protection === 'boolean') allowed.capture_protection = changes.capture_protection
  if (changes.position === null) allowed.position = null
  if (changes.size === 1) allowed.size = 1
  prefs = savePrefs(allowed)
  applyCaptureProtection()
  tick()
  return prefs
})
ipcMain.handle('overlay:set-editing', (_e, value: boolean) => {
  setEditing(Boolean(value))
  return editing
})
