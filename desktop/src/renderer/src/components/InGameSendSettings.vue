<script setup lang="ts">
// 설정 > 채팅 보내기 (League Akari 의 in-game-send 를 따름): 고정 문구와 팀 전적 요약을 단축키로 채팅에 보낸다.
import { ref } from 'vue'
import { NSwitch, NInputNumber, NInput, NCheckbox } from 'naive-ui'
import { useT } from '../i18n'
import { sendConfig, sendFailed, newTextId } from '../inGameSend'
import ShortcutRecorder from './ShortcutRecorder.vue'

const t = useT()
const c = sendConfig
const TARGETS = ['friendly', 'enemy', 'all'] as const
const MAX_TEXTS = 20

const failed = (acc: string | null): boolean => !!acc && sendFailed.value.includes(acc)

// 팀 전적 요약 미리 보기 (보내지 않고 보낼 내용만 보여 준다)
const preview = ref<{ target: string; lines: string[] } | null>(null)
const previewBusy = ref(false)
async function showPreview(target: (typeof TARGETS)[number]): Promise<void> {
  previewBusy.value = true
  const lines = await window.pinglee.inGameSendSummary(target)
  preview.value = { target, lines }
  previewBusy.value = false
}

function addText(): void {
  if (c.value.texts.length >= MAX_TEXTS) return
  c.value.texts.push({ id: newTextId(), title: '', content: '', shortcut: null })
}
function removeText(id: string): void {
  c.value.texts = c.value.texts.filter((x) => x.id !== id)
}
</script>

<template>
  <div class="group">{{ t('send.group') }}</div>
  <div class="row" :class="{ parent: c.enabled }">
    <div class="label">
      <div class="title">{{ t('send.enable') }}</div>
      <div class="desc">{{ t('send.enableDesc') }}</div>
      <div class="desc warn">{{ t('send.risk') }}</div>
    </div>
    <n-switch v-model:value="c.enabled" />
  </div>

  <template v-if="c.enabled">
    <div class="row child">
      <div class="label">
        <div class="title">{{ t('send.cancel') }}</div>
        <div class="desc">{{ t('send.cancelDesc') }}</div>
        <div v-if="failed(c.cancelShortcut)" class="desc warn">{{ t('send.failed') }}</div>
      </div>
      <ShortcutRecorder v-model="c.cancelShortcut" />
    </div>
    <div class="row child">
      <div class="label">
        <div class="title">{{ t('send.interval') }}</div>
        <div class="desc">{{ t('send.intervalDesc') }}</div>
      </div>
      <n-input-number v-model:value="c.interval" class="num" :min="20" :max="2000" :step="5" :show-button="false">
        <template #suffix>ms</template>
      </n-input-number>
    </div>

    <!-- 팀 전적 요약 -->
    <div class="group">{{ t('send.summary') }}</div>
    <div class="row">
      <div class="label">
        <div class="title">{{ t('send.summaryItems') }}</div>
        <div class="desc">{{ t('send.summaryDesc') }}</div>
      </div>
      <n-checkbox v-model:checked="c.summary.rank">{{ t('send.rank') }}</n-checkbox>
      <n-checkbox v-model:checked="c.summary.winRate">{{ t('send.winRate') }}</n-checkbox>
      <n-checkbox v-model:checked="c.summary.kda">KDA</n-checkbox>
    </div>
    <div v-for="target in TARGETS" :key="target" class="row">
      <div class="label">
        <div class="title">{{ t('send.target.' + target) }}</div>
        <div v-if="failed(c.summary.shortcuts[target])" class="desc warn">{{ t('send.failed') }}</div>
      </div>
      <button class="btn" :disabled="previewBusy" @click="showPreview(target)">{{ t('send.preview') }}</button>
      <ShortcutRecorder v-model="c.summary.shortcuts[target]" />
    </div>
    <div v-if="preview" class="preview">
      <div class="preview-head">
        <span>{{ t('send.previewOf', { t: t('send.target.' + preview.target) }) }}</span>
        <button class="link-btn" @click="preview = null">{{ t('ongoingWindow.close') }}</button>
      </div>
      <div v-if="!preview.lines.length" class="muted">{{ t('send.previewEmpty') }}</div>
      <div v-for="(line, i) in preview.lines" :key="i" class="line">{{ line }}</div>
    </div>

    <!-- 고정 문구 -->
    <div class="group">{{ t('send.texts') }}</div>
    <div v-for="item in c.texts" :key="item.id" class="text-item">
      <div class="text-top">
        <n-input v-model:value="item.title" class="text-title" :placeholder="t('send.textTitle')" maxlength="64" />
        <ShortcutRecorder v-model="item.shortcut" />
        <button class="link-btn danger" @click="removeText(item.id)">{{ t('send.remove') }}</button>
      </div>
      <n-input
        v-model:value="item.content"
        type="textarea"
        :autosize="{ minRows: 2, maxRows: 8 }"
        :placeholder="t('send.textContent')"
      />
      <div v-if="failed(item.shortcut)" class="desc warn">{{ t('send.failed') }}</div>
    </div>
    <button class="btn add" :disabled="c.texts.length >= MAX_TEXTS" @click="addText">{{ t('send.add') }}</button>
  </template>
</template>

<style scoped>
/* SettingsView.vue 의 줄 모양과 같다 */
.group {
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
  margin: 26px 0 2px;
}
.group:first-child {
  margin-top: 0;
}
.row {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 18px 0;
  border-bottom: 1px solid var(--shell-border);
}
.label {
  flex: 1;
  min-width: 0;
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
.desc.warn {
  color: #f59e0b;
}
.muted {
  color: var(--muted);
  font-size: 12px;
}
.num {
  width: 110px;
}
.btn {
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
.btn:hover:not(:disabled) {
  background: var(--row-hover);
}
.btn:disabled {
  opacity: 0.5;
  cursor: default;
}
.btn.add {
  margin-top: 12px;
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
.link-btn:hover {
  color: var(--shell-text);
}
.link-btn.danger:hover {
  color: #f87171;
}
.preview {
  margin: 12px 0 4px;
  padding: 12px 14px;
  border: 1px solid var(--shell-border);
  border-radius: 10px;
  background: var(--row-hover);
  font-size: 13px;
}
.preview-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-weight: 600;
  margin-bottom: 6px;
}
.line {
  font-family: Consolas, monospace;
  font-size: 12px;
  line-height: 1.7;
  white-space: pre-wrap;
}
.text-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 0;
  border-bottom: 1px solid var(--shell-border);
}
.text-top {
  display: flex;
  align-items: center;
  gap: 12px;
}
.text-title {
  flex: 1;
}
</style>
