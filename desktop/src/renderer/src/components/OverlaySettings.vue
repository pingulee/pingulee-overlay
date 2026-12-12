<script setup lang="ts">
// 설정 화면 '오버레이' 탭. 다른 설정 탭과 같은 모양(제목·설명 + 켜기/끄기 스위치)으로 보여 준다.
// 이번에 옮긴 기능만 넣었다: 적 스펠 & 궁극기 타이머, 적 궁극기 칸, 캡처에서 숨기기, 위치 편집.
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { NSwitch } from 'naive-ui'
import { useT } from '../i18n'

const t = useT()

const spellOverlay = ref(true)
const enemyUltimate = ref(true)
const capture = ref(true)
const editing = ref(false)
const moved = ref(false)

async function load(): Promise<void> {
  const s = await window.pinglee.overlaySettings()
  spellOverlay.value = s.features.spell_overlay
  enemyUltimate.value = s.features.enemy_ultimate
  capture.value = s.prefs.capture_protection
  editing.value = s.editing
  moved.value = s.prefs.position !== null || s.prefs.size !== 1
}

onMounted(load)

// 탭을 떠나면 위치 편집을 끝낸다 (편집 중에는 오버레이가 클릭을 모두 받으므로).
onBeforeUnmount(() => {
  if (editing.value) window.pinglee.setOverlayEditing(false)
})

async function setSpellOverlay(value: boolean): Promise<void> {
  spellOverlay.value = (await window.pinglee.setOverlayFeatures({ spell_overlay: value })).spell_overlay
}

async function setUltimate(value: boolean): Promise<void> {
  enemyUltimate.value = (await window.pinglee.setOverlayFeatures({ enemy_ultimate: value })).enemy_ultimate
}

async function setCapture(value: boolean): Promise<void> {
  capture.value = (await window.pinglee.setOverlayPrefs({ capture_protection: value })).capture_protection
}

async function setEditing(value: boolean): Promise<void> {
  editing.value = await window.pinglee.setOverlayEditing(value)
  if (!editing.value) await load()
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
    <button v-if="moved && !editing" class="reset" @click="resetPosition">{{ t('overlay.reset') }}</button>
    <n-switch :value="editing" @update:value="setEditing" />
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
  border: 0;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 12px;
  text-decoration: underline;
  cursor: pointer;
}
.reset:hover {
  color: var(--shell-text);
}
</style>
