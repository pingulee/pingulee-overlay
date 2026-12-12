<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { NSelect, NSwitch, NInputNumber } from 'naive-ui'
import { useT, type Lang } from '../i18n'
import ClientList from '../components/ClientList.vue'
import OverlaySettings from '../components/OverlaySettings.vue'
import { profile, avatar, logout } from '../auth'
import { performance } from '../lcu'
import { autoAccept, acceptDelay } from '../automation'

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
const page = ref<'account' | 'program' | 'client' | 'automation' | 'overlay'>('account')

const navItems = computed(() => [
  { key: 'account', label: t.value('settings.account') },
  { key: 'program', label: t.value('settings.program') },
  { key: 'client', label: t.value('settings.client') },
  { key: 'automation', label: t.value('settings.automation') },
  { key: 'overlay', label: t.value('settings.overlay') }
])

const langOptions = computed(() => props.languages.map((l) => ({ label: l.label, value: l.code })))
const themeOptions = computed(() => [
  { label: t.value('theme.dark'), value: 'dark' },
  { label: t.value('theme.light'), value: 'light' }
])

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
        <div class="account-card">
          <img v-if="avatar" :src="avatar" class="avatar" alt="" />
          <span v-else class="avatar fallback" />
          <div class="account-info">
            <div class="account-name">{{ profile?.name }}</div>
            <div class="account-sub">@{{ profile?.username }}</div>
          </div>
        </div>
        <div class="row">
          <div class="label">
            <div class="title">{{ t('account.discord') }}</div>
            <div class="desc">@{{ profile?.username }}</div>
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
      </template>

      <template v-else-if="page === 'client'">
        <ClientList :intro="t('client.intro')" :none="t('client.none')" />
      </template>

      <template v-else-if="page === 'automation'">
        <div class="row">
          <div class="label">
            <div class="title">{{ t('auto.accept') }}</div>
            <div class="desc">{{ t('auto.acceptDesc') }}</div>
          </div>
          <n-switch v-model:value="autoAccept" />
        </div>

        <div class="row">
          <div class="label">
            <div class="title">{{ t('auto.delay') }}</div>
            <div class="desc">{{ t('auto.delayDesc') }}</div>
          </div>
          <n-input-number
            v-model:value="acceptDelay"
            class="control small"
            :min="0"
            :max="10"
            :step="1"
            :disabled="!autoAccept"
          >
            <template #suffix>{{ t('unit.sec') }}</template>
          </n-input-number>
        </div>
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
</style>
