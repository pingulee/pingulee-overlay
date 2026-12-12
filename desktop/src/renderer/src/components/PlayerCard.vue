<script setup lang="ts">
import { playerName, playerTitle } from '../names'
// 진행 중인 게임의 플레이어 카드 (League Akari 의 PlayerInfoCard 배치를 따름)
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { PlayerInfo, ProStreamer, RankEntry, TeamMember } from '../../../preload/index'
import type { SavedPlayer } from '../../../preload/players-types'
import { useT } from '../i18n'
import { status } from '../lcu'
import { openPlayer } from '../players'
import { dateTime } from '../format'

// reloadKey: 현재 큐·단계. 모드가 바뀌면(같은 사람이라도) 그 모드 전적으로 다시 불러온다(아카리처럼 로딩 후 바뀜).
const props = defineProps<{ member: TeamMember; self: boolean; reloadKey?: string }>()
const t = useT()

const info = ref<PlayerInfo | null>(null)
const loading = ref(true)
const champIcon = ref<string | null>(null)
const copied = ref(false)

// 프로·스트리머 배지(DeepLoL). 설정에서 켤 때만, 이름이 보일 때만 조회한다.
// gameWindows.ts 는 진행 중인 게임 창에서 부작용이 있어 여기서 import 하지 않고 localStorage 를 직접 읽는다.
const tagInfo = ref<ProStreamer | null>(null)
function deeplolOn(): boolean {
  return localStorage.getItem('pinglee.deeplolTags') === '1'
}
async function lookupTag(): Promise<void> {
  tagInfo.value = null
  const i = info.value
  const region = status.value.me?.region
  if (!deeplolOn() || props.member.hidden || !i || !i.name || !i.tag || !region) return
  tagInfo.value = await window.pinglee.deeplolTag(i.name, i.tag, region)
}
const isPro = computed(() => tagInfo.value?.status === 'pro')
const badgeWho = computed(() => {
  const ti = tagInfo.value
  if (!ti) return ''
  return [ti.team, ti.name].filter(Boolean).join(' ')
})
function openCast(url: string): void {
  void window.pinglee.openExternal(url)
}
// 다른 창(설정)에서 토글이 바뀌면 다시 조회
function onStorage(e: StorageEvent): void {
  if (e.key === 'pinglee.deeplolTags') void lookupTag()
}
onMounted(() => window.addEventListener('storage', onStorage))
onBeforeUnmount(() => window.removeEventListener('storage', onStorage))

// 메모·태그·만난 적 있음 (players.ts / savedPlayers.ts)
const saved = ref<SavedPlayer | null>(null)

async function load(force = false): Promise<void> {
  // 이름이 숨겨진 플레이어는 조회할 수 없다: 게임이 시작되면 실제 PUUID 로 다시 그려진다.
  if (props.member.hidden) {
    info.value = null
    saved.value = null
    tagInfo.value = null
    loading.value = false
    return
  }
  loading.value = true
  info.value = null // 모드가 바뀌어 다시 부를 때 로딩을 보이게(아카리처럼)
  tagInfo.value = null
  window.pinglee.players.saved(props.member.puuid).then((v) => (saved.value = v))
  info.value = await window.pinglee.ongoingPlayer(props.member.puuid, force)
  loading.value = false
  void lookupTag()
}

// 닉네임(이름#태그)을 누르면 클립보드에 복사한다.
async function copyName(): Promise<void> {
  if (props.member.hidden || !info.value) return
  const id = info.value.tag ? `${info.value.name}#${info.value.tag}` : info.value.name
  if (!id) return
  try {
    await navigator.clipboard.writeText(id)
    copied.value = true
    setTimeout(() => (copied.value = false), 1000)
  } catch {
    /* 클립보드 접근 실패는 무시 */
  }
}

// 초상화를 누르면 그 플레이어 탭을 연다.
function openTab(): void {
  if (props.member.hidden) return
  openPlayer(
    props.member.puuid,
    info.value ? { name: info.value.name, tag: info.value.tag, icon: info.value.icon } : undefined,
    status.value.me?.puuid
  )
}
const metTitle = computed(() => {
  const e = saved.value?.encounters || []
  return e.length ? t.value('pl.met.last', { t: dateTime(e[0].at) }) : ''
})

watch([() => props.member.puuid, () => props.reloadKey], () => void load(), { immediate: true })
watch(
  () => props.member.championId,
  async (id) => {
    champIcon.value = id ? await window.pinglee.championIcon(id) : null
  },
  { immediate: true }
)

// 티어는 글자 대신 작은 엠블럼으로 보인다 (Community Dragon 의 ranked-mini-crests, assets/tiers)
const EMBLEMS = import.meta.glob('../assets/tiers/*.svg', { eager: true, import: 'default' }) as Record<string, string>
function emblem(tier: string | undefined): string | null {
  return tier ? EMBLEMS[`../assets/tiers/${tier.toLowerCase()}.svg`] || null : null
}
const TIER_COLORS: Record<string, string> = {
  IRON: '#8c7b75',
  BRONZE: '#c07d4a',
  SILVER: '#9aa4af',
  GOLD: '#e6b54a',
  PLATINUM: '#4fc1b6',
  EMERALD: '#3bd16f',
  DIAMOND: '#8b6cf6',
  MASTER: '#b44be1',
  GRANDMASTER: '#ef4444',
  CHALLENGER: '#f4c874'
}
// 'PLATINUM III 40' → [엠블럼] 'III 40'. 엠블럼이 없는 값(언랭 등)은 글자 그대로
function rank(e: RankEntry | null): string {
  if (!e) return 'N/A'
  return [emblem(e.tier) ? '' : e.tier, e.division, e.lp].filter((x) => x !== '' && x != null).join(' ')
}

const winColor = computed(() => {
  const w = info.value?.winRate
  if (w == null) return 'var(--muted)'
  return w >= 60 ? '#22c55e' : w >= 50 ? '#60a5fa' : '#f87171'
})

function date(sec: number): string {
  const d = new Date(sec * 1000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
</script>

<template>
  <div class="card" :class="{ self, hidden: member.hidden }">
    <div class="head">
      <div class="avatar" :class="{ link: !member.hidden }" :title="info ? playerTitle(info.name, info.tag, member.puuid) : ''" @click="openTab">
        <img v-if="info?.icon" :src="info.icon" alt="" />
        <span v-else class="ph" />
        <span v-if="info?.level" class="lv">{{ info.level }}</span>
      </div>
      <div class="who">
        <div class="name-line" :class="{ link: info && !member.hidden }" :title="info ? t('ongoing.copyName') : ''" @click="copyName">
          <span class="name">{{ member.hidden ? t('ongoing.hidden') : info ? playerName(info.name, member.puuid) : (loading ? '...' : '?') }}</span>
          <span v-if="info?.tag" class="tag">#{{ info.tag }}</span>
          <span v-if="copied" class="copied">{{ t('ongoing.copied') }}</span>
        </div>
        <div class="ranks">
          <span v-for="(e, i) in [info?.solo || null, info?.flex || null]" :key="i" class="rank" :title="e ? e.tier : ''" :style="{ color: TIER_COLORS[e?.tier || ''] || 'var(--muted)' }"
            ><img v-if="emblem(e?.tier)" :src="emblem(e?.tier)!" class="emblem" alt="" />{{ rank(e) }}</span
          >
        </div>
      </div>
      <img v-if="champIcon" :src="champIcon" class="champ" alt="" />
    </div>

    <div class="stats">
      <span class="wr" :style="{ color: winColor }">{{ info?.winRate != null ? info.winRate + '%' : '-' }}</span>
      <span class="wl">({{ info?.wins ?? 0 }}{{ t('match.winShort') }} {{ info?.losses ?? 0 }}{{ t('match.lossShort') }})</span>
      <span class="sep" />
      <span class="kda">{{ info?.kda != null ? info.kda.toFixed(2) : '-' }}</span>
      <span class="kda-label">KDA</span>
    </div>

    <div class="tags">
      <template v-if="tagInfo">
        <span class="tag-chip" :class="isPro ? 'pro' : 'streamer'" :title="tagInfo.name">
          {{ isPro ? t('deeplol.pro') : t('deeplol.streamer') }}<template v-if="badgeWho"> · {{ badgeWho }}</template>
        </span>
        <a v-for="s in tagInfo.streams" :key="s.url" class="tag-chip cast" :title="s.url" @click.stop="openCast(s.url)">
          {{ s.label }}
        </a>
      </template>
      <span v-if="self" class="tag-chip self">{{ t('ongoing.self') }}</span>
      <span v-if="member.position" class="tag-chip">{{ t('pos.' + member.position) }}</span>
      <span v-if="info?.privacy" class="tag-chip">{{ t('ongoing.private') }}</span>
      <span v-if="saved?.encounters.length && !self" class="tag-chip met" :title="metTitle">
        {{ t('pl.met.chip', { n: saved.encounters.length }) }}
      </span>
      <span v-for="tg in saved?.tags || []" :key="tg" class="tag-chip user">{{ tg }}</span>
    </div>
    <div v-if="saved?.note" class="note" :title="saved.note">{{ saved.note }}</div>

    <div class="matches">
      <div v-if="member.hidden" class="empty">{{ t('ongoing.hiddenDesc') }}</div>
      <div v-else-if="loading && !info" class="empty">{{ t('history.loading') }}</div>
      <div v-else-if="info && !info.matches.length" class="empty">{{ t('history.none') }}</div>
      <div v-for="m in info?.matches || []" :key="m.gameId" class="m" :class="m.result">
        <img v-if="m.championIcon" :src="m.championIcon" class="m-champ" alt="" />
        <div class="m-info">
          <div class="m-queue">{{ m.queue }}</div>
          <div class="m-date">{{ date(m.created) }}</div>
        </div>
        <div class="m-kda">{{ m.kills }} / {{ m.deaths }} / {{ m.assists }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.card {
  /* 아카리처럼 한 줄에 모두 들어가도록 폭을 나눠 가진다(가로 스크롤 없음). 넓으면 300px 에서 멈춘다. */
  flex: 1 1 0;
  min-width: 0;
  max-width: 300px;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--shell-border);
  border-radius: 10px;
  background: var(--panel-bg);
  padding: 10px;
  min-height: 0;
}
.card.hidden .name-line {
  cursor: default;
}
.card.hidden .name {
  color: var(--muted);
}
.card.self {
  border-color: rgba(168, 85, 247, 0.55);
}
.head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.avatar {
  position: relative;
  width: 40px;
  height: 40px;
  flex: 0 0 auto;
}
.avatar img,
.avatar .ph {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  display: block;
  background: var(--row-hover);
}
.lv {
  position: absolute;
  right: -6px;
  bottom: -4px;
  font-size: 10px;
  font-weight: 700;
  padding: 0 4px;
  line-height: 14px;
  border-radius: 6px;
  background: #0b1a24;
  border: 1px solid #2f8fb3;
  color: #fff;
}
.who {
  min-width: 0;
  flex: 1;
}
.name-line {
  display: flex;
  gap: 4px;
  align-items: baseline;
  white-space: nowrap;
  overflow: hidden;
}
.name {
  font-weight: 700;
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tag {
  font-size: 11px;
  color: var(--muted);
}
.ranks {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 600;
  margin-top: 2px;
}
.rank {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.emblem {
  height: 13px;
  width: auto;
  flex: none;
}
.champ {
  width: 30px;
  height: 30px;
  border-radius: 6px;
  flex: 0 0 auto;
}
.stats {
  display: flex;
  align-items: baseline;
  gap: 4px;
  margin-top: 8px;
  font-size: 12px;
}
.wr {
  font-weight: 700;
  font-size: 14px;
}
.wl,
.kda-label {
  color: var(--muted);
  font-size: 10px;
}
.sep {
  flex: 1;
}
.kda {
  font-weight: 700;
}
.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
  min-height: 18px;
}
.tag-chip {
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--row-hover);
  color: var(--muted);
}
.name-line.link {
  cursor: pointer;
}
.name-line.link:hover .name {
  color: #c084fc;
  text-decoration: underline;
}
.avatar.link {
  cursor: pointer;
}
.copied {
  margin-left: 4px;
  font-size: 10px;
  font-weight: 700;
  color: #34d399;
  flex: 0 0 auto;
}
.tag-chip.pro {
  background: rgba(230, 181, 74, 0.22);
  color: #f4c874;
}
.tag-chip.streamer {
  background: rgba(168, 85, 247, 0.2);
  color: #c084fc;
}
.tag-chip.cast {
  background: rgba(59, 130, 246, 0.18);
  color: #60a5fa;
  cursor: pointer;
}
.tag-chip.cast:hover {
  text-decoration: underline;
}
.tag-chip.met {
  background: rgba(245, 158, 11, 0.2);
  color: #fbbf24;
}
.tag-chip.user {
  background: rgba(168, 85, 247, 0.18);
  color: #c084fc;
}
.note {
  margin-top: 4px;
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tag-chip.self {
  background: rgba(168, 85, 247, 0.25);
  color: #d8b4fe;
}
.matches {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  overflow-y: auto;
  min-height: 0;
  flex: 1;
}
.empty {
  color: var(--muted);
  font-size: 11px;
  text-align: center;
  padding: 12px 0;
}
.m {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 6px;
  border-radius: 5px;
  background: var(--row-hover);
  border-left: 3px solid #8b8f99;
}
.m.win {
  border-left-color: #3b82f6;
  background: rgba(59, 130, 246, 0.1);
}
.m.loss {
  border-left-color: #ef4444;
  background: rgba(239, 68, 68, 0.1);
}
.m-champ {
  width: 22px;
  height: 22px;
  border-radius: 4px;
}
.m-info {
  flex: 1;
  min-width: 0;
}
.m-queue {
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.m-date {
  font-size: 10px;
  color: var(--muted);
}
.m-kda {
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}
/* 카드 안 전적 목록은 좁아서 더 얇게 (색은 전역 스크롤바와 같음) */
.matches::-webkit-scrollbar {
  width: 8px;
}
.matches::-webkit-scrollbar-thumb {
  border-width: 2px;
}
</style>
