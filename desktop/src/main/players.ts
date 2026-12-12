/**
 * 다른 플레이어 검색, 전적(더 불러오기), 게임 상세, 랭크 정보, 전적 요약.
 * League Akari(MIT, Copyright (c) 2026 Hanxven)의 player-tabs(summoner / ranked-stats / match-history /
 * SummaryPane / RecentlyPlayers)와 http-api 의 LCU 엔드포인트를 핑구리 구조로 옮겼다.
 * Akari 는 SGP(Riot 서버 직접 조회)도 쓰지만 여기서는 LCU 만 쓴다.
 *   - 닉네임#태그 → 소환사: POST /lol-summoner/v1/summoners/aliases
 *   - 전적: /lol-match-history/v1/products/lol/{puuid}/matches?begIndex&endIndex
 *   - 게임 상세(10명): /lol-match-history/v1/games/{gameId}
 *   - 랭크: /lol-ranked/v1/ranked-stats/{puuid}
 */
import type { IpcMain } from 'electron'
import * as lcu from './lcu'
import * as saved from './savedPlayers'
import type {
  ChampionUsage,
  DetailPlayer,
  DetailTeam,
  GameDetail,
  HistoryPage,
  HistoryRow,
  PlayerBrief,
  PlayerProfile,
  PlayerSummary,
  RankedQueue,
  RelatedPlayer
} from '../preload/players-types'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function brief(summoner: Record<string, any> | null): Promise<PlayerBrief | null> {
  if (!summoner?.puuid) return null
  return {
    puuid: String(summoner.puuid),
    name: String(summoner.gameName || summoner.displayName || ''),
    tag: String(summoner.tagLine || ''),
    level: summoner.summonerLevel ?? null,
    icon: await lcu.profileIcon(summoner.profileIconId),
    privacy: summoner.privacy === 'PRIVATE'
  }
}

/** '닉네임#태그' 또는 PUUID 로 찾는다. 태그를 빼면 지역 기본 태그(KR1 등)로 찾아 본다. */
export async function search(query: string): Promise<PlayerBrief | null> {
  const q = (query || '').trim()
  if (!q) return null
  if (UUID.test(q)) return brief(await lcu.get('/lol-summoner/v2/summoners/puuid/' + q))
  let name = q
  let tag = ''
  const at = q.lastIndexOf('#')
  if (at >= 0) {
    name = q.slice(0, at).trim()
    tag = q.slice(at + 1).trim()
  }
  if (!name) return null
  if (!tag) {
    const region = await lcu.get<Record<string, string>>('/riotclient/region-locale')
    tag = (region?.region || 'KR') + '1'
  }
  const found = await lcu.postJson<Record<string, any>[]>('/lol-summoner/v1/summoners/aliases', [
    { gameName: name, tagLine: tag }
  ])
  return brief(found?.[0] || null)
}

export async function summoner(puuid: string): Promise<PlayerBrief | null> {
  return brief(await lcu.get('/lol-summoner/v2/summoners/puuid/' + puuid))
}

function div(v: unknown): string {
  return v == null || v === 'NA' ? '' : String(v)
}

function rankedQueues(stats: any): RankedQueue[] {
  const map: Record<string, any> = stats?.queueMap || {}
  const order = ['RANKED_SOLO_5x5', 'RANKED_FLEX_SR', 'RANKED_TFT', 'RANKED_TFT_DOUBLE_UP', 'RANKED_TFT_TURBO']
  const keys = Object.keys(map).sort((a, b) => {
    const ia = order.indexOf(a)
    const ib = order.indexOf(b)
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b)
  })
  return keys.map((queue) => {
    const e = map[queue] || {}
    return {
      queue,
      tier: String(e.tier || '').toUpperCase(),
      division: div(e.division),
      lp: Number(e.leaguePoints || 0),
      wins: Number(e.wins || 0),
      losses: Number(e.losses || 0),
      provisional: Boolean(e.isProvisional),
      ratedTier: e.ratedTier && e.ratedTier !== 'NONE' ? String(e.ratedTier) : '',
      ratedRating: Number(e.ratedRating || 0),
      prevEndTier: String(e.previousSeasonEndTier || '').toUpperCase(),
      prevEndDivision: div(e.previousSeasonEndDivision),
      prevHighestTier: String(e.previousSeasonHighestTier || '').toUpperCase(),
      prevHighestDivision: div(e.previousSeasonHighestDivision),
      highestTier: String(e.highestTier || '').toUpperCase(),
      highestDivision: div(e.highestDivision)
    }
  })
}

export async function profile(puuid: string): Promise<PlayerProfile | null> {
  const s = await lcu.get<Record<string, any>>('/lol-summoner/v2/summoners/puuid/' + puuid)
  const b = await brief(s)
  if (!s || !b) return null
  const [stats, region] = await Promise.all([
    lcu.get<any>('/lol-ranked/v1/ranked-stats/' + puuid),
    lcu.get<Record<string, string>>('/riotclient/region-locale')
  ])
  return {
    ...b,
    xp:
      typeof s.percentCompleteForNextLevel === 'number'
        ? s.percentCompleteForNextLevel
        : s.xpUntilNextLevel
          ? ((s.xpSinceLastLevel || 0) / s.xpUntilNextLevel) * 100
          : null,
    region: region?.region || '',
    solo: lcu.rankedEntry(stats, 'RANKED_SOLO_5x5'),
    flex: lcu.rankedEntry(stats, 'RANKED_FLEX_SR'),
    ranked: rankedQueues(stats),
    highestPrevTier: String(stats?.highestPreviousSeasonEndTier || '').toUpperCase(),
    highestPrevDivision: div(stats?.highestPreviousSeasonEndDivision),
    highestCurrentTier: String(stats?.highestCurrentSeasonReachedTierSR || '').toUpperCase()
  }
}

// ---- 전적 ----
// LCU 는 플레이어마다 처음 받은 범위(begIndex~endIndex)를 한동안 그대로 돌려주고, 그 뒤 다른 범위를 물어도 무시한다.
// 그래서 처음에 최대 100판을 한 번 받아 두고 화면에는 잘라서 보여 준다(200판까지 되지만 클라이언트 부담이 크다).
const RAW_HISTORY_MAX = 100
const HISTORY_TTL = 2 * 60 * 1000
const historyCache = new Map<string, { at: number; games: Record<string, any>[] }>()
const historyInflight = new Map<string, Promise<Record<string, any>[] | null>>()

// 진행 중인 게임 카드 10장이 한꺼번에 부르더라도 클라이언트에는 두 개씩만 보낸다.
let running = 0
const waiting: (() => void)[] = []
async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((r) => waiting.push(r))
  running++
  try {
    return await fn()
  } finally {
    running--
    waiting.shift()?.()
  }
}

/** 플레이어의 최근 게임(가공 전, 최신순). 진행 중인 게임 카드(ongoing.ts)가 먼저 20판을 물었으면 LCU 가 20판만 준다. */
export async function rawHistory(puuid: string, force = false): Promise<Record<string, any>[] | null> {
  const hit = historyCache.get(puuid)
  if (!force && hit && Date.now() - hit.at < HISTORY_TTL) return hit.games
  const pending = historyInflight.get(puuid)
  if (pending) return pending
  const job = limited(() =>
    lcu.get<Record<string, any>>(
      `/lol-match-history/v1/products/lol/${puuid}/matches?begIndex=0&endIndex=${RAW_HISTORY_MAX - 1}`,
      30000
    )
  )
    .then((data) => {
      if (!data) return null
      const container = data.games || {}
      const games: Record<string, any>[] = Array.isArray(container) ? container : container.games || []
      games.sort((a, b) => Number(b.gameCreation || 0) - Number(a.gameCreation || 0))
      historyCache.set(puuid, { at: Date.now(), games })
      if (historyCache.size > 60) historyCache.delete(historyCache.keys().next().value as string)
      return games
    })
    .finally(() => historyInflight.delete(puuid))
  historyInflight.set(puuid, job)
  return job
}

export async function history(puuid: string, begin = 0, count = 20, force = false): Promise<HistoryPage> {
  const me = await lcu.get<Record<string, unknown>>('/lol-summoner/v1/current-summoner')
  if (!me?.puuid) return { connected: false, matches: [], more: false }
  const queues = await lcu.loadQueues()
  const all = (await rawHistory(puuid, force && begin === 0)) || []
  const games = all.slice(begin, begin + count)
  const matches: HistoryRow[] = []
  for (const g of games) {
    const row = await lcu.parseMatch(g, puuid, queues)
    if (!row) continue
    const pid = (g.participantIdentities || []).find((i: any) => i.player?.puuid === puuid)?.participantId
    const part =
      (g.participants || []).find((p: any) => p.participantId === pid) ||
      (g.participants?.length === 1 ? g.participants[0] : null)
    matches.push({ ...row, queueId: Number(g.queueId ?? -1), championId: Number(part?.championId || 0) })
  }
  return { connected: true, matches, more: begin + count < all.length }
}

// ---- 게임 상세 (끝난 게임은 바뀌지 않으므로 메모리에 담아 둔다) ----
const rawGames = new Map<number, Record<string, any>>()
const RAW_LIMIT = 400

async function rawGame(gameId: number): Promise<Record<string, any> | null> {
  const hit = rawGames.get(gameId)
  if (hit) return hit
  const g = await lcu.get<Record<string, any>>('/lol-match-history/v1/games/' + gameId, 15000)
  if (!g || !Array.isArray(g.participants)) return null
  rawGames.set(gameId, g)
  if (rawGames.size > RAW_LIMIT) rawGames.delete(rawGames.keys().next().value as number)
  return g
}

let augmentPaths: Record<number, string> | null = null
async function augments(): Promise<Record<number, string>> {
  if (augmentPaths) return augmentPaths
  const rows = await lcu.get<Record<string, any>[]>('/lol-game-data/assets/v1/cherry-augments.json')
  const map: Record<number, string> = {}
  for (const r of rows || []) if (r?.id != null) map[Number(r.id)] = r.augmentSmallIconPath || ''
  augmentPaths = map
  return map
}

function durationSec(g: Record<string, any>): number {
  let d = Number(g.gameDuration || 0)
  if (d > 100000) d = Math.floor(d / 1000)
  return d
}

function identityMap(g: Record<string, any>): Map<number, Record<string, any>> {
  const m = new Map<number, Record<string, any>>()
  for (const i of g.participantIdentities || []) m.set(i.participantId, i.player || {})
  return m
}

/** 아레나처럼 하위 팀이 있으면 그 번호로, 아니면 100/200 으로 묶는다. */
function teamKey(p: Record<string, any>): number {
  const sub = Number(p.stats?.playerSubteamId || 0)
  return sub > 0 ? sub : Number(p.teamId || 0)
}

export async function gameDetail(gameId: number): Promise<GameDetail | null> {
  const g = await rawGame(gameId)
  if (!g) return null
  const [maps, queues, aug] = await Promise.all([lcu.loadDataMaps(), lcu.loadQueues(), augments()])
  const ids = identityMap(g)
  const duration = durationSec(g)
  const players: (DetailPlayer & { key: number; win: boolean; placement: number })[] = []
  for (const p of g.participants) {
    const s = p.stats || {}
    const who = ids.get(p.participantId) || {}
    const items = Array.from({ length: 7 }, (_, i) => Number(s['item' + i] || 0))
    const augIds = [1, 2, 3, 4, 5, 6].map((i) => Number(s['playerAugment' + i] || 0)).filter(Boolean)
    players.push({
      key: teamKey(p),
      win: Boolean(s.win),
      placement: Number(s.subteamPlacement || 0),
      puuid: String(who.puuid || ''),
      name: String(who.gameName || who.summonerName || ''),
      tag: String(who.tagLine || ''),
      championId: Number(p.championId || 0),
      championIcon: await lcu.championIcon(p.championId),
      level: Number(s.champLevel || 0),
      spellIcons: await Promise.all([p.spell1Id, p.spell2Id].map((x: number) => lcu.assetByPath(maps.spell[x]))),
      itemIcons: await Promise.all(items.map((i) => (i ? lcu.assetByPath(maps.item[i]) : null))),
      keystoneIcon: await lcu.assetByPath(maps.perk[s.perk0]),
      subStyleIcon: await lcu.assetByPath(maps.style[s.perkSubStyle]),
      augmentIcons: await Promise.all(augIds.map((a) => lcu.assetByPath(aug[a]))),
      kills: Number(s.kills || 0),
      deaths: Number(s.deaths || 0),
      assists: Number(s.assists || 0),
      cs: Number(s.totalMinionsKilled || 0) + Number(s.neutralMinionsKilled || 0),
      gold: Number(s.goldEarned || 0),
      damage: Number(s.totalDamageDealtToChampions || 0),
      taken: Number(s.totalDamageTaken || 0),
      heal: Number(s.totalHeal || 0),
      vision: Number(s.visionScore || 0),
      wardsPlaced: Number(s.wardsPlaced || 0),
      multiKill: Number(s.largestMultiKill || 0)
    })
  }
  const keys = [...new Set(players.map((p) => p.key))]
  const teamInfo = new Map<number, Record<string, any>>()
  for (const t of g.teams || []) teamInfo.set(Number(t.teamId), t)
  const teams: DetailTeam[] = []
  for (const key of keys) {
    const members = players.filter((p) => p.key === key)
    const info = teamInfo.get(key)
    const bans = info?.bans || []
    teams.push({
      id: key,
      win: members.length ? members[0].win : null,
      placement: members[0]?.placement || null,
      kills: members.reduce((a, p) => a + p.kills, 0),
      gold: members.reduce((a, p) => a + p.gold, 0),
      damage: members.reduce((a, p) => a + p.damage, 0),
      towers: Number(info?.towerKills || 0),
      dragons: Number(info?.dragonKills || 0),
      barons: Number(info?.baronKills || 0),
      bans: await Promise.all(bans.map((b: any) => lcu.championIcon(b.championId))),
      players: members.map(({ key: _k, win: _w, placement: _p, ...rest }) => rest)
    })
  }
  // 아레나는 등수 순, 그 밖에는 100 → 200
  teams.sort((a, b) => (a.placement && b.placement ? a.placement - b.placement : a.id - b.id))
  const first = g.participants[0]?.stats || {}
  return {
    gameId,
    created: Math.floor(Number(g.gameCreation || 0) / 1000),
    duration,
    queue: queues[Number(g.queueId)] || g.gameMode || '',
    queueId: Number(g.queueId ?? -1),
    mode: String(g.gameMode || ''),
    remake: (duration > 0 && duration < 300) || Boolean(first.gameEndedInEarlySurrender),
    teams
  }
}

// ---- 전적 요약 (Akari SummaryPane / RecentlyPlayers) ----
async function inBatches<T, R>(list: T[], size: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []
  for (let i = 0; i < list.length; i += size) out.push(...(await Promise.all(list.slice(i, i + size).map(fn))))
  return out
}

export async function summary(puuid: string, gameIds: number[]): Promise<PlayerSummary> {
  const games = (await inBatches(gameIds.slice(0, 40), 3, rawGame)).filter(Boolean) as Record<string, any>[]
  games.sort((a, b) => Number(b.gameCreation || 0) - Number(a.gameCreation || 0))
  let wins = 0
  let losses = 0
  let kills = 0
  let deaths = 0
  let assists = 0
  let kp = 0
  let dmg = 0
  let taken = 0
  let gold = 0
  let cspm = 0
  let counted = 0
  const champs = new Map<number, ChampionUsage>()
  const related = new Map<string, RelatedPlayer & { ally: number; opp: number; allyWins: number; oppWins: number; iconId?: number }>()
  const results: boolean[] = []
  for (const g of games) {
    const ids = identityMap(g)
    const parts: Record<string, any>[] = g.participants || []
    const me = parts.find((p) => ids.get(p.participantId)?.puuid === puuid)
    if (!me) continue
    const s = me.stats || {}
    const duration = durationSec(g)
    if ((duration > 0 && duration < 300) || s.gameEndedInEarlySurrender) continue
    counted++
    const win = Boolean(s.win)
    results.push(win)
    win ? wins++ : losses++
    kills += s.kills || 0
    deaths += s.deaths || 0
    assists += s.assists || 0
    const myKey = teamKey(me)
    const team = parts.filter((p) => teamKey(p) === myKey)
    const sum = (f: (x: Record<string, any>) => number): number => team.reduce((a, p) => a + f(p.stats || {}), 0)
    const teamKills = sum((x) => x.kills || 0)
    kp += teamKills ? ((s.kills || 0) + (s.assists || 0)) / teamKills : 0
    const td = sum((x) => x.totalDamageDealtToChampions || 0)
    dmg += td ? (s.totalDamageDealtToChampions || 0) / td : 0
    const tt = sum((x) => x.totalDamageTaken || 0)
    taken += tt ? (s.totalDamageTaken || 0) / tt : 0
    const tg = sum((x) => x.goldEarned || 0)
    gold += tg ? (s.goldEarned || 0) / tg : 0
    cspm += duration ? (((s.totalMinionsKilled || 0) + (s.neutralMinionsKilled || 0)) / duration) * 60 : 0
    const cid = Number(me.championId || 0)
    const c = champs.get(cid) || { championId: cid, icon: null, games: 0, wins: 0, kills: 0, deaths: 0, assists: 0 }
    c.games++
    if (win) c.wins++
    c.kills += s.kills || 0
    c.deaths += s.deaths || 0
    c.assists += s.assists || 0
    champs.set(cid, c)
    for (const p of parts) {
      const who = ids.get(p.participantId)
      if (!who?.puuid || who.puuid === puuid) continue
      const r = related.get(who.puuid) || {
        puuid: who.puuid,
        name: String(who.gameName || who.summonerName || ''),
        tag: String(who.tagLine || ''),
        icon: null,
        games: 0,
        wins: 0,
        losses: 0,
        ally: 0,
        opp: 0,
        allyWins: 0,
        oppWins: 0,
        iconId: who.profileIcon
      }
      if (teamKey(p) === myKey) {
        r.ally++
        if (win) r.allyWins++
      } else {
        r.opp++
        if (win) r.oppWins++
      }
      related.set(who.puuid, r)
    }
  }
  let streak: PlayerSummary['streak'] = null
  if (results.length) {
    let n = 0
    while (n < results.length && results[n] === results[0]) n++
    if (n >= 2) streak = { win: results[0], count: n }
  }
  const champions = [...champs.values()].sort((a, b) => b.games - a.games).slice(0, 8)
  for (const c of champions) c.icon = await lcu.championIcon(c.championId)
  const pick = async (side: 'ally' | 'opp'): Promise<RelatedPlayer[]> => {
    const list = [...related.values()]
      .filter((r) => r[side] >= 2)
      .sort((a, b) => b[side] - a[side])
      .slice(0, 8)
    return Promise.all(
      list.map(async (r) => {
        const w = side === 'ally' ? r.allyWins : r.oppWins
        return {
          puuid: r.puuid,
          name: r.name,
          tag: r.tag,
          icon: await lcu.profileIcon(r.iconId),
          games: r[side],
          wins: w,
          losses: r[side] - w
        }
      })
    )
  }
  const n = Math.max(1, counted)
  return {
    games: counted,
    wins,
    losses,
    winRate: counted ? wins / counted : null,
    kills,
    deaths,
    assists,
    avgKda: (kills + assists) / Math.max(1, deaths),
    avgKp: kp / n,
    avgDamageShare: dmg / n,
    avgTakenShare: taken / n,
    avgGoldShare: gold / n,
    avgCsPerMin: cspm / n,
    streak,
    champions,
    teammates: await pick('ally'),
    opponents: await pick('opp')
  }
}

export function registerPlayerIpc(ipcMain: IpcMain): void {
  ipcMain.handle('players:search', (_e, q: string) => search(q))
  ipcMain.handle('players:summoner', (_e, puuid: string) => summoner(puuid))
  ipcMain.handle('players:profile', (_e, puuid: string) => profile(puuid))
  ipcMain.handle('players:history', (_e, puuid: string, begin: number, count: number, force?: boolean) =>
    history(puuid, begin, count, Boolean(force))
  )
  ipcMain.handle('players:game', (_e, gameId: number) => gameDetail(gameId))
  ipcMain.handle('players:summary', (_e, puuid: string, ids: number[]) => summary(puuid, ids))
  ipcMain.handle('players:saved', (_e, puuid: string) => saved.get(puuid))
  ipcMain.handle('players:saved-many', (_e, puuids: string[]) => saved.getMany(puuids))
  ipcMain.handle('players:saved-list', () => saved.list())
  ipcMain.handle('players:save-note', (_e, puuid: string, v: { note: string; tags: string[]; name?: string; tag?: string }) =>
    saved.saveNote(puuid, v)
  )
  ipcMain.handle('players:delete-encounter', (_e, puuid: string, gameId: number) => saved.deleteEncounter(puuid, gameId))
  saved.startRecorder()
}
