<script setup lang="ts">
// 진행 중: 챔피언 선택 닷지, 게임 후 화면 나가기.
// League Akari(MIT, Copyright (c) 2026 Hanxven) in-process/GameflowInProcess.vue 이식.
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { tk, useRun, askConfirm } from '../../toolkit'

const { t, run } = useRun()
const phase = ref<string | null>(null)

async function refresh(): Promise<void> {
  try {
    phase.value = (await tk<{ phase: string | null }>('progress')).phase
  } catch {
    /* 연결 끊김 등은 다음 차례에 */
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

const inChampSelect = computed(() => phase.value === 'ChampSelect')
const inEndgame = computed(() => ['WaitingForStats', 'PreEndOfGame', 'EndOfGame'].includes(phase.value || ''))

async function dodge(): Promise<void> {
  if (!(await askConfirm(t.value('tk.prog.dodge'), t.value('tk.prog.dodgeConfirm')))) return
  await run(() => tk('dodge'), t.value('tk.done'))
}
function playAgain(): void {
  void run(() => tk('playAgain'), t.value('tk.done'))
}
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
</template>
