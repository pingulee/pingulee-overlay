<script setup lang="ts">
// 진행 중: 챔피언 선택 닷지, 게임 후 화면 나가기, 챔피언 교체석(칼바람 등).
// League Akari(MIT, Copyright (c) 2026 Hanxven) in-process/GameflowInProcess.vue 와 championBench 이식.
import { ref, computed, onMounted, onUnmounted, reactive } from 'vue'
import { tk, useRun, askConfirm } from '../../toolkit'

const { t, run } = useRun()

interface Progress {
  phase: string | null
  bench: { enabled: boolean; champions: number[]; current: number | null }
}
const state = ref<Progress>({ phase: null, bench: { enabled: false, champions: [], current: null } })
const icons = reactive<Record<number, string | null>>({})
const swapping = ref<number | null>(null)

async function refresh(): Promise<void> {
  try {
    state.value = await tk<Progress>('progress')
  } catch {
    /* 연결 끊김 등은 다음 차례에 */
  }
  const ids = [...state.value.bench.champions, state.value.bench.current || 0]
  for (const id of ids) {
    if (id > 0 && !(id in icons)) {
      icons[id] = null
      void window.pinglee.championIcon(id).then((url) => (icons[id] = url))
    }
  }
}

let timer: number | null = null
onMounted(() => {
  void refresh()
  timer = window.setInterval(refresh, 1500)
})
onUnmounted(() => {
  if (timer !== null) clearInterval(timer)
})

const inChampSelect = computed(() => state.value.phase === 'ChampSelect')
const inEndgame = computed(() => ['WaitingForStats', 'PreEndOfGame', 'EndOfGame'].includes(state.value.phase || ''))

async function dodge(): Promise<void> {
  if (!(await askConfirm(t.value('tk.prog.dodge'), t.value('tk.prog.dodgeConfirm')))) return
  await run(() => tk('dodge'), t.value('tk.done'))
}
function playAgain(): void {
  void run(() => tk('playAgain'), t.value('tk.done'))
}
async function swap(id: number): Promise<void> {
  if (swapping.value) return
  swapping.value = id
  await run(() => tk('benchSwap', id))
  swapping.value = null
  void refresh()
}

const benchNote = computed(() => {
  if (!inChampSelect.value) return t.value('tk.bench.notPhase')
  if (!state.value.bench.enabled) return t.value('tk.bench.notBench')
  if (!state.value.bench.champions.length) return t.value('tk.bench.emptyBench')
  return ''
})
</script>

<template>
  <div class="group">{{ t('tk.prog.group') }}</div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('tk.prog.dodge') }}</div>
      <div class="desc">{{ t('tk.prog.dodgeDesc') }}</div>
    </div>
    <button class="action-btn danger" :disabled="!inChampSelect" @click="dodge">{{ t('tk.prog.dodgeBtn') }}</button>
  </div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('tk.prog.playAgain') }}</div>
      <div class="desc">{{ t('tk.prog.playAgainDesc') }}</div>
    </div>
    <button class="action-btn" :disabled="!inEndgame" @click="playAgain">{{ t('tk.prog.playAgainBtn') }}</button>
  </div>

  <div class="group">{{ t('tk.bench.group') }}</div>
  <div class="row top">
    <div class="label">
      <div class="desc">{{ t('tk.bench.desc') }}</div>
      <div v-if="benchNote" class="desc warn">{{ benchNote }}</div>
      <div v-else class="bench">
        <img
          v-if="state.bench.current"
          class="champ current"
          :src="icons[state.bench.current] || undefined"
          alt=""
        />
        <span v-if="state.bench.current" class="sep" />
        <button
          v-for="id in state.bench.champions"
          :key="id"
          class="champ-btn"
          :disabled="swapping !== null"
          @click="swap(id)"
        >
          <img class="champ" :src="icons[id] || undefined" alt="" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.bench {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 12px;
}
.champ {
  width: 44px;
  height: 44px;
  border-radius: 8px;
  display: block;
  background: var(--row-hover);
}
.champ.current {
  outline: 2px solid #a855f7;
  outline-offset: 2px;
}
.sep {
  width: 1px;
  height: 32px;
  background: var(--shell-border);
  margin: 0 6px;
}
.champ-btn {
  padding: 0;
  border: 0;
  background: transparent;
  border-radius: 8px;
  cursor: pointer;
  transition: transform 0.1s;
}
.champ-btn:hover:not(:disabled) {
  transform: translateY(-2px);
  box-shadow: 0 0 0 2px rgba(168, 85, 247, 0.6);
}
.champ-btn:disabled {
  opacity: 0.6;
  cursor: default;
}
</style>
