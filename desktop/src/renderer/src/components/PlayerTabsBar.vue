<script setup lang="ts">
// 헤더의 플레이어 검색(돋보기)과 열려 있는 플레이어 탭.
// League Akari(MIT, Hanxven)의 player-tabs / 소환사 검색을 핑구리 헤더 탭 모양으로 옮겼다.
import { nextTick, ref } from 'vue'
import { useT } from '../i18n'
import { status } from '../lcu'
import { activePlayer, closePlayer, openPlayer, openPlayers } from '../players'

const t = useT()
const searching = ref(false)
const expanded = ref(false)
const query = ref('')
const message = ref('')
const input = ref<HTMLInputElement | null>(null)

async function expand(): Promise<void> {
  expanded.value = true
  message.value = ''
  await nextTick()
  input.value?.focus()
}

function collapse(): void {
  if (searching.value) return
  if (!query.value) expanded.value = false
  message.value = ''
}

async function submit(): Promise<void> {
  const q = query.value.trim()
  if (!q || searching.value) return
  if (!status.value.connected) {
    message.value = t.value('pl.search.noClient')
    return
  }
  searching.value = true
  message.value = ''
  try {
    const found = await window.pinglee.players.search(q)
    if (!found) {
      message.value = t.value('pl.search.notFound')
      return
    }
    openPlayer(found.puuid, found, status.value.me?.puuid)
    query.value = ''
    expanded.value = false
  } finally {
    searching.value = false
  }
}
</script>

<template>
  <div class="player-bar">
    <div class="search" :class="{ expanded }">
      <button v-if="!expanded" class="icon-btn" :title="t('pl.search.open')" @click="expand">
        <svg viewBox="0 0 24 24" width="17" height="17">
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16 16 4.5 4.5" />
        </svg>
      </button>
      <template v-else>
        <svg class="lens" viewBox="0 0 24 24" width="15" height="15">
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16 16 4.5 4.5" />
        </svg>
        <input
          ref="input"
          v-model="query"
          :placeholder="t('pl.search.placeholder')"
          spellcheck="false"
          @keydown.enter="submit"
          @keydown.esc="((query = ''), collapse())"
          @blur="collapse"
        />
        <span v-if="searching" class="spin" />
      </template>
      <div v-if="message" class="msg">{{ message }}</div>
    </div>

    <button
      v-for="p in openPlayers"
      :key="p.puuid"
      class="ptab"
      :class="{ active: activePlayer === p.puuid }"
      :title="p.tag ? `${p.name}#${p.tag}` : p.name"
      @click="activePlayer = p.puuid"
      @mousedown.middle.prevent="closePlayer(p.puuid)"
    >
      <img v-if="p.icon" :src="p.icon" class="ptab-icon" alt="" />
      <span v-else class="ptab-icon ph" />
      <span class="ptab-name">{{ p.name || '...' }}</span>
      <span class="close" :title="t('pl.tab.close')" @click.stop="closePlayer(p.puuid)">
        <svg viewBox="0 0 12 12" width="9" height="9"><path d="M2 2l8 8M10 2l-8 8" /></svg>
      </span>
    </button>
  </div>
</template>

<style scoped>
.player-bar {
  display: flex;
  align-items: center;
  height: 100%;
  min-width: 0;
  overflow: hidden;
}
.search {
  position: relative;
  display: flex;
  align-items: center;
  height: 30px;
  margin: 0 6px 0 4px;
  border-radius: 8px;
  flex: 0 0 auto;
}
.search.expanded {
  width: 190px;
  padding: 0 8px;
  background: var(--row-hover);
  border: 1px solid var(--shell-border);
}
.search.expanded:focus-within {
  border-color: rgba(168, 85, 247, 0.7);
}
.icon-btn {
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}
.icon-btn:hover {
  background: var(--row-hover);
}
svg circle,
svg path {
  fill: none;
  stroke: var(--muted);
  stroke-width: 2;
  stroke-linecap: round;
}
.icon-btn:hover circle,
.icon-btn:hover path {
  stroke: var(--shell-text);
}
.lens {
  flex: 0 0 auto;
  margin-right: 6px;
}
input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--shell-text);
  font: inherit;
  font-size: 13px;
}
input::placeholder {
  color: var(--muted);
}
.spin {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 2px solid rgba(168, 85, 247, 0.3);
  border-top-color: #a855f7;
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
.msg {
  position: absolute;
  top: 36px;
  left: 0;
  z-index: 20;
  white-space: nowrap;
  font-size: 12px;
  padding: 6px 10px;
  border-radius: 8px;
  background: var(--panel-bg);
  border: 1px solid var(--shell-border);
  color: #f87171;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
}
.ptab {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 100%;
  max-width: 170px;
  padding: 0 6px 0 10px;
  border: 0;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  flex: 0 1 auto;
  min-width: 70px;
}
.ptab:hover {
  color: var(--shell-text);
}
.ptab.active {
  color: var(--shell-text);
  text-shadow: 0 0 14px rgba(168, 85, 247, 0.7);
}
.ptab.active::before {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(
    ellipse 50% 100% at 50% 100%,
    rgba(168, 85, 247, 0.38),
    rgba(168, 85, 247, 0.14) 50%,
    transparent 100%
  );
  pointer-events: none;
}
.ptab.active::after {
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
.ptab-icon {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  flex: 0 0 auto;
}
.ptab-icon.ph {
  background: var(--row-hover);
}
.ptab-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.close {
  width: 16px;
  height: 16px;
  border-radius: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  opacity: 0.6;
}
.close:hover {
  opacity: 1;
  background: var(--row-hover);
}
.close path {
  stroke: currentColor;
  stroke-width: 1.6;
}
</style>
