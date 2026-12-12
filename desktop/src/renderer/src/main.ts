import { createApp } from 'vue'
import App from './App.vue'
import './assets/styles.css'
import { applyShellVars } from './theme'

applyShellVars()
createApp(App).mount('#app')
