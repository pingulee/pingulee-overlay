// 클라이언트 도구 설정 (localStorage 에 두고 메인에 알린다)
import { ref, watch } from 'vue'

export const terminateEnabled = ref(localStorage.getItem('pinglee.terminateEnabled') === '1')
export const terminateShortcut = ref<string | null>(localStorage.getItem('pinglee.terminateShortcut'))
export const shortcutFailed = ref(false)
export const windowWidth = ref(Number(localStorage.getItem('pinglee.lcuWidth')) || 1280)
export const windowHeight = ref(Number(localStorage.getItem('pinglee.lcuHeight')) || 720)

watch(
  [terminateEnabled, terminateShortcut],
  async ([enabled, shortcut]) => {
    localStorage.setItem('pinglee.terminateEnabled', enabled ? '1' : '0')
    if (shortcut) localStorage.setItem('pinglee.terminateShortcut', shortcut)
    else localStorage.removeItem('pinglee.terminateShortcut')
    shortcutFailed.value = !(await window.pinglee.setTerminateShortcut({ enabled, shortcut }))
  },
  { immediate: true }
)
watch([windowWidth, windowHeight], ([w, h]) => {
  localStorage.setItem('pinglee.lcuWidth', String(w))
  localStorage.setItem('pinglee.lcuHeight', String(h))
})

/** 키 입력을 Electron 단축키 문자열로. 조합키만 눌렀으면 null. */
export function toAccelerator(e: KeyboardEvent): string | null {
  const mods: string[] = []
  if (e.ctrlKey) mods.push('Ctrl')
  if (e.altKey) mods.push('Alt')
  if (e.shiftKey) mods.push('Shift')
  if (e.metaKey) mods.push('Super')
  const code = e.code
  let key: string | null = null
  if (/^Key[A-Z]$/.test(code)) key = code.slice(3)
  else if (/^Digit[0-9]$/.test(code)) key = code.slice(5)
  else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) key = code
  else if (/^Numpad[0-9]$/.test(code)) key = 'num' + code.slice(6)
  else {
    const MAP: Record<string, string> = {
      Space: 'Space', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert',
      Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', ArrowUp: 'Up', ArrowDown: 'Down',
      ArrowLeft: 'Left', ArrowRight: 'Right', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
      Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`',
      Pause: 'Pause', ScrollLock: 'Scrolllock', PrintScreen: 'PrintScreen'
    }
    key = MAP[code] || null
  }
  if (!key) return null
  return [...mods, key].join('+')
}
