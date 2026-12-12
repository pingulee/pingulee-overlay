/**
 * DeepLoL 연동: 같은 게임 플레이어가 프로·스트리머인지 조회해 배지와 방송 주소를 보여 준다.
 * DeepLoL 의 공식 공개 API 가 아니라 웹이 쓰는 내부 엔드포인트(b2c-api-cdn.deeplol.gg)다.
 * 설정에서 켤 때만 호출하며, 켜면 해당 플레이어의 Riot ID(이름#태그)와 지역이 DeepLoL 로 전송된다.
 * 응답은 캐시해 같은 사람을 자주 다시 묻지 않는다. 사용자 본인의 이메일 등 개인정보는 보내지 않는다.
 */
import { shell } from 'electron'

const BASE = 'https://b2c-api-cdn.deeplol.gg'
const TTL = 6 * 60 * 60 * 1000 // 프로·스트리머 여부는 잘 안 바뀌므로 길게 캐시

// riotclient region-locale 의 region → DeepLoL platform_id
const PLATFORM: Record<string, string> = {
  KR: 'KR',
  JP: 'JP1',
  NA: 'NA1',
  EUW: 'EUW1',
  EUNE: 'EUN1',
  OCE: 'OC1',
  BR: 'BR1',
  LAN: 'LA1',
  LAS: 'LA2',
  TR: 'TR1',
  RU: 'RU',
  PH: 'PH2',
  SG: 'SG2',
  TH: 'TH2',
  TW: 'TW2',
  VN: 'VN2'
}

export interface ProStreamer {
  status: string // 'pro' | 'streamer' 등
  name: string
  team: string | null
  streams: { label: string; url: string }[] // 방송 주소(치지직·SOOP·트위치·유튜브·Kick)
}

const cache = new Map<string, { at: number; data: ProStreamer | null }>()
const inflight = new Map<string, Promise<ProStreamer | null>>()

async function fetchTag(name: string, tag: string, platform: string): Promise<ProStreamer | null> {
  const url =
    `${BASE}/summoner/summoner?riot_id_name=${encodeURIComponent(name)}` +
    `&riot_id_tag_line=${encodeURIComponent(tag)}&platform_id=${encodeURIComponent(platform)}`
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 4000)
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } })
    if (!res.ok) return null
    const json = (await res.json()) as {
      summoner_basic_info_dict?: { pro_streamer_info_dict?: Record<string, unknown> }
    }
    const d = json?.summoner_basic_info_dict?.pro_streamer_info_dict
    if (!d) return null
    const status = String(d.status || '')
    const label = String(d.championship_name || d.name || '')
    if (!status && !label) return null // 프로·스트리머가 아니면 빈 값
    const streams: { label: string; url: string }[] = []
    const add = (name: string, value: unknown): void => {
      if (typeof value === 'string' && /^https?:\/\//i.test(value)) streams.push({ label: name, url: value })
    }
    add('치지직', d.chzzk)
    add('SOOP', d.afreecatv)
    add('트위치', d.twitch)
    add('유튜브', d.youtube)
    add('Kick', d.kick)
    return { status, name: label, team: String(d.pro_team_al || '') || null, streams }
  } catch {
    return null // 네트워크·파싱 실패는 배지 없이 넘어간다
  } finally {
    clearTimeout(timer)
  }
}

/** 프로·스트리머면 정보, 아니면 null. 설정에서 켤 때만 렌더러가 부른다. */
export async function lookup(name: string, tag: string, region: string): Promise<ProStreamer | null> {
  if (!name || !tag) return null
  const platform = PLATFORM[region] || region || 'KR'
  const key = `${platform}|${name}|${tag}`.toLowerCase()
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL) return hit.data
  if (inflight.has(key)) return inflight.get(key)!
  const job = fetchTag(name, tag, platform)
    .then((data) => {
      cache.set(key, { at: Date.now(), data })
      return data
    })
    .finally(() => inflight.delete(key))
  inflight.set(key, job)
  return job
}

/** 방송 주소 등 http(s) 링크를 기본 브라우저로 연다(그 외 스킴은 무시). */
export function openExternal(url: string): void {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) void shell.openExternal(url)
}
