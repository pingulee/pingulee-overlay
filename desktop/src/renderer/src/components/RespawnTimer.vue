<script setup lang="ts">
// 부활 타이머 (League Akari 의 RespawnTimerItem 을 따름): 게임 중 내가 죽어 있을 때만 헤더에 남은 시간을 보여 준다.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { RespawnInfo } from '../../../preload/index'
import { useT } from '../i18n'

const t = useT()
const info = ref<RespawnInfo>({ isDead: false, timeLeft: 0, totalTime: 0 })
const receivedAt = ref(Date.now())
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | null = null

function apply(next: RespawnInfo): void {
  info.value = next
  receivedAt.value = Date.now()
}

onMounted(async () => {
  window.pinglee.onRespawn(apply)
  apply(await window.pinglee.respawn())
  // 게임 데이터는 0.4초마다 오지만, 숫자는 그 사이에도 부드럽게 줄인다.
  timer = setInterval(() => (now.value = Date.now()), 200)
})
onBeforeUnmount(() => timer && clearInterval(timer))

const left = computed(() => Math.max(0, info.value.timeLeft - (now.value - receivedAt.value) / 1000))
const ratio = computed(() => (info.value.totalTime > 0 ? Math.min(1, left.value / info.value.totalTime) : 0))
const R = 9
const C = 2 * Math.PI * R
</script>

<template>
  <div v-if="info.isDead" class="respawn" :title="t('respawn.title')">
    <svg viewBox="0 0 24 24" width="22" height="22">
      <circle cx="12" cy="12" :r="R" class="track" />
      <circle
        cx="12"
        cy="12"
        :r="R"
        class="bar"
        :stroke-dasharray="C"
        :stroke-dashoffset="C * (1 - ratio)"
        transform="rotate(-90 12 12)"
      />
    </svg>
    <span class="sec">{{ Math.ceil(left) }}</span>
    <span class="label">{{ t('respawn.label') }}</span>
  </div>
</template>

<style scoped>
.respawn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px 3px 6px;
  border-radius: 999px;
  background: rgba(248, 113, 113, 0.12);
  border: 1px solid rgba(248, 113, 113, 0.35);
  white-space: nowrap;
}
.track {
  fill: none;
  stroke: rgba(248, 113, 113, 0.2);
  stroke-width: 2.5;
}
.bar {
  fill: none;
  stroke: #f87171;
  stroke-width: 2.5;
  stroke-linecap: round;
  transition: stroke-dashoffset 0.2s linear;
}
.sec {
  font-size: 14px;
  font-weight: 700;
  color: #fca5a5;
  font-variant-numeric: tabular-nums;
}
.label {
  font-size: 12px;
  color: var(--muted);
}
</style>
