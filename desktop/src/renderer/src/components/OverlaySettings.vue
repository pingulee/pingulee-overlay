<script setup lang="ts">
// 설정 화면 '오버레이' 탭. 다른 설정 탭과 같은 모양(제목·설명 + 켜기/끄기 스위치)으로 보여 준다.
// 이번에 옮긴 기능만 넣었다: 적 스펠 & 궁극기 타이머, 적 궁극기 칸, 캡처에서 숨기기.
// 위치는 게임 안에서 오버레이 오른쪽 위 톱니로 바꾸고, 여기서는 기본 위치로 되돌리기만 한다.
import { ref, onMounted } from 'vue'
import { NSwitch } from 'naive-ui'
import { useT } from '../i18n'

const t = useT()

const spellOverlay = ref(true)
const enemyUltimate = ref(true)
const capture = ref(true)
const moved = ref(false)

async function load(): Promise<void> {
  const s = await window.pinglee.overlaySettings()
  spellOverlay.value = s.features.spell_overlay
  enemyUltimate.value = s.features.enemy_ultimate
  capture.value = s.prefs.capture_protection
  moved.value = s.prefs.position !== null || s.prefs.size !== 1
}

onMounted(load)

async function setSpellOverlay(value: boolean): Promise<void> {
  spellOverlay.value = (await window.pinglee.setOverlayFeatures({ spell_overlay: value })).spell_overlay
}

async function setUltimate(value: boolean): Promise<void> {
  enemyUltimate.value = (await window.pinglee.setOverlayFeatures({ enemy_ultimate: value })).enemy_ultimate
}

async function setCapture(value: boolean): Promise<void> {
  capture.value = (await window.pinglee.setOverlayPrefs({ capture_protection: value })).capture_protection
}

async function resetPosition(): Promise<void> {
  await window.pinglee.setOverlayPrefs({ position: null, size: 1 })
  moved.value = false
}
</script>

<template>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('overlay.spellTitle') }}</div>
      <div class="desc">{{ t('overlay.spellDesc') }}</div>
    </div>
    <n-switch :value="spellOverlay" @update:value="setSpellOverlay" />
  </div>

  <div class="row">
    <div class="label">
      <div class="title">{{ t('overlay.ultimate') }}</div>
      <div class="desc">{{ t('overlay.ultimateDesc') }}</div>
    </div>
    <n-switch :value="enemyUltimate" :disabled="!spellOverlay" @update:value="setUltimate" />
  </div>

  <div class="row">
    <div class="label">
      <div class="title">{{ t('overlay.capture') }}</div>
      <div class="desc">{{ t('overlay.captureDesc') }}</div>
    </div>
    <n-switch :value="capture" @update:value="setCapture" />
  </div>

  <div class="row">
    <div class="label">
      <div class="title">{{ t('overlay.layout') }}</div>
      <div class="desc">{{ t('overlay.layoutDesc') }}</div>
    </div>
    <button class="reset" :disabled="!moved" @click="resetPosition">{{ t('overlay.reset') }}</button>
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
</style>
