<script setup lang="ts">
// 관전: 소환사(이름#태그 / PUUID)로 관전, 게임 ID로 리플레이 보기.
// League Akari(MIT, Copyright (c) 2026 Hanxven)의 spectate 도구와 lol-spectator / lol-replays API 이식.
import { ref, computed } from 'vue'
import { NInput, NInputNumber } from 'naive-ui'
import { tk, useRun, flash } from '../../toolkit'
import { status } from '../../lcu'

const { t, run } = useRun()

const target = ref('')
const spectating = ref(false)
const inLobby = computed(() => status.value.phase === 'Lobby')

async function spectate(): Promise<void> {
  if (!target.value.trim() || spectating.value) return
  spectating.value = true
  await run(() => tk('spectate', target.value), t.value('tk.spec.started'))
  spectating.value = false
}

const gameId = ref<number | null>(null)
const replaying = ref(false)
async function watchReplay(): Promise<void> {
  if (!gameId.value || replaying.value) return
  replaying.value = true
  flash(t.value('tk.spec.replayWorking'))
  await run(() => tk('watchReplay', gameId.value), t.value('tk.done'))
  replaying.value = false
}
</script>

<template>
  <div class="group">{{ t('tk.spec.group') }}</div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('tk.spec.summoner') }}</div>
      <div class="desc">{{ t('tk.spec.summonerDesc') }}</div>
      <div v-if="inLobby" class="desc warn">{{ t('tk.lobby.leaveDesc') }}</div>
    </div>
    <n-input
      v-model:value="target"
      class="control wide"
      :placeholder="t('tk.spec.summonerPh')"
      :disabled="!status.connected"
      @keydown.enter="spectate"
    />
    <button class="action-btn primary" :disabled="!status.connected || !target.trim() || spectating" @click="spectate">
      {{ t('tk.spec.start') }}
    </button>
  </div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('tk.spec.replay') }}</div>
      <div class="desc">{{ t('tk.spec.replayDesc') }}</div>
    </div>
    <n-input-number
      v-model:value="gameId"
      class="control wide"
      :show-button="false"
      :min="1"
      :placeholder="t('tk.spec.replayPh')"
      :disabled="!status.connected"
      @keydown.enter="watchReplay"
    />
    <button class="action-btn primary" :disabled="!status.connected || !gameId || replaying" @click="watchReplay">
      {{ t('tk.spec.replayBtn') }}
    </button>
  </div>
</template>
