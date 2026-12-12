/**
 * 자동화: 매칭이 잡히면(수락 확인 창) 정한 시간만큼 기다렸다가 자동으로 수락한다. (Akari 자동 수락과 같은 동작)
 * 기다리는 사이에 직접 수락·거절하면 아무것도 하지 않는다.
 */
import * as lcu from './lcu'

export interface AutomationSettings {
  autoAccept: boolean
  acceptDelay: number // 초
}

let settings: AutomationSettings = { autoAccept: false, acceptDelay: 0 }
let timer: NodeJS.Timeout | null = null
let pending: NodeJS.Timeout | null = null
let busy = false

interface ReadyCheck {
  state?: string
  playerResponse?: string
}

async function tick(): Promise<void> {
  if (busy || pending) return
  busy = true
  try {
    const phase = await lcu.get<string>('/lol-gameflow/v1/gameflow-phase')
    if (phase !== 'ReadyCheck') return
    const check = await lcu.get<ReadyCheck>('/lol-matchmaking/v1/ready-check')
    if (!check || check.state !== 'InProgress' || check.playerResponse !== 'None') return
    const delay = Math.max(0, Math.min(10, settings.acceptDelay)) * 1000
    pending = setTimeout(async () => {
      try {
        // 기다리는 동안 상태가 바뀌었으면(직접 수락/거절, 취소) 건드리지 않는다.
        const again = await lcu.get<ReadyCheck>('/lol-matchmaking/v1/ready-check')
        if (settings.autoAccept && again && again.state === 'InProgress' && again.playerResponse === 'None') {
          await lcu.post('/lol-matchmaking/v1/ready-check/accept')
        }
      } finally {
        pending = null
      }
    }, delay)
  } finally {
    busy = false
  }
}

export function configure(next: AutomationSettings): void {
  settings = next
  if (settings.autoAccept && !timer) {
    timer = setInterval(() => void tick(), 1000)
  } else if (!settings.autoAccept && timer) {
    clearInterval(timer)
    timer = null
    if (pending) {
      clearTimeout(pending)
      pending = null
    }
  }
}
