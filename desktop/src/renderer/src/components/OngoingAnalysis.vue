<script setup lang="ts">
import { playerName } from '../names'
import { ref, reactive } from 'vue'
import { NInputNumber } from 'naive-ui'
import { tk, useRun } from '../toolkit'
const { run } = useRun()
const threshold = ref(Number(localStorage.getItem('pinglee.premadeThreshold')) || 6)
const count = ref(Number(localStorage.getItem('pinglee.analysisCount')) || 20)
const busy = ref(false),
  data = ref<any>(null),
  icons = reactive<Record<number, string | null>>({})
async function analyze(): Promise<void> {
  if (busy.value) return
  busy.value = true
  localStorage.setItem('pinglee.premadeThreshold', String(threshold.value))
  localStorage.setItem('pinglee.analysisCount', String(count.value))
  await run(async () => {
    data.value = await tk('ongoingAnalysis', threshold.value, count.value)
    const ids = new Set<number>(
      Object.values(data.value.profiles).flatMap((p: any) => p.mastery.map((m: any) => m.championId))
    )
    for (const id of ids) if (!(id in icons)) icons[id] = await window.pinglee.championIcon(id)
  })
  busy.value = false
}
</script>
<template>
  <details class="analysis">
    <summary>함께 플레이한 기록·챔피언 숙련도</summary>
    <div class="settings">
      <label
        >같은 팀 경기 기준 <n-input-number button-placement="both" style="width: 90px" v-model:value="threshold" :min="1" :max="20" /></label
      ><label>최근 경기 수 <n-input-number button-placement="both" style="width: 90px" v-model:value="count" :min="5" :max="100" /></label
      ><button :disabled="busy" @click="analyze">{{ busy ? '분석 중' : '분석하기' }}</button>
    </div>
    <template v-if="data"
      ><div v-for="(team, key) in data.teams" :key="String(key)" class="result">
        <div class="muted">
          {{ String(key) === 'TEAM-100' ? '블루 팀' : String(key) === 'TEAM-200' ? '레드 팀' : '참가자' }}
        </div>
        <div v-if="team.summary">
          팀 평균 승률 {{ (team.summary.averageWinRate * 100).toFixed(1) }}% · 평균 평점
          {{ team.summary.averageKda.toFixed(2) }}
        </div>
        <div v-for="(pair, i) in team.premades" :key="i">
          {{ pair.players.map((id: string) => playerName(data.profiles[id]?.name, id)).join(' · ') }} — 같은 팀
          {{ pair.games }}경기
        </div>
        <div v-if="!team.premades.length" class="muted">조회한 경기에서 기준 이상의 같은 팀 기록이 없습니다.</div>
      </div>
      <div class="masteries">
        <div v-for="(p, id) in data.profiles" :key="String(id)">
          <span
            :title="
              p.analysis
                ? `평가 점수 ${p.analysis.akariScore.total.toFixed(1)} · 연승 ${p.analysis.summary.winningStreak} · 연패 ${p.analysis.summary.losingStreak}`
                : undefined
            "
            >{{ playerName(p.name, String(id)) }}</span
          ><span
            v-for="m in p.mastery"
            :key="m.championId"
            :title="`숙련도 ${m.championPoints.toLocaleString('ko-KR')}점 · ${m.championLevel}레벨`"
            ><img v-if="icons[m.championId]" :src="icons[m.championId] || undefined" alt="" /><small>{{
              m.championLevel
            }}</small></span
          >
        </div>
      </div></template
    >
  </details>
</template>
<style scoped>
.analysis {
  border: 1px solid var(--shell-border);
  border-radius: 10px;
  padding: 12px 16px;
  margin-bottom: 16px;
  font-size: 13px;
  flex-shrink: 0;
}
summary {
  cursor: pointer;
}
.settings {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
  align-items: center;
  margin: 12px 0;
}
.settings label {
  display: flex;
  gap: 8px;
  align-items: center;
}
button {
  background: var(--row-hover);
  color: var(--shell-text);
  border: 1px solid var(--shell-border);
  border-radius: 8px;
  padding: 8px 14px;
  cursor: pointer;
}
.result {
  line-height: 1.8;
  margin: 10px 0;
}
.muted {
  color: var(--muted);
}
.masteries {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 8px;
}
.masteries > div {
  display: flex;
  align-items: center;
  gap: 6px;
}
.masteries > div > span:first-child {
  width: 95px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.masteries img {
  width: 26px;
  height: 26px;
  border-radius: 5px;
}
.masteries small {
  margin-left: 2px;
}
</style>
