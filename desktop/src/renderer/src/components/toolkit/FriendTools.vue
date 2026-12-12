<script setup lang="ts">
// 친구 도구: 친구 목록(그룹·친구가 된 날·마지막 게임), 찾기, 골라서 한 번에 삭제(확인 창).
// League Akari(MIT, Copyright (c) 2026 Hanxven) friend-tools/FriendTools.vue, last-game-loader.ts 이식.
import { ref, computed, onMounted, onUnmounted, watch, reactive } from 'vue'
import { NInput } from 'naive-ui'
import { tk, useRun, askConfirm, flash } from '../../toolkit'
import { status } from '../../lcu'
import { lang } from '../../i18n'

const { t, run, reasonText } = useRun()

interface Friend {
  id: string
  puuid: string
  name: string
  tag: string
  group: string
  availability: string
  since: string | null
}
const friends = ref<Friend[]>([])
const selected = ref<string[]>([])
const search = ref('')
const loading = ref(false)
const deleting = ref(false)
// puuid → 마지막 게임 시각(ms), null 이면 기록 없음, 'loading' 이면 불러오는 중
const lastGames = reactive<Record<string, number | null | 'loading'>>({})

async function refresh(manual = false): Promise<void> {
  if (loading.value || !status.value.connected) return
  loading.value = true
  const list = await run(() => tk<Friend[]>('friends'), manual ? t.value('tk.done') : undefined)
  if (list) {
    friends.value = list.sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name))
    selected.value = selected.value.filter((id) => list.some((f) => f.id === id))
  }
  loading.value = false
}

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return friends.value
  return friends.value.filter((f) => `${f.name}#${f.tag}`.toLowerCase().includes(q) || f.group.toLowerCase().includes(q))
})
const allSelected = computed(
  () => filtered.value.length > 0 && filtered.value.every((f) => selected.value.includes(f.id))
)
function toggleAll(): void {
  const ids = filtered.value.map((f) => f.id)
  selected.value = allSelected.value
    ? selected.value.filter((id) => !ids.includes(id))
    : [...new Set([...selected.value, ...ids])]
}

function groupLabel(g: string): string {
  // 기본 그룹 이름(**Default)은 사람이 읽을 수 없어 바꿔 보여 준다.
  return g === '**Default' || !g ? (lang.value === 'ko' ? '일반' : lang.value === 'zh' ? '常规' : 'General') : g
}

const locale = computed(() => (lang.value === 'ko' ? 'ko-KR' : lang.value === 'zh' ? 'zh-CN' : 'en-US'))
function fmtDate(v: string | number | null): string {
  if (v === null || v === '') return t.value('tk.fr.unknown')
  const d = new Date(typeof v === 'number' ? v : String(v).replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T'))
  return isNaN(d.getTime()) ? String(v) : d.toLocaleDateString(locale.value)
}

// ---- 마지막 게임 (Akari 처럼 하나씩, 사이에 잠깐 쉬며) ----
async function loadOne(puuid: string): Promise<void> {
  if (!puuid || lastGames[puuid] === 'loading') return
  lastGames[puuid] = 'loading'
  try {
    lastGames[puuid] = await tk<number | null>('lastGame', puuid)
  } catch (e) {
    delete lastGames[puuid]
    throw e
  }
}
const batch = reactive({ running: false, done: 0, total: 0 })
let stopFlag = false
async function loadAll(): Promise<void> {
  if (batch.running) {
    stopFlag = true
    return
  }
  const targets = filtered.value.map((f) => f.puuid).filter((p) => p && !(p in lastGames))
  if (!targets.length) return
  Object.assign(batch, { running: true, done: 0, total: targets.length })
  stopFlag = false
  for (const p of targets) {
    if (stopFlag || !alive) break
    try {
      await loadOne(p)
    } catch (e) {
      flash(t.value('tk.failed', { reason: reasonText(e) }), 'warn')
      break
    }
    batch.done++
    await new Promise((r) => setTimeout(r, 350))
  }
  batch.running = false
}

async function removeSelected(): Promise<void> {
  const ids = [...selected.value]
  if (!ids.length || deleting.value) return
  if (!(await askConfirm(t.value('tk.fr.delete'), t.value('tk.fr.deleteConfirm', { count: ids.length })))) return
  deleting.value = true
  const n = await run(() => tk<number>('deleteFriends', ids))
  if (n !== undefined) flash(t.value('tk.fr.deleted', { count: n }), n === ids.length ? 'ok' : 'warn')
  deleting.value = false
  selected.value = []
  await refresh()
}

let alive = true
onMounted(() => refresh())
onUnmounted(() => {
  alive = false
})
watch(
  () => status.value.connected,
  (c) => {
    if (c) void refresh()
    else friends.value = []
  }
)
</script>

<template>
  <div class="group">{{ t('tk.fr.group') }}</div>
  <div class="row bar">
    <n-input v-model:value="search" class="control wide" clearable :placeholder="t('tk.fr.search')" />
    <div class="label muted count">{{ t('tk.fr.count', { count: friends.length }) }}</div>
    <button class="link-btn" :disabled="loading || !status.connected" @click="refresh(true)">{{ t('tk.refresh') }}</button>
    <button class="action-btn" :disabled="!filtered.length" @click="loadAll">
      {{ batch.running ? t('tk.fr.stop', { done: batch.done, total: batch.total }) : t('tk.fr.loadAll') }}
    </button>
    <button class="action-btn danger" :disabled="!selected.length || deleting" @click="removeSelected">
      {{ selected.length ? t('tk.fr.deleteC', { count: selected.length }) : t('tk.fr.delete') }}
    </button>
  </div>

  <div v-if="!friends.length" class="empty">
    {{ !status.connected ? t('tk.needClient') : loading ? t('tk.loading') : t('tk.empty') }}
  </div>
  <table v-else class="friends">
    <thead>
      <tr>
        <th class="sel"><input type="checkbox" :checked="allSelected" @change="toggleAll" /></th>
        <th>{{ t('tk.fr.colName') }}</th>
        <th>{{ t('tk.fr.colGroup') }}</th>
        <th>{{ t('tk.fr.colSince') }}</th>
        <th>{{ t('tk.fr.colLast') }}</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="f in filtered" :key="f.id" :class="{ picked: selected.includes(f.id) }">
        <td class="sel"><input v-model="selected" type="checkbox" :value="f.id" /></td>
        <td class="name">
          {{ f.name }}<span class="tag">#{{ f.tag }}</span>
        </td>
        <td>{{ groupLabel(f.group) }}</td>
        <td>{{ fmtDate(f.since) }}</td>
        <td>
          <span v-if="lastGames[f.puuid] === 'loading'" class="muted">...</span>
          <span v-else-if="f.puuid in lastGames">
            {{ lastGames[f.puuid] === null ? t('tk.fr.never') : fmtDate(lastGames[f.puuid] as number) }}
          </span>
          <button v-else-if="f.puuid" class="link-btn small" @click="run(() => loadOne(f.puuid))">
            {{ t('tk.fr.load') }}
          </button>
        </td>
      </tr>
    </tbody>
  </table>
</template>

<style scoped>
.row.bar {
  padding: 10px 0 14px;
}
.count {
  font-size: 12px;
}
.empty {
  font-size: 13px;
  color: var(--muted);
  padding: 14px 0;
}
.friends {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
.friends th {
  text-align: left;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
  padding: 8px 10px 8px 0;
  border-bottom: 1px solid var(--shell-border);
}
.friends td {
  padding: 8px 10px 8px 0;
  border-bottom: 1px solid var(--shell-border);
  white-space: nowrap;
}
.friends tr.picked td {
  background: rgba(168, 85, 247, 0.08);
}
.sel {
  width: 28px;
  padding-left: 4px !important;
}
.name {
  font-weight: 600;
  white-space: normal !important;
}
.tag {
  color: var(--muted);
  font-weight: 400;
  margin-left: 2px;
}
.link-btn.small {
  font-size: 12px;
  padding: 0;
  color: #c084fc;
}
</style>
