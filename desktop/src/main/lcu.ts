/**
 * 실행 중인 로컬 롤 클라이언트(LCU)의 읽기 전용 API 연결 — Python league_client.py / match_history_data.py 이식.
 * lockfile(name:pid:port:password:https)에서 포트·비밀번호를 읽어 https://127.0.0.1:port 에 basic auth 로 조회한다.
 */
import { request as httpsRequest, Agent } from 'https'
import { execFile } from 'child_process'
import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'fs'
import { join, dirname, extname } from 'path'
import { createHash } from 'crypto'

const agent = new Agent({ rejectUnauthorized: false, keepAlive: true })

interface Lock {
  port: number
  password: string
}

let cached: { path: string; lock: Lock } | null = null
let retryAt = 0
let disconnected = false

function dataDir(): string {
  return join(process.env['LOCALAPPDATA'] || process.cwd(), 'pinglee')
}

function lockfileCandidates(): string[] {
  const list = [
    'D:\\Riot Games\\League of Legends\\lockfile',
    'C:\\Riot Games\\League of Legends\\lockfile'
  ]
  for (const root of [process.env['ProgramFiles'], process.env['ProgramFiles(x86)']]) {
    if (root) list.push(join(root, 'Riot Games', 'League of Legends', 'lockfile'))
  }
  return list
}

function discoverViaProcess(): Promise<string | null> {
  const command =
    "[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new(); Get-CimInstance Win32_Process -Filter \"Name='LeagueClientUx.exe'\" | Select-Object -ExpandProperty ExecutablePath | ConvertTo-Json -Compress"
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', command],
      { windowsHide: true, timeout: 8000 },
      (err, stdout) => {
        if (err || !stdout) return resolve(null)
        let paths: string | string[]
        try {
          paths = JSON.parse(stdout)
        } catch {
          return resolve(null)
        }
        const arr = typeof paths === 'string' ? [paths] : paths || []
        for (const p of arr) {
          const candidate = join(dirname(p), 'lockfile')
          if (existsSync(candidate)) return resolve(candidate)
        }
        resolve(null)
      }
    )
  })
}

async function discoverLockfile(): Promise<string | null> {
  for (const c of lockfileCandidates()) if (existsSync(c)) return c
  return discoverViaProcess()
}

function parseLock(path: string): Lock | null {
  try {
    const values = readFileSync(path, 'utf-8').trim().split(':')
    if (values.length !== 5 || values[4] !== 'https') return null
    return { port: parseInt(values[2], 10), password: values[3] }
  } catch {
    return null
  }
}

async function ensureLock(): Promise<Lock | null> {
  if (cached && existsSync(cached.path)) {
    const lock = parseLock(cached.path)
    if (lock) return lock
  }
  if (Date.now() < retryAt) return null
  retryAt = Date.now() + 15000
  const path = await discoverLockfile()
  if (!path) return null
  const lock = parseLock(path)
  if (!lock) return null
  cached = { path, lock }
  return lock
}

function rawGet(
  lock: Lock,
  endpoint: string,
  method = 'GET',
  payload?: string,
  timeoutMs = 4000
): Promise<{ status: number; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      {
        host: '127.0.0.1',
        port: lock.port,
        path: endpoint,
        method,
        agent,
        timeout: timeoutMs,
        headers: {
          Authorization: 'Basic ' + Buffer.from('riot:' + lock.password).toString('base64'),
          ...(payload !== undefined
            ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
            : {})
        }
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks) }))
      }
    )
    req.on('error', reject)
    req.on('timeout', () => req.destroy(new Error('timeout')))
    if (payload !== undefined) req.write(payload)
    req.end()
  })
}

/** timeoutMs: 오래 걸리는 조회(예: 다른 플레이어 전적 100판)는 늘려서 부른다. */
export async function get<T = unknown>(endpoint: string, timeoutMs = 4000): Promise<T | null> {
  if (disconnected) return null
  const lock = await ensureLock()
  if (!lock) return null
  try {
    const res = await rawGet(lock, endpoint, 'GET', undefined, timeoutMs)
    if (res.status !== 200) return null
    return JSON.parse(res.body.toString('utf-8')) as T
  } catch {
    cached = null
    return null
  }
}

/** 본문 없는 POST. 성공(2xx)이면 true. */
export async function post(endpoint: string): Promise<boolean> {
  if (disconnected) return false
  const lock = await ensureLock()
  if (!lock) return false
  try {
    const res = await rawGet(lock, endpoint, 'POST')
    return res.status >= 200 && res.status < 300
  } catch {
    return false
  }
}

export interface LcuResponse<T = unknown> {
  ok: boolean
  status: number // 0 이면 연결 안 됨
  data: T | null
  message: string // 실패했을 때 응답 본문의 message (없으면 상태 코드)
}

/**
 * 메서드와 JSON 본문을 받는 범용 호출 (자동화·도구 탭에서 POST·PUT·PATCH·DELETE 등에 쓴다).
 * 실패하면 ok=false 와 응답 본문의 message 를 돌려준다.
 */
export async function request<T = unknown>(method: string, endpoint: string, body?: unknown): Promise<LcuResponse<T>> {
  const fail = (message: string): LcuResponse<T> => ({ ok: false, status: 0, data: null, message })
  if (disconnected) return fail('disconnected')
  const lock = await ensureLock()
  if (!lock) return fail('not-connected')
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body), 'utf-8')
  try {
    const res = await new Promise<{ status: number; body: Buffer }>((resolve, reject) => {
      const req = httpsRequest(
        {
          host: '127.0.0.1',
          port: lock.port,
          path: endpoint,
          method,
          agent,
          timeout: 15000,
          headers: {
            Authorization: 'Basic ' + Buffer.from('riot:' + lock.password).toString('base64'),
            Accept: 'application/json',
            ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {})
          }
        },
        (r) => {
          const chunks: Buffer[] = []
          r.on('data', (c) => chunks.push(c))
          r.on('end', () => resolve({ status: r.statusCode || 0, body: Buffer.concat(chunks) }))
        }
      )
      req.on('error', reject)
      req.on('timeout', () => req.destroy(new Error('timeout')))
      if (payload) req.write(payload)
      req.end()
    })
    let data: unknown = null
    const text = res.body.toString('utf-8')
    if (text) {
      try {
        data = JSON.parse(text)
      } catch {
        data = text
      }
    }
    const ok = res.status >= 200 && res.status < 300
    const message = ok ? '' : String((data as { message?: string } | null)?.message || res.status)
    return { ok, status: res.status, data: ok ? (data as T) : null, message }
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e))
  }
}

/** JSON 본문을 보내는 POST(조회용, 예: 닉네임#태그 → 소환사). 2xx 이면 응답 JSON, 아니면 null. */
export async function postJson<T = unknown>(endpoint: string, body: unknown): Promise<T | null> {
  if (disconnected) return null
  const lock = await ensureLock()
  if (!lock) return null
  try {
    const res = await rawGet(lock, endpoint, 'POST', JSON.stringify(body))
    if (res.status < 200 || res.status >= 300) return null
    return JSON.parse(res.body.toString('utf-8')) as T
  } catch {
    return null
  }
}

async function getBinary(endpoint: string): Promise<Buffer | null> {
  if (disconnected) return null
  const lock = await ensureLock()
  if (!lock) return null
  try {
    const res = await rawGet(lock, endpoint)
    if (res.status !== 200 || res.body.length > 1_000_000) return null
    return res.body
  } catch {
    return null
  }
}

export function setDisconnected(value: boolean): void {
  disconnected = value
  if (!value) retryAt = 0
}

// ---- 에셋(아이콘)을 디스크에 캐시하고 data URL 로 돌려준다 ----
const dataUrlCache = new Map<string, string | null>()

function mime(ext: string): string {
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg'
  if (ext === '.svg') return 'image/svg+xml'
  return 'image/png'
}

async function assetDataUrl(endpoint: string, cacheName: string): Promise<string | null> {
  if (dataUrlCache.has(endpoint)) return dataUrlCache.get(endpoint) ?? null
  const ext = extname(endpoint.split('?')[0]) || '.png'
  const target = join(dataDir(), 'game-assets', cacheName + ext)
  let buf: Buffer | null = null
  if (existsSync(target)) {
    try {
      buf = readFileSync(target)
    } catch {
      buf = null
    }
  }
  if (!buf) {
    buf = await getBinary(endpoint)
    if (buf) {
      try {
        mkdirSync(dirname(target), { recursive: true })
        writeFileSync(target, buf)
      } catch {
        /* 무시 */
      }
    }
  }
  const url = buf ? `data:${mime(ext)};base64,` + buf.toString('base64') : null
  if (url) dataUrlCache.set(endpoint, url) // 못 받은 아이콘은 다음에 다시 시도
  return url
}

function hash(s: string): string {
  return createHash('sha1').update(s).digest('hex').slice(0, 20)
}

export async function championIcon(id: number | undefined): Promise<string | null> {
  if (typeof id !== 'number' || id < -1 || id > 100000) return null
  return assetDataUrl(`/lol-game-data/assets/v1/champion-icons/${id}.png`, 'champ-' + id)
}

export async function profileIcon(id: number | undefined): Promise<string | null> {
  if (typeof id !== 'number') return null
  return assetDataUrl(`/lol-game-data/assets/v1/profile-icons/${id}.jpg`, 'pi-' + id)
}

export async function assetByPath(path: string | null | undefined): Promise<string | null> {
  if (!path) return null
  let p = path.startsWith('/') ? path : '/' + path
  if (!p.startsWith('/lol-game-data/assets/')) return null
  return assetDataUrl(p, hash(p))
}

// ---- 게임 데이터(아이템·스펠·룬·스타일) id → iconPath 표 ----
interface DataMaps {
  item: Record<number, string>
  spell: Record<number, string>
  perk: Record<number, string>
  style: Record<number, string>
}
let dataMaps: DataMaps | null = null
const DATA_SOURCES: Record<keyof DataMaps, string> = {
  item: '/lol-game-data/assets/v1/items.json',
  spell: '/lol-game-data/assets/v1/summoner-spells.json',
  perk: '/lol-game-data/assets/v1/perks.json',
  style: '/lol-game-data/assets/v1/perkstyles.json'
}

let dataMapsLoading: Promise<DataMaps> | null = null
export async function loadDataMaps(): Promise<DataMaps> {
  if (dataMaps) return dataMaps
  // 여러 곳에서 동시에 불러도 한 번만 읽는다.
  dataMapsLoading ??= readDataMaps().finally(() => (dataMapsLoading = null))
  return dataMapsLoading
}

async function readDataMaps(): Promise<DataMaps> {
  const maps: DataMaps = { item: {}, spell: {}, perk: {}, style: {} }
  for (const kind of Object.keys(DATA_SOURCES) as (keyof DataMaps)[]) {
    const value = await get<unknown>(DATA_SOURCES[kind], 15000)
    const rows = Array.isArray(value)
      ? value
      : value && typeof value === 'object' && 'styles' in value
        ? (value as { styles: unknown[] }).styles
        : []
    for (const row of rows as Record<string, unknown>[]) {
      if (!row || row.id == null) continue
      const path = (row.iconPath || row.augmentSmallIconPath || row.augmentLargeIconPath) as string
      if (path) maps[kind][Number(row.id)] = path
    }
  }
  // 하나라도 못 읽었으면(클라이언트가 바쁠 때 등) 캐시하지 않고 다음에 다시 읽는다.
  if (Object.values(maps).every((m) => Object.keys(m).length)) dataMaps = maps
  return maps
}

// ---- 큐 이름 표 ----
let queueNames: Record<number, string> | null = null
export async function loadQueues(): Promise<Record<number, string>> {
  if (queueNames) return queueNames
  const value = await get<Record<string, unknown>[]>('/lol-game-queues/v1/queues')
  const map: Record<number, string> = {}
  for (const q of value || []) {
    if (q && q.id != null) map[Number(q.id)] = (q.name as string) || (q.shortName as string) || ''
  }
  if (Object.keys(map).length) queueNames = map
  return map
}

// ---- 상태(연결·소환사·단계·랭크) ----
export interface RankEntry {
  tier: string
  division: string
  lp: number
  wins: number
  losses: number
}

export function rankedEntry(stats: unknown, queue: string): RankEntry | null {
  const queueMap = (stats as { queueMap?: Record<string, Record<string, unknown>> })?.queueMap
  const entry = queueMap?.[queue]
  if (!entry) return null
  const tier = String(entry.tier || '').toUpperCase()
  const TIERS = [
    'IRON',
    'BRONZE',
    'SILVER',
    'GOLD',
    'PLATINUM',
    'EMERALD',
    'DIAMOND',
    'MASTER',
    'GRANDMASTER',
    'CHALLENGER'
  ]
  if (!TIERS.includes(tier)) return null
  const div = entry.division
  return {
    tier,
    division: div === 'NA' || div == null ? '' : String(div),
    lp: Number(entry.leaguePoints || 0),
    wins: Number(entry.wins || 0),
    losses: Number(entry.losses || 0)
  }
}

export interface LcuStatus {
  connected: boolean
  phase: string | null
  me: {
    name: string
    tag: string
    level: number | null
    xp: number | null // 다음 레벨까지 진행률 0~100
    region: string
    icon: string | null
    puuid: string
  } | null
  solo: RankEntry | null
  flex: RankEntry | null
}

export async function status(): Promise<LcuStatus> {
  const me = await get<Record<string, unknown>>('/lol-summoner/v1/current-summoner')
  if (!me || !me.puuid) return { connected: false, phase: null, me: null, solo: null, flex: null }
  const puuid = String(me.puuid)
  const [phase, regionLocale, stats] = await Promise.all([
    get<string>('/lol-gameflow/v1/gameflow-phase'),
    get<Record<string, unknown>>('/riotclient/region-locale'),
    get<unknown>('/lol-ranked/v1/ranked-stats/' + puuid)
  ])
  return {
    connected: true,
    phase: phase || 'None',
    me: {
      name: String(me.gameName || me.displayName || ''),
      tag: String(me.tagLine || ''),
      level: (me.summonerLevel as number) ?? null,
      xp:
        typeof me.percentCompleteForNextLevel === 'number'
          ? (me.percentCompleteForNextLevel as number)
          : me.xpUntilNextLevel
            ? ((me.xpSinceLastLevel as number) || 0) / (me.xpUntilNextLevel as number) * 100
            : null,
      region: String(regionLocale?.region || ''),
      icon: await profileIcon(me.profileIconId as number),
      puuid
    },
    solo: rankedEntry(stats, 'RANKED_SOLO_5x5'),
    flex: rankedEntry(stats, 'RANKED_FLEX_SR')
  }
}

// ---- 전적 ----
export interface MatchRow {
  gameId: number
  created: number
  duration: number
  queue: string
  queueId: number
  result: 'win' | 'loss' | 'remake'
  championIcon: string | null
  level: number | null
  spellIcons: (string | null)[]
  itemIcons: (string | null)[]
  keystoneIcon: string | null
  kills: number
  deaths: number
  assists: number
  cs: number
}

export async function parseMatch(game: Record<string, any>, puuid: string, queues: Record<number, string>): Promise<MatchRow | null> {
  const participants = game.participants || []
  const identities = game.participantIdentities || []
  const pid = identities.find((i: any) => (i.player || {}).puuid === puuid)?.participantId
  const me =
    participants.find((p: any) => p.participantId === pid) ||
    (participants.length === 1 ? participants[0] : null)
  if (!me) return null
  const stats = me.stats || {}
  let duration = Number(game.gameDuration || 0)
  if (duration > 100000) duration = Math.floor(duration / 1000)
  const remake = (duration && duration < 300) || Boolean(stats.gameEndedInEarlySurrender)
  const maps = await loadDataMaps()
  const spells = [me.spell1Id, me.spell2Id]
  const items = Array.from({ length: 7 }, (_, i) => stats['item' + i] || 0)
  return {
    gameId: game.gameId,
    created: Math.floor(Number(game.gameCreation || 0) / 1000),
    duration,
    queue: queues[Number(game.queueId)] || game.gameMode || '',
    queueId: Number(game.queueId ?? -1),
    result: remake ? 'remake' : stats.win ? 'win' : 'loss',
    championIcon: await championIcon(me.championId),
    level: stats.champLevel ?? null,
    spellIcons: await Promise.all(spells.map((s: number) => assetByPath(maps.spell[s]))),
    itemIcons: await Promise.all(items.map((i: number) => (i ? assetByPath(maps.item[i]) : null))),
    keystoneIcon: await assetByPath(maps.perk[stats.perk0]),
    kills: stats.kills || 0,
    deaths: stats.deaths || 0,
    assists: stats.assists || 0,
    cs: (stats.totalMinionsKilled || 0) + (stats.neutralMinionsKilled || 0)
  }
}

export interface MatchHistory {
  connected: boolean
  matches: MatchRow[]
  more: boolean
}

export async function matchHistory(begin = 0, count = 15): Promise<MatchHistory> {
  const me = await get<Record<string, unknown>>('/lol-summoner/v1/current-summoner')
  if (!me || !me.puuid) return { connected: false, matches: [], more: false }
  const puuid = String(me.puuid)
  const queues = await loadQueues()
  const data = await get<Record<string, any>>(
    `/lol-match-history/v1/products/lol/${puuid}/matches?begIndex=${begin}&endIndex=${begin + count - 1}`
  )
  const container = data?.games || {}
  const games: Record<string, any>[] = Array.isArray(container) ? container : container.games || []
  const matches: MatchRow[] = []
  for (const game of games) {
    const row = await parseMatch(game, puuid, queues)
    if (row) matches.push(row)
  }
  matches.sort((a, b) => b.created - a.created)
  return { connected: true, matches, more: games.length >= count }
}
