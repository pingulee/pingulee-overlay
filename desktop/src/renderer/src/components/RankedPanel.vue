<script setup lang="ts">
// 랭크 정보: 큐마다 티어·LP·승패·승률, 지난 시즌·이번 시즌 최고.
// League Akari(MIT, Hanxven)의 RankedPane / ranked.yaml 을 옮겼다.
import { computed } from 'vue'
import { useT } from '../i18n'
import type { PlayerProfile, RankedQueue } from '../../../preload/players-types'
import { TIER_COLORS, tierName } from '../format'

const props = defineProps<{ profile: PlayerProfile }>()
const t = useT()

// 기록이 전혀 없는 큐는 숨긴다.
const rows = computed(() =>
  props.profile.ranked.filter(
    (q) => q.tier || q.ratedTier || q.wins || q.losses || q.prevEndTier || q.highestTier
  )
)

function queueName(q: RankedQueue): string {
  const key = 'pl.queue.' + q.queue
  const name = t.value(key)
  return name === key ? q.queue : name
}
// LCU 는 다른 사람의 패수를 0으로 주는 일이 많다(Akari 는 SGP 로 채움). 그럴 땐 승률을 숨긴다.
function winRate(q: RankedQueue): string {
  const n = q.wins + q.losses
  if (!n || (q.losses === 0 && q.wins > 0)) return ''
  return ' · ' + Math.round((q.wins / n) * 100) + '%'
}
function color(tier: string): string {
  return TIER_COLORS[tier] || 'var(--muted)'
}
</script>

<template>
  <section class="panel">
    <div class="panel-title">{{ t('pl.ranked.title') }}</div>
    <div v-if="!rows.length" class="empty">{{ t('pl.ranked.empty') }}</div>
    <div v-for="q in rows" :key="q.queue" class="queue">
      <div class="q-head">
        <span class="q-name">{{ queueName(q) }}</span>
        <span v-if="q.provisional && !q.tier" class="prov">{{ t('pl.ranked.provisional') }}</span>
      </div>
      <div class="q-main">
        <span v-if="q.tier" class="tier" :style="{ color: color(q.tier) }">
          {{ tierName(q.tier, q.division) }} <span class="lp">{{ q.lp }} LP</span>
        </span>
        <span v-else-if="q.ratedTier" class="tier" :style="{ color: color(q.ratedTier) }">
          {{ tierName(q.ratedTier) }} <span class="lp">{{ q.ratedRating }} {{ t('pl.ranked.rating') }}</span>
        </span>
        <span v-else class="tier muted">{{ t('pl.ranked.unranked') }}</span>
        <span v-if="q.wins + q.losses" class="wl">
          {{ q.wins }}{{ t('match.winShort') }}<template v-if="q.losses"> {{ q.losses }}{{ t('match.lossShort') }}</template>{{ winRate(q) }}
        </span>
      </div>
      <div v-if="q.highestTier || q.prevEndTier || q.prevHighestTier" class="q-sub">
        <span v-if="q.highestTier">
          {{ t('pl.ranked.highest') }}
          <b :style="{ color: color(q.highestTier) }">{{ tierName(q.highestTier, q.highestDivision) }}</b>
        </span>
        <span v-if="q.prevEndTier">
          {{ t('pl.ranked.prevEnd') }}
          <b :style="{ color: color(q.prevEndTier) }">{{ tierName(q.prevEndTier, q.prevEndDivision) }}</b>
        </span>
        <span v-if="q.prevHighestTier && q.prevHighestTier !== q.prevEndTier">
          {{ t('pl.ranked.prevHighest') }}
          <b :style="{ color: color(q.prevHighestTier) }">{{ tierName(q.prevHighestTier, q.prevHighestDivision) }}</b>
        </span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.panel {
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--panel-bg);
  border: 1px solid var(--shell-border);
}
.panel-title {
  font-weight: 700;
  font-size: 14px;
  margin-bottom: 8px;
}
.empty {
  color: var(--muted);
  font-size: 12px;
}
.queue + .queue {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--shell-border);
}
.q-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--muted);
}
.prov {
  font-size: 10px;
  padding: 0 5px;
  border-radius: 4px;
  background: var(--row-hover);
}
.q-main {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-top: 2px;
}
.tier {
  font-weight: 700;
  font-size: 14px;
}
.tier.muted {
  color: var(--muted);
  font-weight: 600;
}
.lp {
  font-size: 12px;
  font-weight: 600;
  color: var(--shell-text);
  opacity: 0.85;
}
.wl {
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
}
.q-sub {
  display: flex;
  flex-direction: column;
  gap: 1px;
  margin-top: 4px;
  font-size: 11px;
  color: var(--muted);
}
.q-sub b {
  font-weight: 600;
}
</style>
