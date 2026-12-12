// 자동 업데이트 설정과 상태. 설정은 저장해 두고 앱이 켜질 때 메인 프로세스에 보낸다.
import { ref, watch } from 'vue'
import type { UpdateStatus } from '../../preload/index'

export const autoUpdate = ref(localStorage.getItem('pinglee.autoUpdate') !== 'false')
export const updateStatus = ref<UpdateStatus | null>(null)

watch(
  autoUpdate,
  (v) => {
    localStorage.setItem('pinglee.autoUpdate', String(v))
    window.pinglee.setAutoUpdate(v)
  },
  { immediate: true }
)

window.pinglee.onUpdateStatus((s) => (updateStatus.value = s))
window.pinglee.updateStatus().then((s) => (updateStatus.value = s))

export async function checkNow(): Promise<void> {
  updateStatus.value = await window.pinglee.updateCheck()
}
