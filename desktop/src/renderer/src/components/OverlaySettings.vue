<script setup lang="ts">
// 설정 화면 '오버레이' 탭. 다른 설정 탭과 같은 모양(제목·설명 + 켜기/끄기 스위치)으로 보여 준다.
// 적 스펠 & 궁극기 타이머, 적 궁극기 칸, 아군 궁극기, 골드 비교, 증강 등급(Python 판 feature_overlay.py).
// 캡처에서 숨기기는 '스트리머 모드'라는 이름으로 프로그램 탭에 있다.
// 위치는 게임 안에서 오버레이 오른쪽 위 톱니로 바꾸고, 여기서는 기본 위치로 되돌리기만 한다.
import { ref, onMounted, onBeforeUnmount } from 'vue'
import type { ChatLearnState } from '../../../preload/index'
import { NSwitch } from 'naive-ui'
import { useT } from '../i18n'
import { toAccelerator } from '../clientTools'
import {
  respawnEnabled,
  ongoingWindowEnabled,
  ongoingWindowShortcut,
  ongoingWindowFailed
} from '../gameWindows'

const t = useT()

const spellOverlay = ref(true)
const enemyUltimate = ref(true)
const allyUltimate = ref(true)
const itemValue = ref(true)
const augmentTiers = ref(true)
const moved = ref(false)

async function load(): Promise<void> {
  const s = await window.pinglee.overlaySettings()
  spellOverlay.value = s.features.spell_overlay
  enemyUltimate.value = s.features.enemy_ultimate
  allyUltimate.value = s.features.ally_ultimate
  itemValue.value = s.features.item_value
  augmentTiers.value = s.features.augment_tiers
  moved.value = s.prefs.position !== null || s.prefs.size !== 1
}

onMounted(load)

// 채팅창 학습: 누르고 게임에서 Enter 로 채팅창을 열면 채팅 줄을 찾아 위치·크기를 저장한다
const chat = ref<ChatLearnState>({ state: 'idle', learned: false, manual: false })
let offChat: (() => void) | null = null
onMounted(async () => {
  chat.value = await window.pinglee.chatOcrState()
  offChat = window.pinglee.onChatLearn((s) => (chat.value = s))
})
onBeforeUnmount(() => offChat?.())
function learnChat(): void {
  if (chat.value.state === 'learning') void window.pinglee.cancelLearnChat()
  else void window.pinglee.learnChat()
}
async function resetChat(): Promise<void> {
  chat.value = await window.pinglee.resetChatRegion()
}
function chatStatus(s: ChatLearnState): string {
  if (s.state === 'learning') return t.value('chatOcr.learning', { s: s.secondsLeft, n: s.lines })
  if (s.state === 'done') return t.value('chatOcr.done', { n: s.lines })
  if (s.state === 'failed') return t.value('chatOcr.failed.' + s.reason)
  return s.manual ? t.value('chatOcr.learned') : s.learned ? t.value('chatOcr.auto') : t.value('chatOcr.default')
}

async function setSpellOverlay(value: boolean): Promise<void> {
  spellOverlay.value = (await window.pinglee.setOverlayFeatures({ spell_overlay: value })).spell_overlay
}

async function setUltimate(value: boolean): Promise<void> {
  enemyUltimate.value = (await window.pinglee.setOverlayFeatures({ enemy_ultimate: value })).enemy_ultimate
}

async function setFeature(key: 'ally_ultimate' | 'item_value' | 'augment_tiers', value: boolean): Promise<void> {
  const next = await window.pinglee.setOverlayFeatures({ [key]: value })
  allyUltimate.value = next.ally_ultimate
  itemValue.value = next.item_value
  augmentTiers.value = next.augment_tiers
}

// 진행 중인 게임 창 단축키 녹화 (설정 > 클라이언트의 강제 종료 단축키와 같은 방식)
const recording = ref(false)
function startRecording(): void {
  recording.value = true
  const onKey = (e: KeyboardEvent): void => {
    e.preventDefault()
    if (e.code === 'Escape') return stop()
    const acc = toAccelerator(e)
    if (!acc) return // 조합키만 눌렀으면 계속 기다린다
    ongoingWindowShortcut.value = acc
    stop()
  }
  const stop = (): void => {
    recording.value = false
    window.removeEventListener('keydown', onKey, true)
  }
  window.addEventListener('keydown', onKey, true)
}

function previewOngoingWindow(): void {
  window.pinglee.toggleOngoingWindow()
}

async function resetPosition(): Promise<void> {
  await window.pinglee.setOverlayPrefs({ position: null, size: 1 })
  moved.value = false
}
</script>

<template>
  <div class="row" :class="{ parent: spellOverlay }">
    <div class="label">
      <div class="title">{{ t('overlay.spellTitle') }}</div>
      <div class="desc">{{ t('overlay.spellDesc') }}</div>
    </div>
    <n-switch :value="spellOverlay" @update:value="setSpellOverlay" />
  </div>

  <div v-if="spellOverlay" class="row child">
    <div class="label">
      <div class="title">{{ t('overlay.ultimate') }}</div>
      <div class="desc">{{ t('overlay.ultimateDesc') }}</div>
    </div>
    <n-switch :value="enemyUltimate" @update:value="setUltimate" />
  </div>

  <div v-if="spellOverlay" class="row child">
    <div class="label">
      <div class="title">{{ t('chatOcr.title') }}</div>
      <div class="desc">{{ t('chatOcr.desc') }}</div>
      <div class="desc" :class="{ warn: chat.state === 'failed' }">{{ chatStatus(chat) }}</div>
    </div>
    <button class="reset" :class="{ on: chat.state === 'learning' }" @click="learnChat">
      {{ chat.state === 'learning' ? t('chatOcr.stop') : t('chatOcr.learn') }}
    </button>
    <button class="link-btn" :disabled="chat.state === 'learning'" @click="resetChat">{{ t('chatOcr.reset') }}</button>
  </div>

  <div class="row">
    <div class="label">
      <div class="title">{{ t('overlay.allyUlt') }}</div>
      <div class="desc">{{ t('overlay.allyUltDesc') }}</div>
    </div>
    <n-switch :value="allyUltimate" @update:value="(v: boolean) => setFeature('ally_ultimate', v)" />
  </div>

  <div class="row">
    <div class="label">
      <div class="title">{{ t('overlay.gold') }}</div>
      <div class="desc">{{ t('overlay.goldDesc') }}</div>
    </div>
    <n-switch :value="itemValue" @update:value="(v: boolean) => setFeature('item_value', v)" />
  </div>

  <div class="row">
    <div class="label">
      <div class="title">{{ t('overlay.augment') }}</div>
      <div class="desc">{{ t('overlay.augmentDesc') }}</div>
    </div>
    <n-switch :value="augmentTiers" @update:value="(v: boolean) => setFeature('augment_tiers', v)" />
  </div>

  <div class="row">
    <div class="label">
      <div class="title">{{ t('overlay.layout') }}</div>
      <div class="desc">{{ t('overlay.layoutDesc') }}</div>
    </div>
    <button class="reset" :disabled="!moved" @click="resetPosition">{{ t('overlay.reset') }}</button>
  </div>

  <div class="row">
    <div class="label">
      <div class="title">{{ t('respawn.setting') }}</div>
      <div class="desc">{{ t('respawn.settingDesc') }}</div>
    </div>
    <n-switch v-model:value="respawnEnabled" />
  </div>

  <div class="row" :class="{ parent: ongoingWindowEnabled }">
    <div class="label">
      <div class="title">{{ t('ongoingWindow.setting') }}</div>
      <div class="desc">{{ t('ongoingWindow.settingDesc') }}</div>
    </div>
    <button v-if="ongoingWindowEnabled" class="reset" @click="previewOngoingWindow">{{ t('ongoingWindow.preview') }}</button>
    <n-switch v-model:value="ongoingWindowEnabled" />
  </div>
  <div v-if="ongoingWindowEnabled" class="row child">
    <div class="label">
      <div class="title">{{ t('ongoingWindow.shortcut') }}</div>
      <div class="desc">{{ t('ongoingWindow.shortcutDesc') }}</div>
      <div v-if="ongoingWindowFailed && ongoingWindowShortcut" class="desc warn">{{ t('client.shortcutFailed') }}</div>
    </div>
    <span v-if="ongoingWindowShortcut && !recording" class="kbd">{{ ongoingWindowShortcut }}</span>
    <button class="reset" :class="{ on: recording }" @click="startRecording">
      {{ recording ? t('client.recording') : t('client.select') }}
    </button>
    <button class="link-btn" :disabled="!ongoingWindowShortcut" @click="ongoingWindowShortcut = null">
      {{ t('client.unset') }}
    </button>
  </div>
</template>

<style scoped>
/* SettingsView.vue 의 줄 모양과 같다 */
.row {
  display: flex;
  align-items: center;
  gap: 20px;
  padding: 18px 0;
  border-bottom: 1px solid var(--shell-border);
}
.label {
  flex: 1;
}
.title {
  font-size: 14px;
  font-weight: 600;
}
.desc {
  font-size: 12px;
  color: var(--muted);
  margin-top: 3px;
}
.reset {
  flex: 0 0 auto;
  height: 34px;
  padding: 0 14px;
  border: 1px solid var(--shell-border);
  border-radius: 8px;
  background: transparent;
  color: var(--shell-text);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.reset:hover:not(:disabled) {
  background: var(--row-hover);
}
.reset:disabled {
  color: var(--muted);
  cursor: default;
}
.reset.on {
  border-color: #a855f7;
  color: #d8b4fe;
}
.desc.warn {
  color: #f59e0b;
}
.kbd {
  font-size: 12px;
  font-weight: 600;
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid var(--shell-border);
  background: var(--row-hover);
  white-space: nowrap;
}
.link-btn {
  background: none;
  border: 0;
  color: var(--muted);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  padding: 4px;
}
.link-btn:hover:not(:disabled) {
  color: var(--shell-text);
}
.link-btn:disabled {
  opacity: 0.4;
  cursor: default;
}
</style>
