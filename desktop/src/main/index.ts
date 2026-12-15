import { app, shell, BrowserWindow, ipcMain, Tray, Menu, nativeImage, globalShortcut } from 'electron'
import { join, normalize } from 'path'
import { spawn, execFile } from 'child_process'
import { existsSync, readFileSync } from 'fs'
import { loadProfile, login, signOut, avatarDataUrl, checkAccess, openInvite, type DiscordProfile } from './discord'
import * as lcu from './lcu'
import * as automation from './automation'
import * as updater from './updater'
import * as ongoing from './ongoing'
import * as deeplol from './deeplol'
import { registerPlayerIpc } from './players'
import * as clientTools from './clientTools'
import { registerSettingsSync } from './settingsSync'
import { registerToolkit } from './toolkit'
import { loadWindowState, trackWindowState } from './windowState'
import { startOverlay, stopOverlay } from './overlay'
import { registerRespawn } from './respawn'
import { registerOngoingWindow } from './ongoingWindow'
import { registerFeatures } from './overlay/features'
import { registerChatOcr } from './overlay/chatOcr'
import appIcon from '../../resources/icon.png?asset'
import trayIcon from '../../resources/tray.png?asset'

let mainWindow: BrowserWindow | null = null
// 로그인 창: 로그인·핑구리 서버 가입이 확인되기 전까지는 이 창만 띄운다.
let loginWindow: BrowserWindow | null = null
let tray: Tray | null = null
let minimizeToTray = true
let isQuitting = false
let trayLabels = { open: '열기', quit: '종료' }

function createWindow(): void {
  const saved = loadWindowState({ width: 1120, height: 760, minWidth: 980, minHeight: 600 })
  mainWindow = new BrowserWindow({
    x: saved.x,
    y: saved.y,
    width: saved.width,
    height: saved.height,
    minWidth: 980,
    minHeight: 600,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    roundedCorners: true,
    autoHideMenuBar: true,
    icon: appIcon,
    title: 'pinglee',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  trackWindowState(mainWindow)
  mainWindow.on('ready-to-show', () => {
    if (saved.maximized) mainWindow?.maximize()
    mainWindow?.show()
  })

  // 닫기 버튼: 트레이로 최소화 설정이 켜져 있으면 숨기기만.
  mainWindow.on('close', (e) => {
    if (minimizeToTray && !isQuitting) {
      e.preventDefault()
      mainWindow?.hide()
    }
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // 창 최대화 상태를 렌더러에 알려 둥근 모서리를 끄고 켠다.
  const sendMax = () => mainWindow?.webContents.send('window:maximized', mainWindow?.isMaximized())
  mainWindow.on('maximize', sendMax)
  mainWindow.on('unmaximize', sendMax)

  mainWindow.on('closed', () => {
    mainWindow = null
    // 앱 창이 완전히 닫히면(트레이로 숨기기가 아닐 때·로그아웃) 게임 오버레이도 닫는다.
    stopOverlay()
  })

  loadRenderer(mainWindow)
  // 로그인·서버 가입이 확인된 뒤에만 게임 오버레이를 켠다.
  startOverlay()
}

function loadRenderer(win: BrowserWindow, hash = ''): void {
  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'] + (hash ? '#' + hash : ''))
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'), hash ? { hash } : undefined)
  }
}

function createLoginWindow(): void {
  if (loginWindow) return showWindow()
  loginWindow = new BrowserWindow({
    width: 440,
    height: 600,
    resizable: false,
    maximizable: false,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    autoHideMenuBar: true,
    icon: appIcon,
    title: 'pinglee',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })
  loginWindow.on('ready-to-show', () => loginWindow?.show())
  // 로그인 창을 닫으면(앱 창이 없으면) 앱을 끝낸다.
  loginWindow.on('closed', () => {
    loginWindow = null
    if (!mainWindow) {
      isQuitting = true
      app.quit()
    }
  })
  loadRenderer(loginWindow, 'login')
}

/** 로그인·서버 가입이 확인됐을 때: 로그인 창을 닫고 앱 창을 연다. */
function openApp(): void {
  if (!mainWindow) createWindow()
  const win = loginWindow
  loginWindow = null
  win?.destroy()
}

/** 로그아웃: 앱 창을 바로 닫고 로그인 창만 띄운다. */
function backToLogin(): void {
  createLoginWindow()
  const win = mainWindow
  mainWindow = null
  win?.destroy()
}

function showWindow(): void {
  const win = mainWindow || loginWindow
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

function updateTrayMenu(): void {
  if (!tray) return
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: trayLabels.open, click: showWindow },
      { type: 'separator' },
      {
        label: trayLabels.quit,
        click: () => {
          isQuitting = true
          app.quit()
        }
      }
    ])
  )
}

function createTray(): void {
  const image = nativeImage.createFromPath(trayIcon)
  tray = new Tray(image)
  tray.setToolTip('pinglee')
  updateTrayMenu()
  tray.on('click', showWindow)
  tray.on('double-click', showWindow)
}

// ---- 창 조작 IPC (헤더의 최소화·최대화·닫기 버튼) ----
// 보낸 창(앱 창 또는 로그인 창)에 적용한다.
const senderWindow = (e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) => BrowserWindow.fromWebContents(e.sender)
ipcMain.on('window:minimize', (e) => senderWindow(e)?.minimize())
ipcMain.on('window:toggle-maximize', (e) => {
  const win = senderWindow(e)
  if (!win || !win.isMaximizable()) return
  if (win.isMaximized()) win.unmaximize()
  else win.maximize()
})
ipcMain.on('window:close', (e) => senderWindow(e)?.close())
ipcMain.handle('window:is-maximized', (e) => senderWindow(e)?.isMaximized() ?? false)

// ---- 설치된 롤 클라이언트 찾기 (중국 TCLS/WeGame, Riot) ----
// 레지스트리 값을 UTF-8 로 읽는다. reg.exe 는 시스템 코드페이지(GBK 등)로 내보내
// '英雄联盟' 같은 한자 경로가 깨지므로 PowerShell 로 읽는다.
function regValue(path: string, value: string): Promise<string | null> {
  const command =
    "[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new(); " +
    `(Get-ItemProperty -LiteralPath '${path}' -Name '${value}' -ErrorAction SilentlyContinue).'${value}'`
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', command],
      { windowsHide: true, timeout: 8000, encoding: 'utf8' },
      (err, stdout) => resolve(err ? null : stdout.trim() || null)
    )
  })
}

// 중국 서버(텐센트) 롤은 설치 프로그램이 Tencent\LOL 의 InstallPath 에 설치 폴더를 적는다. (Python 판과 동일)
const TENCENT_KEYS = ['Software\\Tencent\\LOL', 'SOFTWARE\\WOW6432Node\\Tencent\\LOL']

async function tencentRoot(): Promise<string | null> {
  for (const hive of ['HKCU:', 'HKLM:']) {
    for (const key of TENCENT_KEYS) {
      const path = await regValue(`${hive}\\${key}`, 'InstallPath')
      if (path && existsSync(path)) return path
    }
  }
  return null
}

// RiotClientInstalls.json 에 적힌 Riot 클라이언트 중 실제로 있는 것. (Python 판과 동일)
function riotRoot(): string | null {
  const file = join(process.env['ProgramData'] || 'C:\\ProgramData', 'Riot Games', 'RiotClientInstalls.json')
  let data: Record<string, unknown>
  try {
    data = JSON.parse(readFileSync(file, 'utf-8'))
  } catch {
    return null
  }
  const candidates: string[] = []
  const associated = data['associated_client']
  if (associated && typeof associated === 'object') {
    for (const v of Object.values(associated as Record<string, unknown>)) if (typeof v === 'string') candidates.push(v)
  }
  for (const k of ['rc_default', 'rc_live']) if (typeof data[k] === 'string') candidates.push(data[k] as string)
  for (const c of candidates) {
    if (/riotclientservices\.exe$/i.test(c) && existsSync(c)) return normalize(c)
  }
  return null
}

export interface ClientEntry {
  kind: 'tcls' | 'wegame' | 'riot'
  title: string
  path: string
  icon?: string | null
}

async function installedClients(): Promise<ClientEntry[]> {
  const list: ClientEntry[] = []
  const tencent = await tencentRoot()
  if (tencent) {
    const tcls = join(tencent, 'TCLS', 'client.exe')
    if (existsSync(tcls)) list.push({ kind: 'tcls', title: 'TCLS Client', path: tcls })
    const wegame = join(tencent, 'WeGameLauncher', 'launcher.exe')
    if (existsSync(wegame)) list.push({ kind: 'wegame', title: 'WeGame', path: wegame })
  }
  const riot = riotRoot()
  if (riot) list.push({ kind: 'riot', title: 'Riot Client', path: riot })
  return list
}

// 실행 파일 아이콘(Python 판 QFileIconProvider 와 같은 것)을 data URL 로 붙인다.
ipcMain.handle('clients:list', async () => {
  const list = await installedClients()
  for (const entry of list) {
    try {
      entry.icon = (await app.getFileIcon(entry.path, { size: 'large' })).toDataURL()
    } catch {
      entry.icon = null
    }
  }
  return list
})
ipcMain.handle('clients:launch', (_e, entry: ClientEntry) => {
  try {
    if (entry.kind === 'riot') {
      spawn(entry.path, ['--launch-product=league_of_legends', '--launch-patchline=live'], {
        detached: true,
        stdio: 'ignore'
      }).unref()
    } else {
      spawn(entry.path, [], { cwd: join(entry.path, '..'), detached: true, stdio: 'ignore' }).unref()
    }
    return true
  } catch {
    return false
  }
})

// ---- Discord 로그인 ----
function withAvatar(profile: DiscordProfile | null): {
  profile: DiscordProfile | null
  avatar: string | null
} {
  return { profile, avatar: avatarDataUrl(profile) }
}

ipcMain.handle('discord:profile', async () => {
  const profile = loadProfile()
  return { ...withAvatar(profile), access: await checkAccess(profile) }
})
ipcMain.handle('discord:check', async () => {
  const access = await checkAccess(loadProfile())
  if (access === 'ok') setTimeout(openApp, 300)
  return access
})
ipcMain.on('discord:invite', () => openInvite())
ipcMain.handle('discord:login', async (_e, doneText: string) => {
  const result = await login(doneText || 'Signed in. You can close this tab and return to pinglee.')
  // 서버 멤버로 확인되면 로그인 창을 닫고 앱 창으로 넘어간다.
  if (result.profile && result.access === 'ok') setTimeout(openApp, 300)
  if (result.profile) return { ...withAvatar(result.profile), access: result.access }
  return { error: result.error }
})
ipcMain.handle('discord:logout', () => {
  signOut()
  setTimeout(backToLogin, 0)
  return true
})

// ---- 트레이·앱 설정 IPC ----
ipcMain.on('app:set-minimize-to-tray', (_e, value: boolean) => {
  minimizeToTray = value
})
// 시작 시 실행: Windows 로그인 항목 등록. 개발 실행(electron.exe)은 앱 폴더를 함께 넘겨야 핑구리가 뜬다.
// 이름은 항상 'pinglee' 하나만 써서 다른 버전의 등록이 따로 남지 않게 한다.
const loginItem = (): { path: string; args: string[] } => ({
  path: process.execPath,
  args: app.isPackaged ? [] : [`"${app.getAppPath()}"`]
})
ipcMain.on('app:set-autostart', (_e, value: boolean) => {
  app.setLoginItemSettings({ ...loginItem(), name: 'pinglee', openAtLogin: Boolean(value) })
})
// 설정 화면의 스위치는 저장해 둔 값이 아니라 실제 등록 상태를 보여 준다
ipcMain.handle('app:get-autostart', () =>
  app.getLoginItemSettings(loginItem()).launchItems.some((item) => item.name === 'pinglee' && item.enabled)
)
ipcMain.on('app:tray-labels',(_e, labels: { open: string; quit: string }) => {
  if (labels?.open && labels?.quit) {
    trayLabels = labels
    updateTrayMenu()
  }
})

app.on('before-quit', () => {
  isQuitting = true
})

// ---- LCU(롤 클라이언트) IPC ----
ipcMain.handle('lcu:status', () => lcu.status())
ipcMain.handle('lcu:matches', (_e, begin: number, count: number) => lcu.matchHistory(begin, count))
// ---- 진행 중인 게임 IPC ----
ipcMain.handle('ongoing:teams', () => ongoing.teams())
ipcMain.handle('ongoing:player', (_e, puuid: string, force?: boolean) => ongoing.player(puuid, force))
ipcMain.handle('ongoing:champion-icon', (_e, id: number) => ongoing.championIcon(id))
ipcMain.handle('deeplol:tag', (_e, name: string, tag: string, region: string) => deeplol.lookup(name, tag, region))
ipcMain.handle('app:open-external', (_e, url: string) => deeplol.openExternal(url))
registerPlayerIpc(ipcMain) // 플레이어 검색·전적·메모 (players.ts)

// ---- 자동 업데이트 IPC ----
ipcMain.handle('update:check', () => updater.check())
ipcMain.handle('update:status', () => ({ ...updater.getStatus(), newer: updater.newerAvailable() }))
ipcMain.on('update:set-auto', (_e, value: boolean) => updater.setAuto(Boolean(value)))
ipcMain.on('update:download', () => void updater.download())
ipcMain.on('update:install', () => updater.installNow())
ipcMain.handle('client:lock-get', () => clientTools.getSettingsLock())
ipcMain.handle('client:lock-set', (_e, locked: boolean) => clientTools.setSettingsLock(locked))
ipcMain.handle('client:fix-window', (_e, w: number, h: number) => clientTools.fixWindow(w, h))
ipcMain.on('automation:set', (_e, value: Partial<automation.AutomationSettings>) => automation.configure(value))
automation.init()
registerSettingsSync()
ipcMain.on('lcu:set-disconnected', (_e, value: boolean) => lcu.setDisconnected(value))
// 도구 탭 (Akari toolkit 이식)
registerToolkit()
registerRespawn() // 부활 타이머 (respawn.ts)
registerOngoingWindow() // 진행 중인 게임 창 (ongoingWindow.ts)
registerFeatures() // 골드 비교·아군 궁·증강 등급 (overlay/features.ts)
registerChatOcr() // 채팅 알림으로 적 스펠·궁 타이머 (overlay/chatOcr.ts)

// 중복 실행 막기 (Python 판 single_instance.py): 이미 켜져 있으면 새로 뜨지 않고 기존 창을 보여 준다.
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => showWindow())
}

app.whenReady().then(async () => {
  if (!gotLock) return
  createTray()
  // 저장된 로그인이 있고 핑구리 서버 멤버로 확인될 때만 앱 창을 연다.
  const access = await checkAccess(loadProfile())
  if (access === 'ok') createWindow()
  else createLoginWindow()
})

app.on('will-quit', () => globalShortcut.unregisterAll())

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
