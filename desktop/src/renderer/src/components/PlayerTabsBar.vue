<script setup lang="ts">
import { playerName, playerTitle } from '../privacy'
// 헤더에 열려 있는 플레이어 탭.
// League Akari(MIT, Hanxven)의 player-tabs / 소환사 검색을 핑구리 헤더 탭 모양으로 옮겼다.
import { useT } from '../i18n'
import { activePlayer, closePlayer, openPlayers } from '../players'

const t = useT()
</script>

<template>
  <div class="player-bar">
    <button
      v-for="p in openPlayers"
      :key="p.puuid"
      class="ptab"
      :class="{ active: activePlayer === p.puuid }"
      :title="playerTitle(p.name, p.tag, p.puuid)"
      @click="activePlayer = p.puuid"
      @mousedown.middle.prevent="closePlayer(p.puuid)"
    >
      <img v-if="p.icon" :src="p.icon" class="ptab-icon" alt="" />
      <span v-else class="ptab-icon ph" />
      <span class="ptab-name">{{ playerName(p.name, p.puuid) }}</span>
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
