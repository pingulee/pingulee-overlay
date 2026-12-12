// 도구 탭 공용 상태: 메인 호출, 확인 창, 알림, 저장해 두는 설정.
// League Akari(MIT, Copyright (c) 2026 Hanxven)의 toolkit 기능을 핑구리 구조로 옮긴 것.
import { ref, reactive, watch } from 'vue'
import { useT } from './i18n'

export type ToolkitPage = 'lobby' | 'progress' | 'misc' | 'spectate' | 'claim' | 'loot' | 'friends'
export const toolkitPage = ref<ToolkitPage>('lobby')

/** 메인의 도구 액션을 부른다. 실패하면 Error(사유)를 던진다. */
export async function tk<T = any>(action: string, ...args: unknown[]): Promise<T> {
  const res = await window.pinglee.toolkit(action, ...args)
  if (!res.ok) throw new Error(res.error || 'error')
  return res.data as T
}

// ---- 확인 창 (되돌릴 수 없는 동작 전에) ----
export const confirmState = reactive({
  show: false,
  title: '',
  content: '',
  danger: false,
  resolve: null as ((v: boolean) => void) | null
})

export function askConfirm(title: string, content: string, danger = true): Promise<boolean> {
  confirmState.resolve?.(false)
  return new Promise((resolve) => {
    Object.assign(confirmState, { show: true, title, content, danger, resolve })
  })
}

export function answerConfirm(value: boolean): void {
  const r = confirmState.resolve
  Object.assign(confirmState, { show: false, resolve: null })
  r?.(value)
}

// ---- 짧은 알림 ----
export const toast = ref<{ text: string; kind: 'ok' | 'warn' } | null>(null)
let toastTimer: number | null = null
export function flash(text: string, kind: 'ok' | 'warn' = 'ok'): void {
  toast.value = { text, kind }
  if (toastTimer !== null) clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => (toast.value = null), 3500)
}

// ---- 저장해 두는 설정 (오프라인 고정, 상태 메시지) ----
export const lockOffline = ref(localStorage.getItem('pinglee.tk.lockOffline') === '1')
export const statusOnLogin = ref(localStorage.getItem('pinglee.tk.statusOnLogin') === '1')
export const statusMessage = ref(localStorage.getItem('pinglee.tk.statusMessage') || '')

watch(
  [lockOffline, statusOnLogin, statusMessage],
  ([lock, onLogin, message]) => {
    localStorage.setItem('pinglee.tk.lockOffline', lock ? '1' : '0')
    localStorage.setItem('pinglee.tk.statusOnLogin', onLogin ? '1' : '0')
    localStorage.setItem('pinglee.tk.statusMessage', message)
    void tk('configure', { lockOffline: lock, statusOnLogin: onLogin, statusMessage: message }).catch(() => {})
  },
  { immediate: true }
)

/** 실패 사유를 사람이 읽을 문구로. 'tk.err.*' 나 'tk.spec.err.*' 에 있으면 그것을 쓴다. */
export function useRun() {
  const t = useT()
  function reasonText(e: unknown): string {
    const msg = e instanceof Error ? e.message : String(e)
    if (msg.startsWith('replay:')) return t.value('tk.spec.err.replay', { state: msg.slice(7) })
    for (const key of ['tk.err.' + msg, 'tk.spec.err.' + msg]) {
      const text = t.value(key)
      if (text !== key) return text
    }
    return msg
  }
  /** fn 을 실행하고, 성공하면 okText(있으면)를, 실패하면 사유를 알림으로 띄운다. */
  async function run<T>(fn: () => Promise<T>, okText?: string): Promise<T | undefined> {
    try {
      const r = await fn()
      if (okText) flash(okText)
      return r
    } catch (e) {
      flash(t.value('tk.failed', { reason: reasonText(e) }), 'warn')
      return undefined
    }
  }
  return { t, run, reasonText }
}
