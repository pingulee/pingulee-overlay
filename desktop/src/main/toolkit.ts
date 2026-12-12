/**
 * 도구 탭(로비 / 진행 중 / 기타 / 관전 / 보상 / 전리품 / 친구)과 설정 > 클라이언트의 UX 항목.
 *
 * League Akari 의 toolkit 화면과 league-client 셰어드 API 에서 로직과 LCU 엔드포인트를 옮겨 왔다.
 * League Akari - MIT License, Copyright (c) 2026 Hanxven  https://github.com/Hanxven/LeagueAkari
 * (프레스티지 테두리·토큰 지우기는 Akari 가 Seraphine(https://github.com/Zzaphkiel/Seraphine)에서 가져온 방법이다.)
 *
 * 렌더러는 'toolkit:call' 한 채널로 액션 이름과 인자를 보내고 { ok, data } 또는 { ok: false, error } 를 받는다.
 */
import { ipcMain } from 'electron'
import * as lcu from './lcu'
import { analyze } from './ongoingAnalysis'
import * as sgp from './sgp'
import { gameDetail } from './players'
import * as lateDodge from './automation/lateDodge'

type Json = Record<string, any>

class ToolError extends Error {}

function reason(res: lcu.LcuResponse<unknown>): string {
  if (res.status === 0) return 'not-connected'
  const d = res.data as Json | null
  return (d && (d.message || d.errorCode)) || `HTTP ${res.status}`
}

async function call<T = any>(method: string, endpoint: string, body?: unknown): Promise<T> {
  const res = await lcu.request<T>(method, endpoint, body)
  if (!res.ok) throw new ToolError(reason(res))
  return res.data as T
}

const enc = encodeURIComponent

// ---------------------------------------------------------------- 로비
async function queues(): Promise<{ id: number; name: string; available: boolean }[]> {
  const list = (await call<Json[]>('GET', '/lol-game-queues/v1/queues')) || []
  // 둘 다 POST 지만 읽기 전용이다 (지금 들어갈 수 있는 큐 목록).
  const [party, self] = await Promise.all([
    lcu.request<Json[]>('POST', '/lol-lobby/v2/eligibility/party'),
    lcu.request<Json[]>('POST', '/lol-lobby/v2/eligibility/self')
  ])
  const ok = (r: lcu.LcuResponse<Json[]>): Set<number> =>
    new Set((r.ok && Array.isArray(r.data) ? r.data : []).map((q) => Number(q.queueId)))
  const p = ok(party)
  const s = ok(self)
  return list
    .filter((q) => q && q.id != null)
    .map((q) => ({
      id: Number(q.id),
      name: String(q.name || q.shortName || q.description || q.gameMode || ''),
      available: p.has(Number(q.id)) && s.has(Number(q.id))
    }))
    .sort((a, b) => Number(b.available) - Number(a.available) || a.id - b.id)
}

async function createLobby(queueId: number): Promise<void> {
  await call('POST', '/lol-lobby/v2/lobby', { queueId: Number(queueId) })
}

async function leaveLobby(): Promise<void> {
  await call('DELETE', '/lol-lobby/v2/lobby')
}

// 사용자 설정 게임 맵·난이도 (Akari 의 Strawberry 도구)
async function accountLoadoutId(): Promise<string> {
  const loadouts = await call<Json[]>('GET', '/lol-loadouts/v4/loadouts/scope/account')
  if (!Array.isArray(loadouts) || !loadouts.length) throw new ToolError('no-loadout')
  return String(loadouts[0].id)
}

async function strawberryMaps(): Promise<{ label: string; value: string }[]> {
  const hub = await call<Json[]>('GET', '/lol-game-data/assets/v1/strawberry-hub.json')
  const list = (Array.isArray(hub) && hub[0]?.MapDisplayInfoList) || []
  return list.map((m: Json) => ({
    label: String(m.value?.Name || m.id),
    value: `${m.value?.Map?.ContentId},${m.value?.Map?.ItemId}`
  }))
}

async function strawberryChampion(championId: number, map: string | null, difficulty: number | null): Promise<void> {
  const mapId = map ? Number(map.split(',')[1]) || 1 : 1
  await call('PUT', '/lol-lobby/v1/lobby/members/localMember/player-slots', [
    { championId, positionPreference: 'UNSELECTED', spell1: mapId, spell2: difficulty || 1 }
  ])
}

async function strawberryMap(map: string): Promise<void> {
  const [contentId, itemId] = map.split(',')
  await call('PUT', '/lol-lobby/v2/lobby/strawberryMapId', { contentId, itemId: Number(itemId) })
}

async function strawberryDifficulty(difficulty: number): Promise<void> {
  const id = await accountLoadoutId()
  await call('PATCH', `/lol-loadouts/v4/loadouts/${enc(id)}`, {
    loadout: { STRAWBERRY_DIFFICULTY: { inventoryType: 'STRAWBERRY_LOADOUT_ITEM', itemId: difficulty } }
  })
}

// ---------------------------------------------------------------- 진행 중
async function progress(): Promise<{
  phase: string | null
  bench: { enabled: boolean; champions: number[]; current: number | null }
}> {
  const phase = await lcu.get<string>('/lol-gameflow/v1/gameflow-phase')
  const bench = { enabled: false, champions: [] as number[], current: null as number | null }
  if (phase === 'ChampSelect') {
    const s = await lcu.get<Json>('/lol-champ-select/v1/session')
    if (s && s.benchEnabled) {
      bench.enabled = true
      bench.champions = (s.benchChampions || []).map((c: Json) => Number(c.championId)).filter((n: number) => n > 0)
      const me = (s.myTeam || []).find((m: Json) => m.cellId === s.localPlayerCellId)
      bench.current = me?.championId || null
    }
  }
  return { phase: phase || null, bench }
}

async function dodge(): Promise<void> {
  // 클라이언트는 끄지 않고 챔피언 선택만 나간다. 닷지 패널티는 그대로 받는다.
  await call(
    'POST',
    '/lol-login/v1/session/invoke?destination=lcdsServiceProxy&method=call&args=' +
      enc('["", "teambuilder-draft", "quitV2", ""]'),
    { data: ['', 'teambuilder-draft', 'quitV2', ''] }
  )
}

async function playAgain(): Promise<void> {
  await call('POST', '/lol-lobby/v2/play-again')
}

async function benchSwap(championId: number): Promise<void> {
  await call('POST', `/lol-champ-select/v1/session/bench/swap/${Number(championId)}`)
}

// ---------------------------------------------------------------- 챔피언 목록

async function champions(): Promise<{ id: number; name: string }[]> {
  const list = (await call<Json[]>('GET', '/lol-game-data/assets/v1/champion-summary.json')) || []
  return list
    .filter((c) => c && c.id > 0)
    .map((c) => ({ id: Number(c.id), name: String(c.name || c.alias || c.id) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

// ---------------------------------------------------------------- 보상
export interface ClaimItem {
  id: string
  title: string
  items: string[]
}

function pick<T>(list: T[], count: number): T[] {
  const copy = list.slice()
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy.slice(0, Math.max(1, Math.min(count, copy.length)))
}

async function missions(): Promise<ClaimItem[]> {
  const list = (await call<Json[]>('GET', '/lol-missions/v1/missions')) || []
  return list
    .filter((m) => m.status === 'SELECT_REWARDS')
    .map((m) => ({
      id: String(m.id),
      title: String(m.title || m.internalName || m.id),
      items: (m.rewards || []).map((r: Json) => String(r.description || r.rewardGroup))
    }))
}

async function claimMissions(ids: string[]): Promise<string[]> {
  const list = (await call<Json[]>('GET', '/lol-missions/v1/missions')) || []
  const done: string[] = []
  for (const id of ids) {
    const m = list.find((x) => String(x.id) === id && x.status === 'SELECT_REWARDS')
    if (!m || !(m.rewards || []).length) continue
    // Akari 처럼 고를 수 있는 만큼 아무거나 고른다.
    const chosen = pick<Json>(m.rewards, m.rewardStrategy?.selectMaxGroupCount || 1)
    await call('PUT', `/lol-missions/v1/player/${enc(id)}`, { rewardGroups: chosen.map((c) => c.rewardGroup) })
    done.push(...chosen.map((c) => String(c.description || c.rewardGroup)))
  }
  return done
}

async function grants(): Promise<ClaimItem[]> {
  const list = (await call<Json[]>('GET', '/lol-rewards/v1/grants?status=PENDING_SELECTION')) || []
  return list
    .filter((g) => g.info?.status === 'PENDING_SELECTION')
    .map((g) => ({
      id: String(g.info.id),
      title: String(g.rewardGroup?.localizations?.title || g.rewardGroup?.id || g.info.id),
      items: (g.rewardGroup?.rewards || []).map((r: Json) => String(r.localizations?.title || r.itemId))
    }))
}

async function claimGrants(ids: string[]): Promise<string[]> {
  const list = (await call<Json[]>('GET', '/lol-rewards/v1/grants?status=PENDING_SELECTION')) || []
  const done: string[] = []
  for (const id of ids) {
    const g = list.find((x) => String(x.info?.id) === id)
    const rewards: Json[] = g?.rewardGroup?.rewards || []
    if (!g || !rewards.length) continue
    const chosen = pick(rewards, g.rewardGroup.selectionStrategyConfig?.maxSelectionsAllowed || 1)
    await call('POST', `/lol-rewards/v1/grants/${enc(id)}/select`, {
      grantId: id,
      rewardGroupId: g.rewardGroup.id,
      selections: chosen.map((c) => c.id)
    })
    done.push(...chosen.map((c) => String(c.localizations?.title || c.itemId)))
  }
  return done
}

async function events(): Promise<ClaimItem[]> {
  const list = (await call<Json[]>('GET', '/lol-event-hub/v1/events')) || []
  const open = list.filter((e) => e.eventInfo?.unclaimedRewardCount)
  return Promise.all(
    open.map(async (e) => {
      const [a, b] = await Promise.all([
        lcu.get<Json[]>(`/lol-event-hub/v1/events/${enc(e.eventId)}/reward-track/items`),
        lcu.get<Json[]>(`/lol-event-hub/v1/events/${enc(e.eventId)}/reward-track/bonus-items`)
      ])
      const items = [...(a || []), ...(b || [])]
        .flatMap((it) => it.rewardOptions || [])
        .filter((r: Json) => r.state === 'Unselected')
        .map((r: Json) => String(r.rewardName || r.rewardGroupId))
      return {
        id: String(e.eventId),
        title: String(e.eventInfo?.eventName || e.eventId),
        items: items.length ? items : [`x${e.eventInfo.unclaimedRewardCount}`]
      }
    })
  )
}

async function claimEvents(ids: string[]): Promise<string[]> {
  for (const id of ids) await call('POST', `/lol-event-hub/v1/events/${enc(id)}/reward-track/claim-all`)
  return ids
}

// ---------------------------------------------------------------- 전리품
const LOOT_KINDS: Record<string, string[]> = {
  champion: ['CHAMPION_RENTAL', 'CHAMPION'],
  skin: ['SKIN_RENTAL', 'SKIN'],
  ward: ['WARDSKIN_RENTAL', 'WARDSKIN'],
  emote: ['EMOTE'],
  icon: ['SUMMONERICON']
}

function disenchantable(l: Json): boolean {
  if (!l.disenchantRecipeName || !(l.count > 0)) return false
  const tags = String(l.tags || '').split(',')
  return !tags.includes('nodisenchant') && !tags.includes('prestige')
}

async function lootMap(): Promise<Json[]> {
  const map = (await call<Json>('GET', '/lol-loot/v1/player-loot-map')) || {}
  return Object.values(map)
}

interface LootSummary {
  kind: string
  count: number // 조각 개수 합
  kinds: number // 종류 수
  unowned: number // 그중 아직 갖고 있지 않은 것(종류 수)
  unownedCount: number // 아직 갖고 있지 않은 것의 조각 수
  value: number // 분해하면 받는 정수
  currency: string
}

async function loot(): Promise<{ summary: LootSummary[]; currencies: Record<string, number>; chests: number; keys: number }> {
  const all = await lootMap()
  const summary: LootSummary[] = []
  for (const [kind, types] of Object.entries(LOOT_KINDS)) {
    const list = all.filter((l) => types.includes(l.type) && disenchantable(l))
    summary.push({
      kind,
      count: list.reduce((n, l) => n + l.count, 0),
      kinds: list.length,
      unowned: list.filter((l) => l.itemStatus === 'NONE').length,
      unownedCount: list.filter((l) => l.itemStatus === 'NONE').reduce((n, l) => n + l.count, 0),
      value: list.reduce((n, l) => n + (l.disenchantValue || 0) * l.count, 0),
      currency: list[0]?.disenchantLootName || ''
    })
  }
  const currencies: Record<string, number> = {}
  for (const l of all) if (l.type === 'CURRENCY') currencies[l.lootId] = l.count
  return {
    summary,
    currencies,
    chests: all.filter((l) => l.type === 'CHEST' && !String(l.lootId).startsWith('CHEST_key')).reduce((n, l) => n + l.count, 0),
    keys: all.filter((l) => l.lootId === 'MATERIAL_key').reduce((n, l) => n + l.count, 0)
  }
}

async function disenchant(kind: string, keepUnowned: boolean): Promise<{ crafted: number; failed: number }> {
  const types = LOOT_KINDS[kind]
  if (!types) throw new ToolError('bad-kind')
  const list = (await lootMap()).filter(
    (l) => types.includes(l.type) && disenchantable(l) && !(keepUnowned && kind === 'champion' && l.itemStatus === 'NONE')
  )
  let crafted = 0
  let failed = 0
  for (const l of list) {
    const res = await lcu.request(
      'POST',
      `/lol-loot/v1/recipes/${enc(l.disenchantRecipeName)}/craft?repeat=${l.count}`,
      [l.lootId]
    )
    if (res.ok) crafted += l.count
    else failed += l.count
  }
  return { crafted, failed }
}

// ---------------------------------------------------------------- 친구
interface FriendRow {
  id: string
  puuid: string
  name: string
  tag: string
  group: string
  availability: string
  since: string | null
}

async function friends(): Promise<FriendRow[]> {
  const [list, groups, giftable] = await Promise.all([
    call<Json[]>('GET', '/lol-chat/v1/friends'),
    lcu.get<Json[]>('/lol-chat/v1/friend-groups'),
    lcu.get<Json[]>('/lol-store/v1/giftablefriends')
  ])
  const groupName = new Map((groups || []).map((g) => [g.id, String(g.name || '')]))
  const since = new Map<string, string>()
  for (const g of giftable || []) {
    if (g.puuid) since.set(String(g.puuid), String(g.friendsSince || ''))
    if (g.summonerId) since.set('s' + g.summonerId, String(g.friendsSince || ''))
  }
  return (list || []).map((f) => ({
    id: String(f.id || f.pid),
    puuid: String(f.puuid || ''),
    name: String(f.gameName || f.name || ''),
    tag: String(f.gameTag || f.tagLine || ''),
    group: String(f.displayGroupName || groupName.get(f.groupId) || f.groupName || ''),
    availability: String(f.availability || ''),
    since: since.get(String(f.puuid)) || since.get('s' + f.summonerId) || null
  }))
}

async function deleteFriends(ids: string[]): Promise<number> {
  let n = 0
  for (const id of ids) {
    const res = await lcu.request('DELETE', `/lol-chat/v1/friends/${enc(id)}`)
    if (res.ok) n++
  }
  return n
}

async function lastGame(puuid: string): Promise<number | null> {
  const d = await call<Json>('GET', `/lol-match-history/v1/products/lol/${enc(puuid)}/matches?begIndex=0&endIndex=0`)
  const games = d?.games?.games || []
  return games.length ? Number(games[0].gameCreation) || null : null
}

// ---------------------------------------------------------------- 클라이언트 (설정 > 클라이언트)
async function restartUx(): Promise<void> {
  await call('POST', '/riotclient/kill-and-restart-ux')
}
async function killUx(): Promise<void> {
  await call('POST', '/riotclient/kill-ux')
}
async function launchUx(): Promise<void> {
  await call('POST', '/riotclient/launch-ux')
}
async function quitClient(): Promise<void> {
  await call('POST', '/process-control/v1/process/quit')
}

// ---------------------------------------------------------------- 등록
const actions: Record<string, (...args: any[]) => Promise<unknown> | unknown> = {
  currentSelection: () => call('GET', '/lol-champ-select/v1/session'),
  selectSkin: (skinId: number) => call('PATCH', '/lol-champ-select/v1/session/my-selection', { selectedSkinId: Number(skinId) }),
  ongoingAnalysis: analyze,
  sgpAvailability: sgp.availability,
  sgpProfile: sgp.profile,
  sgpRanked: sgp.ranked,
  sgpSpectator: sgp.spectator,
  sgpTimeline: sgp.timeline,
  sgpHistory: async (puuid: string, start: number, count: number, server: string, queue?: number) => {
    const games = await sgp.history(puuid, start, count, server, queue)
    const queues = await lcu.loadQueues()
    const rows = []
    for (const g of games) { const row = await lcu.parseMatch(g, puuid, queues); if (row) rows.push(row) }
    return { matches: rows, more: games.length >= count }
  },
  sgpGame: async (gameId: number, server: string) => gameDetail(gameId, await sgp.game(gameId, server)),
  lateDodgeState: () => ({ ...lateDodge.state }),
  armLateDodge: lateDodge.arm,
  championMastery: async (puuid: string) => call('GET', `/lol-champion-mastery/v1/${enc(puuid)}/champion-mastery`),
  queues,
  createLobby,
  leaveLobby,
  strawberryMaps,
  strawberryChampion,
  strawberryMap,
  strawberryDifficulty,
  progress,
  dodge,
  playAgain,
  benchSwap,
  champions,
  missions,
  claimMissions,
  grants,
  claimGrants,
  events,
  claimEvents,
  loot,
  disenchant,
  friends,
  deleteFriends,
  lastGame,
  restartUx,
  killUx,
  launchUx,
  quitClient
}

export function registerToolkit(): void {
  ipcMain.handle('toolkit:call', async (_e, action: string, ...args: unknown[]) => {
    const fn = Object.hasOwn(actions, action) ? actions[action] : undefined
    if (!fn) return { ok: false, error: 'unknown-action' }
    try {
      return { ok: true, data: await fn(...args) }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
}
