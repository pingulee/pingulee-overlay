// League Akari SGP API 및 data-mapper(MIT, Hanxven)를 기존 LCU 모델에 맞게 이식.
import * as lcu from './lcu'
import config from './leagueServers'
import { mapSgpGameSummaryToLcu0Format } from '../shared/akari/sgp-mapper'
type Json = Record<string, any>
const servers = config.servers as Record<string, { common: string | null; matchHistory: string | null }>
// 지금 접속한 서버는 잘 바뀌지 않는다. 진행 중인 게임이 10명을 한꺼번에 물을 때마다 다시 묻지 않게 잠깐 기억한다.
let currentServer: { at: number; value: Promise<string> } | null = null
function current(): Promise<string> {
  if (currentServer && Date.now() - currentServer.at < 30000) return currentServer.value
  const value = Promise.all([lcu.get<Json>('/riotclient/region-locale'), lcu.get<Json>('/lol-login/v1/session')]).then(
    ([region, login]) => {
      const r = String(region?.region || '').toUpperCase()
      if (!r) currentServer = null // 클라이언트가 꺼져 있으면 기억하지 않는다
      return r === 'TENCENT' ? `TENCENT_${login?.rsoPlatformId || ''}` : r
    }
  )
  currentServer = { at: Date.now(), value }
  return value
}
export async function availability(): Promise<{ current: string; servers: string[] }> {
  return { current: await current(), servers: Object.keys(servers) }
}
async function remote(
  server: string,
  group: 'common' | 'matchHistory',
  path: string,
  session: boolean,
  body?: unknown
): Promise<any> {
  const base = servers[server]?.[group]
  if (!base) throw new Error('이 서버에서는 해당 조회를 지원하지 않습니다.')
  const credentials = session
    ? await lcu.get<string>('/lol-league-session/v1/league-session-token')
    : await lcu.get<Json>('/entitlements/v1/token')
  const token = session ? credentials : (credentials as Json)?.accessToken
  if (typeof token !== 'string' || !token) throw new Error('롤 클라이언트에 로그인해야 합니다.')
  const r = await fetch(new URL(path, base), {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'LeagueOfLegendsClient/14.13.596.7996 (rcp-be-lol-match-history)'
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
    redirect: 'error'
  })
  if (!r.ok) throw new Error(`서버 조회 실패 (${r.status}). 현재 계정이 접근할 수 있는 서버인지 확인하세요.`)
  return r.json()
}
const sub = (server: string) => server.replace(/^TENCENT_/, '')
export function normalize(game: Json): Json | null {
  return mapSgpGameSummaryToLcu0Format(game as any)
}
export async function history(puuid: string, start = 0, count = 20, server?: string, queue?: number): Promise<Json[]> {
  const id = server || (await availability()).current
  const params = new URLSearchParams({
    startIndex: String(Math.max(0, start)),
    count: String(Math.max(1, Math.min(100, count)))
  })
  if (queue != null) params.set('tag', `q_${queue}`)
  const d = await remote(
    id,
    'matchHistory',
    `/match-history-query/v1/products/lol/player/${encodeURIComponent(puuid)}/SUMMARY?${params}`,
    false
  )
  return (d.games || []).map(normalize).filter(Boolean)
}
export async function game(gameId: number, server?: string): Promise<Json | null> {
  const id = server || (await availability()).current
  return normalize(
    await remote(
      id,
      'matchHistory',
      `/match-history-query/v1/products/lol/${sub(id).toUpperCase()}_${Number(gameId)}/SUMMARY`,
      false
    )
  )
}
export async function profile(puuid: string, server: string): Promise<any> {
  const result = await remote(
    server,
    'common',
    `/summoner-ledge/v1/regions/${sub(server).toLowerCase()}/summoners/puuids`,
    true,
    [puuid]
  )
  return result?.[0] || null
}
export async function ranked(puuid: string, server: string): Promise<any> {
  return remote(server, 'common', `/leagues-ledge/v2/rankedStats/puuid/${encodeURIComponent(puuid)}`, true)
}
export async function timeline(gameId: number, server: string): Promise<any> {
  return remote(
    server,
    'matchHistory',
    `/match-history-query/v1/products/lol/${sub(server).toUpperCase()}_${Number(gameId)}/DETAILS`,
    false
  )
}
