// 게임 채팅 보내기 설정 (localStorage 에 두고 메인에 알린다). 메인 창에서만 쓴다.
import { ref, watch } from 'vue'
import type { InGameSendConfig } from '../../preload/index'

const KEY = 'pinglee.inGameSend'

function defaults(): InGameSendConfig {
  return {
    enabled: false,
    interval: 65,
    cancelShortcut: null,
    texts: [{ id: 'gg', title: 'gg', content: 'gg wp', shortcut: null }],
    summary: { shortcuts: { friendly: null, enemy: null, all: null }, rank: true, winRate: true, kda: true }
  }
}

function load(): InGameSendConfig {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (!saved) return defaults()
    const d = defaults()
    return { ...d, ...saved, summary: { ...d.summary, ...saved.summary, shortcuts: { ...d.summary.shortcuts, ...saved.summary?.shortcuts } } }
  } catch {
    return defaults()
  }
}

export const sendConfig = ref<InGameSendConfig>(load())
// 등록하지 못한 단축키 (다른 프로그램이 쓰는 중이거나 두 곳에 같은 키를 씀)
export const sendFailed = ref<string[]>([])

watch(
  sendConfig,
  async (c) => {
    localStorage.setItem(KEY, JSON.stringify(c))
    sendFailed.value = await window.pinglee.setInGameSend(JSON.parse(JSON.stringify(c)))
  },
  { deep: true, immediate: true }
)

export function newTextId(): string {
  return Math.random().toString(36).slice(2, 10)
}
