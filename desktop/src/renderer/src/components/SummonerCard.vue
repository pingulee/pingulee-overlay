<script setup lang="ts">
import { hidePlayerNames, playerName } from '../privacy'
import { computed, ref } from 'vue'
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

const copied=ref(false)
async function copyId():Promise<void>{if(!props.status.me)return;await navigator.clipboard.writeText(props.status.me.puuid);copied.value=true;setTimeout(()=>copied.value=false,2000)}
const me = computed(() => props.status.me)

// Python 판 level_ring_avatar 와 같이: 아이콘 둘레에 하늘색 경험치 고리, 아래쪽에서 시계 방향으로 찬다.
const RING_R = 34
const RING_LEN = 2 * Math.PI * RING_R
const xpPct = computed(() => Math.max(0, Math.min(100, Math.round(me.value?.xp ?? 0))))
const ringOffset = computed(() => RING_LEN * (1 - xpPct.value / 100))
</script>

<template>
  <div v-if="me" class="summoner">
    <div class="avatar" :title="me.xp != null ? `${t('unit.level')} ${me.level} · ${xpPct}%` : ''">
      <svg class="ring" viewBox="0 0 76 76">
        <circle cx="38" cy="38" :r="RING_R" class="ring-bg" />
        <circle
          v-if="me.xp != null"
          cx="38"
          cy="38"
          :r="RING_R"
          class="ring-fill"
          :stroke-dasharray="RING_LEN"
          :stroke-dashoffset="ringOffset"
        />
      </svg>
      <img v-if="me.icon" :src="me.icon" class="icon" alt="" />
      <span v-else class="icon fallback" />
      <span v-if="me.level" class="level-badge">{{ me.level }}</span>
    </div>
    <div class="info">
      <div class="name-line">
        <span class="name">{{ playerName(me.name, me.puuid) }}</span>
        <span v-if="me.tag && !hidePlayerNames" class="tag">#{{ me.tag }}</span><button class="copy-id" @click="copyId">{{ copied ? '복사됨' : '고유 번호 복사' }}</button>
      </div>
      <div class="sub">
        <span class="level">{{ t('unit.level') }} {{ me.level }}</span>
        <span v-if="me.xp != null" class="xp">
          <span class="xp-bar"><span class="xp-fill" :style="{ width: xpPct + '%' }" /></span>
          {{ xpPct }}%
        </span>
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
.copy-id{border:1px solid var(--shell-border);background:transparent;color:var(--muted);padding:3px 7px;border-radius:6px;font:inherit;font-size:11px;cursor:pointer;}
.summoner {
  display: flex;
  align-items: center;
  gap: 16px;
}
.avatar {
  position: relative;
  width: 76px;
  height: 80px;
  flex: 0 0 auto;
}
.ring {
  position: absolute;
  left: 0;
  top: 0;
  width: 76px;
  height: 76px;
  /* 아래쪽(6시)에서 시작해 시계 방향 */
  transform: rotate(90deg);
}
.ring-bg {
  fill: none;
  stroke: #0b1a24;
  stroke-width: 5;
}
.ring-fill {
  fill: none;
  stroke: #3fc3f0;
  stroke-width: 3.5;
  transition: stroke-dashoffset 0.4s ease;
}
.icon {
  position: absolute;
  left: 7px;
  top: 7px;
  width: 62px;
  height: 62px;
  border-radius: 50%;
  object-fit: cover;
}
.level-badge {
  position: absolute;
  left: 50%;
  bottom: 0;
  transform: translateX(-50%);
  padding: 0 7px;
  line-height: 17px;
  font-size: 11px;
  font-weight: 700;
  color: #fff;
  background: #0b1a24;
  border: 1px solid #2f8fb3;
  border-radius: 8px;
  white-space: nowrap;
}
.xp {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #3fc3f0;
  font-weight: 600;
}
.xp-bar {
  width: 60px;
  height: 4px;
  border-radius: 2px;
  background: #0b1a24;
  overflow: hidden;
}
.xp-fill {
  display: block;
  height: 100%;
  background: #3fc3f0;
  border-radius: 2px;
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
  align-items: center;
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
