<script setup lang="ts">
// 전적 목록: 큐 필터, 더 불러오기, 줄을 누르면 게임 상세(10명). 내 전적과 다른 플레이어 전적이 같이 쓴다.
// 동작은 League Akari(MIT, Hanxven)의 MatchHistoryList / QueueSelect / match-history-card 를 따랐다.
// Akari 는 SGP 로 서버에서 큐를 걸러 오지만, 핑구리는 LCU 로 불러온 게임을 화면에서 거른다.
import { computed, ref, watch } from 'vue'
import { useT } from '../i18n'
import type { HistoryRow } from '../../../preload/players-types'
import { ago, duration, kdaRatio } from '../format'
import GameDetail from './GameDetail.vue'

const props = defineProps<{ puuid: string }>()
const emit = defineEmits<{ visible: [gameIds: number[]] }>()
const t = useT()

const PAGE = 20
const matches = ref<HistoryRow[]>([])
const loading = ref(false)
const loaded = ref(false)
const more = ref(false)
const queue = ref<number | null>(null)
const open = ref<number | null>(null)

async function fetchPage(begin: number, force = false): Promise<void> {
  loading.value = true
  try {
    const page = await window.pinglee.players.history(props.puuid, begin, PAGE, force)
    const seen = new Set(begin === 0 ? [] : matches.value.map((m) => m.gameId))
    const fresh = page.matches.filter((m) => !seen.has(m.gameId))
    matches.value = begin === 0 ? fresh : [...matches.value, ...fresh]
    more.value = page.more
    loaded.value = true
  } finally {
    loading.value = false
  }
}

// 메인이 받아 둔 최근 게임(최대 100판)에서 20판씩 잘라 온다.
let nextBegin = 0
async function reload(force = true): Promise<void> {
  if (loading.value) return
  nextBegin = PAGE
  open.value = null
  await fetchPage(0, force)
}
async function loadMore(): Promise<void> {
  if (loading.value || !more.value) return
  const begin = nextBegin
  nextBegin += PAGE
  await fetchPage(begin)
}

watch(
  () => props.puuid,
  () => {
    matches.value = []
    queue.value = null
    loaded.value = false
    void reload(false)
  },
  { immediate: true }
)

const queues = computed(() => {
  const map = new Map<number, { id: number; name: string; count: number }>()
  for (const m of matches.value) {
    const q = map.get(m.queueId) || { id: m.queueId, name: m.queue || String(m.queueId), count: 0 }
    q.count++
    map.set(m.queueId, q)
  }
  return [...map.values()].sort((a, b) => b.count - a.count)
})

const shown = computed(() =>
  queue.value == null ? matches.value : matches.value.filter((m) => m.queueId === queue.value)
)

watch(
  () => shown.value.map((m) => m.gameId).join(','),
  () => emit('visible', shown.value.map((m) => m.gameId)),
  { immediate: true }
)

function toggle(id: number): void {
  open.value = open.value === id ? null : id
}

defineExpose({ reload, loading })
</script>

<template>
  <div class="match-list">
    <div v-if="queues.length > 1" class="filters">
      <button class="chip" :class="{ on: queue == null }" @click="queue = null">
        {{ t('pl.history.allQueues') }} <span class="n">{{ matches.length }}</span>
      </button>
      <button v-for="q in queues" :key="q.id" class="chip" :class="{ on: queue === q.id }" @click="queue = q.id">
        {{ q.name }} <span class="n">{{ q.count }}</span>
      </button>
    </div>

    <div v-if="loaded && matches.length === 0" class="empty">{{ t('history.none') }}</div>
    <div v-else-if="loaded && shown.length === 0" class="empty">{{ t('pl.history.filterEmpty') }}</div>
    <div v-else-if="!loaded && loading" class="empty">{{ t('history.loading') }}</div>

    <div class="list">
      <template v-for="m in shown" :key="m.gameId">
        <div class="match" :class="[m.result, { open: open === m.gameId }]" @click="toggle(m.gameId)">
          <span class="bar" />
          <div class="champ">
            <img v-if="m.championIcon" :src="m.championIcon" class="champ-icon" alt="" />
            <span v-else class="champ-icon fallback" />
            <div class="spells">
              <img v-for="(s, i) in m.spellIcons" :key="i" :src="s || undefined" class="spell" alt="" />
            </div>
          </div>

          <div class="meta">
            <div class="result-line">
              <span class="result">{{ t('match.' + m.result) }}</span>
              <span class="queue">{{ m.queue }}</span>
            </div>
            <div class="time">{{ ago(m.created) }} · {{ duration(m.duration) }}</div>
          </div>

          <div class="kda">
            <div class="score">
              <b>{{ m.kills }}</b> / <b :class="{ d: m.deaths > 0 }">{{ m.deaths }}</b> / <b>{{ m.assists }}</b>
            </div>
            <div class="ratio">{{ kdaRatio(m.kills, m.deaths, m.assists) }} · CS {{ m.cs }}</div>
          </div>

          <div class="items">
            <template v-for="(it, i) in m.itemIcons" :key="i">
              <img v-if="it" :src="it" class="item" alt="" />
              <span v-else class="item blank" />
            </template>
          </div>
          <svg class="chev" viewBox="0 0 12 12" width="11" height="11"><path d="M3 4.5l3 3 3-3" /></svg>
        </div>
        <GameDetail v-if="open === m.gameId" :game-id="m.gameId" :highlight="puuid" />
      </template>
    </div>

    <div v-if="loaded && matches.length" class="more-row">
      <button v-if="more" class="more" :disabled="loading" @click="loadMore">
        {{ loading ? t('history.loading') : t('pl.history.more') }}
      </button>
      <span v-else class="end">{{ t('pl.history.end') }}</span>
      <span class="count">{{ t('pl.history.loaded', { n: matches.length }) }}</span>
    </div>
  </div>
</template>

<style scoped>
.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
}
.chip {
  height: 28px;
  padding: 0 11px;
  border: 1px solid var(--shell-border);
  border-radius: 14px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.chip:hover {
  color: var(--shell-text);
}
.chip.on {
  color: var(--shell-text);
  border-color: rgba(168, 85, 247, 0.7);
  background: rgba(168, 85, 247, 0.16);
}
.chip .n {
  margin-left: 3px;
  opacity: 0.6;
  font-weight: 500;
}
.empty {
  color: var(--muted);
  padding: 30px 0;
  text-align: center;
}
.list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.match {
  position: relative;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 14px 10px 18px;
  border-radius: 10px;
  background: var(--panel-bg);
  border: 1px solid var(--shell-border);
  overflow: hidden;
  cursor: pointer;
}
.match:hover {
  border-color: rgba(168, 85, 247, 0.35);
}
.match.open {
  border-color: rgba(168, 85, 247, 0.6);
}
.bar {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 4px;
}
.match.win .bar {
  background: #3b82f6;
}
.match.loss .bar {
  background: #ef4444;
}
.match.remake .bar {
  background: #8b8f99;
}
.champ {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
}
.champ-icon {
  width: 44px;
  height: 44px;
  border-radius: 8px;
}
.champ-icon.fallback {
  background: var(--row-hover);
}
.spells {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.spell {
  width: 20px;
  height: 20px;
  border-radius: 4px;
}
.meta {
  width: 190px;
  flex: 0 0 auto;
}
.result-line {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.result {
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
  flex: 0 0 auto;
}
.match.win .result {
  color: #60a5fa;
}
.match.loss .result {
  color: #f87171;
}
.queue {
  min-width: 0;
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.time {
  font-size: 11px;
  color: var(--muted);
  margin-top: 3px;
}
.kda {
  flex: 1;
  min-width: 0;
}
.score {
  font-size: 14px;
}
.score .d {
  color: #f87171;
}
.ratio {
  font-size: 11px;
  color: var(--muted);
  margin-top: 2px;
}
.items {
  display: flex;
  align-items: center;
  gap: 3px;
  flex: 0 0 auto;
}
.item {
  display: block;
  width: 26px;
  height: 26px;
  border-radius: 5px;
}
.item.blank {
  background: var(--row-hover);
}
.chev {
  flex: 0 0 auto;
  transition: transform 0.15s ease;
}
.chev path {
  fill: none;
  stroke: var(--muted);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.match.open .chev {
  transform: rotate(180deg);
}
.more-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  margin: 14px 0 4px;
}
.more {
  height: 34px;
  padding: 0 22px;
  border: 1px solid var(--shell-border);
  border-radius: 8px;
  background: transparent;
  color: var(--shell-text);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.more:hover:not(:disabled) {
  background: var(--row-hover);
  border-color: rgba(168, 85, 247, 0.5);
}
.end,
.count {
  font-size: 12px;
  color: var(--muted);
}
</style>
