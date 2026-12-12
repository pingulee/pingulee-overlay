/**
 * 계정별 설정 동기화: Discord 로그인 토큰으로 api.pingulee.com 에 설정을 올리고 받는다.
 * 서버(server/settings-api)는 토큰으로 Discord 계정을 확인하고 그 계정의 설정만 읽고 쓴다.
 * 토큰은 이 파일 밖으로 나가지 않는다(렌더러에는 결과만 돌려준다).
 */
import { ipcMain } from 'electron'
import { loadProfile, loadToken } from './discord'

const URL = 'https://api.pingulee.com/v1/settings'

export interface Pulled {
  account: string
  settings: Record<string, unknown> | null
  updatedAt: number
}

async function request(method: 'GET' | 'PUT', body?: unknown): Promise<Response | null> {
  const token = loadToken()
  if (!token) return null
  try {
    return await fetch(URL, {
      method,
      headers: { Authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000)
    })
  } catch {
    return null
  }
}

/** 서버에 저장된 내 설정. 로그인하지 않았거나 받지 못하면 null. */
async function pull(): Promise<Pulled | null> {
  const account = loadProfile()?.id
  if (!account) return null
  const res = await request('GET')
  if (!res?.ok) return null
  const data = (await res.json().catch(() => null)) as { settings?: unknown; updatedAt?: unknown } | null
  if (!data) return null
  const settings = data.settings && typeof data.settings === 'object' ? (data.settings as Record<string, unknown>) : null
  return { account, settings, updatedAt: Number(data.updatedAt) || 0 }
}

/** 설정 올리기. 성공하면 서버가 기록한 시각, 실패하면 null. */
async function push(settings: unknown): Promise<{ account: string; updatedAt: number } | null> {
  const account = loadProfile()?.id
  if (!account || !settings || typeof settings !== 'object') return null
  const res = await request('PUT', { settings })
  if (!res?.ok) return null
  const data = (await res.json().catch(() => null)) as { updatedAt?: unknown } | null
  return data ? { account, updatedAt: Number(data.updatedAt) || 0 } : null
}

export function registerSettingsSync(): void {
  ipcMain.handle('sync:pull', () => pull())
  ipcMain.handle('sync:push', (_e, settings: unknown) => push(settings))
}
