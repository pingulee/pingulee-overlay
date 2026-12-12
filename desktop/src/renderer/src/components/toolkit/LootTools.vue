<script setup lang="ts">
// 전리품: 같은 종류의 조각을 한 번에 분해한다 (확인 창을 거친다).
// League Akari(MIT, Copyright (c) 2026 Hanxven) loot-tools/LootTools.vue 와 lol-loot API 를 바탕으로 했다.
// (Akari 쪽은 개발 중 화면이라, 분해 동작은 lol-loot 레시피 호출로 새로 채웠다.)
import { ref, onMounted, watch } from 'vue'
import { NSwitch } from 'naive-ui'
import { tk, useRun, askConfirm, flash } from '../../toolkit'
import { status } from '../../lcu'

const { t, run } = useRun()

interface Summary {
  kind: string
  count: number
  kinds: number
  unowned: number
  unownedCount: number
  value: number
  currency: string
}
interface LootData {
  summary: Summary[]
  currencies: Record<string, number>
  chests: number
  keys: number
}
const data = ref<LootData | null>(null)
const loading = ref(false)
const working = ref('')
const keepUnowned = ref(localStorage.getItem('pinglee.tk.keepUnowned') !== '0')
watch(keepUnowned, (v) => localStorage.setItem('pinglee.tk.keepUnowned', v ? '1' : '0'))

async function refresh(manual = false): Promise<void> {
  if (loading.value || !status.value.connected) return
  loading.value = true
  const d = await run(() => tk<LootData>('loot'), manual ? t.value('tk.done') : undefined)
  if (d) data.value = d
  loading.value = false
}

function currencyName(id: string): string {
  const key = 'tk.loot.' + id
  const text = t.value(key)
  return text === key ? id : text
}

function lineText(s: Summary): string {
  return t.value('tk.loot.line', {
    kinds: s.kinds,
    count: s.count,
    value: s.value.toLocaleString(),
    currency: currencyName(s.currency)
  })
}

async function disenchant(s: Summary): Promise<void> {
  const name = t.value('tk.loot.kind.' + s.kind)
  // 아직 없는 챔피언 조각을 남기면 그만큼 빼고 센다.
  const count = s.kind === 'champion' && keepUnowned.value ? s.count - s.unownedCount : s.count
  if (count <= 0) return flash(t.value('tk.empty'), 'warn')
  const ok = await askConfirm(t.value('tk.loot.disenchant'), t.value('tk.loot.confirm', { name, count }))
  if (!ok) return
  working.value = s.kind
  const r = await run(() => tk<{ crafted: number; failed: number }>('disenchant', s.kind, keepUnowned.value))
  if (r) {
    flash(
      r.failed ? t.value('tk.loot.resultFailed', r) : t.value('tk.loot.result', r),
      r.failed ? 'warn' : 'ok'
    )
  }
  working.value = ''
  await refresh()
}

onMounted(() => refresh())
watch(
  () => status.value.connected,
  (c) => {
    if (c) void refresh()
    else data.value = null
  }
)
</script>

<template>
  <div class="group">{{ t('tk.loot.group') }}</div>
  <div class="group-desc">{{ t('tk.loot.desc') }}</div>
  <div class="row">
    <div class="label">
      <div class="desc">
        {{
          data
            ? t('tk.loot.wallet', {
                be: (data.currencies['CURRENCY_champion'] || 0).toLocaleString(),
                oe: (data.currencies['CURRENCY_cosmetic'] || 0).toLocaleString(),
                chests: data.chests,
                keys: data.keys
              })
            : status.connected
              ? t('tk.loading')
              : t('tk.needClient')
        }}
      </div>
    </div>
    <button class="link-btn" :disabled="loading || !status.connected" @click="refresh(true)">{{ t('tk.refresh') }}</button>
  </div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('tk.loot.keepUnowned') }}</div>
      <div class="desc">{{ t('tk.loot.keepUnownedDesc') }}</div>
    </div>
    <n-switch v-model:value="keepUnowned" />
  </div>
  <template v-if="data">
    <div v-for="s in data.summary" :key="s.kind" class="row">
      <div class="label">
        <div class="title">{{ t('tk.loot.kind.' + s.kind) }}</div>
        <div class="desc">
          {{ s.count ? lineText(s) : t('tk.empty') }}
          <span v-if="s.kind === 'champion' && s.unowned">{{ t('tk.loot.unowned', { n: s.unowned }) }}</span>
        </div>
      </div>
      <button class="action-btn danger" :disabled="!s.count || !!working" @click="disenchant(s)">
        {{ t('tk.loot.disenchant') }}
      </button>
    </div>
  </template>
</template>
