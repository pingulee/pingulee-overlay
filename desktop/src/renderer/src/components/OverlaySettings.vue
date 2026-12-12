<script setup lang="ts">
// 설정 화면 '오버레이' 탭. Python 판 overlay_settings_ui.py 의 카드(제목 + 설명 + 사용 버튼, 미리보기 이미지는 뺌)와
// settings_panel.py 의 '캡처에서 오버레이 숨기기'를 옮겼다. 이번에 옮긴 기능만 보여 준다.
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { NSwitch } from 'naive-ui'
import { useT } from '../i18n'

const t = useT()

const features = ref({ spell_overlay: true, enemy_ultimate: true })
const capture = ref(true)
const editing = ref(false)
const moved = ref(false)

onMounted(async () => {
  const s = await window.pinglee.overlaySettings()
  features.value = { spell_overlay: s.features.spell_overlay, enemy_ultimate: s.features.enemy_ultimate }
  capture.value = s.prefs.capture_protection
  editing.value = s.editing
  moved.value = s.prefs.position !== null || s.prefs.size !== 1
})

// 탭을 떠나면 위치 편집을 끝낸다 (편집 중에는 오버레이가 클릭을 모두 받으므로).
onBeforeUnmount(() => {
  if (editing.value) window.pinglee.setOverlayEditing(false)
})

// Python 판과 같다: 카드 버튼은 spell_overlay 와 enemy_ultimate 를 함께 켜고 끈다.
const enabled = computed(() => features.value.spell_overlay && features.value.enemy_ultimate)
const partial = computed(() => features.value.spell_overlay && !features.value.enemy_ultimate)

async function toggleCard(): Promise<void> {
  const value = !enabled.value
  const f = await window.pinglee.setOverlayFeatures({ spell_overlay: value, enemy_ultimate: value })
  features.value = { spell_overlay: f.spell_overlay, enemy_ultimate: f.enemy_ultimate }
}

async function setUltimate(value: boolean): Promise<void> {
  const f = await window.pinglee.setOverlayFeatures({ enemy_ultimate: value })
  features.value = { spell_overlay: f.spell_overlay, enemy_ultimate: f.enemy_ultimate }
}

async function setCapture(value: boolean): Promise<void> {
  capture.value = (await window.pinglee.setOverlayPrefs({ capture_protection: value })).capture_protection
}

async function toggleEditing(): Promise<void> {
  editing.value = await window.pinglee.setOverlayEditing(!editing.value)
  if (!editing.value) {
    const s = await window.pinglee.overlaySettings()
    moved.value = s.prefs.position !== null || s.prefs.size !== 1
  }
}

async function resetPosition(): Promise<void> {
  await window.pinglee.setOverlayPrefs({ position: null, size: 1 })
  moved.value = false
}

</script>

<template>
  <div class="overlay-settings">
    <div class="card" :class="{ on: enabled }">
      <div class="body">
        <div class="card-title">{{ t('overlay.spellTitle') }}</div>
        <div class="card-desc">{{ t('overlay.spellDesc') }}</div>
        <button class="activation" :class="{ on: enabled }" @click="toggleCard">
          {{ partial ? t('overlay.partial') : enabled ? t('overlay.enabled') : t('overlay.disabled') }}
        </button>
      </div>
    </div>

    <div class="row">
      <div class="label">
        <div class="title">{{ t('overlay.ultimate') }}</div>
      </div>
      <n-switch
        :value="features.enemy_ultimate"
        :disabled="!features.spell_overlay"
        @update:value="setUltimate"
      />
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
      <button v-if="moved && !editing" class="plain" @click="resetPosition">{{ t('overlay.reset') }}</button>
      <button class="plain" :class="{ active: editing }" @click="toggleEditing">
        {{ editing ? t('overlay.editDone') : t('overlay.edit') }}
      </button>
    </div>

    <p class="tip">{{ t('overlay.tip') }}</p>
  </div>
</template>

<style scoped>
.card {
  max-width: 460px;
  border-radius: 16px;
  background: #1b1e24;
  border: 1px solid #262930;
  overflow: hidden;
  margin-bottom: 8px;
}
.card.on {
  border-color: #16321f;
}
.body {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.card-title {
  font-size: 19px;
  font-weight: 700;
  color: #e4e5e9;
}
.card-desc {
  font-size: 12px;
  color: #9398a5;
  min-height: 48px;
}
.activation {
  border: 0;
  border-radius: 9px;
  background: #262a33;
  color: #979ba5;
  font: inherit;
  font-size: 15px;
  font-weight: 700;
  padding: 11px;
  cursor: pointer;
}
.activation:hover {
  background: #2f3440;
}
.activation.on {
  background: #073612;
  color: #2be50a;
}
.activation.on:hover {
  background: #0a4b1b;
}
.row {
  display: flex;
  align-items: center;
  gap: 12px;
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
.plain {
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
.plain:hover {
  background: var(--row-hover);
}
.plain.active {
  border-color: #c8aa6e;
  color: #c8aa6e;
}
.tip {
  font-size: 12px;
  color: var(--muted);
  margin-top: 16px;
}
</style>
