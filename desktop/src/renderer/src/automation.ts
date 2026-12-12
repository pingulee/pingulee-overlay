// 자동화 설정(자동 수락). 저장해 두고 바뀔 때마다 메인 프로세스에 보낸다.
import { ref, watch } from 'vue'

export const autoAccept = ref(localStorage.getItem('pinglee.autoAccept') === 'true')
export const acceptDelay = ref(Number(localStorage.getItem('pinglee.acceptDelay') ?? '0') || 0)

function sync(): void {
  localStorage.setItem('pinglee.autoAccept', String(autoAccept.value))
  localStorage.setItem('pinglee.acceptDelay', String(acceptDelay.value))
  window.pinglee.setAutomation({ autoAccept: autoAccept.value, acceptDelay: acceptDelay.value })
}

watch([autoAccept, acceptDelay], sync)
// 앱이 켜질 때 저장된 설정을 바로 적용
sync()
