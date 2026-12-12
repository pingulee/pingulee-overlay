/**
 * 자동 업데이트 (electron-updater, GitHub 릴리스 pingulee/pingulee-overlay).
 * - 설치본(app.isPackaged)에서만 실제로 내려받고 설치한다.
 * - 개발 실행에서는 GitHub 최신 릴리스 버전만 확인해서 보여 준다(Python 판 version.py 와 같은 방식).
 * - 자동 업데이트가 켜져 있으면 새 버전을 받아 두었다가 앱을 끌 때 설치한다.
 */
import { app, BrowserWindow } from 'electron'
import { autoUpdater } from 'electron-updater'

const REPOSITORY = 'pingulee/pingulee-overlay'
const RECHECK_MS = 6 * 3600 * 1000

export type UpdateState = 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'ready' | 'error' | 'dev'

export interface UpdateStatus {
  state: UpdateState
  current: string
  latest: string | null
  percent: number
  error: string | null
}

let status: UpdateStatus = { state: 'idle', current: app.getVersion(), latest: null, percent: 0, error: null }
let autoUpdate = true
let timer: NodeJS.Timeout | null = null
let wired = false

function emit(patch: Partial<UpdateStatus>): void {
  status = { ...status, ...patch }
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send('update:status', status)
}

function numbers(text: string): number[] {
  return (text.split('-')[0].match(/\d+/g) || []).slice(0, 3).map(Number)
}

function newer(a: string, b: string): boolean {
  const x = numbers(a)
  const y = numbers(b)
  for (let i = 0; i < 3; i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  }
  return false
}

function wire(): void {
  if (wired) return
  wired = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('checking-for-update', () => emit({ state: 'checking', error: null }))
  autoUpdater.on('update-not-available', () => emit({ state: 'latest' }))
  autoUpdater.on('update-available', (info) =>
    emit({ state: autoUpdater.autoDownload ? 'downloading' : 'available', latest: info.version, percent: 0 })
  )
  autoUpdater.on('download-progress', (p) => emit({ state: 'downloading', percent: Math.round(p.percent) }))
  autoUpdater.on('update-downloaded', (info) => emit({ state: 'ready', latest: info.version, percent: 100 }))
  autoUpdater.on('error', (e) => {
    const message = e?.message || String(e)
    // 배포된 릴리스(latest.yml)가 아직 없으면 오류 대신 최신으로 본다.
    if (/404|latest\.yml|No published versions/i.test(message)) emit({ state: 'latest', error: null })
    else emit({ state: 'error', error: message })
  })
}

/** 개발 실행: GitHub 최신 릴리스 태그만 비교한다. */
async function checkDev(): Promise<UpdateStatus> {
  emit({ state: 'checking', error: null })
  try {
    const res = await fetch(`https://api.github.com/repos/${REPOSITORY}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'pinglee' },
      signal: AbortSignal.timeout(8000)
    })
    // 릴리스가 아직 하나도 없으면 404: 최신으로 본다.
    if (res.status === 404) {
      emit({ state: 'latest', latest: null })
      return status
    }
    if (!res.ok) throw new Error('HTTP ' + res.status)
    const data = (await res.json()) as { tag_name?: string }
    const latest = String(data.tag_name || '').replace(/^v/, '') || null
    emit({ state: 'dev', latest })
  } catch (e) {
    emit({ state: 'error', error: e instanceof Error ? e.message : String(e) })
  }
  return status
}

export async function check(): Promise<UpdateStatus> {
  if (!app.isPackaged) return checkDev()
  wire()
  autoUpdater.autoDownload = autoUpdate
  try {
    await autoUpdater.checkForUpdates()
  } catch (e) {
    emit({ state: 'error', error: e instanceof Error ? e.message : String(e) })
  }
  return status
}

/** 받기만 하고 기다리는 업데이트를 지금 받는다(자동 업데이트를 끈 경우). */
export async function download(): Promise<void> {
  if (!app.isPackaged) return
  wire()
  emit({ state: 'downloading', percent: 0 })
  try {
    await autoUpdater.downloadUpdate()
  } catch (e) {
    emit({ state: 'error', error: e instanceof Error ? e.message : String(e) })
  }
}

/** 받아 둔 업데이트를 바로 설치하고 다시 실행한다. */
export function installNow(): void {
  if (status.state !== 'ready') return
  setImmediate(() => autoUpdater.quitAndInstall(true, true))
}

export function getStatus(): UpdateStatus {
  return status
}

export function newerAvailable(): boolean {
  return !!status.latest && newer(status.latest, status.current)
}

export function setAuto(value: boolean): void {
  autoUpdate = value
  if (app.isPackaged) autoUpdater.autoDownload = value
  if (timer) clearInterval(timer)
  timer = null
  if (value) {
    // 켜져 있으면 시작 15초 뒤 한 번, 그 뒤 6시간마다 확인
    setTimeout(() => void check(), 15_000)
    timer = setInterval(() => void check(), RECHECK_MS)
  }
}
