import { createApp, type Component } from 'vue'
import './assets/styles.css'
import { applyShellVars } from './theme'

applyShellVars()
// 로그인 창은 #login, 진행 중인 게임 창은 #ongoing 으로 열린다.
// 창마다 필요한 화면만 불러온다: App 은 자동화 등 부수 효과가 있는 모듈을 불러오므로 보조 창에서 실행되면 안 된다.
async function mount(): Promise<void> {
  let root: Component
  if (location.hash === '#login') root = (await import('./LoginApp.vue')).default
  else if (location.hash === '#ongoing') root = (await import('./OngoingWindowApp.vue')).default
  else {
    // 본 창: 계정에 저장된 설정을 먼저 받아 적용한 뒤 화면을 띄운다(설정 모듈들이 적용된 값을 읽도록)
    const sync = await import('./settingsSync')
    await sync.pullBeforeStart().catch(() => undefined)
    applyShellVars() // 받아 온 테마 반영
    root = (await import('./App.vue')).default
    sync.watchChanges()
  }
  createApp(root).mount('#app')
}
void mount()
