<script setup lang="ts">
import { computed } from 'vue'
import type { LcuStatus, RankEntry } from '../../../preload/index'
import { useT } from '../i18n'

const props = defineProps<{ status: LcuStatus }>()
const t = useT()

const TIER_COLORS: Record<string, string> = {
  IRON: '#8c7b75',
  BRONZE: '#c07d4a',
  SILVER: '#9aa4af',
  GOLD: '#e6b54a',
  PLATINUM: '#4fc1b6',
  EMERALD: '#3bd16f',
  DIAMOND: '#8b6cf6',
  MASTER: '#b44be1',
  GRANDMASTER: '#ef4444',
  CHALLENGER: '#f4c874'
}

function rankText(entry: RankEntry | null): string {
  if (!entry) return t.value('rank.unranked')
  const tier = entry.tier.charAt(0) + entry.tier.slice(1).toLowerCase()
  return `${tier} ${entry.division} · ${entry.lp} ${t.value('unit.lp')}`.replace('  ', ' ')
}

const me = computed(() => props.status.me)
</script>

<template>
  <div v-if="me" class="summoner">
    <img v-if="me.icon" :src="me.icon" class="icon" alt="" />
    <span v-else class="icon fallback" />
    <div class="info">
      <div class="name-line">
        <span class="name">{{ me.name }}</span>
        <span v-if="me.tag" class="tag">#{{ me.tag }}</span>
      </div>
      <div class="sub">
        <span class="level">{{ t('unit.level') }} {{ me.level }}</span>
        <span v-if="me.region" class="region">{{ me.region }}</span>
      </div>
      <div class="ranks">
        <span class="rank" :style="{ color: TIER_COLORS[status.solo?.tier || ''] || 'var(--muted)' }">
          {{ t('rank.solo') }} · {{ rankText(status.solo) }}
        </span>
        <span class="rank" :style="{ color: TIER_COLORS[status.flex?.tier || ''] || 'var(--muted)' }">
          {{ t('rank.flex') }} · {{ rankText(status.flex) }}
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.summoner {
  display: flex;
  align-items: center;
  gap: 16px;
}
.icon {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  object-fit: cover;
  flex: 0 0 auto;
}
.icon.fallback {
  background: var(--row-hover);
}
.info {
  min-width: 0;
}
.name-line {
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.name {
  font-size: 20px;
  font-weight: 700;
}
.tag {
  font-size: 13px;
  color: var(--muted);
}
.sub {
  display: flex;
  gap: 10px;
  margin-top: 2px;
  font-size: 12px;
  color: var(--muted);
}
.ranks {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 8px;
  font-size: 12px;
  font-weight: 600;
}
</style>
