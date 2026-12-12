<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { NConfigProvider } from 'naive-ui'
import { naiveTheme, themeOverrides, themeName, setTheme } from './theme'
import { lang, setLang, LANGUAGES, useT } from './i18n'
import TitleControls from './components/TitleControls.vue'
import SettingsView from './views/SettingsView.vue'
import ClientList from './components/ClientList.vue'
import logoUrl from './assets/img/pingulee.png'

const t = useT()
const tab = ref<'history' | 'ongoing' | 'settings'>('history')
const maximized = ref(false)

const tabs = computed(() => [
  { key: 'history', label: t.value('nav.history') },
  { key: 'ongoing', label: t.value('nav.ongoing') },
  { key: 'settings', label: t.value('nav.settings') }
])

onMounted(async () => {
  maximized.value = await window.pinglee.isMaximized()
  window.pinglee.onMaximizedChange((v) => (maximized.value = v))
})
</script>

<template>
  <n-config-provider :theme="naiveTheme" :theme-overrides="themeOverrides">
    <div class="shell" :class="{ maximized }">
      <!-- 헤더 -->
      <header class="header titlebar">
        <div class="brand no-drag">
          <img class="logo-img" :src="logoUrl" alt="pinglee" />
          <span class="logo">pinglee</span>
          <span class="ver">v2.0.0</span>
        </div>
        <nav class="tabs no-drag">
          <button
            v-for="item in tabs"
            :key="item.key"
            class="tab"
            :class="{ active: tab === item.key }"
            @click="tab = item.key as typeof tab"
          >
            {{ item.label }}
          </button>
        </nav>
        <div class="spacer" />
        <TitleControls class="no-drag" />
      </header>

      <!-- 본문 -->
      <main class="body">
        <section v-if="tab === 'history'" class="center-empty">
          <ClientList :intro="t('client.intro')" :none="t('client.none')" />
        </section>

        <section v-else-if="tab === 'ongoing'" class="center-empty">
          <p class="muted">{{ t('ongoing.none') }}</p>
        </section>

        <SettingsView
          v-else
          :lang="lang"
          :languages="LANGUAGES"
          :theme-name="themeName"
          @update-lang="setLang"
          @update-theme="setTheme"
        />
      </main>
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
}
.logo-img {
  width: 24px;
  height: 24px;
  border-radius: 6px;
}
.logo {
  font-family: 'Comfortaa', sans-serif;
  font-weight: 700;
  font-size: 18px;
  letter-spacing: 0.5px;
}
.ver {
  font-size: 11px;
  color: var(--muted);
  font-weight: 600;
}
.tabs {
  display: flex;
  height: 100%;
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
}
.tab:hover {
  color: var(--shell-text);
}
.tab.active {
  color: var(--shell-text);
}
.tab.active::after {
  content: '';
  position: absolute;
  left: 14px;
  right: 14px;
  bottom: 8px;
  height: 2px;
  border-radius: 2px;
  background: #a855f7;
}
.spacer {
  flex: 1;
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
