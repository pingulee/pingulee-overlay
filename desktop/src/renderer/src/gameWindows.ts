// 게임 중 보조 기능 설정: 부활 타이머, 진행 중인 게임 창 (localStorage 에 두고 메인에 알린다)
// 메인 창에서만 불러온다. 진행 중인 게임 창(#ongoing)은 이 모듈을 쓰지 않는다.
import { ref, watch } from 'vue'

export const respawnEnabled = ref(localStorage.getItem('pinglee.respawn') !== '0')
watch(respawnEnabled, (v) => localStorage.setItem('pinglee.respawn', v ? '1' : '0'))

// 프로·스트리머 표시(DeepLoL). 기본 꺼짐: 켜면 같은 게임 플레이어의 Riot ID 가 DeepLoL 로 전송된다.
export const deeplolTagsEnabled = ref(localStorage.getItem('pinglee.deeplolTags') === '1')
watch(deeplolTagsEnabled, (v) => localStorage.setItem('pinglee.deeplolTags', v ? '1' : '0'))

export const ongoingWindowEnabled = ref(localStorage.getItem('pinglee.ongoingWindow') === '1')
export const ongoingWindowShortcut = ref<string | null>(localStorage.getItem('pinglee.ongoingWindowShortcut'))
export const ongoingWindowFailed = ref(false)

watch(
  [ongoingWindowEnabled, ongoingWindowShortcut],
  async ([enabled, shortcut]) => {
    localStorage.setItem('pinglee.ongoingWindow', enabled ? '1' : '0')
    if (shortcut) localStorage.setItem('pinglee.ongoingWindowShortcut', shortcut)
    else localStorage.removeItem('pinglee.ongoingWindowShortcut')
    ongoingWindowFailed.value = !(await window.pinglee.setOngoingWindow({ enabled, shortcut }))
  },
  { immediate: true }
)
