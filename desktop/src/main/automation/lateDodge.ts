// League Akari auto-gameflow의 FINALIZATION 종료 직전 닷지.
import * as lcu from '../lcu'
export const state = { armed: false, at: -1, threshold: 2, error: '' }
let timer: NodeJS.Timeout | null = null
let busy = false
export function arm(enabled: boolean, threshold = 2): typeof state {
  state.armed = Boolean(enabled)
  state.threshold = Math.max(1, Math.min(10, Number(threshold) || 2))
  state.at = -1
  state.error = ''
  if (timer) clearInterval(timer)
  timer = state.armed ? setInterval(() => void tick(), 250) : null
  return { ...state }
}
async function tick(): Promise<void> {
  if (busy || !state.armed) return
  busy = true
  try {
    const s = await lcu.get<{ timer?: { phase: string; adjustedTimeLeftInPhase: number; isInfinite: boolean } }>(
      '/lol-champ-select/v1/session'
    )
    if (!s) {
      arm(false)
      return
    }
    if (s.timer?.phase !== 'FINALIZATION' || s.timer.isInfinite) {
      state.at = -1
      return
    }
    const remaining = Math.max(0, s.timer.adjustedTimeLeftInPhase - state.threshold * 1000)
    state.at = Date.now() + remaining
    if (remaining > 0) return
    arm(false)
    const args = encodeURIComponent('["", "teambuilder-draft", "quitV2", ""]')
    const r = await lcu.request(
      'POST',
      '/lol-login/v1/session/invoke?destination=lcdsServiceProxy&method=call&args=' + args,
      { data: ['', 'teambuilder-draft', 'quitV2', ''] }
    )
    if (!r.ok) state.error = `닷지 요청 실패 (${r.status})`
  } finally {
    busy = false
  }
}
