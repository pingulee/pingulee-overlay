<script setup lang="ts">
// 다른 플레이어의 전적 화면 (헤더의 플레이어 탭).
// 배치는 League Akari(MIT, Hanxven)의 PlayerTab(왼쪽: 랭크·요약·태그, 오른쪽: 전적)을 따랐다.
import { computed, ref, watch } from 'vue'
import { useT } from '../i18n'
import type { LcuStatus } from '../../../preload/index'
import type { PlayerProfile } from '../../../preload/players-types'
import { openPlayers } from '../players'
import SummonerCard from '../components/SummonerCard.vue'
import MatchList from '../components/MatchList.vue'
import RankedPanel from '../components/RankedPanel.vue'
import SummaryPanel from '../components/SummaryPanel.vue'
import PlayerNote from '../components/PlayerNote.vue'

defineOptions({ name: 'PlayerView' })
const props = defineProps<{ puuid: string }>()
const t = useT()

const profile = ref<PlayerProfile | null>(null)
const failed = ref(false)
const loading = ref(false)
const visibleIds = ref<number[]>([])
const list = ref<InstanceType<typeof MatchList> | null>(null)

async function loadProfile(): Promise<void> {
  loading.value = true
  failed.value = false
  try {
    const p = await window.pinglee.players.profile(props.puuid)
    profile.value = p
    failed.value = !p
    // 탭 이름·아이콘도 최신으로
    const tab = openPlayers.value.find((x) => x.puuid === props.puuid)
    if (p && tab) Object.assign(tab, { name: p.name, tag: p.tag, icon: p.icon })
  } finally {
    loading.value = false
  }
}
watch(() => props.puuid, loadProfile, { immediate: true })

async function refresh(): Promise<void> {
  await Promise.all([loadProfile(), list.value?.reload()])
}

// SummonerCard 는 내 상태(LcuStatus) 모양을 받으므로 맞춰 준다.
const asStatus = computed<LcuStatus | null>(() => {
  const p = profile.value
  if (!p) return null
  return {
    connected: true,
    phase: null,
    me: { name: p.name, tag: p.tag, level: p.level, xp: p.xp, region: p.region, icon: p.icon, puuid: p.puuid },
    solo: p.solo,
    flex: p.flex
  }
})
</script>

<template>
  <div class="player">
    <div v-if="failed && !profile" class="center">
      <p class="muted">{{ t('pl.loadFail') }}</p>
      <button class="refresh" @click="loadProfile">{{ t('history.refresh') }}</button>
    </div>
    <template v-else>
      <div class="head">
        <div class="who">
          <SummonerCard v-if="asStatus" :status="asStatus" />
          <div v-else class="muted">{{ t('history.loading') }}</div>
          <span v-if="profile?.privacy" class="private">{{ t('pl.private') }}</span>
        </div>
        <button class="refresh" :disabled="loading" @click="refresh">
          {{ loading ? t('history.loading') : t('history.refresh') }}
        </button>
      </div>

      <div class="cols">
        <aside class="side">
          <RankedPanel v-if="profile" :profile="profile" />
          <SummaryPanel :puuid="puuid" :game-ids="visibleIds" />
          <PlayerNote v-if="profile" :puuid="puuid" :name="profile.name" :tag="profile.tag" />
        </aside>
        <section class="main">
          <MatchList ref="list" :puuid="puuid" @visible="(ids) => (visibleIds = ids)" />
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.player {
  padding: 24px 28px;
}
.center {
  min-height: 300px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
}
.muted {
  color: var(--muted);
  font-size: 14px;
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
  min-height: 80px;
}
.who {
  display: flex;
  align-items: center;
  gap: 12px;
}
.private {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 5px;
  background: rgba(239, 68, 68, 0.18);
  color: #f87171;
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
.cols {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}
.side {
  width: 270px;
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.main {
  flex: 1;
  min-width: 0;
}
</style>
