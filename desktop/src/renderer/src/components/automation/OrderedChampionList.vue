<script setup lang="ts">
// 순서 있는 챔피언 목록 편집기 (자동 픽·밴). League Akari(MIT, Copyright (c) 2026 Hanxven) OrderedChampionList 를 옮김.
import { ref, computed } from 'vue'
import { NModal } from 'naive-ui'
import { useT } from '../../i18n'
import { gameData, gameDataLoading, loadGameData } from '../../automation'
import ChampIcon from './ChampIcon.vue'

const props = defineProps<{
  modelValue: number[]
  title: string
  /** 목록 맨 앞에 더 보여 줄 특별 id (-1 밴 안 함, -3 용감한 행동) */
  extraIds?: number[]
  disabled?: boolean
}>()
const emit = defineEmits<{ (e: 'update:modelValue', value: number[]): void }>()
const t = useT()

const open = ref(false)
const query = ref('')
const draft = ref<number[]>([])

function show(): void {
  draft.value = [...props.modelValue]
  query.value = ''
  open.value = true
  void loadGameData()
}

function specialName(id: number): string {
  return id === -1 ? t.value('automation.champ.none') : t.value('automation.champ.bravery')
}

const candidates = computed(() => {
  const q = query.value.trim().toLowerCase()
  const list = [
    ...(props.extraIds || []).map((id) => ({ id, name: specialName(id), alias: '' })),
    ...[...(gameData.value?.champions || [])].sort((a, b) => a.name.localeCompare(b.name))
  ]
  return list.filter(
    (c) => !draft.value.includes(c.id) && (!q || c.name.toLowerCase().includes(q) || c.alias.toLowerCase().includes(q))
  )
})

function nameOf(id: number): string {
  if (id < 0) return specialName(id)
  return gameData.value?.champions.find((c) => c.id === id)?.name || String(id)
}

function add(id: number): void {
  draft.value = [...draft.value, id]
}
function remove(i: number): void {
  draft.value = draft.value.filter((_, j) => j !== i)
}
function move(i: number, d: number): void {
  const j = i + d
  if (j < 0 || j >= draft.value.length) return
  const next = [...draft.value]
  ;[next[i], next[j]] = [next[j], next[i]]
  draft.value = next
}
function save(): void {
  emit('update:modelValue', [...draft.value])
  open.value = false
}

const preview = computed(() => props.modelValue.slice(0, 10))
</script>

<template>
  <div class="auto-icons">
    <template v-if="modelValue.length">
      <ChampIcon v-for="id in preview" :key="id" :id="id" :size="26" />
      <span v-if="modelValue.length > preview.length" class="more">+{{ modelValue.length - preview.length }}</span>
    </template>
    <span v-else class="auto-empty">{{ t('automation.list.unselected') }}</span>
  </div>
  <button class="action-btn" :disabled="disabled" @click="show">{{ t('automation.edit') }}</button>

  <n-modal v-model:show="open">
    <div class="auto-modal">
      <div class="modal-head">
        <div class="modal-title">{{ title }}</div>
        <input v-model="query" class="auto-input search" :placeholder="t('automation.list.search')" />
      </div>
      <div class="panes">
        <div class="pane">
          <div class="pane-title">{{ t('automation.list.candidates') }}</div>
          <div v-if="!gameData" class="auto-empty pad">
            {{ gameDataLoading ? '...' : t('automation.needClient') }}
            <button v-if="!gameDataLoading" class="action-btn" @click="loadGameData(true)">{{ t('automation.reload') }}</button>
          </div>
          <div v-else class="grid">
            <button v-for="c in candidates" :key="c.id" class="cand" :title="c.name" @click="add(c.id)">
              <ChampIcon :id="c.id" :size="40" />
              <span class="cand-name">{{ c.name }}</span>
            </button>
          </div>
        </div>
        <div class="pane selected">
          <div class="pane-title">{{ t('automation.list.selected') }}</div>
          <div v-if="!draft.length" class="auto-empty pad">{{ t('automation.list.empty') }}</div>
          <div v-for="(id, i) in draft" :key="id" class="sel-row">
            <span class="order">{{ i + 1 }}</span>
            <ChampIcon :id="id" :size="28" />
            <span class="sel-name">{{ nameOf(id) }}</span>
            <button class="mini" :disabled="i === 0" :title="t('automation.list.up')" @click="move(i, -1)">&#8593;</button>
            <button class="mini" :disabled="i === draft.length - 1" :title="t('automation.list.down')" @click="move(i, 1)">&#8595;</button>
            <button class="mini" :title="t('automation.list.remove')" @click="remove(i)">&#10005;</button>
          </div>
        </div>
      </div>
      <div class="modal-foot">
        <button class="action-btn" :disabled="!draft.length" @click="draft = []">{{ t('automation.clear') }}</button>
        <span style="flex: 1" />
        <button class="action-btn" @click="open = false">{{ t('automation.cancel') }}</button>
        <button class="action-btn primary" @click="save">{{ t('automation.save') }}</button>
      </div>
    </div>
  </n-modal>
</template>

<style scoped>
.search {
  width: 240px;
}
.panes {
  display: flex;
  gap: 14px;
  min-height: 0;
  flex: 1;
}
.pane {
  flex: 1.6;
  display: flex;
  flex-direction: column;
  min-height: 0;
  border: 1px solid var(--shell-border);
  border-radius: 10px;
  padding: 10px;
}
.pane.selected {
  flex: 1;
}
.pane-title {
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
  margin-bottom: 8px;
}
.pad {
  padding: 8px 2px;
  display: flex;
  align-items: center;
  gap: 10px;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(64px, 1fr));
  gap: 6px;
  overflow: auto;
  max-height: 56vh;
}
.cand {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 5px 2px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--shell-text);
  font: inherit;
  cursor: pointer;
}
.cand:hover {
  background: var(--row-hover);
}
.cand-name {
  font-size: 11px;
  max-width: 62px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.selected {
  overflow: auto;
  max-height: 62vh;
}
.sel-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 2px;
  border-radius: 6px;
}
.sel-row:hover {
  background: var(--row-hover);
}
.order {
  width: 18px;
  text-align: right;
  font-size: 12px;
  color: #c084fc;
  font-weight: 700;
}
.sel-name {
  flex: 1;
  font-size: 13px;
}
.mini {
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.mini:hover:not(:disabled) {
  background: var(--row-hover);
  color: var(--shell-text);
}
.mini:disabled {
  opacity: 0.3;
  cursor: default;
}
</style>
