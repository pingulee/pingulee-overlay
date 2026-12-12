/**
 * 클라이언트 도구: 게임 강제 종료 단축키, 게임 설정 잠금, 롤 클라이언트 창 크기 조정.
 * League Akari(MIT, Hanxven)의 game-client / league-client 기능을 옮겼다.
 * Win32 API 는 Akari 처럼 C++ 애드온(native/src/addon.cc)으로 부른다.
 */
import { promises as fs } from 'fs'
import { resolve, join } from 'path'
import { globalShortcut } from 'electron'
import * as lcu from './lcu'
import { native } from './native'

// ---- 게임 강제 종료 ----
// 게임(League of Legends.exe)이 앞에 떠 있을 때만 끝낸다. (Akari 와 같음)
export function terminateGame(): boolean {
  return native()?.terminateForegroundGame() ?? false
}
export interface TerminateSettings {
  enabled: boolean
  shortcut: string | null // Electron accelerator (예: Ctrl+Shift+F12)
}

let registered: string | null = null

/** 단축키를 다시 등록한다. 등록하지 못하면(다른 프로그램이 쓰는 중 등) false. */
export function configureTerminate(s: TerminateSettings): boolean {
  if (registered) {
    globalShortcut.unregister(registered)
    registered = null
  }
  if (!s.enabled || !s.shortcut) return true
  try {
    const ok = globalShortcut.register(s.shortcut, () => terminateGame())
    if (ok) registered = s.shortcut
    return ok
  } catch {
    return false
  }
}

// ---- 게임 설정 잠금 ----
// PersistedSettings.json 을 읽기 전용으로 만들어 게임 안에서 바꾼 설정이 덮어쓰지 못하게 한다.
async function settingsFile(): Promise<string> {
  const root = await lcu.get<string>('/data-store/v1/install-dir')
  if (!root) throw new Error('not-connected')
  const region = await lcu.get<Record<string, unknown>>('/riotclient/region-locale')
  const dir = region?.region === 'TENCENT' ? resolve(root, '..', 'Game', 'Config') : resolve(root, 'Config')
  return join(dir, 'PersistedSettings.json')
}

export async function getSettingsLock(): Promise<boolean | null> {
  try {
    const st = await fs.stat(await settingsFile())
    return !(st.mode & 0o222)
  } catch {
    return null // 클라이언트가 꺼져 있거나 파일이 없음
  }
}

export async function setSettingsLock(locked: boolean): Promise<boolean | null> {
  try {
    await fs.chmod(await settingsFile(), locked ? 0o444 : 0o644)
  } catch {
    /* 아래에서 실제 상태를 돌려준다 */
  }
  return getSettingsLock()
}

// ---- 클라이언트 창 크기 조정 (FixLCUWindow) ----
// 클라이언트 확대 비율(zoom-scale)을 곱한 크기로 RCLIENT 창과 그 안의 CefBrowserWindow 를 맞추고 화면 가운데에 둔다.
export async function fixWindow(width: number, height: number): Promise<'ok' | 'not-connected' | 'no-window' | 'error'> {
  const zoom = await lcu.get<number>('/riotclient/zoom-scale')
  if (typeof zoom !== 'number' || zoom <= 0) return 'not-connected'
  const api = native()
  if (!api) return 'error'
  return api.fixLeagueClientWindow(zoom, width, height)
}
