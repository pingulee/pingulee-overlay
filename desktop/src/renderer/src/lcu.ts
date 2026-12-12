import { ref, watch } from 'vue'
import type { LcuStatus } from '../../preload/index'

export const status = ref<LcuStatus>({
  connected: false,
  phase: null,
  me: null,
  solo: null,
  flex: null
})

// 성능 최적화: 창이 숨겨졌거나 최소화돼 있으면 새로고침을 쉬고, 다시 열면 바로 이어서 한다. (Python 판과 동일, 기본 꺼짐)
export const performance = ref(localStorage.getItem('pinglee.performance') === 'true')
watch(performance, (v) => localStorage.setItem('pinglee.performance', String(v)))

let timer: number | null = null

function paused(): boolean {
  return performance.value && document.visibilityState === 'hidden'
}

async function poll(): Promise<void> {
  if (paused()) return
  try {
    status.value = await window.pinglee.lcuStatus()
  } catch {
    /* 무시 */
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') poll()
})

export function startPolling(intervalMs = 3000): void {
  if (timer !== null) return
  poll()
  timer = window.setInterval(poll, intervalMs)
}

export function stopPolling(): void {
  if (timer !== null) {
    clearInterval(timer)
    timer = null
  }
}

export function refreshNow(): Promise<void> {
  return poll()
}
