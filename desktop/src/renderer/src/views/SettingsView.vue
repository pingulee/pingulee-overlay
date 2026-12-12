<script setup lang="ts">
import { ref, computed } from 'vue'
import { NSelect, NSwitch } from 'naive-ui'
import { useT, type Lang } from '../i18n'
import ClientList from '../components/ClientList.vue'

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
const page = ref<'program' | 'client' | 'overlay'>('program')

const navItems = computed(() => [
  { key: 'program', label: t.value('settings.program') },
  { key: 'client', label: t.value('settings.client') },
  { key: 'overlay', label: t.value('settings.overlay') }
])

const langOptions = computed(() => props.languages.map((l) => ({ label: l.label, value: l.code })))
const themeOptions = computed(() => [
  { label: t.value('theme.dark'), value: 'dark' },
  { label: t.value('theme.light'), value: 'light' }
])

const autostart = ref(false)
const tray = ref(true)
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
      <template v-if="page === 'program'">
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
      </template>

      <template v-else-if="page === 'client'">
        <ClientList :intro="t('client.intro')" :none="t('client.none')" />
      </template>

      <template v-else>
        <p class="muted">{{ t('settings.overlay') }}</p>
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
</style>
