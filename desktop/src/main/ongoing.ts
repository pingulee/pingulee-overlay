/**
 * 진행 중인 게임: 로비·챔피언 선택·게임 중에 같이 하는 플레이어들의 소환사 정보, 랭크, 최근 전적을 모은다.
 * 팀을 고르는 규칙과 쓰는 LCU 엔드포인트는 League Akari(MIT, Hanxven)의 ongoing-game 을 따랐다.
 *   - 챔피언 선택: /lol-champ-select/v1/session 의 myTeam / theirTeam
 *   - 게임 중(GameStart~EndOfGame, Reconnect): /lol-gameflow/v1/session 의 gameData.teamOne / teamTwo
 *   - 로비: /lol-lobby/v2/lobby 의 members
 */
import * as lcu from './lcu'
import * as sgp from './sgp'

const EMPTY_PUUID = '00000000-0000-0000-0000-000000000000'
const IN_GAME = ['GameStart', 'InProgress', 'WaitingForStats', 'PreEndOfGame', 'EndOfGame', 'Reconnect']
const CACHE_MS = 3 * 60 * 1000
const HISTORY_COUNT = 20
// Riot 서버에서 못 읽을 때만 쓴다: 롤 클라이언트는 모드를 골라 주지 않아 넉넉히 읽는다(한 번에 최대 100판)
const FETCH_COUNT = 100
// 롤 클라이언트를 거친 전적 조회는 느리다(10명을 한꺼번에 물으면 20초 넘게 걸리기도 한다)
const LCU_HISTORY_TIMEOUT = 30000

/** 지금 하고 있는(로비·픽창·게임) 큐. 전적은 이 큐만 보여 준다. -1 이면 모름(전부 보여 줌). */
let currentQueueId = -1

export type Stage = 'unavailable' | 'lobby' | 'champ-select' | 'in-game'

export interface TeamMember {
  puuid: string
  championId: number | null
  position: string | null
  // 랭크 챔피언 선택에서 Riot 이 이름을 숨긴 플레이어. puuid 는 'hidden-칸번호' 자리표시.
  // 숨긴 값을 풀지는 않는다(Riot 의 익명화 보호). 게임이 시작되면 이름이 공개돼 다시 조회된다.
  hidden?: boolean
}

// 'jungle' → 'JUNGLE' (챔피언 선택은 소문자, 로비·게임은 대문자로 준다)
const pos = (p: unknown): string | null => (typeof p === 'string' && p && p !== 'NONE' ? p.toUpperCase() : null)

export interface OngoingTeams {
  stage: Stage
  queue: string | null
  mapName: string | null
  myPuuid: string | null
  teams: Record<string, TeamMember[]> // TEAM-100 / TEAM-200 / LOBBY / TEAM-ALL
}

export interface PlayerInfo {
  puuid: string
  name: string
  tag: string
  level: number | null
  icon: string | null
  privacy: boolean // 전적 비공개
  solo: lcu.RankEntry | null
  flex: lcu.RankEntry | null
  matches: lcu.MatchRow[]
  winRate: number | null // 다시 하기 제외, %
  wins: number
  losses: number
  kda: number | null
}

const valid = (p: unknown): p is string => typeof p === 'string' && !!p && p !== EMPTY_PUUID

export async function teams(): Promise<OngoingTeams> {
  const empty: OngoingTeams = { stage: 'unavailable', queue: null, mapName: null, myPuuid: null, teams: {} }
  const me = await lcu.get<Record<string, unknown>>('/lol-summoner/v1/current-summoner')
  if (!me?.puuid) return empty
  const myPuuid = String(me.puuid)
  const session = await lcu.get<Record<string, any>>('/lol-gameflow/v1/session')
  const phase: string = session?.phase || 'None'
  const queues = await lcu.loadQueues()
  const queueId = Number(session?.gameData?.queue?.id ?? -1)
  if (phase !== 'None' && queueId >= 0) currentQueueId = queueId
  const queue = queues[queueId] || null
  const queueType: string = session?.gameData?.queue?.type || ''
  const mapName: string | null = session?.map?.name || null

  // 챔피언 선택
  if (phase === 'ChampSelect') {
    const cs = await lcu.get<Record<string, any>>('/lol-champ-select/v1/session')
    if (!cs) return { ...empty, myPuuid }
    const out: Record<string, TeamMember[]> = {}
    const add = (key: string, m: any) => {
      const hidden = !valid(m.puuid)
      ;(out[key] ??= []).push({
        puuid: hidden ? `hidden-${m.cellId}` : m.puuid,
        championId: m.championId || m.championPickIntent || null,
        position: pos(m.assignedPosition),
        ...(hidden ? { hidden: true } : {})
      })
    }
    const all = [...(cs.myTeam || []), ...(cs.theirTeam || [])]
    for (const m of all) add(queueType === 'CHERRY' ? 'TEAM-ALL' : `TEAM-${m.team === 2 ? 200 : 100}`, m)
    return { stage: 'champ-select', queue, mapName, myPuuid, teams: out }
  }

  // 게임 중
  if (IN_GAME.includes(phase) && session?.gameData) {
    const gd = session.gameData
    const champ: Record<string, number> = {}
    for (const c of gd.playerChampionSelections || []) if (valid(c.puuid)) champ[c.puuid] = c.championId
    const toMember = (m: any): TeamMember => ({
      puuid: m.puuid,
      championId: m.championId || champ[m.puuid] || null,
      position: pos(m.selectedPosition)
    })
    const one = (gd.teamOne || []).filter((m: any) => valid(m.puuid)).map(toMember)
    const two = (gd.teamTwo || []).filter((m: any) => valid(m.puuid)).map(toMember)
    const out: Record<string, TeamMember[]> =
      queueType === 'CHERRY' ? { 'TEAM-ALL': [...one, ...two] } : { 'TEAM-100': one, 'TEAM-200': two }
    return { stage: 'in-game', queue, mapName, myPuuid, teams: out }
  }

  // 로비
  const lobby = await lcu.get<Record<string, any>>('/lol-lobby/v2/lobby')
  if (lobby?.members?.length) {
    const lobbyQueueId = Number(lobby.gameConfig?.queueId ?? -1)
    if (lobbyQueueId >= 0) currentQueueId = lobbyQueueId
    const lobbyQueue = queues[lobbyQueueId] || null
    const members = lobby.members
      .filter((m: any) => valid(m.puuid))
      .map((m: any) => ({ puuid: m.puuid, championId: null, position: pos(m.firstPositionPreference) }))
    return { stage: 'lobby', queue: lobbyQueue, mapName: null, myPuuid, teams: { LOBBY: members } }
  }
  return { ...empty, myPuuid }
}

const cache = new Map<string, { at: number; data: PlayerInfo }>()
const inflight = new Map<string, Promise<PlayerInfo | null>>()

let sgpRetryAt = 0

/**
 * 최근 전적 원본(LCU 모양). League Akari 처럼 Riot 서버(SGP)에서 지금 모드만 바로 읽는다(10명이 1초 안팎).
 * 그 서버를 못 쓰면(지원하지 않는 지역·로그인 문제) 롤 클라이언트를 거쳐 읽는다. null 이면 읽지 못한 것.
 */
async function recentGames(puuid: string, queueId: number): Promise<Record<string, any>[] | null> {
  if (Date.now() >= sgpRetryAt) {
    try {
      return await sgp.history(puuid, 0, HISTORY_COUNT, undefined, queueId >= 0 ? queueId : undefined)
    } catch {
      // 한 번 안 되면 잠깐은 다시 묻지 않는다(10명이 저마다 기다렸다가 넘어오면 더 느리다)
      sgpRetryAt = Date.now() + 60000
    }
  }
  const history = await lcu.get<Record<string, any>>(
    `/lol-match-history/v1/products/lol/${puuid}/matches?begIndex=0&endIndex=${FETCH_COUNT - 1}`,
    LCU_HISTORY_TIMEOUT
  )
  if (!history) return null
  const container = history.games || {}
  return Array.isArray(container) ? container : container.games || []
}

async function loadPlayer(puuid: string, queueId: number): Promise<PlayerInfo | null> {
  // 소환사·랭크·전적을 한꺼번에 묻는다(차례로 물으면 그만큼 늦는다)
  const [summoner, stats, games, queues] = await Promise.all([
    lcu.get<Record<string, any>>('/lol-summoner/v2/summoners/puuid/' + puuid),
    lcu.get<unknown>('/lol-ranked/v1/ranked-stats/' + puuid),
    recentGames(puuid, queueId),
    lcu.loadQueues()
  ])
  if (!summoner) return null
  const matches: lcu.MatchRow[] = []
  for (const g of games || []) {
    const row = await lcu.parseMatch(g, puuid, queues)
    if (row) matches.push(row)
  }
  matches.sort((a, b) => b.created - a.created)
  // 지금 하는 모드(큐)의 전적만 남긴다(승률·KDA 도 이 판들로 계산). 모드를 모르면(-1) 전부 보여 준다.
  const sameMode = queueId >= 0 ? matches.filter((m) => m.queueId === queueId) : matches
  matches.splice(0, matches.length, ...sameMode.slice(0, HISTORY_COUNT))
  const counted = matches.filter((m) => m.result !== 'remake')
  const wins = counted.filter((m) => m.result === 'win').length
  const losses = counted.length - wins
  const k = counted.reduce((s, m) => s + m.kills, 0)
  const d = counted.reduce((s, m) => s + m.deaths, 0)
  const a = counted.reduce((s, m) => s + m.assists, 0)
  return {
    puuid,
    name: String(summoner.gameName || summoner.displayName || ''),
    tag: String(summoner.tagLine || ''),
    level: summoner.summonerLevel ?? null,
    icon: await lcu.profileIcon(summoner.profileIconId),
    privacy: summoner.privacy === 'PRIVATE' && !games?.length,
    solo: lcu.rankedEntry(stats, 'RANKED_SOLO_5x5'),
    flex: lcu.rankedEntry(stats, 'RANKED_FLEX_SR'),
    matches,
    winRate: counted.length ? Math.round((wins / counted.length) * 100) : null,
    wins,
    losses,
    kda: counted.length ? (k + a) / Math.max(1, d) : null
  }
}

/** 플레이어 정보. 3분 동안은 캐시를 쓰고, 같은 사람을 동시에 여러 번 부르면 한 번만 읽는다. */
export async function player(puuid: string, force = false): Promise<PlayerInfo | null> {
  const key = `${puuid}|${currentQueueId}`
  const hit = cache.get(key)
  if (!force && hit && Date.now() - hit.at < CACHE_MS) return hit.data
  if (inflight.has(key)) return inflight.get(key)!
  const job = loadPlayer(puuid, currentQueueId)
    .then((data) => {
      if (data) cache.set(key, { at: Date.now(), data })
      return data
    })
    .catch(() => null)
    .finally(() => inflight.delete(key))
  inflight.set(key, job)
  return job
}

export async function championIcon(id: number): Promise<string | null> {
  return lcu.championIcon(id)
}
