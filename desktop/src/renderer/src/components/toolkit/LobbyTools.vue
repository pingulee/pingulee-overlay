<script setup lang="ts">
// 로비 도구: 큐 로비 만들기, 로비 나가기, 집단 전투(Swarm) 챔피언·맵·난이도.
// League Akari(MIT, Copyright (c) 2026 Hanxven) lobby/LobbyTool.vue, StrawberryTool.vue 이식.
import { ref, computed, onMounted, watch } from 'vue'
import { NSelect } from 'naive-ui'
import { tk, useRun } from '../../toolkit'
import { status } from '../../lcu'

const { t, run } = useRun()

// ---- 큐 로비 ----
const queues = ref<{ id: number; name: string; available: boolean }[]>([])
const queueId = ref<number | string | null>(null)
const loadingQueues = ref(false)

async function loadQueues(show: boolean): Promise<void> {
  if (!show || loadingQueues.value || !status.value.connected) return
  loadingQueues.value = true
  const list = await run(() => tk<typeof queues.value>('queues'))
  if (list) queues.value = list
  loadingQueues.value = false
}

const queueOptions = computed(() => {
  const label = (q: { id: number; name: string }): string => `${q.name || '?'} (${q.id})`
  const groups = [
    { key: 'a', label: t.value('tk.lobby.available'), list: queues.value.filter((q) => q.available) },
    { key: 'u', label: t.value('tk.lobby.unavailable'), list: queues.value.filter((q) => !q.available) }
  ]
  return groups
    .filter((g) => g.list.length)
    .map((g) => ({
      type: 'group',
      key: g.key,
      label: g.label,
      children: g.list.map((q) => ({ label: label(q), value: q.id }))
    }))
})
const queueNumber = computed(() => Number(queueId.value))
const canCreate = computed(
  () => status.value.connected && queueId.value !== null && queueId.value !== '' && Number.isInteger(queueNumber.value)
)
function createLobby(): void {
  if (canCreate.value) void run(() => tk('createLobby', queueNumber.value), t.value('tk.done'))
}

const inLobby = computed(() => status.value.phase === 'Lobby')
function leaveLobby(): void {
  void run(() => tk('leaveLobby'), t.value('tk.done'))
}

// ---- 집단 전투 ----
const champions = ref<{ id: number; name: string }[]>([])
const maps = ref<{ label: string; value: string }[]>([])
const championId = ref<number | null>(null)
const mapValue = ref<string | null>(null)
const difficulty = ref<number | null>(null)
const busy = ref('')

async function loadStrawberry(): Promise<void> {
  if (!status.value.connected) return
  const [c, m] = await Promise.all([
    tk<typeof champions.value>('champions').catch(() => null),
    tk<typeof maps.value>('strawberryMaps').catch(() => null)
  ])
  if (c) champions.value = c
  if (m) maps.value = m
}

// Akari: id 3000~3999 는 모드 전용(PvE) 챔피언일 수 있다.
const championOptions = computed(() => {
  const mode = champions.value.filter((c) => c.id >= 3000 && c.id < 4000)
  const other = champions.value.filter((c) => !(c.id >= 3000 && c.id < 4000))
  return [
    { type: 'group', key: 'm', label: t.value('tk.sb.modeChamps'), children: mode.map((c) => ({ label: c.name, value: c.id })) },
    { type: 'group', key: 'o', label: t.value('tk.sb.otherChamps'), children: other.map((c) => ({ label: c.name, value: c.id })) }
  ].filter((g) => g.children.length)
})
const difficultyOptions = computed(() =>
  [1, 2, 3].map((v) => ({ label: t.value('tk.sb.diff' + v), value: v }))
)

async function act(key: string, fn: () => Promise<unknown>): Promise<void> {
  busy.value = key
  await run(fn, t.value('tk.sb.sent'))
  busy.value = ''
}
const setChampion = (): Promise<void> =>
  act('c', () => tk('strawberryChampion', championId.value, mapValue.value, difficulty.value))
const setMap = (): Promise<void> => act('m', () => tk('strawberryMap', mapValue.value))
const setDifficulty = (): Promise<void> => act('d', () => tk('strawberryDifficulty', difficulty.value))

onMounted(loadStrawberry)
watch(
  () => status.value.connected,
  (c) => {
    if (c && (!champions.value.length || !maps.value.length)) void loadStrawberry()
  }
)
</script>

<template>
  <div class="group">{{ t('tk.lobby.group') }}</div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('tk.lobby.create') }}</div>
      <div class="desc">{{ t('tk.lobby.createDesc') }}</div>
    </div>
    <n-select
      v-model:value="queueId"
      class="control wide"
      filterable
      tag
      :loading="loadingQueues"
      :consistent-menu-width="false"
      :placeholder="t('tk.lobby.queuePh')"
      :options="queueOptions"
      :disabled="!status.connected"
      @update:show="loadQueues"
    />
    <button class="action-btn primary" :disabled="!canCreate" @click="createLobby">{{ t('tk.lobby.createBtn') }}</button>
  </div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('tk.lobby.leave') }}</div>
      <div class="desc">{{ t('tk.lobby.leaveDesc') }}</div>
    </div>
    <button class="action-btn" :disabled="!inLobby" @click="leaveLobby">{{ t('tk.lobby.leaveBtn') }}</button>
  </div>

  <div class="group">{{ t('tk.sb.group') }}</div>
  <div class="group-desc">{{ t('tk.sb.groupDesc') }}</div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('tk.sb.champion') }}</div>
      <div class="desc">{{ t('tk.sb.championDesc') }}</div>
    </div>
    <n-select
      v-model:value="championId"
      class="control wide"
      filterable
      :consistent-menu-width="false"
      :placeholder="t('tk.sum.championPh')"
      :options="championOptions"
      :disabled="!status.connected"
    />
    <button class="action-btn" :disabled="!inLobby || championId === null || busy === 'c'" @click="setChampion">
      {{ t('tk.set') }}
    </button>
  </div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('tk.sb.map') }}</div>
      <div class="desc">{{ t('tk.sb.mapDesc') }}</div>
    </div>
    <n-select
      v-model:value="mapValue"
      class="control wide"
      :consistent-menu-width="false"
      :options="maps"
      :placeholder="t('tk.sb.map')"
      :disabled="!status.connected"
    />
    <button class="action-btn" :disabled="!inLobby || !mapValue || busy === 'm'" @click="setMap">{{ t('tk.set') }}</button>
  </div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('tk.sb.difficulty') }}</div>
      <div class="desc">{{ t('tk.sb.difficultyDesc') }}</div>
    </div>
    <n-select
      v-model:value="difficulty"
      class="control wide"
      :options="difficultyOptions"
      :placeholder="t('tk.sb.difficulty')"
      :disabled="!status.connected"
    />
    <button class="action-btn" :disabled="!inLobby || !difficulty || busy === 'd'" @click="setDifficulty">
      {{ t('tk.set') }}
    </button>
  </div>
</template>
