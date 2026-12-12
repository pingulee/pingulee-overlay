<script setup lang="ts">
import { ref, onMounted } from 'vue'
import type { ClientEntry } from '../../../preload/index'

defineProps<{ intro?: string; none: string }>()

const clients = ref<ClientEntry[]>([])
const loaded = ref(false)

onMounted(async () => {
  clients.value = await window.pinglee.listClients()
  loaded.value = true
})

function launch(entry: ClientEntry): void {
  // 아이콘(data URL)은 보내지 않는다.
  window.pinglee.launchClient({ kind: entry.kind, title: entry.title, path: entry.path })
}
</script>

<template>
  <div class="client-list">
    <p v-if="intro" class="intro">{{ intro }}</p>
    <p v-if="loaded && clients.length === 0" class="muted">{{ none }}</p>
    <button v-for="c in clients" :key="c.path" class="row" :title="c.path" @click="launch(c)">
      <img v-if="c.icon" :src="c.icon" class="icon" alt="" />
      <span v-else class="icon dot" :class="c.kind" />
      <span class="text">
        <span class="title">{{ c.title }}</span>
        <span class="path">{{ c.path }}</span>
      </span>
      <svg class="chev" width="14" height="14" viewBox="0 0 14 14"><path d="M5 3l4 4-4 4" /></svg>
    </button>
  </div>
</template>

<style scoped>
.client-list {
  width: 300px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.intro {
  color: var(--muted);
  font-size: 13px;
  margin: 0 0 8px;
  text-align: center;
}
.muted {
  color: var(--muted);
  font-size: 13px;
  text-align: center;
}
.row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  text-align: left;
}
.row:hover {
  background: var(--row-hover);
}
.icon {
  width: 24px;
  height: 24px;
  flex: 0 0 auto;
  object-fit: contain;
}
.dot {
  border-radius: 6px;
}
.dot.tcls {
  background: linear-gradient(135deg, #d9a441, #8a5a1a);
}
.dot.wegame {
  background: #1b1d22;
}
.dot.riot {
  background: #d13639;
}
.text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}
.title {
  font-weight: 600;
  font-size: 13px;
}
.path {
  font-size: 11px;
  color: var(--muted);
  font-family: Consolas, 'Microsoft YaHei', monospace;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* Akari 처럼 마우스를 올렸을 때만 > 표시 */
.chev {
  flex: 0 0 auto;
  fill: none;
  stroke: var(--muted);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
  opacity: 0;
}
.row:hover .chev {
  opacity: 1;
}
</style>
