<script setup lang="ts">
import { computed } from 'vue'
import { status } from '../lcu'
import { useT } from '../i18n'
import SummonerCard from '../components/SummonerCard.vue'

const t = useT()

const phaseLabel = computed(() => {
  const p = status.value.phase || 'None'
  return t.value('phase.' + p)
})

const inGame = computed(() =>
  ['ChampSelect', 'GameStart', 'InProgress', 'Reconnect'].includes(status.value.phase || '')
)
</script>

<template>
  <div v-if="!status.connected" class="center">
    <p class="muted">{{ t('ongoing.none') }}</p>
  </div>

  <div v-else class="ongoing">
    <div class="status-row">
      <span class="dot" :class="{ live: inGame }" />
      <span class="connected">{{ t('ongoing.connected') }}</span>
      <span class="phase" :class="{ live: inGame }">{{ phaseLabel }}</span>
    </div>
    <div class="card">
      <SummonerCard :status="status" />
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
.muted {
  color: var(--muted);
  font-size: 14px;
}
.ongoing {
  padding: 28px 32px;
}
.status-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 22px;
}
.dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #3bd16f;
}
.dot.live {
  background: #a855f7;
  box-shadow: 0 0 0 4px rgba(168, 85, 247, 0.2);
}
.connected {
  font-size: 13px;
  color: var(--muted);
}
.phase {
  font-size: 13px;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 12px;
  background: var(--row-hover);
}
.phase.live {
  background: rgba(168, 85, 247, 0.18);
  color: #c488fb;
}
.card {
  padding: 22px;
  border-radius: 12px;
  background: var(--panel-bg);
  border: 1px solid var(--shell-border);
}
</style>
