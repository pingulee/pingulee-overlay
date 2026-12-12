<script setup lang="ts">
import { ref, onMounted, watch, computed } from 'vue'
import { status } from '../lcu'
import { useT, lang } from '../i18n'
import type { MatchRow } from '../../../preload/index'
import SummonerCard from '../components/SummonerCard.vue'
import AuraLogo from '../components/AuraLogo.vue'
import ClientList from '../components/ClientList.vue'

const t = useT()
const matches = ref<MatchRow[]>([])
const loading = ref(false)
const loaded = ref(false)

async function load(): Promise<void> {
  if (loading.value) return
  loading.value = true
  try {
    const data = await window.pinglee.lcuMatches(0, 15)
    matches.value = data.matches
    loaded.value = true
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  if (status.value.connected) load()
})
// 연결되면 자동으로 불러온다.
watch(
  () => status.value.connected,
  (c) => {
    if (c && !loaded.value) load()
  }
)

function kda(m: MatchRow): string {
  // 죽지 않았으면 Perfect, 아니면 '2.50:1' 처럼
  if (m.deaths === 0) return m.kills + m.assists > 0 ? 'Perfect' : '0.00:1'
  return ((m.kills + m.assists) / m.deaths).toFixed(2) + ':1'
}

function duration(sec: number): string {
  const mm = Math.floor(sec / 60)
  const ss = sec % 60
  return `${mm}:${ss.toString().padStart(2, '0')}`
}

function ago(createdSec: number): string {
  const diff = Date.now() / 1000 - createdSec
  const locale = lang.value === 'ko' ? 'ko-KR' : lang.value === 'zh' ? 'zh-CN' : 'en-US'
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  if (diff < 3600) return rtf.format(-Math.round(diff / 60), 'minute')
  if (diff < 86400) return rtf.format(-Math.round(diff / 3600), 'hour')
  return rtf.format(-Math.round(diff / 86400), 'day')
}

const resultLabel = computed(() => (m: MatchRow) => t.value('match.' + m.result))
</script>

<template>
  <!-- 클라이언트가 안 켜져 있으면: Python 판처럼 오오라 로고 + 이름 + 버전 + 설치된 클라이언트 -->
  <div v-if="!status.connected" class="startup">
    <AuraLogo :logo-size="120" />
    <div class="brand-title">pingulee</div>
    <div class="brand-ver">v2.0.0</div>
    <ClientList class="clients" :none="t('client.none')" />
  </div>

  <div v-else class="history">
    <div class="head">
      <SummonerCard :status="status" />
      <button class="refresh" :disabled="loading" @click="load">
        {{ loading ? t('history.loading') : t('history.refresh') }}
      </button>
    </div>

    <div v-if="loaded && matches.length === 0" class="empty">{{ t('history.none') }}</div>

    <div class="list">
      <div v-for="m in matches" :key="m.gameId" class="match" :class="m.result">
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
            <span class="result">{{ resultLabel(m) }}</span>
            <span class="queue">{{ m.queue }}</span>
          </div>
          <div class="time">{{ ago(m.created) }} · {{ duration(m.duration) }}</div>
        </div>

        <div class="kda">
          <div class="score">
            <b>{{ m.kills }}</b> / <b :class="{ d: m.deaths > 0 }">{{ m.deaths }}</b> / <b>{{ m.assists }}</b>
          </div>
          <div class="ratio">{{ kda(m) }} · CS {{ m.cs }}</div>
        </div>

        <div class="items">
          <template v-for="(it, i) in m.itemIcons" :key="i">
            <img v-if="it" :src="it" class="item" alt="" />
            <span v-else class="item blank" />
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.startup {
  min-height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px 0 40px;
}
.brand-title {
  font-family: 'Comfortaa', sans-serif;
  font-weight: 700;
  font-size: 30px;
  letter-spacing: 0.5px;
  margin-top: -6px;
}
.brand-ver {
  font-size: 12px;
  color: var(--muted);
  margin-top: 6px;
}
.clients {
  margin-top: 40px;
}
.center {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}
.muted {
  color: var(--muted);
  font-size: 14px;
}
.history {
  padding: 24px 28px;
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
}
.refresh {
  flex: 0 0 auto;
  height: 34px;
  padding: 0 16px;
  border: 1px solid var(--shell-border);
  border-radius: 8px;
  background: transparent;
  color: var(--shell-text);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.refresh:hover:not(:disabled) {
  background: var(--row-hover);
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
</style>
