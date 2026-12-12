<script setup lang="ts">
// 도구 탭: 왼쪽 메뉴(설정 화면과 같은 모양)로 페이지를 나눈다.
// League Akari(MIT, Copyright (c) 2026 Hanxven)의 toolkit 화면을 핑구리 스타일로 옮긴 것.
import { computed } from 'vue'
import { useT } from '../i18n'
import { toolkitPage, type ToolkitPage } from '../toolkit'
import ServerTools from '../components/toolkit/ServerTools.vue'
import ClientUxSettings from '../components/toolkit/ClientUxSettings.vue'
import LobbyTools from '../components/toolkit/LobbyTools.vue'
import ProgressTools from '../components/toolkit/ProgressTools.vue'
import ClaimTools from '../components/toolkit/ClaimTools.vue'
import LootTools from '../components/toolkit/LootTools.vue'
import FriendTools from '../components/toolkit/FriendTools.vue'
import ToolkitOverlays from '../components/toolkit/ToolkitOverlays.vue'
import '../components/toolkit/toolkit.css'

const t = useT()
const pages: ToolkitPage[] = ['lobby', 'progress', 'claim', 'loot', 'friends', 'servers', 'client']
const navItems = computed(() => pages.map((key) => ({ key, label: ({servers:'서버 직접 조회',client:'클라이언트'} as Record<string,string>)[key] || t.value('tk.page.' + key) })))
</script>

<template>
  <div class="toolkit">
    <aside class="nav">
      <button
        v-for="item in navItems"
        :key="item.key"
        class="nav-item"
        :class="{ active: toolkitPage === item.key }"
        @click="toolkitPage = item.key"
      >
        {{ item.label }}
      </button>
    </aside>

    <div class="content tk">
      <LobbyTools v-if="toolkitPage === 'lobby'" />
      <ProgressTools v-else-if="toolkitPage === 'progress'" />
      <ClaimTools v-else-if="toolkitPage === 'claim'" />
      <LootTools v-else-if="toolkitPage === 'loot'" />
      <FriendTools v-else-if="toolkitPage === 'friends'" />
      <ServerTools v-else-if="toolkitPage === 'servers'" />
      <ClientUxSettings v-else />
    </div>
    <ToolkitOverlays />
  </div>
</template>

<style scoped>
.toolkit {
  display: flex;
  height: 100%;
}
.nav {
  overflow-y: auto;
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
  min-width: 0;
  padding: 24px 28px;
  overflow: auto;
}
</style>
