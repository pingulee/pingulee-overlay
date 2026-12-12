<script setup lang="ts">
// 진행 중: 챔피언 선택 닷지, 게임 후 화면 나가기, 챔피언 교체석(칼바람 등).
// League Akari(MIT, Copyright (c) 2026 Hanxven) in-process/GameflowInProcess.vue 와 championBench 이식.
import { ref, computed, onMounted, onUnmounted, reactive } from 'vue'
import { NInputNumber, NSwitch } from 'naive-ui'
import { tk, useRun, askConfirm } from '../../toolkit'

const { t, run } = useRun()
const late = ref({ armed: false, at: -1, threshold: 2, error: '' })
async function armLate(enabled: boolean): Promise<void> {
  if (enabled && !await askConfirm('종료 직전 닷지 예약', '챔피언 선택이 끝나기 직전에 나갑니다. 닷지 페널티가 적용됩니다. 예약할까요?')) return
  await run(async () => { late.value = await tk('armLateDodge', enabled, late.value.threshold) })
}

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
    late.value = await tk('lateDodgeState')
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
  <div class="row"><div class="label"><div class="title">종료 직전 닷지 예약</div><div class="desc">이번 챔피언 선택에만 적용됩니다. 연결이 끊기거나 선택 창을 나가면 취소됩니다.</div><div v-if="late.armed" class="desc warn">예약됨 {{ late.at > 0 ? '· ' + Math.max(0, Math.ceil((late.at - Date.now()) / 1000)) + '초 뒤 실행' : '· 최종 준비 단계 대기' }}</div><div v-if="late.error" class="desc warn">{{ late.error }}</div></div><n-input-number style="width:100px" v-model:value="late.threshold" :min="1" :max="10" :disabled="late.armed" /><n-switch :value="late.armed" :disabled="!inChampSelect" @update:value="armLate" /></div>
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
