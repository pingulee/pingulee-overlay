<script setup lang="ts">
import { ref } from 'vue'
import { login } from '../auth'
import { useT } from '../i18n'
import TitleControls from '../components/TitleControls.vue'
import logoUrl from '../assets/img/pingulee.png'
import discordUrl from '../assets/img/discord.svg'

const t = useT()
const busy = ref(false)
const status = ref('')

async function signIn(): Promise<void> {
  if (busy.value) return
  busy.value = true
  status.value = t.value('login.inBrowser')
  const error = await login(t.value('login.done'))
  if (error) {
    busy.value = false
    status.value = t.value('login.failed') + (error ? ` (${error})` : '')
  }
  // 성공 시 auth.profile 이 채워져 App 이 본 화면으로 전환한다.
}
</script>

<template>
  <div class="login-shell">
    <header class="login-bar titlebar">
      <div class="spacer" />
      <TitleControls class="no-drag" />
    </header>

    <div class="login-body">
      <img class="logo" :src="logoUrl" alt="pinglee" />
      <h1 class="title">pingulee</h1>
      <div class="ver">v2.0.0</div>
      <p class="subtitle">{{ t('login.subtitle') }}</p>

      <button class="discord-btn no-drag" :disabled="busy" @click="signIn">
        <img :src="discordUrl" alt="" class="discord-logo" />
        <span>{{ t('login.signin') }}</span>
      </button>

      <p class="status">{{ status }}</p>
    </div>
  </div>
</template>

<style scoped>
.login-shell {
  height: 100%;
  display: flex;
  flex-direction: column;
}
.login-bar {
  display: flex;
  height: 40px;
  flex: 0 0 auto;
}
.spacer {
  flex: 1;
}
.login-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding-bottom: 32px;
}
.logo {
  width: 104px;
  height: 104px;
  margin-bottom: 10px;
}
.title {
  font-family: 'Comfortaa', sans-serif;
  font-weight: 700;
  font-size: 30px;
  margin: 0;
  color: var(--shell-text);
}
.ver {
  font-size: 12px;
  color: var(--muted);
  margin-top: 2px;
}
.subtitle {
  font-size: 13px;
  color: var(--muted);
  margin: 18px 0 20px;
}
.discord-btn {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  height: 44px;
  padding: 0 22px;
  border: 0;
  border-radius: 8px;
  background: #5865f2;
  color: #fff;
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}
.discord-btn:hover:not(:disabled) {
  background: #4752c4;
}
.discord-btn:disabled {
  background: #3a3e48;
  color: rgba(255, 255, 255, 0.5);
  cursor: default;
}
.discord-logo {
  width: 20px;
  height: 20px;
}
.status {
  min-height: 18px;
  margin-top: 14px;
  font-size: 12px;
  color: var(--muted);
  text-align: center;
  padding: 0 24px;
}
</style>
