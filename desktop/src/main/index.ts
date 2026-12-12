import { app, shell, BrowserWindow, ipcMain, Tray, Menu, nativeImage } from 'electron'
import { join } from 'path'
import { spawn, execFile } from 'child_process'
import { existsSync } from 'fs'
import { loadProfile, login, signOut, avatarDataUrl, type DiscordProfile } from './discord'
import * as lcu from './lcu'
import appIcon from '../../resources/icon.png?asset'
import trayIcon from '../../resources/tray.png?asset'

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let minimizeToTray = true
let isQuitting = false
let trayLabels = { open: '열기', quit: '종료' }

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 900,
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

  mainWindow.on('ready-to-show', () => mainWindow?.show())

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

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function showWindow(): void {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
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
ipcMain.on('window:minimize', () => mainWindow?.minimize())
ipcMain.on('window:toggle-maximize', () => {
  if (!mainWindow) return
  if (mainWindow.isMaximized()) mainWindow.unmaximize()
  else mainWindow.maximize()
})
ipcMain.on('window:close', () => mainWindow?.close())
ipcMain.handle('window:is-maximized', () => mainWindow?.isMaximized() ?? false)

// ---- 설치된 롤 클라이언트 찾기 (중국 TCLS/WeGame, Riot) ----
function regQuery(root: string, key: string, value: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('reg', ['query', `${root}\\${key}`, '/v', value], { windowsHide: true }, (err, stdout) => {
      if (err || !stdout) return resolve(null)
      const match = stdout.match(new RegExp(value + '\\s+REG_\\w+\\s+(.+)', 'i'))
      resolve(match ? match[1].trim() : null)
    })
  })
}

async function tencentRoot(): Promise<string | null> {
  for (const root of ['HKCU', 'HKLM']) {
    const path = await regQuery(root, 'Software\\Tencent\\LOL', 'InstallPath')
    if (path && existsSync(path)) return path
  }
  return null
}

async function riotRoot(): Promise<string | null> {
  const candidates = [
    'C:\\Riot Games\\Riot Client\\RiotClientServices.exe',
    'D:\\Riot Games\\Riot Client\\RiotClientServices.exe'
  ]
  for (const c of candidates) if (existsSync(c)) return c
  return null
}

export interface ClientEntry {
  kind: 'tcls' | 'wegame' | 'riot'
  title: string
  path: string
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
  const riot = await riotRoot()
  if (riot) list.push({ kind: 'riot', title: 'Riot Client', path: riot })
  return list
}

ipcMain.handle('clients:list', () => installedClients())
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

ipcMain.handle('discord:profile', () => withAvatar(loadProfile()))
ipcMain.handle('discord:login', async (_e, doneText: string) => {
  const result = await login(doneText || 'Signed in. You can close this tab and return to pinglee.')
  if (result.profile) return { ...withAvatar(result.profile) }
  return { error: result.error }
})
ipcMain.handle('discord:logout', () => {
  signOut()
  return true
})

// ---- 트레이·앱 설정 IPC ----
ipcMain.on('app:set-minimize-to-tray', (_e, value: boolean) => {
  minimizeToTray = value
})
// 시작 시 실행: Windows 로그인 항목 등록. 개발 실행(electron.exe)은 등록하지 않는다.
ipcMain.on('app:set-autostart', (_e, value: boolean) => {
  if (!app.isPackaged) return
  app.setLoginItemSettings({ openAtLogin: Boolean(value), path: process.execPath })
})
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
ipcMain.on('lcu:set-disconnected', (_e, value: boolean) => lcu.setDisconnected(value))

app.whenReady().then(() => {
  createWindow()
  createTray()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
