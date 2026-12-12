<script setup lang="ts">
import { hidePlayerNames, playerName, playerTitle } from '../privacy'
// 게임 상세: 양 팀 모든 플레이어의 KDA·아이템·피해량·골드·CS·시야.
// League Akari(MIT, Hanxven)의 match-card 상세(DetailedGame)를 핑구리 카드 모양으로 옮겼다.
import { computed, ref, watch } from 'vue'
import { useT } from '../i18n'
import { status } from '../lcu'
import { openPlayer } from '../players'
import type { DetailPlayer, DetailTeam, GameDetail } from '../../../preload/players-types'
import { tk } from '../toolkit'
import { kilo } from '../format'

const props = defineProps<{ gameId: number; highlight?: string; server?: string }>()
const t = useT()
const game = ref<GameDetail | null>(null)
const failed = ref(false)

watch(
  () => [props.gameId, props.server] as const,
  async ([id, server]) => {
    game.value = null
    failed.value = false
    const g = server ? await tk<GameDetail | null>('sgpGame', id, server).catch(() => null) : await window.pinglee.players.game(id)
    if (g) game.value = g
    else failed.value = true
  },
  { immediate: true }
)

const maxDamage = computed(() =>
  Math.max(1, ...(game.value?.teams.flatMap((tm) => tm.players.map((p) => p.damage)) || [1]))
)
const maxTaken = computed(() =>
  Math.max(1, ...(game.value?.teams.flatMap((tm) => tm.players.map((p) => p.taken)) || [1]))
)
const arena = computed(() => (game.value?.teams.length || 0) > 2)
const minutes = computed(() => Math.max(1, (game.value?.duration || 60) / 60))

function teamTitle(tm: DetailTeam): string {
  if (game.value?.remake) return t.value('pl.detail.remake')
  if (arena.value && tm.placement) return t.value('pl.detail.place', { n: tm.placement })
  return tm.win ? t.value('pl.detail.win') : t.value('pl.detail.loss')
}
function teamSide(tm: DetailTeam): string {
  if (tm.id === 100) return t.value('team.blue')
  if (tm.id === 200) return t.value('team.red')
  return t.value('pl.detail.team', { n: tm.id })
}
function kp(p: DetailPlayer, tm: DetailTeam): string {
  return tm.kills ? Math.round(((p.kills + p.assists) / tm.kills) * 100) + '%' : '-'
}
function ratio(p: DetailPlayer): string {
  return p.deaths ? ((p.kills + p.assists) / p.deaths).toFixed(2) : 'Perfect'
}
function open(p: DetailPlayer): void {
  if (p.puuid) openPlayer(p.puuid, { name: p.name, tag: p.tag }, status.value.me?.puuid)
}
</script>

<template>
  <div class="detail" @click.stop>
    <div v-if="failed" class="state">{{ t('pl.detail.fail') }}</div>
    <div v-else-if="!game" class="state">{{ t('pl.detail.loading') }}</div>
    <template v-else>
      <div v-for="tm in game.teams" :key="tm.id" class="team" :class="{ win: tm.win && !game.remake, loss: !tm.win && !game.remake }">
        <div class="team-head">
          <span class="title">{{ teamTitle(tm) }}</span>
          <span class="side">{{ teamSide(tm) }}</span>
          <span class="totals">
            <span>{{ tm.kills }} K</span>
            <span>{{ kilo(tm.gold) }} {{ t('pl.detail.gold') }}</span>
            <template v-if="!arena">
              <span>{{ t('pl.detail.towers') }} {{ tm.towers }}</span>
              <span>{{ t('pl.detail.dragons') }} {{ tm.dragons }}</span>
              <span>{{ t('pl.detail.barons') }} {{ tm.barons }}</span>
            </template>
          </span>
          <span v-if="tm.bans.some(Boolean)" class="bans">
            <span class="bans-label">{{ t('pl.detail.bans') }}</span>
            <template v-for="(b, i) in tm.bans" :key="i">
              <img v-if="b" :src="b" class="ban" alt="" />
            </template>
          </span>
        </div>

        <div class="grid head-row">
          <span />
          <span>{{ t('pl.detail.player') }}</span>
          <span>KDA</span>
          <span>{{ t('pl.detail.damage') }}</span>
          <span>{{ t('pl.detail.taken') }}</span>
          <span>{{ t('pl.detail.gold') }}</span>
          <span>CS</span>
          <span>{{ t('pl.detail.vision') }}</span>
          <span>{{ t('pl.detail.items') }}</span>
        </div>

        <div v-for="p in tm.players" :key="p.puuid + p.championId" class="grid row" :class="{ me: p.puuid === highlight }">
          <div class="champ">
            <div class="champ-wrap">
              <img v-if="p.championIcon" :src="p.championIcon" class="champ-icon" alt="" />
              <span class="lv">{{ p.level }}</span>
            </div>
            <div class="mini">
              <img v-for="(s, i) in p.spellIcons" :key="'s' + i" :src="s || undefined" alt="" />
            </div>
            <div class="mini">
              <img v-if="p.keystoneIcon" :src="p.keystoneIcon" class="rune" alt="" />
              <img v-if="p.subStyleIcon" :src="p.subStyleIcon" class="rune sub" alt="" />
            </div>
          </div>
          <div class="who" :class="{ link: !!p.puuid }" :title="playerTitle(p.name, p.tag, p.puuid)" @click="open(p)">
            <span class="name">{{ playerName(p.name, p.puuid) }}</span>
            <span v-if="p.tag && !hidePlayerNames" class="tag">#{{ p.tag }}</span>
            <span v-if="p.multiKill >= 2" class="multi">{{ t('pl.multi.' + Math.min(5, p.multiKill)) }}</span>
          </div>
          <div class="kda">
            <div>
              {{ p.kills }} / <span class="d">{{ p.deaths }}</span> / {{ p.assists }}
            </div>
            <div class="sub">{{ ratio(p) }} · {{ t('pl.detail.kp') }} {{ kp(p, tm) }}</div>
          </div>
          <div class="barcell" :title="String(p.damage)">
            <div class="num">{{ p.damage.toLocaleString() }}</div>
            <div class="bar"><span class="fill dmg" :style="{ width: (p.damage / maxDamage) * 100 + '%' }" /></div>
          </div>
          <div class="barcell" :title="String(p.taken)">
            <div class="num">{{ p.taken.toLocaleString() }}</div>
            <div class="bar"><span class="fill taken" :style="{ width: (p.taken / maxTaken) * 100 + '%' }" /></div>
          </div>
          <div class="plain">{{ kilo(p.gold) }}</div>
          <div class="plain">
            {{ p.cs }}
            <div class="sub">{{ (p.cs / minutes).toFixed(1) }}</div>
          </div>
          <div class="plain">{{ p.vision }}</div>
          <div class="items">
            <template v-for="(it, i) in p.itemIcons" :key="i">
              <img v-if="it" :src="it" class="item" alt="" />
              <span v-else class="item blank" />
            </template>
            <template v-if="p.augmentIcons.length">
              <img v-for="(a, i) in p.augmentIcons" :key="'a' + i" :src="a || undefined" class="item aug" alt="" />
            </template>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.detail {
  margin: -4px 0 4px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--panel-bg);
  border: 1px solid var(--shell-border);
  display: flex;
  flex-direction: column;
  gap: 10px;
  cursor: default;
  overflow-x: auto;
}
.state {
  color: var(--muted);
  font-size: 13px;
  text-align: center;
  padding: 16px 0;
}
.team {
  min-width: 700px;
}
.team-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 4px 6px;
  font-size: 12px;
}
.title {
  font-weight: 700;
  font-size: 13px;
}
.team.win .title {
  color: #60a5fa;
}
.team.loss .title {
  color: #f87171;
}
.side,
.totals {
  color: var(--muted);
}
.totals {
  display: flex;
  gap: 10px;
}
.bans {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 3px;
}
.bans-label {
  color: var(--muted);
  margin-right: 4px;
}
.ban {
  width: 18px;
  height: 18px;
  border-radius: 4px;
  filter: grayscale(0.8);
  opacity: 0.8;
}
.grid {
  display: grid;
  grid-template-columns: 88px minmax(80px, 1fr) 92px 72px 72px 40px 36px 30px 152px;
  align-items: center;
  gap: 6px;
  padding: 4px;
}
.head-row {
  font-size: 11px;
  color: var(--muted);
  padding-top: 0;
  padding-bottom: 2px;
}
.row {
  border-radius: 7px;
  font-size: 12px;
}
.row:nth-child(odd) {
  background: rgba(255, 255, 255, 0.02);
}
.row.me {
  background: rgba(168, 85, 247, 0.14);
  box-shadow: inset 2px 0 0 #a855f7;
}
.champ {
  display: flex;
  align-items: center;
  gap: 3px;
}
.champ-wrap {
  position: relative;
}
.champ-icon {
  width: 34px;
  height: 34px;
  border-radius: 7px;
  display: block;
}
.lv {
  position: absolute;
  right: -3px;
  bottom: -3px;
  font-size: 9px;
  font-weight: 700;
  padding: 0 3px;
  line-height: 12px;
  border-radius: 4px;
  background: #0b1a24;
  border: 1px solid #2f8fb3;
  color: #fff;
}
.mini {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.mini img {
  width: 16px;
  height: 16px;
  border-radius: 3px;
  display: block;
}
.rune {
  background: rgba(0, 0, 0, 0.35);
  border-radius: 50% !important;
}
.rune.sub {
  padding: 2px;
  box-sizing: border-box;
}
.who {
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 3px;
  flex-wrap: wrap;
}
.who.link {
  cursor: pointer;
}
.who.link:hover .name {
  color: #c084fc;
  text-decoration: underline;
}
.name {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}
.tag {
  font-size: 11px;
  color: var(--muted);
}
.multi {
  font-size: 10px;
  font-weight: 700;
  padding: 0 5px;
  border-radius: 4px;
  background: rgba(239, 68, 68, 0.18);
  color: #fca5a5;
}
.kda .d {
  color: #f87171;
}
.sub {
  font-size: 10px;
  color: var(--muted);
  margin-top: 1px;
}
.barcell .num {
  font-size: 11px;
}
.bar {
  height: 5px;
  border-radius: 3px;
  background: var(--row-hover);
  margin-top: 3px;
  overflow: hidden;
}
.fill {
  display: block;
  height: 100%;
  border-radius: 3px;
}
.fill.dmg {
  background: #f87171;
}
.fill.taken {
  background: #94a3b8;
}
.plain {
  font-size: 12px;
}
.items {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
}
.item {
  width: 20px;
  height: 20px;
  border-radius: 4px;
  display: block;
}
.item.blank {
  background: var(--row-hover);
}
.item.aug {
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.35);
}
</style>
