<script setup lang="ts">
// 단축키 고르기 버튼: 누르고 키 조합을 입력하면 Electron 단축키 문자열로 저장한다. Esc 는 취소.
import { ref } from 'vue'
import { useT } from '../i18n'
import { toAccelerator } from '../clientTools'

const model = defineModel<string | null>({ required: true })
const t = useT()
const recording = ref(false)

function start(): void {
  recording.value = true
  const onKey = (e: KeyboardEvent): void => {
    e.preventDefault()
    if (e.code === 'Escape') return stop()
    const acc = toAccelerator(e)
    if (!acc) return // 조합키만 눌렀으면 계속 기다린다
    model.value = acc
    stop()
  }
  const stop = (): void => {
    recording.value = false
    window.removeEventListener('keydown', onKey, true)
  }
  window.addEventListener('keydown', onKey, true)
}
</script>

<template>
  <span class="recorder">
    <span v-if="model && !recording" class="kbd">{{ model }}</span>
    <button class="btn" :class="{ on: recording }" @click="start">
      {{ recording ? t('client.recording') : t('client.select') }}
    </button>
    <button class="link-btn" :disabled="!model" @click="model = null">{{ t('client.unset') }}</button>
  </span>
</template>

<style scoped>
.recorder {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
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
.btn {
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
.btn:hover {
  background: var(--row-hover);
}
.btn.on {
  border-color: #a855f7;
  color: #d8b4fe;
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
