import { createApp } from 'vue'
import App from './App.vue'
import LoginApp from './LoginApp.vue'
import './assets/styles.css'
import { applyShellVars } from './theme'

applyShellVars()
// 로그인 창은 #login 으로 열린다.
createApp(location.hash === '#login' ? LoginApp : App).mount('#app')
