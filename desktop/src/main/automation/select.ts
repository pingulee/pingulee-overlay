/**
 * 자동 픽·밴: 모드 묶음별·포지션별 챔피언 우선순위대로 미리 선택·표시·잠금·밴을 하고,
 * 칼바람처럼 대기석이 있는 모드에서는 대기석 교체와 챔피언 교환 요청을 처리한다.
 * League Akari(MIT, Copyright (c) 2026 Hanxven) src/main/shards/auto-select 를 옮긴 것이다.
 *
 * Akari 는 세션이 바뀔 때마다 계산을 다시 하지만, 여기서는 0.5초마다 조회하므로
 * "무엇을 할지"(동작·챔피언·잠금 여부)가 바뀔 때만 예약을 새로 건다. 대기 시간은 그때 한 번 정한다.
 */
import * as lcu from '../lcu'
import {
  settings,
  tr,
  prefixed,
  log,
  conversationId,
  chatSend,
  championName,
  emptyPick,
  emptyBan,
  SELECT_GROUPS,
  type PickConfig,
  type BanConfig
} from './shared'

const NONE_CHAMPION_ID = -1
const CHEERY_BRAVERY_ID = -3

interface Action {
  id: number
  actorCellId: number
  championId: number
  completed: boolean
  isInProgress?: boolean
  type: string
}

interface Timer {
  adjustedTimeLeftInPhase: number
  internalNowInEpochMs: number
  isInfinite: boolean
  phase: string
  totalTimeInPhase: number
}

interface Session {
  actions: Action[][]
  localPlayerCellId: number
  myTeam: { cellId: number; championId: number; assignedPosition: string; team?: number }[]
  timer: Timer
  benchEnabled: boolean
  benchChampions: { championId: number }[]
  allowSubsetChampionPicks?: boolean
  allowDuplicatePicks?: boolean
  isCustomGame?: boolean
}

interface GridChamp {
  id: number
  owned: boolean
  selectionStatus: {
    isBanned: boolean
    pickIntented: boolean
    pickIntentedByMe: boolean
    pickedByOtherOrBanned: boolean
    selectedByMe: boolean
  }
}

interface Expected {
  id: number
  status: string
}

interface ActiveGroup {
  groupId: string
  pick: PickConfig
  ban: BanConfig
}

type Move =
  | 'pick-intent'
  | 'show-pick'
  | 'complete-pick'
  | 'show-ban'
  | 'complete-ban'
  | 'vote'
  | 'show-subset-pick'
  | 'complete-subset-pick'
  | 'subset-bench-swap'
  | 'bench-swap'

export const state = {
  inChampSelect: false,
  activeGroupId: null as string | null,
  temporarilyDisabled: false
}

// ---- 계산 (Akari computed-state.ts 와 같은 규칙) ----
function correctedTimer(timer: Timer | undefined): { remainingMs: number; totalMs: number; elapsedMs: number } | null {
  if (!timer || timer.isInfinite) return null
  const remainingMs = timer.adjustedTimeLeftInPhase - (Date.now() - timer.internalNowInEpochMs)
  return { remainingMs, totalMs: timer.totalTimeInPhase, elapsedMs: timer.totalTimeInPhase - remainingMs }
}

function calibratedDelay(configuredMs: number, targetOffsetMs: number, timer: ReturnType<typeof correctedTimer>): number {
  if (!timer) return configuredMs
  return Math.max(0, Math.min(configuredMs, targetOffsetMs - timer.elapsedMs, timer.remainingMs))
}

function currentActions(s: Session): Action[] {
  if (!s.actions?.length) return []
  const idx = s.actions.findIndex((arr) => !arr.every((a) => a.completed))
  if (idx === -1) return []
  return s.actions[idx].filter((a) => a.actorCellId === s.localPlayerCellId)
}

function firstUnfinishedPick(s: Session): Action | null {
  return (
    (s.actions || []).flat().find((a) => a.actorCellId === s.localPlayerCellId && a.type === 'pick' && !a.completed) ||
    null
  )
}

function activeGroup(gameMode: string | null, queueType: string | null, isCustom: boolean): ActiveGroup | null {
  if (!gameMode || !queueType) return null
  const g = SELECT_GROUPS.find(
    (g) =>
      g.isCustom === isCustom &&
      g.targetGameModes.some((gm) => gm.gameMode === gameMode && gm.queueTypes.some((q) => q === '*' || q === queueType))
  )
  if (!g) return null
  return {
    groupId: g.groupId,
    pick: settings.pickConfig[g.groupId] || emptyPick(),
    ban: settings.banConfig[g.groupId] || emptyBan()
  }
}

function getMove(s: Session, active: Action | null, intenting: boolean, myChampion: number | null): Move | null {
  if (intenting) return 'pick-intent'
  const shown = Boolean(active?.championId)
  if (active?.type === 'pick') {
    if (s.allowSubsetChampionPicks) return shown ? 'complete-subset-pick' : 'show-subset-pick'
    return shown ? 'complete-pick' : 'show-pick'
  }
  if (active?.type === 'ban') return shown ? 'complete-ban' : 'show-ban'
  if (active?.type === 'vote') return 'vote'
  if (s.benchEnabled && myChampion) {
    if (s.allowSubsetChampionPicks && s.timer?.phase === 'BAN_PICK') return 'subset-bench-swap'
    return 'bench-swap'
  }
  return null
}

function list(config: { champions: Record<string, number[]> }, position: string | null): number[] {
  return config.champions[position || 'default'] || []
}

function expectedPicks(
  group: ActiveGroup,
  position: string | null,
  gameMode: string | null,
  grid: Map<number, GridChamp>,
  pickable: Set<number>,
  s: Session,
  subset: number[]
): Expected[] {
  return list(group.pick, position).map((c) => {
    if (c === CHEERY_BRAVERY_ID && gameMode === 'CHERRY') return { id: c, status: 'pickable' }
    const g = grid.get(c)
    if (!g) return { id: c, status: 'unknown' }
    if (!pickable.has(c)) return { id: c, status: g.owned ? 'unpickable' : 'not-owned' }
    if (g.selectionStatus.isBanned) return { id: c, status: 'banned' }
    if (!s.allowDuplicatePicks) {
      if (g.selectionStatus.pickIntented && !g.selectionStatus.pickIntentedByMe) return { id: c, status: 'pick-intented' }
      if (g.selectionStatus.pickedByOtherOrBanned && !g.selectionStatus.selectedByMe) return { id: c, status: 'picked' }
    }
    if (s.allowSubsetChampionPicks) return { id: c, status: subset.includes(c) ? 'subset-pickable' : 'unpickable' }
    return { id: c, status: 'pickable' }
  })
}

function expectedBans(group: ActiveGroup, position: string | null, grid: Map<number, GridChamp>, bannable: Set<number>): Expected[] {
  return list(group.ban, position).map((c) => {
    const g = grid.get(c)
    if (!g) return { id: c, status: 'unknown' }
    if (!bannable.has(c)) return { id: c, status: 'unbannable' }
    if (g.selectionStatus.isBanned && c !== NONE_CHAMPION_ID) return { id: c, status: 'banned' }
    if (g.selectionStatus.pickIntented && !g.selectionStatus.pickIntentedByMe) return { id: c, status: 'pick-intented' }
    return { id: c, status: 'bannable' }
  })
}

function expectedSwaps(group: ActiveGroup, position: string | null, scoped: number[], pickable: Set<number>, s: Session, subset: number[]): Expected[] | null {
  if (!s.benchEnabled || !scoped.length) return null
  const inBanPick = s.timer?.phase === 'BAN_PICK'
  return list(group.pick, position).map((c) => {
    if (!scoped.includes(c) || !pickable.has(c)) return { id: c, status: 'unswappable' }
    if (s.allowSubsetChampionPicks && inBanPick) {
      return { id: c, status: subset.includes(c) ? 'subset-swappable' : 'waiting-on-finalization' }
    }
    return { id: c, status: 'swappable' }
  })
}

// ---- 채팅 알림 (챔피언 선택 채팅방이 아직 없으면 쌓아 두었다가 보낸다) ----
let backlog: string[] = []

async function localMessage(message: string): Promise<void> {
  if (!state.inChampSelect) return
  const chat = await conversationId('championSelect')
  if (!chat) {
    backlog.push(message)
    return
  }
  while (backlog.length) await chatSend(chat, prefixed(backlog.shift()!), 'celebration')
  await chatSend(chat, prefixed(message), 'celebration')
}

async function nameWithId(id: number): Promise<string> {
  return `${await championName(id)} (${id})`
}

// ---- 예약 작업 ----
interface Task {
  key: string
  timer: NodeJS.Timeout | null
  doneAt: number // 끝난 시각 (같은 일을 곧바로 다시 하지 않도록)
  championId: number
  completed: boolean
}

function newTask(): Task {
  return { key: '', timer: null, doneAt: 0, championId: 0, completed: false }
}

const tasks = { ban: newTask(), pick: newTask(), swap: newTask(), trade: newTask() }

function cancel(task: Task): void {
  if (task.timer) clearTimeout(task.timer)
  task.timer = null
  task.key = ''
}

/** key 가 바뀌었을 때만 새로 예약한다. 끝난 같은 일은 1.5초 동안 다시 하지 않는다. */
function schedule(task: Task, key: string, delayMs: number, run: () => Promise<void>): boolean {
  if (task.key === key && (task.timer || Date.now() - task.doneAt < 1500)) return false
  if (task.timer) clearTimeout(task.timer)
  task.key = key
  task.timer = setTimeout(async () => {
    try {
      await run()
    } finally {
      task.timer = null
      task.doneAt = Date.now()
    }
  }, Math.max(0, delayMs))
  return true
}

async function act(actionId: number, body: Record<string, unknown>, errorKey: string, championId: number): Promise<void> {
  const res = await lcu.request('PATCH', `/lol-champ-select/v1/session/actions/${actionId}`, body)
  if (!res.ok) {
    log(errorKey, championId, res.message)
    await localMessage(tr(errorKey, { champion: await nameWithId(championId), reason: res.message }))
  }
}

// ---- 대기석 / 교환 요청 시각 기록 ----
let benchSeen: Record<number, number> = {}
let tradeCreatedAt: number | null = null
let prevTradeId: number | null = null
let gameInfo: { gameMode: string | null; queueType: string | null; isCustom: boolean } | null = null

export function needsTick(): boolean {
  const any = (r: Record<string, { enabled: boolean }>): boolean => Object.values(r).some((c) => c.enabled)
  return any(settings.pickConfig) || any(settings.banConfig)
}

function clearAll(): void {
  cancel(tasks.ban)
  cancel(tasks.pick)
  cancel(tasks.swap)
  cancel(tasks.trade)
}

export function reset(): void {
  clearAll()
  backlog = []
  benchSeen = {}
  tradeCreatedAt = null
  prevTradeId = null
  gameInfo = null
  state.inChampSelect = false
  state.activeGroupId = null
  state.temporarilyDisabled = false
}

export function setTemporarilyDisabled(value: boolean): void {
  state.temporarilyDisabled = value
  if (value) clearAll()
}

export async function tick(phase: string): Promise<void> {
  if (phase !== 'ChampSelect') {
    if (state.inChampSelect) reset()
    return
  }
  const s = await lcu.get<Session>('/lol-champ-select/v1/session')
  if (!s) return
  state.inChampSelect = true

  if (!gameInfo) {
    const flow = await lcu.get<{ gameData?: { isCustomGame?: boolean; queue?: { gameMode?: string; type?: string } } }>(
      '/lol-gameflow/v1/session'
    )
    if (!flow) return
    gameInfo = {
      gameMode: flow.gameData?.queue?.gameMode || null,
      queueType: flow.gameData?.queue?.type || null,
      isCustom: Boolean(flow.gameData?.isCustomGame || s.isCustomGame)
    }
  }
  const group = activeGroup(gameInfo.gameMode, gameInfo.queueType, gameInfo.isCustom)
  state.activeGroupId = group?.groupId ?? null
  if (!group || state.temporarilyDisabled || (!group.pick.enabled && !group.ban.enabled)) {
    clearAll()
    return
  }

  const [gridList, pickableIds, bannableIds, subsetList] = await Promise.all([
    lcu.get<GridChamp[]>('/lol-champ-select/v1/all-grid-champions'),
    lcu.get<number[]>('/lol-champ-select/v1/pickable-champion-ids'),
    lcu.get<number[]>('/lol-champ-select/v1/bannable-champion-ids'),
    s.allowSubsetChampionPicks || s.benchEnabled
      ? lcu.get<number[]>('/lol-lobby-team-builder/champ-select/v1/subset-champion-list')
      : Promise.resolve([] as number[])
  ])
  const grid = new Map((gridList || []).map((g) => [g.id, g]))
  const pickable = new Set(pickableIds || [])
  const bannable = new Set(bannableIds || [])
  const subset = subsetList || []

  const actions = currentActions(s)
  const active = actions.find((a) => !a.completed) || null
  const firstPick = firstUnfinishedPick(s)
  const planning = s.timer?.phase === 'PLANNING'
  const intenting = planning || Boolean(firstPick && active?.type !== 'pick' && active?.type !== 'ban')
  const me = s.myTeam.find((m) => m.cellId === s.localPlayerCellId)
  const position = me?.assignedPosition || null
  const myChampion = me?.championId || null
  const move = getMove(s, active, intenting, myChampion)
  const timer = correctedTimer(s.timer)

  await tickBan(group, move, active, expectedBans(group, position, grid, bannable), timer)
  await tickPick(group, move, active, firstPick, expectedPicks(group, position, gameInfo.gameMode, grid, pickable, s, subset), timer)

  const scoped = subset.length && s.timer?.phase === 'BAN_PICK' ? subset : (s.benchChampions || []).map((c) => c.championId)
  const next: Record<number, number> = {}
  for (const id of scoped) next[id] = benchSeen[id] || Date.now()
  benchSeen = next
  const swaps = expectedSwaps(group, position, scoped, pickable, s, subset)
  await tickBench(group, move, swaps, myChampion, timer)
  await tickTrade(group, swaps, myChampion, s, timer)
}

async function tickBan(group: ActiveGroup, move: Move | null, active: Action | null, expected: Expected[], timer: ReturnType<typeof correctedTimer>): Promise<void> {
  const task = tasks.ban
  const cfg = group.ban
  const target = expected.find((c) => c.status === 'bannable')
  if (!cfg.enabled || (move !== 'complete-ban' && move !== 'show-ban') || !active || !target) {
    cancel(task)
    return
  }
  // '표시만' 이면 이미 무언가를 골라 두었을 때 더 건드리지 않는다
  if (move === 'complete-ban' && cfg.strategy === 'just-show' && active.championId) {
    cancel(task)
    return
  }
  // 즉시 잠금에서 표시→잠금으로 넘어가는 짧은 중간 상태는 무시한다
  if (cfg.strategy === 'lock-in-immediately' && move === 'complete-ban' && task.championId === target.id && task.timer) return
  const completed = cfg.strategy === 'lock-in-immediately' || (cfg.strategy === 'show-and-lock-in' && move === 'complete-ban')
  const configured = cfg.delaySeconds * 1000
  const offset = cfg.strategy === 'show-and-lock-in' && move === 'complete-ban' ? configured * 2 : configured
  const delay = calibratedDelay(configured, offset, timer)
  const key = ['ban', active.id, target.id, completed].join('|')
  const changed = task.championId !== target.id || task.completed !== completed || !task.key
  if (schedule(task, key, delay, () => act(active.id, { type: 'ban', championId: target.id, completed }, 'sel.error-ban', target.id))) {
    task.championId = target.id
    task.completed = completed
    if (changed) {
      const name = await nameWithId(target.id)
      void localMessage(tr(completed ? 'sel.complete-ban' : 'sel.show-ban', { seconds: (delay / 1000).toFixed(1), champion: name }))
    }
  }
}

async function tickPick(
  group: ActiveGroup,
  move: Move | null,
  active: Action | null,
  firstPick: Action | null,
  expected: Expected[],
  timer: ReturnType<typeof correctedTimer>
): Promise<void> {
  const task = tasks.pick
  const cfg = group.pick
  const picking =
    move === 'pick-intent' || move === 'complete-pick' || move === 'complete-subset-pick' || move === 'show-pick' || move === 'show-subset-pick'
  const target = expected.find(
    (c) => c.status === 'pickable' || c.status === 'subset-pickable' || (cfg.ignoreIntent && c.status === 'pick-intented')
  )
  // Akari 와 같이: 미리 선택은 '미리 선택 표시'가 켜져 있고 아직 고르지 않은 픽 차례가 남아 있을 때만
  const actionForIntent = move === 'pick-intent' ? firstPick : active
  if (
    !cfg.enabled ||
    !picking ||
    !active ||
    !actionForIntent ||
    !target ||
    (move === 'pick-intent' && (!cfg.showIntent || firstPick?.championId))
  ) {
    cancel(task)
    return
  }
  if (move === 'complete-pick' && cfg.strategy === 'just-show' && active?.championId) {
    cancel(task)
    return
  }
  if (cfg.strategy === 'lock-in-immediately' && move === 'complete-pick' && task.championId === target.id && task.timer) return
  const completed =
    move !== 'pick-intent' &&
    (move === 'show-subset-pick' ||
      move === 'complete-subset-pick' ||
      cfg.strategy === 'lock-in-immediately' ||
      (cfg.strategy === 'show-and-lock-in' && move === 'complete-pick'))
  const configured = cfg.delaySeconds * 1000
  const offset = cfg.strategy === 'show-and-lock-in' && move === 'complete-pick' ? configured * 2 : configured
  const delay = calibratedDelay(configured, offset, timer)
  const action = actionForIntent
  const key = [move === 'pick-intent' ? 'intent' : 'pick', action.id, target.id, completed].join('|')
  const changed = task.championId !== target.id || task.completed !== completed || !task.key
  const run =
    move === 'pick-intent'
      ? () => act(action.id, { championId: target.id }, 'sel.error-intent', target.id)
      : () => act(action.id, { type: 'pick', championId: target.id, completed }, 'sel.error-pick', target.id)
  if (schedule(task, key, delay, run)) {
    task.championId = target.id
    task.completed = completed
    if (changed) {
      const msg = move === 'pick-intent' ? 'sel.intent-pick' : completed ? 'sel.complete-pick' : 'sel.show-pick'
      void localMessage(tr(msg, { seconds: (delay / 1000).toFixed(1), champion: await nameWithId(target.id) }))
    }
  }
}

async function tickBench(
  group: ActiveGroup,
  move: Move | null,
  expected: Expected[] | null,
  myChampion: number | null,
  timer: ReturnType<typeof correctedTimer>
): Promise<void> {
  const task = tasks.swap
  const cfg = group.pick
  if (!cfg.enabled || !expected || !myChampion || (move !== 'bench-swap' && move !== 'subset-bench-swap')) {
    cancel(task)
    return
  }
  const wantIndex = expected.findIndex((c) => c.status === 'subset-swappable' || c.status === 'swappable')
  const handIndex = expected.findIndex((c) => c.id === myChampion)
  // 손에 원하는 챔피언이 없으면 가장 앞의 것으로, 있으면 '앞 순위 우선'일 때만 더 높은 순위로 바꾼다
  if (wantIndex === -1 || !(handIndex === -1 || (cfg.benchSelectFirstAvailableChampion && wantIndex < handIndex))) {
    cancel(task)
    return
  }
  const id = expected[wantIndex].id
  const seen = benchSeen[id]
  if (!seen) return
  const delay = Math.min(cfg.benchSwapAccumulatedDelaySeconds * 1000 - (Date.now() - seen), timer?.remainingMs ?? Infinity)
  const changed = task.championId !== id || !task.key
  if (
    schedule(task, 'swap|' + id, delay, async () => {
      log('bench swap', id)
      await lcu.request('POST', `/lol-champ-select/v1/session/bench/swap/${id}`)
    })
  ) {
    task.championId = id
    if (changed) void localMessage(tr('sel.bench-swap', { seconds: (Math.max(0, delay) / 1000).toFixed(1), champion: await nameWithId(id) }))
  }
}

async function tickTrade(
  group: ActiveGroup,
  expected: Expected[] | null,
  myChampion: number | null,
  s: Session,
  timer: ReturnType<typeof correctedTimer>
): Promise<void> {
  const task = tasks.trade
  const cfg = group.pick
  if (!cfg.benchHandleTradeEnabled || !expected) {
    cancel(task)
    prevTradeId = null
    return
  }
  const trade = await lcu.get<{ id: number; requesterChampionId: number; state: string }>(
    '/lol-champ-select/v1/ongoing-champion-swap'
  )
  // 받은 교환 요청을 처음 본 시각을 기준으로 삼는다
  if (!trade || trade.state !== 'RECEIVED') {
    tradeCreatedAt = null
    prevTradeId = null
    cancel(task)
    return
  }
  if (prevTradeId !== trade.id) {
    prevTradeId = trade.id
    tradeCreatedAt = Date.now()
  }
  if (!tradeCreatedAt || !s.myTeam.length) return
  const delayRaw = cfg.delaySeconds * 1000 - (Date.now() - tradeCreatedAt)
  const timeLeft = s.timer?.phase === 'FINALIZATION' && timer ? timer.remainingMs : Infinity
  const herIndex = expected.findIndex((c) => c.id === trade.requesterChampionId)
  const handIndex = expected.findIndex((c) => c.id === myChampion)
  let action: 'accept' | 'decline' = 'decline'
  if (herIndex !== -1 && (handIndex === -1 || (cfg.benchSelectFirstAvailableChampion && herIndex < handIndex))) {
    action = 'accept'
  }
  const delay = Math.min(timeLeft, Math.max(0, delayRaw))
  const key = [action, trade.id, trade.requesterChampionId].join('|')
  if (
    schedule(task, key, delay, async () => {
      log('champion swap', action, trade.id)
      await lcu.request('POST', `/lol-champ-select/v1/session/champion-swaps/${trade.id}/${action}`)
    })
  ) {
    void localMessage(
      tr(`sel.${action}-champion-swap`, { seconds: (delay / 1000).toFixed(1), champion: await nameWithId(trade.requesterChampionId) })
    )
  }
}
