/**
 * 게임 흐름 자동화: 자동 수락, 다시 하기, 재접속, 칭찬, 자동 매칭(+매칭 멈춤), 초대 처리, 방장 넘기기,
 * 칼바람류 진영 알림, 친구가 접속하면 초대하기.
 * League Akari(MIT, Copyright (c) 2026 Hanxven) src/main/shards/auto-gameflow 를 옮긴 것이다.
 * Akari 는 LCU 이벤트(웹소켓)로 반응하지만 여기서는 1초마다 조회해서 바뀐 것에만 반응한다.
 */
import * as lcu from '../lcu'
import { settings, tr, prefixed, log, conversationId, chatSend, randomInt, sample } from './shared'

const PLAY_AGAIN_WAIT_FOR_BALLOT = 3250
const PLAY_AGAIN_WAIT_FOR_STATS = 10000
const PLAY_AGAIN_BUFFER = 1575
const RECONNECT_DELAY = 10000
const HONOR_CATEGORY = ['HEART']

interface ReadyCheck {
  state?: string
  playerResponse?: string
}

interface LobbyMember {
  puuid: string
  summonerId: number
  isLeader: boolean
  isSpectator?: boolean
  ready?: boolean
}

interface Lobby {
  canStartActivity: boolean
  gameConfig?: { isCustom?: boolean }
  members: LobbyMember[]
  invitations: { state: string }[]
  localMember: LobbyMember & { allowedInviteOthers?: boolean }
}

interface Search {
  errors?: { penaltyTimeRemaining: number }[]
  timeInQueue: number
  estimatedQueueTime: number
  searchState: string
  lowPriorityData?: { penaltyTime?: number }
  isCurrentlyInQueue: boolean
}

export type ActivityStartStatus =
  | 'unavailable'
  | 'not-the-leader'
  | 'waiting-for-penalty-time'
  | 'waiting-for-invitees'
  | 'insufficient-members'
  | 'can-start-activity'
  | 'cannot-start-activity'

// ---- 공개 상태 (화면에 보여 줄 것) ----
export const state = {
  willAcceptAt: -1,
  willSearchMatchAt: -1,
  activityStartStatus: 'unavailable' as ActivityStartStatus,
  friendsToBeInvited: [] as string[],
  inLobby: false
}

let prevPhase: string | null = null
let prevPlayAgainEnabled = false
let prevReconnectEnabled = false

// ---- 자동 수락 ----
let acceptSuppressed = false

export function suppressAccept(): void { acceptSuppressed = true; cancelAccept() }

let acceptTimer: NodeJS.Timeout | null = null

export function cancelAccept(): void {
  if (acceptTimer) clearTimeout(acceptTimer)
  acceptTimer = null
  state.willAcceptAt = -1
}

async function tickAccept(phase: string): Promise<void> {
  if (phase !== 'ReadyCheck') acceptSuppressed = false
  if (acceptSuppressed) return
  if (!settings.autoAccept || phase !== 'ReadyCheck') {
    cancelAccept()
    return
  }
  const check = await lcu.get<ReadyCheck>('/lol-matchmaking/v1/ready-check')
  // 직접 수락/거절했으면 예약을 취소한다.
  if (!check || check.state !== 'InProgress' || check.playerResponse !== 'None') {
    cancelAccept()
    return
  }
  if (acceptTimer) return
  const delay = Math.max(0, Math.min(10, settings.acceptDelay)) * 1000
  state.willAcceptAt = Date.now() + delay
  acceptTimer = setTimeout(async () => {
    try {
      const again = await lcu.get<ReadyCheck>('/lol-matchmaking/v1/ready-check')
      if (settings.autoAccept && again && again.state === 'InProgress' && again.playerResponse === 'None') {
        await lcu.request('POST', '/lol-matchmaking/v1/ready-check/accept')
      }
    } finally {
      acceptTimer = null
      state.willAcceptAt = -1
    }
  }, delay)
}

// ---- 다시 하기 ----
let playAgainTimer: NodeJS.Timeout | null = null
let lastCelebration = ''

function cancelPlayAgain(): void {
  if (playAgainTimer) clearTimeout(playAgainTimer)
  playAgainTimer = null
}

function startPlayAgain(delay: number): void {
  cancelPlayAgain()
  playAgainTimer = setTimeout(async () => {
    playAgainTimer = null
    log('play again')
    await lcu.request('POST', '/lol-lobby/v2/play-again')
  }, delay)
}

async function tickPlayAgain(phase: string): Promise<void> {
  const enabled = settings.playAgain
  if (phase !== prevPhase || enabled !== prevPlayAgainEnabled) {
    if (!enabled || (phase !== 'WaitingForStats' && phase !== 'PreEndOfGame' && phase !== 'EndOfGame')) {
      cancelPlayAgain()
    } else if (phase === 'WaitingForStats') {
      // 결과 화면이 너무 오래 걸리면 돌아간다
      startPlayAgain(PLAY_AGAIN_WAIT_FOR_STATS)
    } else if (phase === 'PreEndOfGame') {
      // 어떤 모드는 PreEndOfGame 만 있다
      startPlayAgain(PLAY_AGAIN_WAIT_FOR_BALLOT)
    } else {
      startPlayAgain(PLAY_AGAIN_BUFFER)
    }
  }
  prevPlayAgainEnabled = enabled

  // 미션 축하 화면은 다시 하기 설정에 묶어 자동으로 넘긴다 (Akari 와 같다)
  if (enabled && phase === 'PreEndOfGame') {
    const event = await lcu.get<{ name?: string }>('/lol-pre-end-of-game/v1/currentSequenceEvent')
    if (event?.name === 'missions-celebration' && lastCelebration !== event.name) {
      lastCelebration = event.name
      await lcu.request('POST', '/lol-pre-end-of-game/v1/complete/missions-celebration')
    }
  } else {
    lastCelebration = ''
  }
}

// ---- 재접속 ----
let reconnectTimer: NodeJS.Timeout | null = null

function tickReconnect(phase: string): void {
  const enabled = settings.autoReconnect
  if (phase === prevPhase && enabled === prevReconnectEnabled) return
  prevReconnectEnabled = enabled
  if (reconnectTimer) clearTimeout(reconnectTimer)
  reconnectTimer = null
  if (phase === 'Reconnect' && enabled) {
    reconnectTimer = setTimeout(async () => {
      reconnectTimer = null
      log('reconnect')
      await lcu.request('POST', '/lol-gameflow/v1/reconnect')
    }, RECONNECT_DELAY)
  }
}

// ---- 칭찬 ----
interface Ballot {
  gameId?: number
  eligibleAllies?: { puuid: string; botPlayer?: boolean }[]
  eligibleOpponents?: { puuid: string; botPlayer?: boolean }[]
  votePool?: { votes?: number }
}
let honoredGameId: number | null = null

async function tickHonor(phase: string): Promise<void> {
  if (phase !== 'PreEndOfGame' && phase !== 'EndOfGame' && phase !== 'WaitingForStats') return
  const ballot = await lcu.get<Ballot>('/lol-honor/v1/ballot')
  if (!ballot || !ballot.gameId) return
  // 칭찬 투표 중에는 다시 하기를 미룬다
  cancelPlayAgain()
  if (!settings.autoHonor || honoredGameId === ballot.gameId) return
  honoredGameId = ballot.gameId

  const allies = (ballot.eligibleAllies || []).filter((p) => !p.botPlayer).map((p) => p.puuid)
  const opponents = (ballot.eligibleOpponents || []).filter((p) => !p.botPlayer).map((p) => p.puuid)
  const votes = ballot.votePool?.votes ?? 0
  const candidates: string[] = []
  const strategy = settings.honorStrategy

  if (strategy !== 'opt-out' && votes > 0) {
    const eog = await lcu.get<{ eogPlayers?: string[]; leftPlayers?: string[]; readyPlayers?: string[] }>(
      '/lol-lobby/v2/party/eog-status'
    )
    const lobby = [...(eog?.eogPlayers || []), ...(eog?.leftPlayers || []), ...(eog?.readyPlayers || [])]
    const lobbyAllies = allies.filter((p) => lobby.includes(p))
    if (strategy === 'prefer-lobby-member' || strategy === 'only-lobby-member') {
      candidates.push(...sample(lobbyAllies, votes))
      if (strategy === 'prefer-lobby-member') {
        const rest = allies.filter((p) => !candidates.includes(p))
        candidates.push(...sample(rest, votes - candidates.length))
      }
    } else if (strategy === 'all-member') {
      candidates.push(...sample(allies, votes))
    } else {
      candidates.push(...sample([...allies, ...opponents], votes))
    }
  }

  try {
    for (const puuid of candidates) {
      await lcu.request('POST', '/lol-honor/v1/honor', {
        honorType: HONOR_CATEGORY[randomInt(0, HONOR_CATEGORY.length)],
        recipientPuuid: puuid
      })
    }
    await lcu.request('POST', '/lol-honor/v1/ballot')
    log('honor', candidates.length, 'game', ballot.gameId)
  } catch (e) {
    log('honor failed', e)
  }
}

// ---- 자동 매칭 ----
let searchTimer: NodeJS.Timeout | null = null
let countdownTimer: NodeJS.Timeout | null = null
let prevMatchKey = ''
let lobbyChatId: string | null = null

function sendLobbyInfo(cancelReason?: string): void {
  const id = lobbyChatId
  if (!id || state.willSearchMatchAt < 0) return
  let message: string
  if (cancelReason === 'normal') message = tr('mm.canceled')
  else if (cancelReason) {
    const key = 'mm.canceled.' + cancelReason
    message = tr(key) === key ? tr('mm.canceled') : tr(key)
  } else {
    message = tr('mm.in', { seconds: Math.abs((state.willSearchMatchAt - Date.now()) / 1000).toFixed() })
  }
  void chatSend(id, prefixed(message), 'celebration')
}

export function cancelAutoMatchmaking(reason?: string): void {
  if (state.willSearchMatchAt < 0) return
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = null
  if (countdownTimer) {
    sendLobbyInfo(reason)
    clearInterval(countdownTimer)
    countdownTimer = null
  }
  state.willSearchMatchAt = -1
  log('auto matchmaking canceled', reason)
}

function activityStatus(lobby: Lobby | null, search: Search | null, puuid: string | null): ActivityStartStatus {
  if (!lobby || lobby.gameConfig?.isCustom) return 'unavailable'
  const self = lobby.members.find((m) => m.puuid === puuid)
  if (!self) return 'unavailable'
  if (!self.isLeader) return 'not-the-leader'
  if (search) {
    const maxPenalty = (search.errors || []).reduce((p, c) => Math.max(c.penaltyTimeRemaining, p), -Infinity)
    if (maxPenalty > 0) return 'waiting-for-penalty-time'
  }
  if (settings.matchmakingWaitInvitees && (lobby.invitations || []).some((i) => i.state === 'Pending')) {
    return 'waiting-for-invitees'
  }
  if (lobby.members.length < settings.matchmakingMinMembers) return 'insufficient-members'
  return lobby.canStartActivity ? 'can-start-activity' : 'cannot-start-activity'
}

async function tickMatchmaking(lobby: Lobby | null, puuid: string | null): Promise<void> {
  const search = lobby ? await lcu.get<Search>('/lol-matchmaking/v1/search') : null
  const status = activityStatus(lobby, search, puuid)
  state.activityStartStatus = status
  const enabled = settings.autoMatchmaking
  const key = status + '|' + enabled
  if (key !== prevMatchKey) {
    prevMatchKey = key
    if (!enabled) {
      cancelAutoMatchmaking('normal')
    } else if (status === 'can-start-activity') {
      lobbyChatId = await conversationId('customGame')
      const delay = Math.max(0, settings.matchmakingDelay) * 1000
      state.willSearchMatchAt = Date.now() + delay
      log('auto matchmaking in', settings.matchmakingDelay)
      searchTimer = setTimeout(async () => {
        if (countdownTimer) clearInterval(countdownTimer)
        countdownTimer = null
        searchTimer = null
        state.willSearchMatchAt = -1
        const res = await lcu.request('POST', '/lol-lobby/v2/lobby/matchmaking/search')
        if (!res.ok) log('matchmaking failed', res.message)
      }, delay)
      sendLobbyInfo()
      countdownTimer = setInterval(() => sendLobbyInfo(), 1000)
    } else if (status === 'unavailable' || status === 'cannot-start-activity') {
      cancelAutoMatchmaking('normal')
    } else {
      cancelAutoMatchmaking(status)
    }
  }

  // 매칭 멈춤: 정한 시간(또는 예상 시간)을 넘기면 매칭을 그만둔다. 자동 매칭이 켜져 있으면 다시 시작된다.
  const strategy = settings.rematchStrategy
  if (strategy === 'never' || !search || search.searchState !== 'Searching' || !search.isCurrentlyInQueue) return
  const penalty = search.lowPriorityData?.penaltyTime || 0
  const limit = strategy === 'fixed-duration' ? settings.rematchFixedDuration : search.estimatedQueueTime
  if (search.timeInQueue - penalty >= limit) {
    log('stop matchmaking', strategy)
    await lcu.request('DELETE', '/lol-lobby/v2/lobby/matchmaking/search')
  }
}

// ---- 초대 처리 ----
interface ReceivedInvitation {
  invitationId: string
  state: string
  canAcceptInvitation: boolean
  gameConfig?: { inviteGameType?: string }
}
const handledInvitations = new Set<string>()

async function tickInvitations(): Promise<void> {
  if (!settings.autoHandleInvitations) return
  const invitations = (await lcu.get<ReceivedInvitation[]>('/lol-lobby/v2/received-invitations')) || []
  const available = invitations.filter(
    (i) => i.state === 'Pending' && i.canAcceptInvitation && !handledInvitations.has(i.invitationId)
  )
  if (!available.length) return

  if (settings.rejectInvitationWhenAway) {
    const me = await lcu.get<{ availability?: string }>('/lol-chat/v1/me')
    if (me?.availability === 'away') {
      for (const inv of available) {
        handledInvitations.add(inv.invitationId)
        log('decline invitation (away)', inv.invitationId)
        await lcu.request('POST', `/lol-lobby/v2/received-invitations/${inv.invitationId}/decline`)
      }
      return
    }
  }

  const strategies = settings.invitationStrategies
  const order = (s: string): number => (s === 'accept' ? 0 : s === 'decline' ? 1 : 2)
  const candidates = available
    .map((inv) => ({
      id: inv.invitationId,
      strategy: strategies[inv.gameConfig?.inviteGameType || ''] || strategies['<DEFAULT>'] || 'ignore'
    }))
    .sort((a, b) => order(a.strategy) - order(b.strategy))
  const candidate = candidates[0]
  handledInvitations.add(candidate.id)
  if (candidate.strategy === 'accept' || candidate.strategy === 'decline') {
    log('invitation', candidate.id, candidate.strategy)
    await lcu.request('POST', `/lol-lobby/v2/received-invitations/${candidate.id}/${candidate.strategy}`)
  }
}

// ---- 방장 넘기기 ----
let prevLeaderKey = ''

async function tickSkipLeader(lobby: Lobby | null): Promise<void> {
  if (!lobby) {
    prevLeaderKey = ''
    return
  }
  const me = lobby.localMember
  const others = lobby.members.filter((p) => p.summonerId !== me.summonerId && !p.isSpectator)
  const ready = others.filter((p) => p.ready).map((p) => p.summonerId)
  const notReady = others.filter((p) => !p.ready).map((p) => p.summonerId)
  const key = JSON.stringify([me.isLeader, ready, notReady])
  if (key === prevLeaderKey) return
  prevLeaderKey = key
  if (!settings.autoSkipLeader || !me.isLeader || (!ready.length && !notReady.length)) return
  const from = ready.length ? ready : notReady
  const target = from[randomInt(0, from.length)]
  log('promote', target)
  const chat = await conversationId('customGame')
  if (chat) void chatSend(chat, prefixed(tr('skipLeader')), 'celebration')
  await lcu.request('POST', `/lol-lobby/v2/lobby/members/${target}/promote`)
}

// ---- 친구 접속 시 초대 ----
interface Friend {
  puuid: string
  summonerId: number
  gameName: string
  gameTag: string
  availability: string
}

export function setFriendsToBeInvited(puuids: string[]): void {
  state.friendsToBeInvited = [...new Set(puuids)]
}

async function tickInviteFriends(lobby: Lobby | null): Promise<void> {
  if (!lobby) {
    state.friendsToBeInvited = []
    return
  }
  if (!state.friendsToBeInvited.length || !lobby.localMember.allowedInviteOthers) return
  const friends = (await lcu.get<Friend[]>('/lol-chat/v1/friends')) || []
  for (const f of friends) {
    if (!state.friendsToBeInvited.includes(f.puuid) || f.availability !== 'chat') continue
    if (lobby.members.some((m) => m.puuid === f.puuid)) continue
    state.friendsToBeInvited = state.friendsToBeInvited.filter((p) => p !== f.puuid)
    log('invite friend', f.puuid)
    const res = await lcu.request('POST', '/lol-lobby/v2/lobby/invitations', [{ toSummonerId: f.summonerId }])
    if (res.ok) {
      const chat = await conversationId('customGame')
      if (chat) void chatSend(chat, prefixed(tr('invite.sent', { name: `${f.gameName} #${f.gameTag}` })), 'celebration')
    }
  }
}

// ---- 칼바람류 진영 알림 ----
let sentTeamSideFor = ''

async function tickAramTeamSide(phase: string): Promise<void> {
  if (phase !== 'ChampSelect') {
    sentTeamSideFor = ''
    return
  }
  if (!settings.aramTeamSide) return
  const chat = await conversationId('championSelect')
  if (!chat || chat === sentTeamSideFor) return
  const [session, flow] = await Promise.all([
    lcu.get<{ benchEnabled?: boolean; localPlayerCellId: number; myTeam: { cellId: number; team?: number }[] }>(
      '/lol-champ-select/v1/session'
    ),
    lcu.get<{ map?: { gameMode?: string } }>('/lol-gameflow/v1/session')
  ])
  if (!session || !flow) return
  const mode = flow.map?.gameMode
  if (!session.benchEnabled || (mode !== 'ARAM' && mode !== 'KIWI')) return
  const team = session.myTeam.find((p) => p.cellId === session.localPlayerCellId)?.team
  if (team !== 1 && team !== 2) return
  sentTeamSideFor = chat
  const text = tr('aram.' + team)
  if (settings.aramTeamSideVisible) await chatSend(chat, text)
  else await chatSend(chat, prefixed(text), 'celebration')
}

// ---- 한 번 돌기 ----
let myPuuid: string | null = null

export function needsTick(): boolean {
  return (
    settings.autoAccept ||
    settings.playAgain ||
    settings.autoReconnect ||
    settings.autoHonor ||
    settings.autoMatchmaking ||
    settings.rematchStrategy !== 'never' ||
    settings.autoHandleInvitations ||
    settings.autoSkipLeader ||
    settings.aramTeamSide ||
    state.friendsToBeInvited.length > 0 ||
    state.willSearchMatchAt > 0
  )
}

export async function tick(phase: string): Promise<void> {
  await tickAccept(phase)
  await tickPlayAgain(phase)
  tickReconnect(phase)
  await tickHonor(phase)

  const lobbyPhase = phase === 'Lobby' || phase === 'Matchmaking' || phase === 'ReadyCheck'
  const lobby = lobbyPhase ? await lcu.get<Lobby>('/lol-lobby/v2/lobby') : null
  state.inLobby = Boolean(lobby)
  if (lobby && !myPuuid) {
    myPuuid = (await lcu.get<{ puuid?: string }>('/lol-summoner/v1/current-summoner'))?.puuid ?? null
  }
  await tickMatchmaking(lobby, myPuuid)
  await tickSkipLeader(lobby)
  await tickInviteFriends(lobby)
  await tickInvitations()
  await tickAramTeamSide(phase)
  prevPhase = phase
}

/** 클라이언트 연결이 끊겼을 때 */
export function reset(): void {
  acceptSuppressed = false
  cancelAccept()
  cancelPlayAgain()
  if (reconnectTimer) clearTimeout(reconnectTimer)
  reconnectTimer = null
  cancelAutoMatchmaking()
  prevPhase = null
  prevMatchKey = ''
  prevLeaderKey = ''
  myPuuid = null
  state.inLobby = false
  state.friendsToBeInvited = []
}
