<script setup lang="ts">
// 설정 > 자동화 페이지: 자동 수락, 다시 하기, 칭찬.
// 기능은 League Akari(MIT, Copyright (c) 2026 Hanxven) views/automation 을 핑구리 스타일로 옮긴 것이다.
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { NSwitch, NInputNumber, NSelect } from 'naive-ui'
import { useT } from '../../i18n'
import { auto } from '../../automation'
import type { AutoRuntimeState } from '../../../../preload/automation'
import './auto.css'
import '../toolkit/toolkit.css'

const t = useT()

// 메인 프로세스의 자동화 상태(곧 할 자동 수락)를 화면이 열려 있는 동안만 읽는다
const runtime = ref<AutoRuntimeState | null>(null)
const now = ref(Date.now())
let timer: number | null = null
async function refresh(): Promise<void> {
  try {
    runtime.value = await window.pinglee.automation.state()
  } catch {
    /* 무시 */
  }
  now.value = Date.now()
}
onMounted(() => {
  void refresh()
  timer = window.setInterval(refresh, 1000)
})
onBeforeUnmount(() => {
  if (timer !== null) clearInterval(timer)
})

function cancelAccept(): void { void window.pinglee.automation.cancelAccept().then(refresh) }

const honorOptions = computed(() =>
  (['prefer-lobby-member', 'only-lobby-member', 'all-member', 'all-member-including-opponent', 'opt-out'] as const).map(
    (v) => ({ label: t.value('automation.honor.' + v), value: v })
  )
)
</script>

<template>
  <div class="auto-page tk">
    <div v-if="runtime && runtime.gameflow.willAcceptAt > 0" class="row"><div class="label"><div class="title">{{ t('auto.acceptIn', { n: Math.max(0, Math.ceil((runtime.gameflow.willAcceptAt - now) / 1000)) }) }}</div></div><button class="action-btn" @click="cancelAccept">{{ t('auto.cancelAccept') }}</button></div>
    <!-- 게임 흐름 -->
    <div class="group">{{ t('automation.group.gameflow') }}</div>
    <div class="row">
      <div class="label">
        <div class="title">{{ t('auto.accept') }}</div>
        <div class="desc">{{ t('auto.acceptDesc') }}</div>
      </div>
      <n-switch v-model:value="auto.autoAccept" />
    </div>
    <div class="row">
      <div class="label">
        <div class="title">{{ t('auto.delay') }}</div>
        <div class="desc">{{ t('auto.delayDesc') }}</div>
      </div>
      <n-input-number button-placement="both" v-model:value="auto.acceptDelay" class="control small" :min="0" :max="10" :step="1" :disabled="!auto.autoAccept">
        <template #suffix>{{ t('unit.sec') }}</template>
      </n-input-number>
    </div>

    <div class="row">
      <div class="label">
        <div class="title">{{ t('automation.playAgain') }}</div>
        <div class="desc">{{ t('automation.playAgainDesc') }}</div>
      </div>
      <n-switch v-model:value="auto.playAgain" />
    </div>
    <div class="row">
      <div class="label">
        <div class="title">{{ t('automation.honor') }}</div>
        <div class="desc">{{ t('automation.honorDesc') }}</div>
      </div>
      <n-switch v-model:value="auto.autoHonor" />
    </div>
    <div class="row sub">
      <div class="label">
        <div class="title">{{ t('automation.honorStrategy') }}</div>
        <div class="desc">{{ t('automation.honorStrategyDesc') }}</div>
      </div>
      <n-select v-model:value="auto.honorStrategy" class="control wide" :options="honorOptions" :disabled="!auto.autoHonor" />
    </div>
  </div>
</template>
