<script setup lang="ts">
// 챔피언별 룬·소환사 주문 프리셋 편집기.
// League Akari(MIT, Copyright (c) 2026 Hanxven) auto-champ-config/ChampionConfig.vue 를 옮김.
import { ref, computed } from 'vue'
import { NSelect } from 'naive-ui'
import { useT } from '../../i18n'
import { auto, gameData, gameDataLoading, loadGameData, assetUrl } from '../../automation'
import ChampIcon from './ChampIcon.vue'
import RuneEditor from './RuneEditor.vue'
import type { RunesConfig } from '../../../../preload/automation'

const t = useT()
const query = ref('')
const championId = ref<number | null>(null)
const mode = ref('ranked')

const MODES = ['ranked', 'normal', 'aram', 'urf', 'nexusblitz', 'ultbook']
const SPELL_MODE: Record<string, string> = {
  ranked: 'CLASSIC',
  normal: 'CLASSIC',
  aram: 'ARAM',
  urf: 'URF',
  nexusblitz: 'NEXUSBLITZ',
  ultbook: 'ULTBOOK'
}

function isConfigured(id: number): boolean {
  const has = (r: Record<string, unknown> | undefined): boolean => Boolean(r && Object.values(r).some(Boolean))
  return has(auto.runes[id]) || has(auto.spells[id])
}

const champions = computed(() => {
  const q = query.value.trim().toLowerCase()
  return [...(gameData.value?.champions || [])]
    .filter((c) => !q || c.name.toLowerCase().includes(q) || c.alias.toLowerCase().includes(q))
    .sort((a, b) => Number(isConfigured(b.id)) - Number(isConfigured(a.id)) || a.name.localeCompare(b.name))
})

const championName = computed(() => gameData.value?.champions.find((c) => c.id === championId.value)?.name || '')

const keys = computed(() =>
  mode.value === 'ranked'
    ? ['default', 'top', 'jungle', 'middle', 'bottom', 'utility'].map((p) => ({
        key: 'ranked-' + p,
        label: t.value('automation.pos.' + p)
      }))
    : [{ key: mode.value, label: t.value('automation.cc.mode.' + mode.value) }]
)

function runesOf(key: string): RunesConfig | null {
  return championId.value == null ? null : auto.runes[championId.value]?.[key] || null
}

function setRunes(key: string, value: RunesConfig | null): void {
  if (championId.value == null) return
  const id = championId.value
  auto.runes[id] = { ...(auto.runes[id] || {}), [key]: value }
}

const spellOptions = computed(() => {
  const all = gameData.value?.spells || []
  const target = SPELL_MODE[mode.value]
  const filtered = all.filter((s) => s.gameModes.includes(target))
  return [
    { label: t.value('automation.cc.unset'), value: 0 },
    ...(filtered.length ? filtered : all).map((s) => ({ label: s.name, value: s.id }))
  ]
})

function spellOf(key: string, slot: 1 | 2): number {
  if (championId.value == null) return 0
  const c = auto.spells[championId.value]?.[key]
  return (slot === 1 ? c?.spell1Id : c?.spell2Id) || 0
}

function setSpell(key: string, slot: 1 | 2, value: number): void {
  if (championId.value == null) return
  const id = championId.value
  const prev = auto.spells[id]?.[key] || { spell1Id: 0, spell2Id: 0 }
  const next = { ...prev, [slot === 1 ? 'spell1Id' : 'spell2Id']: value }
  // 둘 다 골라야 적용한다. 하나라도 비면 그 칸 설정을 지운다.
  auto.spells[id] = {
    ...(auto.spells[id] || {}),
    [key]: next.spell1Id || next.spell2Id ? next : null
  }
}

function spellsComplete(key: string): boolean {
  return Boolean(spellOf(key, 1) && spellOf(key, 2))
}

// 룬 편집 창
const editorOpen = ref(false)
const editingKey = ref('')
const editingTitle = ref('')
function editRunes(key: string, label: string): void {
  editingKey.value = key
  editingTitle.value = `${championName.value} · ${label}`
  editorOpen.value = true
}

function styleIcon(id: number | undefined): string | null {
  const s = gameData.value?.styles.find((x) => x.id === id)
  return assetUrl(s?.iconPath)
}
function perkIcon(id: number | undefined): string | null {
  const p = gameData.value?.perks.find((x) => x.id === id)
  return assetUrl(p?.iconPath)
}

void loadGameData()
</script>

<template>
  <div v-if="!gameData" class="row">
    <div class="label">
      <div class="desc">{{ gameDataLoading ? '...' : t('automation.needClient') }}</div>
    </div>
    <button class="action-btn" :disabled="gameDataLoading" @click="loadGameData(true)">{{ t('automation.reload') }}</button>
  </div>
  <div v-else class="cc">
    <div class="list">
      <input v-model="query" class="auto-input" :placeholder="t('automation.cc.search')" />
      <div class="items">
        <button
          v-for="c in champions"
          :key="c.id"
          class="item"
          :class="{ on: c.id === championId }"
          @click="championId = c.id"
        >
          <ChampIcon :id="c.id" :size="26" />
          <span class="name">{{ c.name }}</span>
          <span v-if="isConfigured(c.id)" class="dot" />
        </button>
      </div>
    </div>
    <div class="detail">
      <div v-if="championId == null" class="auto-empty">{{ t('automation.cc.pick') }}</div>
      <template v-else>
        <div class="head">
          <ChampIcon :id="championId" :size="36" />
          <span class="head-name">{{ championName }}</span>
        </div>
        <div class="chips">
          <button v-for="m in MODES" :key="m" class="auto-chip" :class="{ active: mode === m }" @click="mode = m">
            {{ t('automation.cc.mode.' + m) }}
          </button>
        </div>
        <div v-for="k in keys" :key="k.key" class="preset">
          <div class="preset-label">{{ k.label }}</div>
          <div class="preset-runes">
            <span class="field">{{ t('automation.cc.runes') }}</span>
            <template v-if="runesOf(k.key)">
              <img v-if="perkIcon(runesOf(k.key)?.selectedPerkIds[0])" class="ic big" :src="perkIcon(runesOf(k.key)?.selectedPerkIds[0])!" alt="" />
              <img v-if="styleIcon(runesOf(k.key)?.subStyleId)" class="ic" :src="styleIcon(runesOf(k.key)?.subStyleId)!" alt="" />
            </template>
            <span v-else class="auto-empty">{{ t('automation.cc.unset') }}</span>
            <button class="action-btn sm" @click="editRunes(k.key, k.label)">{{ t('automation.configure') }}</button>
            <button v-if="runesOf(k.key)" class="link" @click="setRunes(k.key, null)">{{ t('automation.clear') }}</button>
          </div>
          <div class="preset-spells">
            <span class="field">{{ t('automation.cc.spells') }}</span>
            <n-select
              class="spell"
              size="small"
              :value="spellOf(k.key, 1)"
              :options="spellOptions"
              @update:value="(v: number) => setSpell(k.key, 1, v)"
            />
            <n-select
              class="spell"
              size="small"
              :value="spellOf(k.key, 2)"
              :options="spellOptions"
              @update:value="(v: number) => setSpell(k.key, 2, v)"
            />
            <span v-if="(spellOf(k.key, 1) || spellOf(k.key, 2)) && !spellsComplete(k.key)" class="warn">!</span>
          </div>
        </div>
      </template>
    </div>
  </div>

  <RuneEditor
    v-model:show="editorOpen"
    :value="runesOf(editingKey)"
    :title="editingTitle"
    @save="(v) => setRunes(editingKey, v)"
  />
</template>

<style scoped>
.cc {
  display: flex;
  gap: 16px;
  padding: 16px 0;
  border-bottom: 1px solid var(--shell-border);
  height: 460px;
}
.list {
  width: 220px;
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
}
.items {
  flex: 1;
  overflow: auto;
  border: 1px solid var(--shell-border);
  border-radius: 10px;
  padding: 4px;
}
.item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 4px 6px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--shell-text);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  text-align: left;
}
.item:hover {
  background: var(--row-hover);
}
.item.on {
  background: rgba(168, 85, 247, 0.16);
  color: #d8b4fe;
}
.name {
  flex: 1;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #a855f7;
}
.detail {
  flex: 1;
  min-width: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.head-name {
  font-size: 16px;
  font-weight: 700;
}
.preset {
  border: 1px solid var(--shell-border);
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.preset-label {
  font-size: 13px;
  font-weight: 700;
}
.preset-runes,
.preset-spells {
  display: flex;
  align-items: center;
  gap: 8px;
}
.field {
  width: 40px;
  font-size: 12px;
  color: var(--muted);
}
.ic {
  width: 22px;
  height: 22px;
}
.ic.big {
  width: 28px;
  height: 28px;
}
.action-btn.sm {
  height: 28px;
  padding: 0 12px;
  font-size: 12px;
  margin-left: auto;
}
.link {
  background: none;
  border: 0;
  color: var(--muted);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.link:hover {
  color: var(--shell-text);
}
.spell {
  width: 150px;
}
.warn {
  color: #f59e0b;
  font-weight: 700;
}
</style>
