<script setup lang="ts">
// 자동 픽·밴 편집기: 모드 묶음별, 포지션별 픽/밴 목록과 옵션.
// League Akari(MIT, Copyright (c) 2026 Hanxven) views/automation/AutoSelectEditor.vue 를 옮김.
import { ref, computed, watch } from 'vue'
import { NSwitch, NSelect, NInputNumber } from 'naive-ui'
import { useT } from '../../i18n'
import { auto, pickConfig, banConfig, emptyPick, emptyBan } from '../../automation'
import OrderedChampionList from './OrderedChampionList.vue'
import type { AutoRuntimeState } from '../../../../preload/automation'

const props = defineProps<{ runtime: AutoRuntimeState | null }>()
const t = useT()

// Akari 내장 모드 묶음 (메인 프로세스 automation/shared.ts SELECT_GROUPS 와 같은 순서)
const GROUPS: { id: string; positions: string[]; extraPicks: number[] }[] = [
  { id: 'ranked', positions: ['top', 'jungle', 'middle', 'bottom', 'utility'], extraPicks: [] },
  { id: 'normal', positions: ['default'], extraPicks: [] },
  { id: 'aram', positions: ['default'], extraPicks: [] },
  { id: 'cherry', positions: ['default'], extraPicks: [-3] },
  { id: 'urf', positions: ['default'], extraPicks: [] },
  { id: 'oneforall', positions: ['default'], extraPicks: [] },
  { id: 'ultbook', positions: ['default'], extraPicks: [] },
  { id: 'bot', positions: ['default'], extraPicks: [] },
  { id: 'custom', positions: ['top', 'jungle', 'middle', 'bottom', 'utility'], extraPicks: [] }
]

const selected = ref(props.runtime?.select.activeGroupId || 'ranked')
const group = computed(() => GROUPS.find((g) => g.id === selected.value) || GROUPS[0])
// 처음 여는 모드는 빈 설정을 만들어 둔다 (예전에 저장한 설정에 빠진 포지션도 채운다)
watch(
  selected,
  (id) => {
    const p = pickConfig(id)
    const b = banConfig(id)
    for (const pos of ['default', ...group.value.positions]) {
      if (!p.champions[pos]) p.champions[pos] = []
      if (!b.champions[pos]) b.champions[pos] = []
    }
  },
  { immediate: true }
)
const pick = computed(() => auto.pickConfig[selected.value] || emptyPick())
const ban = computed(() => auto.banConfig[selected.value] || emptyBan())
const isBenchMode = computed(() => ['aram', 'urf', 'cherry'].includes(selected.value))

const strategyOptions = computed(() =>
  (['just-show', 'show-and-lock-in', 'lock-in-immediately'] as const).map((v) => ({
    label: t.value('automation.strategy.' + v),
    value: v
  }))
)

function positionLabel(p: string): string {
  return t.value('automation.pos.' + p)
}

const active = computed(() => props.runtime?.select.activeGroupId || null)
const inChampSelect = computed(() => Boolean(props.runtime?.select.inChampSelect))
const tempDisabled = computed(() => Boolean(props.runtime?.select.temporarilyDisabled))
async function toggleTemp(): Promise<void> {
  await window.pinglee.automation.temporarilyDisable(!tempDisabled.value)
}
</script>

<template>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('automation.selectMode') }}</div>
      <div class="desc">{{ t('automation.selectModeDesc') }}</div>
    </div>
  </div>
  <div class="chips mode-chips">
    <button
      v-for="g in GROUPS"
      :key="g.id"
      class="auto-chip"
      :class="{ active: selected === g.id }"
      @click="selected = g.id"
    >
      {{ t('automation.group.' + g.id) }}
      <span v-if="active === g.id" class="live" />
    </button>
  </div>

  <div v-if="inChampSelect" class="row">
    <div class="label">
      <div class="title">{{ t('automation.tempDisabled') }}</div>
      <div class="desc">{{ t('automation.tempDisabledDesc') }}</div>
    </div>
    <button class="action-btn" @click="toggleTemp">
      {{ tempDisabled ? t('automation.tempEnable') : t('automation.tempDisable') }}
    </button>
  </div>

  <!-- 자동 픽 -->
  <div class="subgroup">{{ t('automation.pick') }}</div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('automation.pick') }} · {{ t('automation.group.' + selected) }}</div>
      <div class="desc">{{ t('automation.pickDesc') }}</div>
    </div>
    <n-switch v-model:value="pick.enabled" />
  </div>
  <div v-for="p in group.positions" :key="'pick-' + p" class="row">
    <div class="label">
      <div class="title">
        {{ t('automation.pickChampions') }}<template v-if="p !== 'default'"> · {{ positionLabel(p) }}</template>
      </div>
      <div class="desc">{{ t('automation.pickChampionsDesc') }}</div>
    </div>
    <OrderedChampionList
      v-model="pick.champions[p]"
      :title="t('automation.list.pickTitle') + (p !== 'default' ? ' · ' + positionLabel(p) : '')"
      :extra-ids="group.extraPicks"
    />
  </div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('automation.showIntent') }}</div>
      <div class="desc">{{ t('automation.showIntentDesc') }}</div>
    </div>
    <n-switch v-model:value="pick.showIntent" :disabled="!pick.enabled" />
  </div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('automation.ignoreIntent') }}</div>
      <div class="desc">{{ t('automation.ignoreIntentDesc') }}</div>
    </div>
    <n-switch v-model:value="pick.ignoreIntent" :disabled="!pick.enabled" />
  </div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('automation.strategy') }}</div>
      <div class="desc">{{ t('automation.strategyDesc') }}</div>
    </div>
    <n-select v-model:value="pick.strategy" class="control wide" :options="strategyOptions" :disabled="!pick.enabled" />
  </div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('automation.selectDelay') }}</div>
      <div class="desc">{{ t('automation.selectDelayDesc') }}</div>
    </div>
    <n-input-number v-model:value="pick.delaySeconds" class="control small" :min="0" :step="1" :disabled="!pick.enabled">
      <template #suffix>{{ t('unit.sec') }}</template>
    </n-input-number>
  </div>

  <template v-if="isBenchMode">
    <div class="subgroup">{{ t('automation.bench') }}</div>
    <div class="row">
      <div class="label">
        <div class="title">{{ t('automation.benchDelay') }}</div>
        <div class="desc">{{ t('automation.benchDelayDesc') }}</div>
      </div>
      <n-input-number
        v-model:value="pick.benchSwapAccumulatedDelaySeconds"
        class="control small"
        :min="0"
        :step="0.1"
        :disabled="!pick.enabled"
      >
        <template #suffix>{{ t('unit.sec') }}</template>
      </n-input-number>
    </div>
    <div class="row">
      <div class="label">
        <div class="title">{{ t('automation.benchFirst') }}</div>
        <div class="desc">{{ t('automation.benchFirstDesc') }}</div>
      </div>
      <n-switch v-model:value="pick.benchSelectFirstAvailableChampion" :disabled="!pick.enabled" />
    </div>
    <div class="row">
      <div class="label">
        <div class="title">{{ t('automation.benchTrade') }}</div>
        <div class="desc">{{ t('automation.benchTradeDesc') }}</div>
      </div>
      <n-switch v-model:value="pick.benchHandleTradeEnabled" :disabled="!pick.enabled" />
    </div>
  </template>

  <!-- 자동 밴 -->
  <div class="subgroup">{{ t('automation.ban') }}</div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('automation.ban') }} · {{ t('automation.group.' + selected) }}</div>
      <div class="desc">{{ t('automation.banDesc') }}</div>
    </div>
    <n-switch v-model:value="ban.enabled" />
  </div>
  <div v-for="p in group.positions" :key="'ban-' + p" class="row">
    <div class="label">
      <div class="title">
        {{ t('automation.banChampions') }}<template v-if="p !== 'default'"> · {{ positionLabel(p) }}</template>
      </div>
      <div class="desc">{{ t('automation.banChampionsDesc') }}</div>
    </div>
    <OrderedChampionList
      v-model="ban.champions[p]"
      :title="t('automation.list.banTitle') + (p !== 'default' ? ' · ' + positionLabel(p) : '')"
      :extra-ids="[-1]"
    />
  </div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('automation.strategy') }}</div>
      <div class="desc">{{ t('automation.strategyDesc') }}</div>
    </div>
    <n-select v-model:value="ban.strategy" class="control wide" :options="strategyOptions" :disabled="!ban.enabled" />
  </div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('automation.selectDelay') }}</div>
      <div class="desc">{{ t('automation.selectDelayDesc') }}</div>
    </div>
    <n-input-number v-model:value="ban.delaySeconds" class="control small" :min="0" :step="1" :disabled="!ban.enabled">
      <template #suffix>{{ t('unit.sec') }}</template>
    </n-input-number>
  </div>
</template>

<style scoped>
.mode-chips {
  padding: 4px 0 16px;
  border-bottom: 1px solid var(--shell-border);
}
</style>
