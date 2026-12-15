/**
 * 스펠 체크 앱: 핑구리에서 적 스펠·궁 타이머와 Tab 골드 비교만 떼어 낸 작은 앱.
 * 오버레이 코드는 핑구리와 같은 것을 쓰고, 여기서는 설정 창·트레이만 다룬다. 로그인·자동 업데이트는 없다.
 * 빌드: npm run dist:lite (electron.vite.lite.config.ts, electron-builder.lite.json)
 */
import './env'
import { app, BrowserWindow, ipcMain, Menu, nativeImage, Tray } from 'electron'
import { join } from 'path'
import { startOverlay } from '../overlay'
import { registerFeatures } from '../overlay/features'
import { registerChatOcr } from '../overlay/chatOcr'
import { saveFeatures } from '../overlay/settings'
import appIcon from '../../../resources/icon.png?asset'
import trayIcon from '../../../resources/tray.png?asset'

const TITLE = 'pingulee 스펠 체크'
const LOGIN_NAME = 'pingulee-spell'
const HIDDEN = '--hidden' // Windows 시작 때는 창 없이 트레이로만 뜬다

let win: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false

function createWindow(show: boolean): void {
  win = new BrowserWindow({
    width: 460,
    height: 620,
    resizable: false,
    maximizable: false,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    icon: appIcon,
    title: TITLE,
    webPreferences: { preload: join(__dirname, '../preload/lite.js'), sandbox: false }
  })
  if (show) win.once('ready-to-show', () => win?.show())
  // 닫아도 게임에서 계속 돌도록 트레이로 숨긴다. 끝내기는 트레이 메뉴에서 한다.
  win.on('close', (e) => {
    if (quitting) return
    e.preventDefault()
    win?.hide()
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.loadFile(join(__dirname, '../renderer/lite.html'))
}

function showWindow(): void {
  if (!win || win.isDestroyed()) return createWindow(true)
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

function createTray(): void {
  tray = new Tray(nativeImage.createFromPath(trayIcon))
  tray.setToolTip(TITLE)
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: '열기', click: showWindow },
      { type: 'separator' },
      { label: '종료', click: () => app.quit() }
    ])
  )
  tray.on('click', showWindow)
}

ipcMain.on('window:minimize', () => win?.minimize())
ipcMain.on('window:close', () => win?.close())

const loginItem = { path: process.execPath, args: [HIDDEN] }
ipcMain.handle('app:get-autostart', () =>
  app.getLoginItemSettings(loginItem).launchItems.some((item) => item.name === LOGIN_NAME && item.enabled)
)
ipcMain.handle('app:set-autostart', (_e, value: boolean) => {
  app.setLoginItemSettings({ ...loginItem, name: LOGIN_NAME, openAtLogin: Boolean(value) })
})

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', showWindow)
  app.on('before-quit', () => (quitting = true))
  app.on('window-all-closed', () => {
    if (quitting) app.quit()
  })
  // 이 앱에 없는 기능은 늘 꺼 둔다.
  saveFeatures({ ally_ultimate: false, augment_tiers: false })
  registerFeatures()
  registerChatOcr()
  app.whenReady().then(() => {
    createTray()
    createWindow(!process.argv.includes(HIDDEN))
    startOverlay()
  })
}
