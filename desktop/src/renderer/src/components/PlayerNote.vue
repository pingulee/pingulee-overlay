<script setup lang="ts">
// 플레이어 메모·태그와 "만난 적 있음"(같이 했던 판).
// League Akari(MIT, Hanxven)의 NormalTagBlock / EncounteredGames / 태그 편집 창을 옮겼다.
import { computed, ref, watch } from 'vue'
import { useT } from '../i18n'
import type { SavedPlayer } from '../../../preload/players-types'
import { dateTime } from '../format'
import GameDetail from './GameDetail.vue'

const props = defineProps<{ puuid: string; name: string; tag: string }>()
const t = useT()

const saved = ref<SavedPlayer | null>(null)
const note = ref('')
const tags = ref<string[]>([])
const tagInput = ref('')
const savedFlash = ref(false)
const openGame = ref<number | null>(null)
const icons = ref<Record<number, string | null>>({})

async function load(): Promise<void> {
  saved.value = await window.pinglee.players.saved(props.puuid)
  note.value = saved.value?.note || ''
  tags.value = [...(saved.value?.tags || [])]
  for (const e of saved.value?.encounters || []) {
    for (const id of [e.championId, e.selfChampionId]) {
      if (id && !(id in icons.value)) icons.value[id] = await window.pinglee.championIcon(id)
    }
  }
}
watch(() => props.puuid, load, { immediate: true })

const dirty = computed(
  () => note.value !== (saved.value?.note || '') || tags.value.join('\u0000') !== (saved.value?.tags || []).join('\u0000')
)

function addTag(): void {
  const v = tagInput.value.trim()
  if (v && !tags.value.includes(v)) tags.value.push(v)
  tagInput.value = ''
}
function removeTag(i: number): void {
  tags.value.splice(i, 1)
}
async function save(): Promise<void> {
  if (tagInput.value.trim()) addTag()
  saved.value = await window.pinglee.players.saveNote(props.puuid, {
    note: note.value.trim(),
    tags: [...tags.value], // 반응형 배열은 IPC 로 복제되지 않는다
    name: props.name,
    tag: props.tag
  })
  note.value = saved.value?.note || ''
  tags.value = [...(saved.value?.tags || [])]
  savedFlash.value = true
  setTimeout(() => (savedFlash.value = false), 1500)
}
async function removeEncounter(gameId: number): Promise<void> {
  saved.value = await window.pinglee.players.deleteEncounter(props.puuid, gameId)
  if (openGame.value === gameId) openGame.value = null
}
</script>

<template>
  <section class="panel">
    <div class="panel-title">{{ t('pl.note.title') }}</div>
    <div class="tags">
      <span v-for="(tg, i) in tags" :key="tg" class="tag-chip">
        {{ tg }}
        <span class="x" :title="t('pl.note.removeTag')" @click="removeTag(i)">×</span>
      </span>
      <input
        v-model="tagInput"
        class="tag-input"
        :placeholder="t('pl.note.tagPlaceholder')"
        maxlength="24"
        @keydown.enter.prevent="addTag"
      />
    </div>
    <textarea v-model="note" class="note" rows="3" maxlength="2000" :placeholder="t('pl.note.placeholder')" />
    <div class="actions">
      <span v-if="savedFlash" class="flash">{{ t('pl.note.saved') }}</span>
      <button class="save" :disabled="!dirty && !tagInput" @click="save">{{ t('pl.note.save') }}</button>
    </div>

    <div class="sub-title">
      {{ t('pl.met.title') }}
      <span v-if="saved?.encounters.length" class="count">{{ t('pl.met.count', { n: saved.encounters.length }) }}</span>
    </div>
    <div v-if="!saved?.encounters.length" class="empty">{{ t('pl.met.none') }}</div>
    <template v-for="e in saved?.encounters || []" :key="e.gameId">
      <div class="enc" @click="openGame = openGame === e.gameId ? null : e.gameId">
        <img v-if="e.championId && icons[e.championId]" :src="icons[e.championId] || undefined" class="enc-champ" alt="" />
        <span v-else class="enc-champ ph" />
        <div class="enc-info">
          <div class="enc-line">
            <span class="side" :class="e.opponent ? 'enemy' : 'ally'">{{ e.opponent ? t('pl.met.enemy') : t('pl.met.ally') }}</span>
            <span class="enc-queue">{{ e.queue }}</span>
          </div>
          <div class="enc-time">{{ dateTime(e.at) }}</div>
        </div>
        <img
          v-if="e.selfChampionId && icons[e.selfChampionId]"
          :src="icons[e.selfChampionId] || undefined"
          class="enc-self"
          :title="t('pl.met.self')"
          alt=""
        />
        <span class="del" :title="t('pl.met.delete')" @click.stop="removeEncounter(e.gameId)">×</span>
      </div>
      <GameDetail v-if="openGame === e.gameId" class="enc-detail" :game-id="e.gameId" :highlight="puuid" />
    </template>
  </section>
</template>

<style scoped>
.panel {
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--panel-bg);
  border: 1px solid var(--shell-border);
}
.panel-title {
  font-weight: 700;
  font-size: 14px;
  margin-bottom: 8px;
}
.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
  margin-bottom: 6px;
}
.tag-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11px;
  font-weight: 600;
  padding: 2px 4px 2px 7px;
  border-radius: 5px;
  background: rgba(168, 85, 247, 0.22);
  color: #c084fc;
}
.x {
  cursor: pointer;
  opacity: 0.7;
  padding: 0 2px;
}
.x:hover {
  opacity: 1;
}
.tag-input {
  flex: 1;
  min-width: 90px;
  height: 24px;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--shell-text);
  font: inherit;
  font-size: 12px;
}
.note {
  width: 100%;
  box-sizing: border-box;
  resize: vertical;
  min-height: 56px;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid var(--shell-border);
  background: var(--row-hover);
  color: var(--shell-text);
  font: inherit;
  font-size: 12px;
  outline: 0;
}
.note:focus,
.tags:focus-within {
  border-color: rgba(168, 85, 247, 0.6);
}
.actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
}
.flash {
  font-size: 11px;
  color: #c084fc;
}
.save {
  height: 26px;
  padding: 0 14px;
  border: 0;
  border-radius: 7px;
  background: #a855f7;
  color: #fff;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.save:disabled {
  opacity: 0.35;
  cursor: default;
}
.sub-title {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin: 14px 0 6px;
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
}
.count {
  font-weight: 500;
  font-size: 11px;
}
.empty {
  color: var(--muted);
  font-size: 12px;
}
.enc {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 6px;
  border-radius: 7px;
  cursor: pointer;
}
.enc:hover {
  background: var(--row-hover);
}
.enc-champ,
.enc-self {
  width: 26px;
  height: 26px;
  border-radius: 5px;
  flex: 0 0 auto;
}
.enc-self {
  width: 18px;
  height: 18px;
  opacity: 0.85;
}
.ph {
  background: var(--row-hover);
}
.enc-info {
  flex: 1;
  min-width: 0;
}
.enc-line {
  display: flex;
  gap: 6px;
  align-items: baseline;
}
.side {
  font-size: 10px;
  font-weight: 700;
  padding: 0 5px;
  border-radius: 4px;
}
.side.ally {
  background: rgba(59, 130, 246, 0.2);
  color: #93c5fd;
}
.side.enemy {
  background: rgba(239, 68, 68, 0.2);
  color: #fca5a5;
}
.enc-queue {
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.enc-time {
  font-size: 10px;
  color: var(--muted);
}
.del {
  opacity: 0;
  color: var(--muted);
  padding: 0 4px;
  font-size: 14px;
}
.enc:hover .del {
  opacity: 0.8;
}
.del:hover {
  color: #f87171;
}
.enc-detail {
  margin: 4px 0 8px;
}
</style>
