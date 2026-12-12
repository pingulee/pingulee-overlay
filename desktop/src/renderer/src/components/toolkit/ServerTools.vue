<script setup lang="ts">
import { playerName } from '../../privacy'
import { ref, onMounted } from 'vue'
import { NSelect, NInput, NInputNumber } from 'naive-ui'
import { tk, useRun } from '../../toolkit'
import { status } from '../../lcu'
import GameDetail from '../GameDetail.vue'
import type { MatchRow } from '../../../../preload'
const { run } = useRun()
const server = ref<string | null>(null),
  servers = ref<string[]>([]),
  puuid = ref('')
const queue = ref<number | null>(null),
  loading = ref(false),
  more = ref(false)
const matches = ref<MatchRow[]>([]),
  open = ref<number | null>(null)
const profile = ref<any>(null),
  ranked = ref<any>(null),
  spectator = ref<any>(null)
const resultServer = ref('')
let offset = 0
onMounted(() => {
  void run(async () => {
    const a = await tk<{ current: string; servers: string[] }>('sgpAvailability')
    servers.value = a.servers
    server.value = a.current || a.servers[0]
    puuid.value = status.value.me?.puuid || ''
  })
})
async function search(append = false): Promise<void> {
  if (loading.value || !server.value || !puuid.value.trim()) return
  loading.value = true
  if (!append) {
    offset = 0
    matches.value = []
    profile.value = null
    ranked.value = null
    open.value = null
    spectator.value = null
  }
  const selected = server.value,
    id = puuid.value.trim()
  await run(async () => {
    const page = await tk<{ matches: MatchRow[]; more: boolean }>('sgpHistory', id, offset, 20, selected, queue.value)
    resultServer.value = selected
    matches.value.push(...page.matches)
    more.value = page.more
    offset += 20
    if (!append) {
      const results = await Promise.allSettled([tk('sgpProfile', id, selected), tk('sgpRanked', id, selected)])
      if (results[0].status === 'fulfilled') profile.value = results[0].value
      if (results[1].status === 'fulfilled') ranked.value = results[1].value
    }
  })
  loading.value = false
}
async function inspectSpectator(): Promise<void> {
  await run(async () => {
    spectator.value = await tk('sgpSpectator', puuid.value.trim(), server.value)
  })
}
</script>
<template>
  <div class="group">서버 직접 조회</div>
  <div class="group-desc">
    LeagueAkari와 같은 서버 API로 전적·랭크·관전 정보를 조회합니다. 현재 로그인한 계정의 서버 접근 권한을 사용합니다.
  </div>
  <div class="row">
    <div class="label"><div class="title">조회할 서버</div></div>
    <n-select
      filterable
      class="control wide"
      v-model:value="server"
      :options="servers.map((value) => ({ label: value, value }))"
    />
  </div>
  <div class="row">
    <div class="label">
      <div class="title">플레이어 고유 번호</div>
      <div class="desc">플레이어 화면에서 복사한 고유 번호를 입력하세요.</div>
    </div>
    <n-input class="control wide" v-model:value="puuid" placeholder="PUUID" />
  </div>
  <div class="row">
    <div class="label">
      <div class="title">게임 모드 번호 필터</div>
      <div class="desc">비워 두면 전체 모드를 조회합니다.</div>
    </div>
    <n-input-number class="control" v-model:value="queue" :min="0" :precision="0" clearable /><button
      class="action-btn"
      :disabled="loading || !server || !puuid"
      @click="search(false)"
    >
      전적 조회</button
    ><button class="action-btn" :disabled="!server || !puuid" @click="inspectSpectator">관전 정보</button>
  </div>
  <div v-if="profile" class="row">
    <div class="label">
      <div class="title">
        {{ playerName(profile.name || profile.gameName, puuid) }} · 레벨 {{ profile.level || profile.summonerLevel }}
      </div>
    </div>
  </div>
  <div v-if="ranked" class="ranked">
    <div v-for="(r, key) in ranked.queueMap || ranked.queues || {}" :key="String(key)">
      {{ r.queueType || key }} · {{ r.tier }} {{ r.division }} · {{ r.leaguePoints }}점 · {{ r.wins }}승
      {{ r.losses }}패
    </div>
  </div>
  <div v-if="spectator" class="row">
    <div class="label">
      <div class="title">관전 조회 결과</div>
      <pre>{{ JSON.stringify(spectator, null, 2) }}</pre>
    </div>
  </div>
  <div v-for="m in matches" :key="m.gameId" class="server-match">
    <button class="match-button" @click="open = open === m.gameId ? null : m.gameId">
      <img v-if="m.championIcon" :src="m.championIcon" alt="" /><span :class="m.result">{{
        m.result === 'win' ? '승리' : m.result === 'loss' ? '패배' : '다시하기'
      }}</span
      ><span>{{ m.queue }}</span
      ><span>{{ m.kills }} / {{ m.deaths }} / {{ m.assists }}</span
      ><span>{{ new Date(m.created * 1000).toLocaleDateString('ko-KR') }}</span></button
    ><GameDetail v-if="open === m.gameId" :game-id="m.gameId" :server="resultServer" />
  </div>
  <button v-if="more" class="action-btn" :disabled="loading" @click="search(true)">
    {{ loading ? '불러오는 중' : '더 불러오기' }}
  </button>
</template>
<style scoped>
.ranked {
  font-size: 13px;
  padding: 12px 0;
  color: var(--muted);
}
.match-button {
  display: flex;
  align-items: center;
  gap: 16px;
  border: 1px solid var(--shell-border);
  border-radius: 8px;
  padding: 12px;
  width: 100%;
  background: var(--row-hover);
  color: var(--shell-text);
  cursor: pointer;
}
.match-button img {
  width: 34px;
  height: 34px;
  border-radius: 6px;
}
.server-match {
  margin: 8px 0;
}
.win {
  color: #a78bfa;
}
.loss {
  color: #fb7185;
}
pre {
  max-height: 280px;
  overflow: auto;
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
