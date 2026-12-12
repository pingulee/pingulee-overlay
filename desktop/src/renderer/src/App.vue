<script setup lang="ts">
import ChangelogPanel from './components/ChangelogPanel.vue'
import { ref, onMounted, computed, watch } from 'vue'
import { NConfigProvider } from 'naive-ui'
import { naiveTheme, themeOverrides, themeName, setTheme } from './theme'
import { lang, setLang, LANGUAGES, useT } from './i18n'
import TitleControls from './components/TitleControls.vue'
import SettingsView from './views/SettingsView.vue'
import OngoingView from './views/OngoingView.vue'
import MatchHistoryView from './views/MatchHistoryView.vue'
import ToolkitView from './views/ToolkitView.vue'
import PlayerView from './views/PlayerView.vue'
import PlayerTabsBar from './components/PlayerTabsBar.vue'
import RespawnTimer from './components/RespawnTimer.vue'
import { respawnEnabled } from './gameWindows'
import './inGameSend' // 채팅 보내기 단축키를 앱이 켜질 때 등록
import { activePlayer, showMyHistory } from './players'
import logoUrl from './assets/img/pingulee.png'
import { profile, avatar, ready, refresh } from './auth'
import { startPolling, status as lcuStatus } from './lcu'
import './automation'
import './updates'
import { settingsPage } from './navigation'

const t = useT()
const notesOpen = ref(false)
const tab = ref<'history' | 'ongoing' | 'toolkit' | 'settings'>('history')
const maximized = ref(false)

const historyLabel = computed(() => {
  const me = lcuStatus.value.connected ? lcuStatus.value.me : null
  if (!me || !me.name) return t.value('nav.history')
  return me.tag ? `${me.name}#${me.tag}` : me.name
})

// Akari 처럼 클라이언트에 연결되지 않으면 '진행 중인 게임' 탭을 비활성화한다.
const tabs = computed(() => [
  // 클라이언트에 로그인돼 있으면 '닉네임#태그', 아니면 '전적'
  { key: 'history', label: historyLabel.value, disabled: false },
  { key: 'ongoing', label: t.value('nav.ongoing'), disabled: !lcuStatus.value.connected },
  { key: 'toolkit', label: t.value('nav.toolkit'), disabled: !lcuStatus.value.connected },
  { key: 'settings', label: t.value('nav.settings'), disabled: false }
])

// 보고 있던 중에 연결이 끊기면 전적 탭으로 돌아간다.
watch(
  () => lcuStatus.value.connected,
  (connected) => {
    if (!connected && (tab.value === 'ongoing' || tab.value === 'toolkit')) tab.value = 'history'
  }
)

// 오른쪽 위 계정 칩: 설정의 계정 페이지
function openAccount(): void {
  settingsPage.value = 'account'
  tab.value = 'settings'
}

// 헤더 탭: '설정'을 누르면 프로그램 페이지부터
function openTab(key: typeof tab.value): void {
  if (key === 'settings') settingsPage.value = 'program'
  activePlayer.value = null // 플레이어 탭을 보고 있었으면 닫지 않고 일반 탭으로
  tab.value = key
}
// 플레이어 검색·카드에서 나를 열면 내 전적 탭으로
watch(showMyHistory, () => openTab('history'))

function syncTrayLabels(): void {
  window.pinglee.setTrayLabels({ open: t.value('tray.open'), quit: t.value('tray.quit') })
}

// 트레이 최소화 설정 복원 후 메인에 전달.
const minimizeToTray = localStorage.getItem('pinglee.tray')
window.pinglee.setMinimizeToTray(minimizeToTray === null ? true : minimizeToTray === 'true')

watch(lang, syncTrayLabels)

onMounted(async () => {
  maximized.value = await window.pinglee.isMaximized()
  window.pinglee.onMaximizedChange((v) => (maximized.value = v))
  syncTrayLabels()
  await refresh()
  startPolling()
})
</script>

<template>
  <n-config-provider :theme="naiveTheme" :theme-overrides="themeOverrides">
    <div class="shell" :class="{ maximized }">
      <!-- 로그인 전: 로그인 화면 -->
      
      <!-- 로그인 후: 본 화면 -->
      <template v-if="ready">
        <!-- 헤더 -->
        <header class="header titlebar">
          <div class="brand no-drag">
            <img class="logo-img" :src="logoUrl" alt="pingulee" />
            <span class="logo">pingulee</span>
            <span class="ver">v1.0.0</span>
          </div>
          <nav class="tabs no-drag">
            <button
              v-for="item in tabs"
              :key="item.key"
              class="tab"
              :class="{ active: tab === item.key && !activePlayer }"
              :disabled="item.disabled"
              @click="openTab(item.key as typeof tab)"
            >
              {{ item.label }}
            </button>
          </nav>
          <PlayerTabsBar class="no-drag" />
          <div class="spacer" />
          <RespawnTimer v-if="respawnEnabled" class="no-drag" />
          <button class="notes-btn no-drag" :title="t('notes.title')" @click="notesOpen = true">
            <svg viewBox="0 0 24 24" width="19" height="19">
              <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
              <path d="M14 3v5h5M9 13h6M9 17h6M9 9h1" />
            </svg>
          </button>
          <button class="account no-drag" :title="profile?.name || ''" @click="openAccount">
            <img v-if="avatar" :src="avatar" class="account-avatar" alt="" />
            <span v-else class="account-avatar account-fallback" />
            <span class="account-name">{{ profile?.name }}</span>
          </button>
          <TitleControls class="no-drag" />
        </header>

      <!-- 본문 -->
      <main class="body">
        <!-- 열어 둔 플레이어 탭은 화면 상태(불러온 전적 등)를 기억한다 -->
        <KeepAlive :max="8">
          <PlayerView v-if="activePlayer" :key="activePlayer" :puuid="activePlayer" />
        </KeepAlive>

        <template v-if="activePlayer" />
        <MatchHistoryView v-else-if="tab === 'history'" />

        <OngoingView v-else-if="tab === 'ongoing'" />

        <ToolkitView v-else-if="tab === 'toolkit'" />

        <SettingsView
          v-else
          :lang="lang"
          :languages="LANGUAGES"
          :theme-name="themeName"
          @update-lang="setLang"
          @update-theme="setTheme"
        />
        </main>
        <ChangelogPanel v-if="notesOpen" @close="notesOpen = false" />
      </template>
    </div>
  </n-config-provider>
</template>

<style scoped>
.header {
  display: flex;
  align-items: center;
  gap: 18px;
  height: 48px;
  padding: 0 0 0 20px;
  background: var(--header-bg);
  flex: 0 0 auto;
}
.brand {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.logo-img {
  width: 24px;
  height: 24px;
  border-radius: 6px;
}
.logo {
  font-family: 'Comfortaa', sans-serif;
  font-weight: 700;
  font-size: 15px;
  letter-spacing: 0.3px;
}
.ver {
  font-size: 11px;
  color: var(--muted);
  font-weight: 600;
}
.tabs {
  display: flex;
  height: 100%;
  flex-shrink: 0;
}
.tab {
  position: relative;
  border: 0;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 14px;
  padding: 0 14px;
  cursor: pointer;
  /* 창이 좁아도 메뉴 글자가 두 줄로 꺾이지 않게 한다. 긴 소환사 이름은 … 으로 줄인다 */
  white-space: nowrap;
  flex-shrink: 0;
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tab:hover:not(:disabled) {
  color: var(--shell-text);
}
.tab:disabled {
  opacity: 0.35;
  cursor: default;
}
.tab.active {
  color: var(--shell-text);
}
.tab {
  height: 100%;
}
/* Blitz 처럼: 막대는 헤더 맨 아래에 붙고, 위쪽 끝이 둥글며, 위로 은은한 빛이 퍼진다. */
.tab.active::before {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 100%;
  /* Blitz 처럼 막대에서 위로, 글자 전체를 은은하게 비춘다 */
  background: radial-gradient(
    ellipse 50% 100% at 50% 100%,
    rgba(168, 85, 247, 0.38),
    rgba(168, 85, 247, 0.14) 50%,
    transparent 100%
  );
  pointer-events: none;
}
.tab.active {
  text-shadow: 0 0 14px rgba(168, 85, 247, 0.7);
}
/* Blitz 와 같은 크기: 글자 길이와 상관없이 폭 24px · 높이 3px, 가운데 */
.tab.active::after {
  content: '';
  position: absolute;
  left: 50%;
  width: 24px;
  transform: translateX(-50%);
  bottom: 0;
  height: 3px;
  border-radius: 3px 3px 0 0;
  background: #a855f7;
  box-shadow:
    0 0 8px 1px rgba(168, 85, 247, 0.75),
    0 -2px 16px rgba(168, 85, 247, 0.45);
}
.spacer {
  flex: 1;
}
.notes-btn {
  width: 32px;
  height: 32px;
  margin-right: 6px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}
.notes-btn:hover {
  background: var(--row-hover);
}
.notes-btn path {
  stroke: var(--muted);
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
  fill: none;
}
.notes-btn:hover path {
  stroke: var(--shell-text);
}
.account {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  margin-right: 8px;
  padding: 0 10px 0 4px;
  border: 0;
  border-radius: 16px;
  background: transparent;
  color: var(--shell-text);
  font: inherit;
  cursor: pointer;
}
.account:hover {
  background: var(--row-hover);
}
.account-avatar {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  object-fit: cover;
}
.account-fallback {
  background: #5865f2;
}
.account-name {
  font-size: 13px;
  font-weight: 600;
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.body {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
.center-empty {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
}
.muted {
  color: var(--muted);
  font-size: 14px;
}
</style>
