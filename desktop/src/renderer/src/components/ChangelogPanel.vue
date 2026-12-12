<script setup lang="ts">
// 패치노트 (Python 판 changelog_panel.py 와 같은 배치: 왼쪽 버전 목록, 오른쪽 변경 내용)
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import data from '../data/changelog.json'
import { lang, useT } from '../i18n'

const emit = defineEmits<{ (e: 'close'): void }>()
const t = useT()

type L10n = string | Record<string, unknown>
interface Group {
  title: L10n
  items: L10n | Record<string, string[]>
}
interface Section {
  icon: string
  title: L10n
  groups: Group[]
}
interface Version {
  version: string
  date: string
  sections: Section[]
}
const versions = (data as { versions: Version[] }).versions
const selected = ref(0)
const current = computed<Version | undefined>(() => versions[selected.value])

function pick<T>(value: unknown): T {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value as T
  const v = value as Record<string, T>
  return v[lang.value] ?? v.en ?? v.ko ?? (Object.values(v)[0] as T)
}
function items(g: Group): string[] {
  const v = pick<string[] | string>(g.items)
  return Array.isArray(v) ? v : v ? [v] : []
}

function relative(date: string): string {
  const d = new Date(date + 'T00:00:00')
  if (isNaN(d.getTime())) return date
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const days = Math.round((today.getTime() - d.getTime()) / 86400000)
  const tt = t.value
  if (days <= 0) return tt('notes.today')
  if (days === 1) return tt('notes.yesterday')
  if (days < 7) return tt('notes.daysAgo', { n: days })
  if (days < 14) return tt('notes.lastWeek')
  if (days < 30) return tt('notes.weeksAgo', { n: Math.floor(days / 7) })
  if (days < 60) return tt('notes.lastMonth')
  if (days < 365) return tt('notes.monthsAgo', { n: Math.floor(days / 30) })
  return tt('notes.yearsAgo', { n: Math.floor(days / 365) })
}

const BADGE: Record<string, string> = {
  account: '#5865f2',
  history: '#8b5cf6',
  game: '#0ea5c6',
  overlay: '#10b981',
  app: '#e8833a'
}
// 영역 아이콘 (흰 선 아이콘)
const ICON: Record<string, string> = {
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0',
  history: 'M5 20V10M12 20V4M19 20v-7',
  game: 'M7 9v4M5 11h4M15 10h.01M18 12h.01M6 6h12a4 4 0 0 1 4 4v2a5 5 0 0 1-9 3h-2a5 5 0 0 1-9-3v-2a4 4 0 0 1 4-4Z',
  overlay: 'M12 3 3 8l9 5 9-5-9-5ZM3 13l9 5 9-5',
  app: 'M5 15c-1 2-1 4-1 4s2 0 4-1M9 15l-3-3 6-7c2-2 5-2 7-2 0 2 0 5-2 7l-7 6Z'
}

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') emit('close')
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="backdrop" @mousedown.self="emit('close')">
    <div class="panel">
      <div class="top">
        <span class="title">{{ t('notes.title') }}</span>
        <button class="close" :aria-label="t('notes.close')" @click="emit('close')">
          <svg viewBox="0 0 24 24" width="18" height="18"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      <div class="body">
        <div class="list">
          <button
            v-for="(v, i) in versions"
            :key="v.version"
            class="ver"
            :class="{ active: i === selected }"
            @click="selected = i"
          >
            <span class="ver-line">
              <span class="ver-num">v{{ v.version }}</span>
              <span v-if="i === 0" class="latest">{{ t('notes.latest') }}</span>
            </span>
            <span class="ver-date">{{ relative(v.date) }}</span>
          </button>
        </div>
        <div :key="selected" class="detail">
          <p v-if="!current" class="empty">{{ t('notes.none') }}</p>
          <section v-for="(s, si) in current?.sections || []" :key="si" class="section">
            <div class="section-head">
              <span class="badge" :style="{ background: BADGE[s.icon] || BADGE.app }">
                <svg viewBox="0 0 24 24" width="17" height="17"><path :d="ICON[s.icon] || ICON.app" /></svg>
              </span>
              <h2>{{ pick<string>(s.title) }}</h2>
            </div>
            <div v-for="(g, gi) in s.groups" :key="gi" class="group">
              <h3>{{ pick<string>(g.title) }}</h3>
              <ul>
                <li v-for="(it, ii) in items(g)" :key="ii">{{ it }}</li>
              </ul>
            </div>
          </section>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.backdrop {
  position: absolute;
  inset: 0;
  z-index: 50;
  background: rgba(0, 0, 0, 0.62);
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: inherit;
}
.panel {
  width: min(860px, calc(100% - 160px));
  min-width: 560px;
  height: min(720px, calc(100% - 120px));
  min-height: 400px;
  display: flex;
  flex-direction: column;
  background: #16171b;
  border: 1px solid #26272d;
  border-radius: 14px;
  padding: 18px 14px 18px 22px;
  box-sizing: border-box;
}
.top {
  display: flex;
  align-items: center;
  margin-bottom: 16px;
  padding-right: 4px;
}
.title {
  font-size: 20px;
  font-weight: 700;
  color: #f2f2f5;
  flex: 1;
}
.close {
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}
.close:hover {
  background: rgba(255, 255, 255, 0.08);
}
.close path {
  stroke: #c9c9cf;
  stroke-width: 2;
  stroke-linecap: round;
  fill: none;
}
.body {
  flex: 1;
  display: flex;
  min-height: 0;
}
.list {
  width: 176px;
  flex: 0 0 auto;
  overflow-y: auto;
  padding-right: 12px;
  border-right: 1px solid rgba(255, 255, 255, 0.06);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.ver {
  height: 56px;
  flex: 0 0 auto;
  border: 0;
  border-radius: 8px;
  background: transparent;
  text-align: left;
  padding: 8px 10px 8px 14px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  font: inherit;
}
.ver:hover {
  background: rgba(255, 255, 255, 0.04);
}
.ver.active {
  background: #22232a;
}
.ver-line {
  display: flex;
  align-items: center;
  gap: 8px;
}
.ver-num {
  font-size: 14px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.55);
}
.ver.active .ver-num {
  color: #f2f2f5;
}
.latest {
  color: #8b5cf6;
  font-size: 11px;
  font-weight: 600;
}
.ver-date {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.4);
}
.ver.active .ver-date {
  color: rgba(255, 255, 255, 0.8);
}
.detail {
  flex: 1;
  overflow-y: auto;
  padding: 6px 40px 24px;
}
.empty {
  color: rgba(255, 255, 255, 0.5);
  font-size: 13px;
}
.section + .section {
  margin-top: 40px;
}
.section-head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.badge {
  width: 28px;
  height: 28px;
  border-radius: 7px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
}
.badge path {
  stroke: #fff;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  fill: none;
}
h2 {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  color: #f2f2f5;
}
.group {
  margin-top: 20px;
}
h3 {
  margin: 0 0 6px;
  font-size: 14px;
  font-weight: 700;
  color: #e6e6ea;
}
ul {
  margin: 0;
  padding-left: 22px;
}
li {
  font-size: 13px;
  line-height: 1.55;
  color: rgba(255, 255, 255, 0.68);
  padding: 3px 0;
}
li::marker {
  color: rgba(255, 255, 255, 0.6);
}
.list::-webkit-scrollbar,
.detail::-webkit-scrollbar {
  width: 8px;
}
.list::-webkit-scrollbar-thumb,
.detail::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.18);
  border-radius: 3px;
}
</style>
