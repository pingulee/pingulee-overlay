<script setup lang="ts">
import { ref, computed } from 'vue'
import { login, logout, recheck, access, profile } from '../auth'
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
  busy.value = false
  status.value = ''
}

// 로그인은 했지만 핑구리 서버에 가입하지 않았거나(not-member), 확인을 못 한(offline) 상태
const gate = computed(() => (profile.value && (access.value === 'not-member' || access.value === 'offline') ? access.value : null))

async function check(): Promise<void> {
  if (busy.value) return
  busy.value = true
  status.value = t.value('gate.checking')
  await recheck()
  busy.value = false
  status.value = access.value === 'not-member' ? t.value('gate.stillNot') : access.value === 'offline' ? t.value('gate.offline') : ''
}

function join(): void {
  window.pinglee.discordInvite()
}

async function otherAccount(): Promise<void> {
  await logout()
  status.value = ''
}
</script>

<template>
  <div class="login-shell">
    <header class="login-bar titlebar">
      <div class="spacer" />
      <TitleControls class="no-drag" :maximizable="false" />
    </header>

    <div class="login-body">
      <img class="logo" :src="logoUrl" alt="pinglee" />
      <h1 class="title">pingulee</h1>
      <div class="ver">v1.0.0</div>
      <!-- 서버 미가입 / 확인 불가 -->
      <template v-if="gate">
        <p class="subtitle">
          {{ gate === 'offline' ? t('gate.offline') : t('gate.notMember', { name: profile?.name || '' }) }}
        </p>
        <button v-if="gate === 'not-member'" class="discord-btn no-drag" @click="join">
          <img :src="discordUrl" alt="" class="discord-logo" />
          <span>{{ t('gate.join') }}</span>
        </button>
        <button class="ghost-btn no-drag" :disabled="busy" @click="check">{{ t('gate.recheck') }}</button>
        <button class="link-btn no-drag" @click="otherAccount">{{ t('gate.other') }}</button>
      </template>

      <template v-else>
        <button class="discord-btn no-drag signin" :disabled="busy" @click="signIn">
          <img :src="discordUrl" alt="" class="discord-logo" />
          <span>{{ t('login.signin') }}</span>
        </button>
      </template>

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
  max-width: 380px;
  text-align: center;
  line-height: 1.6;
  word-break: keep-all;
}
.discord-btn {
  min-width: 240px;
  justify-content: center;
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
.ghost-btn {
  margin-top: 10px;
  min-width: 240px;
  height: 44px;
  padding: 0 22px;
  border-radius: 8px;
  border: 1px solid var(--shell-border);
  background: transparent;
  color: var(--shell-text);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.ghost-btn:hover:not(:disabled) {
  background: var(--row-hover);
}
.ghost-btn:disabled {
  opacity: 0.6;
  cursor: default;
}
.link-btn {
  margin-top: 14px;
  border: 0;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  text-decoration: underline;
}
.link-btn:hover {
  color: var(--shell-text);
}
.discord-btn.signin {
  margin-top: 28px;
}
</style>
