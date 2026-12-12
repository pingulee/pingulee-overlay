import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { spawn, execFile } from 'child_process'
import { existsSync } from 'fs'

let mainWindow: BrowserWindow | null = null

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
    title: 'pinglee',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())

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

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
