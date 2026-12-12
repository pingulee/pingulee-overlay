<script setup lang="ts">
import { ref, onMounted } from 'vue'
import type { ClientEntry } from '../../../preload/index'

defineProps<{ intro: string; none: string }>()

const clients = ref<ClientEntry[]>([])
const loaded = ref(false)

onMounted(async () => {
  clients.value = await window.pinglee.listClients()
  loaded.value = true
})

function launch(entry: ClientEntry): void {
  window.pinglee.launchClient(entry)
}
</script>

<template>
  <div class="client-list">
    <p class="intro">{{ intro }}</p>
    <template v-if="loaded && clients.length === 0">
      <p class="muted">{{ none }}</p>
    </template>
    <button v-for="c in clients" :key="c.path" class="row" @click="launch(c)">
      <span class="dot" :class="c.kind" />
      <span class="text">
        <span class="title">{{ c.title }}</span>
        <span class="path">{{ c.path }}</span>
      </span>
      <span class="chev">›</span>
    </button>
  </div>
</template>

<style scoped>
.client-list {
  width: 340px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.intro {
  color: var(--muted);
  font-size: 13px;
  margin: 0 0 6px;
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
  padding: 8px 12px;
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
.dot {
  width: 30px;
  height: 30px;
  border-radius: 7px;
  flex: 0 0 auto;
}
.dot.tcls {
  background: linear-gradient(135deg, #d9a441, #8a5a1a);
}
.dot.wegame {
  background: #1b1d22;
  border: 1px solid #2c7;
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
.chev {
  color: var(--muted);
  font-size: 18px;
}
</style>
