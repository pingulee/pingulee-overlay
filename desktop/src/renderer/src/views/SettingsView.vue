<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { NSelect, NSwitch, NInputNumber } from 'naive-ui'
import { useT, type Lang } from '../i18n'
import { settingsPage } from '../navigation'
import OverlaySettings from '../components/OverlaySettings.vue'
import ClientUxSettings from '../components/toolkit/ClientUxSettings.vue'
import { profile, avatar, logout } from '../auth'
import { performance, status } from '../lcu'
import AutomationSettings from '../components/automation/AutomationSettings.vue'
import InGameSendSettings from '../components/InGameSendSettings.vue'
import { autoUpdate, updateStatus, checkNow } from '../updates'
import {
  terminateEnabled,
  terminateShortcut,
  shortcutFailed,
  windowWidth,
  windowHeight,
  toAccelerator
} from '../clientTools'

// 스트리머 모드: 게임 오버레이를 녹화·방송 화면에서 숨긴다 (오버레이 설정의 capture_protection)
const streamerMode = ref(true)
window.pinglee.overlaySettings().then((s) => (streamerMode.value = s.prefs.capture_protection))
async function setStreamerMode(value: boolean): Promise<void> {
  streamerMode.value = (await window.pinglee.setOverlayPrefs({ capture_protection: value })).capture_protection
}

const props = defineProps<{
  lang: Lang
  languages: { code: Lang; label: string }[]
  themeName: 'dark' | 'light'
}>()

const emit = defineEmits<{
  (e: 'update-lang', value: Lang): void
  (e: 'update-theme', value: 'dark' | 'light'): void
}>()

const t = useT()
// 헤더에서 정한 페이지(설정 탭: 프로그램, 계정 칩: 계정)
const page = settingsPage

const navItems = computed(() => [
  { key: 'account', label: t.value('settings.account') },
  { key: 'program', label: t.value('settings.program') },
  { key: 'client', label: t.value('settings.client') },
  { key: 'automation', label: t.value('settings.automation') },
  { key: 'chat', label: t.value('settings.chat') },
  { key: 'overlay', label: t.value('settings.overlay') }
])

const langOptions = computed(() => props.languages.map((l) => ({ label: l.label, value: l.code })))
const themeOptions = computed(() => [
  { label: t.value('theme.dark'), value: 'dark' },
  { label: t.value('theme.light'), value: 'light' }
])

// 업데이트 상태 문구
const updateText = computed(() => {
  const s = updateStatus.value
  if (!s) return ''
  switch (s.state) {
    case 'checking':
      return t.value('update.checking')
    case 'latest':
      return t.value('update.latest')
    case 'available':
      return t.value('update.available', { v: s.latest || '' })
    case 'downloading':
      return t.value('update.downloading', { p: s.percent })
    case 'ready':
      return t.value('update.ready', { v: s.latest || '' })
    case 'error':
      return t.value('update.error')
    case 'dev':
      return s.latest ? t.value('update.devLatest', { v: s.latest }) : t.value('update.latest')
    default:
      return ''
  }
})
const updateBusy = computed(() => ['checking', 'downloading'].includes(updateStatus.value?.state || ''))

function updateAction(): void {
  const s = updateStatus.value?.state
  if (s === 'ready') window.pinglee.updateInstall()
  else if (s === 'available') window.pinglee.updateDownload()
  else void checkNow()
}
const updateButton = computed(() => {
  const s = updateStatus.value?.state
  if (s === 'ready') return t.value('update.restart')
  if (s === 'available') return t.value('update.download')
  return t.value('update.check')
})

// ---- 클라이언트 ----
const recording = ref(false)
function startRecording(): void {
  recording.value = true
  const onKey = (e: KeyboardEvent): void => {
    e.preventDefault()
    if (e.code === 'Escape') return stop()
    const acc = toAccelerator(e)
    if (!acc) return // 조합키만 눌렀으면 계속 기다린다
    terminateShortcut.value = acc
    stop()
  }
  const stop = (): void => {
    recording.value = false
    window.removeEventListener('keydown', onKey, true)
  }
  window.addEventListener('keydown', onKey, true)
}

const settingsLock = ref<boolean | null>(null)
const lockBusy = ref(false)
async function refreshLock(): Promise<void> {
  settingsLock.value = await window.pinglee.getSettingsLock()
}
async function toggleLock(v: boolean): Promise<void> {
  lockBusy.value = true
  settingsLock.value = await window.pinglee.setSettingsLock(v)
  lockBusy.value = false
}
watch(
  [() => page.value, () => status.value.connected],
  ([p]) => {
    if (p === 'client') void refreshLock()
  },
  { immediate: true }
)

const fixResult = ref('')
const fixBusy = ref(false)
async function fixWindow(): Promise<void> {
  fixBusy.value = true
  const r = await window.pinglee.fixClientWindow(windowWidth.value, windowHeight.value)
  fixResult.value = r === 'ok' ? '' : t.value('client.fix.' + r)
  fixBusy.value = false
}

const autostart = ref(localStorage.getItem('pinglee.autostart') === 'true')
const tray = ref(localStorage.getItem('pinglee.tray') !== 'false')

watch(tray, (v) => {
  localStorage.setItem('pinglee.tray', String(v))
  window.pinglee.setMinimizeToTray(v)
})
watch(autostart, (v) => {
  localStorage.setItem('pinglee.autostart', String(v))
  window.pinglee.setAutostart(v)
})
</script>

<template>
  <div class="settings">
    <aside class="nav">
      <button
        v-for="item in navItems"
        :key="item.key"
        class="nav-item"
        :class="{ active: page === item.key }"
        @click="page = item.key as typeof page"
      >
        {{ item.label }}
      </button>
    </aside>

    <div class="content">
      <template v-if="page === 'account'">
        <!-- 프로필과 Discord 계정을 한 줄로: 아바타 · 이름 · @아이디 · 로그아웃 -->
        <div class="account-card">
          <img v-if="avatar" :src="avatar" class="avatar" alt="" />
          <span v-else class="avatar fallback" />
          <div class="account-info">
            <div class="account-name">{{ profile?.name }}</div>
            <div class="account-sub">@{{ profile?.username }}</div>
          </div>
          <button class="signout" @click="logout">{{ t('account.signout') }}</button>
        </div>
      </template>

      <template v-else-if="page === 'program'">
        <div class="row">
          <div class="label">
            <div class="title">{{ t('settings.language') }}</div>
            <div class="desc">{{ t('settings.languageDesc') }}</div>
          </div>
          <n-select
            class="control"
            :value="lang"
            :options="langOptions"
            @update:value="(v: Lang) => emit('update-lang', v)"
          />
        </div>

        <div class="row">
          <div class="label">
            <div class="title">{{ t('settings.theme') }}</div>
            <div class="desc">{{ t('settings.themeDesc') }}</div>
          </div>
          <n-select
            class="control"
            :value="themeName"
            :options="themeOptions"
            @update:value="(v: 'dark' | 'light') => emit('update-theme', v)"
          />
        </div>

        <div class="row">
          <div class="label">
            <div class="title">{{ t('settings.autostart') }}</div>
            <div class="desc">{{ t('settings.autostartDesc') }}</div>
          </div>
          <n-switch v-model:value="autostart" />
        </div>

        <div class="row">
          <div class="label">
            <div class="title">{{ t('settings.tray') }}</div>
            <div class="desc">{{ t('settings.trayDesc') }}</div>
          </div>
          <n-switch v-model:value="tray" />
        </div>

        <div class="row">
          <div class="label">
            <div class="title">{{ t('settings.performance') }}</div>
            <div class="desc">{{ t('settings.performanceDesc') }}</div>
          </div>
          <n-switch v-model:value="performance" />
        </div>

        <div class="row">
          <div class="label">
            <div class="title">{{ t('overlay.capture') }}</div>
            <div class="desc">{{ t('overlay.captureDesc') }}</div>
          </div>
          <n-switch :value="streamerMode" @update:value="setStreamerMode" />
        </div>

        <div class="row">
          <div class="label">
            <div class="title">{{ t('update.auto') }}</div>
            <div class="desc">{{ t('update.autoDesc') }}</div>
          </div>
          <n-switch v-model:value="autoUpdate" />
        </div>

        <div class="row">
          <div class="label">
            <div class="title">{{ t('update.version') }} v{{ updateStatus?.current || '' }}</div>
            <div class="desc" :class="{ ready: updateStatus?.state === 'ready' }">{{ updateText }}</div>
          </div>
          <button class="action-btn" :disabled="updateBusy" @click="updateAction">{{ updateButton }}</button>
        </div>
      </template>

      <!-- 클라이언트 설정: 나중에 채울 자리 (설치된 클라이언트 목록은 전적 탭 시작 화면에 있음) -->
      <template v-else-if="page === 'client'">
        <div class="group">{{ t('client.game') }}</div>
        <div class="row" :class="{ parent: terminateEnabled }">
          <div class="label">
            <div class="title">{{ t('client.terminate') }}</div>
            <div class="desc">{{ t('client.terminateDesc') }}</div>
          </div>
          <n-switch v-model:value="terminateEnabled" />
        </div>

        <!-- 켜져 있을 때만 하위 항목으로 단축키를 보여 준다 -->
        <div v-if="terminateEnabled" class="row child">
          <div class="label">
            <div class="title">{{ t('client.shortcut') }}</div>
            <div class="desc">{{ t('client.shortcutDesc') }}</div>
            <div v-if="shortcutFailed && terminateEnabled && terminateShortcut" class="desc warn">
              {{ t('client.shortcutFailed') }}
            </div>
          </div>
          <span v-if="terminateShortcut && !recording" class="kbd">{{ terminateShortcut }}</span>
          <button class="action-btn" :class="{ on: recording }" @click="startRecording">
            {{ recording ? t('client.recording') : t('client.select') }}
          </button>
          <button class="link-btn" :disabled="!terminateShortcut" @click="terminateShortcut = null">
            {{ t('client.unset') }}
          </button>
        </div>

        <div class="row">
          <div class="label">
            <div class="title">{{ t('client.lock') }}</div>
            <div class="desc">{{ t('client.lockDesc') }}</div>
            <div v-if="settingsLock === null" class="desc warn">{{ t('client.needClient') }}</div>
          </div>
          <n-switch
            :value="!!settingsLock"
            :disabled="settingsLock === null"
            :loading="lockBusy"
            @update:value="toggleLock"
          />
        </div>

        <div class="group">{{ t('client.ux') }}</div>
        <div class="row">
          <div class="label">
            <div class="title">{{ t('client.fixWindow') }}</div>
            <div class="desc">{{ t('client.fixWindowDesc') }}</div>
            <div v-if="fixResult" class="desc warn">{{ fixResult }}</div>
          </div>
          <n-input-number v-model:value="windowWidth" class="control size" :min="800" :max="7680" :show-button="false">
            <template #prefix>W</template>
          </n-input-number>
          <n-input-number v-model:value="windowHeight" class="control size" :min="450" :max="4320" :show-button="false">
            <template #prefix>H</template>
          </n-input-number>
          <button class="action-btn" :disabled="fixBusy || !status.connected" @click="fixWindow">
            {{ t('client.adjust') }}
          </button>
        </div>
        <!-- UX 다시 시작·끄기·띄우기, 클라이언트 종료 (Akari toolkit 이식) -->
        <ClientUxSettings />
      </template>

      <!-- 자동화: 게임 흐름·자동 픽밴·챔피언 자동 설정·기타 (components/automation) -->
      <template v-else-if="page === 'automation'">
        <AutomationSettings />
      </template>

      <!-- 채팅 보내기: 고정 문구·팀 전적 요약 (components/InGameSendSettings.vue) -->
      <template v-else-if="page === 'chat'">
        <InGameSendSettings />
      </template>

      <template v-else>
        <OverlaySettings />
      </template>
    </div>
  </div>
</template>

<style scoped>
.settings {
  display: flex;
  height: 100%;
}
.nav {
  width: 230px;
  flex: 0 0 auto;
  background: var(--nav-bg);
  padding: 16px 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.nav-item {
  text-align: left;
  border: 0;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 14px;
  padding: 10px 12px;
  border-radius: 8px;
  cursor: pointer;
}
.nav-item:hover {
  background: var(--row-hover);
  color: var(--shell-text);
}
.nav-item.active {
  background: var(--row-hover);
  color: var(--shell-text);
  font-weight: 600;
}
.content {
  flex: 1;
  padding: 24px 28px;
  overflow: auto;
}
.row {
  display: flex;
  align-items: center;
  gap: 20px;
  padding: 18px 0;
  border-bottom: 1px solid var(--shell-border);
}
.label {
  flex: 1;
}
.title {
  font-size: 14px;
  font-weight: 600;
}
.desc {
  font-size: 12px;
  color: var(--muted);
  margin-top: 3px;
}
.control {
  width: 140px;
  flex: 0 0 auto;
}
.muted {
  color: var(--muted);
}
.account-card {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 6px 0 22px;
  border-bottom: 1px solid var(--shell-border);
}
.account-info {
  flex: 1;
  min-width: 0;
}
.avatar {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  object-fit: cover;
}
.avatar.fallback {
  background: #5865f2;
}
.account-name {
  font-size: 18px;
  font-weight: 700;
}
.account-sub {
  font-size: 13px;
  color: var(--muted);
  margin-top: 2px;
}
.signout {
  flex: 0 0 auto;
  height: 34px;
  padding: 0 16px;
  border: 0;
  border-radius: 8px;
  background: #f0143c;
  color: #fff;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.signout:hover {
  background: #d0102f;
}
.control.small {
  width: 120px;
}
.group {
  font-size: 13px;
  font-weight: 700;
  color: var(--muted);
  margin: 26px 0 2px;
}
.group:first-child {
  margin-top: 4px;
}
.warn {
  color: #f59e0b;
}
.kbd {
  font-size: 12px;
  font-weight: 600;
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid var(--shell-border);
  background: var(--row-hover);
  white-space: nowrap;
}
.action-btn.on {
  border-color: #a855f7;
  color: #d8b4fe;
}
.control.size {
  width: 96px;
}
.link-btn {
  background: none;
  border: 0;
  color: var(--muted);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  padding: 4px;
}
.link-btn:hover:not(:disabled) {
  color: var(--text);
}
.link-btn:disabled {
  opacity: 0.4;
  cursor: default;
}
.action-btn {
  flex: 0 0 auto;
  height: 34px;
  padding: 0 16px;
  border: 1px solid var(--shell-border);
  border-radius: 8px;
  background: transparent;
  color: var(--shell-text);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.action-btn:hover:not(:disabled) {
  background: var(--row-hover);
}
.action-btn:disabled {
  opacity: 0.5;
  cursor: default;
}
.desc.ready {
  color: #22c55e;
}
</style>
