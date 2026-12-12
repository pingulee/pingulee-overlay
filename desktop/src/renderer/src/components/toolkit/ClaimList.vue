<script setup lang="ts">
// 받을 수 있는 항목 목록 하나 (보상 / 이벤트 / 미션). 골라서 한 번에 받는다.
// League Akari(MIT, Copyright (c) 2026 Hanxven) claim-tools/*ClaimTool.vue 이식.
import { ref, computed, onMounted, watch } from 'vue'
import { tk, useRun, askConfirm, flash } from '../../toolkit'
import { status } from '../../lcu'

const props = defineProps<{
  titleKey: string
  hintKey: string
  listAction: string
  claimAction: string
}>()

const { t, run } = useRun()

interface Item {
  id: string
  title: string
  items: string[]
}
const list = ref<Item[]>([])
const selected = ref<string[]>([])
const loading = ref(false)
const claiming = ref(false)

async function refresh(manual = false): Promise<void> {
  if (loading.value || !status.value.connected) return
  loading.value = true
  const data = await run(() => tk<Item[]>(props.listAction), manual ? t.value('tk.done') : undefined)
  if (data) {
    list.value = data
    selected.value = selected.value.filter((id) => data.some((d) => d.id === id))
  }
  loading.value = false
}

const allSelected = computed(() => list.value.length > 0 && selected.value.length === list.value.length)
function toggleAll(): void {
  selected.value = allSelected.value ? [] : list.value.map((i) => i.id)
}

async function claim(): Promise<void> {
  if (!selected.value.length || claiming.value) return
  const ok = await askConfirm(t.value(props.titleKey), t.value('tk.claim.confirm', { count: selected.value.length }), false)
  if (!ok) return
  claiming.value = true
  const got = await run(() => tk<string[]>(props.claimAction, [...selected.value]))
  if (got) {
    const names = got.join(', ')
    flash(names ? t.value('tk.claim.claimed', { item: names }) : t.value('tk.done'))
  }
  claiming.value = false
  selected.value = []
  await refresh()
}

onMounted(() => refresh())
watch(
  () => status.value.connected,
  (c) => {
    if (c) void refresh()
    else list.value = []
  }
)
</script>

<template>
  <div class="group">{{ t(titleKey) }}</div>
  <div class="group-desc">{{ t(hintKey) }}</div>
  <div class="row bar">
    <label class="check" :class="{ dim: !list.length }">
      <input type="checkbox" :checked="allSelected" :disabled="!list.length" @change="toggleAll" />
      {{ t('tk.claim.all') }}
    </label>
    <div class="label" />
    <button class="link-btn" :disabled="loading || !status.connected" @click="refresh(true)">{{ t('tk.refresh') }}</button>
    <button class="action-btn primary" :disabled="!selected.length || claiming" @click="claim">
      {{ selected.length ? t('tk.claim.btnC', { count: selected.length }) : t('tk.claim.btn') }}
    </button>
  </div>
  <div v-if="loading && !list.length" class="empty">{{ t('tk.loading') }}</div>
  <div v-else-if="!list.length" class="empty">{{ status.connected ? t('tk.claim.none') : t('tk.needClient') }}</div>
  <label v-for="item in list" :key="item.id" class="item">
    <input v-model="selected" type="checkbox" :value="item.id" />
    <div class="item-body">
      <div class="item-title">{{ item.title }}</div>
      <div class="item-sub">{{ item.items.join(' · ') }}</div>
    </div>
  </label>
</template>

<style scoped>
.row.bar {
  padding: 10px 0;
}
.dim {
  opacity: 0.5;
}
.empty {
  font-size: 13px;
  color: var(--muted);
  padding: 14px 0;
  border-bottom: 1px solid var(--shell-border);
}
.item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid var(--shell-border);
  cursor: pointer;
}
.item input {
  margin-top: 2px;
}
.item-body {
  min-width: 0;
}
.item-title {
  font-size: 13px;
  font-weight: 600;
}
.item-sub {
  font-size: 12px;
  color: var(--muted);
  margin-top: 2px;
}
</style>
