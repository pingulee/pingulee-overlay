/**
 * 게임 흐름 자동화: 자동 수락, 다시 하기, 칭찬.
 * League Akari(MIT, Copyright (c) 2026 Hanxven) src/main/shards/auto-gameflow 를 옮긴 것이다.
 * Akari 는 LCU 이벤트(웹소켓)로 반응하지만 여기서는 1초마다 조회해서 바뀐 것에만 반응한다.
 */
import * as lcu from '../lcu'
import { settings, log, randomInt, sample } from './shared'

const PLAY_AGAIN_WAIT_FOR_BALLOT = 3250
const PLAY_AGAIN_WAIT_FOR_STATS = 10000
const PLAY_AGAIN_BUFFER = 1575
const HONOR_CATEGORY = ['HEART']

interface ReadyCheck {
  state?: string
  playerResponse?: string
}

// ---- 공개 상태 (화면에 보여 줄 것) ----
export const state = {
  willAcceptAt: -1
}

let prevPhase: string | null = null
let prevPlayAgainEnabled = false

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

// ---- 한 번 돌기 ----
export function needsTick(): boolean {
  return settings.autoAccept || settings.playAgain || settings.autoHonor
}

export async function tick(phase: string): Promise<void> {
  await tickAccept(phase)
  await tickPlayAgain(phase)
  await tickHonor(phase)
  prevPhase = phase
}

/** 클라이언트 연결이 끊겼을 때 */
export function reset(): void {
  acceptSuppressed = false
  cancelAccept()
  cancelPlayAgain()
  prevPhase = null
}
