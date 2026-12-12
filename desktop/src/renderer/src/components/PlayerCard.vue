<script setup lang="ts">
// 진행 중인 게임의 플레이어 카드 (League Akari 의 PlayerInfoCard 배치를 따름)
import { computed, ref, watch } from 'vue'
import type { PlayerInfo, RankEntry, TeamMember } from '../../../preload/index'
import { useT } from '../i18n'

const props = defineProps<{ member: TeamMember; self: boolean }>()
const t = useT()

const info = ref<PlayerInfo | null>(null)
const loading = ref(true)
const champIcon = ref<string | null>(null)

async function load(force = false): Promise<void> {
  loading.value = true
  info.value = await window.pinglee.ongoingPlayer(props.member.puuid, force)
  loading.value = false
}

watch(() => props.member.puuid, () => void load(), { immediate: true })
watch(
  () => props.member.championId,
  async (id) => {
    champIcon.value = id ? await window.pinglee.championIcon(id) : null
  },
  { immediate: true }
)

// 'EMERALD I 86' → 'EMRD I 86' (Akari 와 같은 짧은 표기)
const SHORT: Record<string, string> = {
  IRON: 'I',
  BRONZE: 'B',
  SILVER: 'S',
  GOLD: 'G',
  PLATINUM: 'P',
  EMERALD: 'EMRD',
  DIAMOND: 'D',
  MASTER: 'M',
  GRANDMASTER: 'GM',
  CHALLENGER: 'C'
}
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
function rank(e: RankEntry | null): string {
  if (!e) return 'N/A'
  return [SHORT[e.tier] || e.tier, e.division, e.lp].filter((x) => x !== '').join(' ')
}

const winColor = computed(() => {
  const w = info.value?.winRate
  if (w == null) return 'var(--muted)'
  return w >= 60 ? '#22c55e' : w >= 50 ? '#60a5fa' : '#f87171'
})

function date(sec: number): string {
  const d = new Date(sec * 1000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
</script>

<template>
  <div class="card" :class="{ self }">
    <div class="head">
      <div class="avatar">
        <img v-if="info?.icon" :src="info.icon" alt="" />
        <span v-else class="ph" />
        <span v-if="info?.level" class="lv">{{ info.level }}</span>
      </div>
      <div class="who">
        <div class="name-line" :title="info ? `${info.name}#${info.tag}` : ''">
          <span class="name">{{ info?.name || (loading ? '...' : '?') }}</span>
          <span v-if="info?.tag" class="tag">#{{ info.tag }}</span>
        </div>
        <div class="ranks">
          <span :style="{ color: TIER_COLORS[info?.solo?.tier || ''] || 'var(--muted)' }">{{ rank(info?.solo || null) }}</span>
          <span :style="{ color: TIER_COLORS[info?.flex?.tier || ''] || 'var(--muted)' }">{{ rank(info?.flex || null) }}</span>
        </div>
      </div>
      <img v-if="champIcon" :src="champIcon" class="champ" alt="" />
    </div>

    <div class="stats">
      <span class="wr" :style="{ color: winColor }">{{ info?.winRate != null ? info.winRate + '%' : '-' }}</span>
      <span class="wl">({{ info?.wins ?? 0 }}{{ t('match.winShort') }} {{ info?.losses ?? 0 }}{{ t('match.lossShort') }})</span>
      <span class="sep" />
      <span class="kda">{{ info?.kda != null ? info.kda.toFixed(2) : '-' }}</span>
      <span class="kda-label">KDA</span>
    </div>

    <div class="tags">
      <span v-if="self" class="tag-chip self">{{ t('ongoing.self') }}</span>
      <span v-if="member.position" class="tag-chip">{{ t('pos.' + member.position) }}</span>
      <span v-if="info?.privacy" class="tag-chip">{{ t('ongoing.private') }}</span>
    </div>

    <div class="matches">
      <div v-if="loading && !info" class="empty">{{ t('history.loading') }}</div>
      <div v-else-if="info && !info.matches.length" class="empty">{{ t('history.none') }}</div>
      <div v-for="m in info?.matches || []" :key="m.gameId" class="m" :class="m.result">
        <img v-if="m.championIcon" :src="m.championIcon" class="m-champ" alt="" />
        <div class="m-info">
          <div class="m-queue">{{ m.queue }}</div>
          <div class="m-date">{{ date(m.created) }}</div>
        </div>
        <div class="m-kda">{{ m.kills }} / {{ m.deaths }} / {{ m.assists }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.card {
  width: 240px;
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--shell-border);
  border-radius: 10px;
  background: var(--panel-bg);
  padding: 10px;
  min-height: 0;
}
.card.self {
  border-color: rgba(168, 85, 247, 0.55);
}
.head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.avatar {
  position: relative;
  width: 40px;
  height: 40px;
  flex: 0 0 auto;
}
.avatar img,
.avatar .ph {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  display: block;
  background: var(--row-hover);
}
.lv {
  position: absolute;
  right: -6px;
  bottom: -4px;
  font-size: 10px;
  font-weight: 700;
  padding: 0 4px;
  line-height: 14px;
  border-radius: 6px;
  background: #0b1a24;
  border: 1px solid #2f8fb3;
  color: #fff;
}
.who {
  min-width: 0;
  flex: 1;
}
.name-line {
  display: flex;
  gap: 4px;
  align-items: baseline;
  white-space: nowrap;
  overflow: hidden;
}
.name {
  font-weight: 700;
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tag {
  font-size: 11px;
  color: var(--muted);
}
.ranks {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 600;
  margin-top: 2px;
}
.champ {
  width: 30px;
  height: 30px;
  border-radius: 6px;
  flex: 0 0 auto;
}
.stats {
  display: flex;
  align-items: baseline;
  gap: 4px;
  margin-top: 8px;
  font-size: 12px;
}
.wr {
  font-weight: 700;
  font-size: 14px;
}
.wl,
.kda-label {
  color: var(--muted);
  font-size: 10px;
}
.sep {
  flex: 1;
}
.kda {
  font-weight: 700;
}
.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
  min-height: 18px;
}
.tag-chip {
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--row-hover);
  color: var(--muted);
}
.tag-chip.self {
  background: rgba(168, 85, 247, 0.25);
  color: #d8b4fe;
}
.matches {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  overflow-y: auto;
  min-height: 0;
  flex: 1;
}
.empty {
  color: var(--muted);
  font-size: 11px;
  text-align: center;
  padding: 12px 0;
}
.m {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 6px;
  border-radius: 5px;
  background: var(--row-hover);
  border-left: 3px solid #8b8f99;
}
.m.win {
  border-left-color: #3b82f6;
  background: rgba(59, 130, 246, 0.1);
}
.m.loss {
  border-left-color: #ef4444;
  background: rgba(239, 68, 68, 0.1);
}
.m-champ {
  width: 22px;
  height: 22px;
  border-radius: 4px;
}
.m-info {
  flex: 1;
  min-width: 0;
}
.m-queue {
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.m-date {
  font-size: 10px;
  color: var(--muted);
}
.m-kda {
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}
.matches::-webkit-scrollbar {
  width: 4px;
}
.matches::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.15);
  border-radius: 2px;
}
.matches::-webkit-scrollbar-track {
  background: transparent;
}
</style>
