<script setup lang="ts">
// 진행 중인 게임: 로비·챔피언 선택·게임 중 같이 하는 플레이어 카드 (League Akari 의 Ongoing Game 을 따름)
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { status } from '../lcu'
import { useT } from '../i18n'
import type { OngoingTeams } from '../../../preload/index'
import PlayerCard from '../components/PlayerCard.vue'

const t = useT()
const data = ref<OngoingTeams | null>(null)
let timer: ReturnType<typeof setInterval> | null = null

async function poll(): Promise<void> {
  if (!status.value.connected) return
  const next = await window.pinglee.ongoingTeams()
  // 구성이 같으면 다시 그리지 않는다(카드가 다시 불러오지 않도록)
  if (JSON.stringify(next) !== JSON.stringify(data.value)) data.value = next
}

onMounted(() => {
  void poll()
  timer = setInterval(poll, 3000)
})
onBeforeUnmount(() => timer && clearInterval(timer))
// 단계가 바뀌면(챔피언 선택 시작·게임 시작 등) 다음 차례를 기다리지 않고 바로 다시 읽는다
watch(
  () => [status.value.connected, status.value.phase],
  () => void poll()
)

const phaseLabel = computed(() => t.value('phase.' + (status.value.phase || 'None')))
const live = computed(() => ['ChampSelect', 'GameStart', 'InProgress', 'Reconnect'].includes(status.value.phase || ''))
const teamList = computed(() => Object.entries(data.value?.teams || {}).filter(([, m]) => m.length))

function teamLabel(key: string): string {
  if (key === 'TEAM-100') return t.value('team.blue')
  if (key === 'TEAM-200') return t.value('team.red')
  if (key === 'LOBBY') return t.value('team.lobby')
  return t.value('team.all')
}
</script>

<template>
  <div v-if="!status.connected" class="center">
    <p class="muted">{{ t('ongoing.none') }}</p>
  </div>

  <div v-else class="ongoing">
    <div class="status-row">
      <span class="dot" :class="{ live }" />
      <span class="phase" :class="{ live }">{{ phaseLabel }}</span>
      <span v-if="data?.queue" class="queue">{{ data.queue }}</span>
      <span v-if="data?.mapName" class="queue">· {{ data.mapName }}</span>
    </div>

    <div v-if="!teamList.length" class="center small">
      <p class="muted">{{ t('ongoing.waiting') }}</p>
    </div>

    <div v-if="teamList.length" class="teams">
    <div v-for="[key, members] in teamList" :key="key" class="team">
      <div class="team-label" :class="key">{{ teamLabel(key) }}</div>
      <div class="cards">
        <PlayerCard
          v-for="m in members"
          :key="m.puuid"
          :member="m"
          :self="m.puuid === data?.myPuuid"
          :reload-key="(data?.queue || '') + '|' + (data?.stage || '')"
        />
      </div>
    </div>
    </div>
  </div>
</template>

<style scoped>
.center {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}
.center.small {
  height: 200px;
}
.muted {
  color: var(--muted);
  font-size: 14px;
}
.ongoing {
  padding: 20px 24px;
  height: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.status-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
  flex: 0 0 auto;
}
.dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #8b8f99;
}
.dot.live {
  background: #a855f7;
  box-shadow: 0 0 8px rgba(168, 85, 247, 0.8);
}
.phase {
  font-weight: 700;
  font-size: 16px;
}
.queue {
  color: var(--muted);
  font-size: 13px;
}
/* 상대 팀 자리도 있으니 팀 하나가 늘 세로 절반만 쓴다 */
.teams {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.team {
  display: flex;
  flex-direction: column;
  flex: 0 0 calc(50% - 7px);
  min-height: 0;
}
.team-label {
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
  margin-bottom: 6px;
}
.team-label.TEAM-100 {
  color: #60a5fa;
}
.team-label.TEAM-200 {
  color: #f87171;
}
.cards {
  display: flex;
  gap: 8px;
  overflow: hidden;
  flex: 1;
  min-height: 0;
  padding-bottom: 4px;
}
</style>
