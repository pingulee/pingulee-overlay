<script setup lang="ts">
import { hidePlayerNames, playerName, playerTitle } from '../privacy'
// 전적 요약: 평균 KDA·킬 관여율·피해/골드 비중·분당 CS·연승/연패·챔피언, 자주 같은 팀·자주 만난 상대.
// League Akari(MIT, Hanxven)의 SummaryPane / RecentlyPlayers 를 옮겼다(Akari 점수는 빼고).
import { ref, watch } from 'vue'
import { useT } from '../i18n'
import { status } from '../lcu'
import { openPlayer } from '../players'
import type { PlayerSummary, RelatedPlayer } from '../../../preload/players-types'
import { pct } from '../format'

const props = defineProps<{ puuid: string; gameIds: number[] }>()
const t = useT()
const data = ref<PlayerSummary | null>(null)
const loading = ref(false)

let seq = 0
let timer: ReturnType<typeof setTimeout> | null = null
watch(
  () => props.puuid + '|' + props.gameIds.join(','),
  () => {
    if (timer) clearTimeout(timer)
    // 더 불러오기·필터를 연달아 누를 때 한 번만 계산한다.
    timer = setTimeout(async () => {
      const mine = ++seq
      if (!props.gameIds.length) {
        data.value = null
        loading.value = false
        return
      }
      loading.value = true
      try {
        const result = await window.pinglee.players.summary(props.puuid, [...props.gameIds])
        if (mine === seq) data.value = result
      } catch {
        if (mine === seq) data.value = null
      } finally {
        if (mine === seq) loading.value = false
      }
    }, 250)
  },
  { immediate: true }
)

function open(p: RelatedPlayer): void {
  openPlayer(p.puuid, { name: p.name, tag: p.tag, icon: p.icon }, status.value.me?.puuid)
}
function wrColor(w: number | null): string {
  if (w == null) return 'var(--muted)'
  return w >= 0.6 ? '#22c55e' : w >= 0.5 ? '#60a5fa' : '#f87171'
}
</script>

<template>
  <section class="panel">
    <div class="panel-title">
      {{ t('pl.summary.title') }}
      <span v-if="data && data.games" class="based">{{ t('pl.summary.basedOn', { n: data.games }) }}</span>
    </div>
    <div v-if="!data && loading" class="empty">{{ t('pl.summary.loading') }}</div>
    <div v-else-if="!data || !data.games" class="empty">{{ t('pl.summary.empty') }}</div>
    <template v-else>
      <div class="stat">
        <span class="k">{{ t('pl.summary.winLose') }}</span>
        <span class="v">
          {{ data.wins }}{{ t('match.winShort') }} {{ data.losses }}{{ t('match.lossShort') }}
          <b :style="{ color: wrColor(data.winRate) }">{{ data.winRate != null ? pct(data.winRate) : '-' }}</b>
          <span v-if="data.streak" class="streak" :class="data.streak.win ? 'w' : 'l'">
            {{ t(data.streak.win ? 'pl.summary.winStreak' : 'pl.summary.loseStreak', { n: data.streak.count }) }}
          </span>
        </span>
      </div>
      <div class="stat" :title="`${data.kills} / ${data.deaths} / ${data.assists}`">
        <span class="k">{{ t('pl.summary.avgKda') }}</span>
        <span class="v">{{ data.avgKda.toFixed(2) }}</span>
      </div>
      <div class="stat">
        <span class="k">{{ t('pl.summary.avgKp') }}</span>
        <span class="v">{{ pct(data.avgKp) }}</span>
      </div>
      <div class="stat">
        <span class="k">{{ t('pl.summary.avgDmg') }}</span>
        <span class="v">{{ pct(data.avgDamageShare) }}</span>
      </div>
      <div class="stat">
        <span class="k">{{ t('pl.summary.avgTaken') }}</span>
        <span class="v">{{ pct(data.avgTakenShare) }}</span>
      </div>
      <div class="stat">
        <span class="k">{{ t('pl.summary.avgGold') }}</span>
        <span class="v">{{ pct(data.avgGoldShare) }}</span>
      </div>
      <div class="stat">
        <span class="k">{{ t('pl.summary.avgCs') }}</span>
        <span class="v">{{ data.avgCsPerMin.toFixed(1) }}</span>
      </div>

      <div class="sub-title">{{ t('pl.summary.champions') }}</div>
      <div class="champs">
        <div
          v-for="c in data.champions"
          :key="c.championId"
          class="champ"
          :title="`${c.kills} / ${c.deaths} / ${c.assists}`"
        >
          <img v-if="c.icon" :src="c.icon" alt="" />
          <span v-else class="ph" />
          <span class="c-games">{{ t('pl.summary.games', { n: c.games }) }}</span>
          <span class="c-wr" :style="{ color: wrColor(c.wins / c.games) }">{{ pct(c.wins / c.games) }}</span>
        </div>
      </div>

      <template v-for="side in ['teammates', 'opponents'] as const" :key="side">
        <template v-if="data[side].length">
          <div class="sub-title">{{ t('pl.summary.' + side) }}</div>
          <div v-for="p in data[side]" :key="p.puuid" class="rel">
            <img v-if="p.icon" :src="p.icon" class="rel-icon" alt="" />
            <span v-else class="rel-icon ph" />
            <span class="rel-name" :title="playerTitle(p.name, p.tag, p.puuid)" @click="open(p)">
              {{ playerName(p.name, p.puuid) }}<span v-if="!hidePlayerNames" class="rel-tag">#{{ p.tag }}</span>
            </span>
            <span class="rel-wl">{{ p.wins }}{{ t('match.winShort') }} {{ p.losses }}{{ t('match.lossShort') }}</span>
          </div>
        </template>
      </template>
    </template>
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
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-weight: 700;
  font-size: 14px;
  margin-bottom: 8px;
}
.based {
  font-size: 11px;
  font-weight: 500;
  color: var(--muted);
}
.empty {
  color: var(--muted);
  font-size: 12px;
}
.stat {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  padding: 2px 0;
}
.k {
  font-size: 12px;
  color: var(--muted);
}
.v {
  font-size: 13px;
  text-align: right;
}
.streak {
  margin-left: 4px;
  font-size: 11px;
  font-weight: 700;
  padding: 0 5px;
  border-radius: 4px;
}
.streak.w {
  background: rgba(59, 130, 246, 0.2);
  color: #93c5fd;
}
.streak.l {
  background: rgba(239, 68, 68, 0.2);
  color: #fca5a5;
}
.sub-title {
  margin: 12px 0 6px;
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
}
.champs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.champ {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
}
.champ img,
.champ .ph {
  width: 30px;
  height: 30px;
  border-radius: 6px;
  background: var(--row-hover);
}
.c-games {
  font-size: 10px;
  color: var(--muted);
}
.c-wr {
  font-size: 11px;
  font-weight: 700;
}
.rel {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px 0;
}
.rel-icon {
  width: 18px;
  height: 18px;
  border-radius: 4px;
  flex: 0 0 auto;
}
.rel-icon.ph {
  background: var(--row-hover);
}
.rel-name {
  min-width: 0;
  flex: 1;
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}
.rel-name:hover {
  color: #c084fc;
}
.rel-tag {
  font-size: 11px;
  color: var(--muted);
  margin-left: 2px;
}
.rel-wl {
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
}
</style>
