<script setup lang="ts">
// 진행 중인 게임 창 (#ongoing): 단축키로 게임 위에 띄우는 '진행 중인 게임' 화면.
// 보일 때만 진행 중인 게임 화면을 만들어 조회한다(숨겨져 있으면 LCU 요청 없음).
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { NConfigProvider } from 'naive-ui'
import { naiveTheme, themeOverrides } from './theme'
import { useT } from './i18n'
import { startPolling, stopPolling } from './lcu'
import OngoingView from './views/OngoingView.vue'

const t = useT()
const visible = ref(false)
// 같은 저장소(localStorage)를 쓰므로 메인 창에서 정한 단축키를 그대로 읽는다.
const shortcut = ref(localStorage.getItem('pinglee.ongoingWindowShortcut') || '')
function hide(): void {
  window.pinglee.hideOngoingWindow()
}

function setVisible(v: boolean): void {
  visible.value = v
  shortcut.value = localStorage.getItem('pinglee.ongoingWindowShortcut') || ''
  if (v) startPolling()
  else stopPolling()
}

onMounted(async () => {
  window.pinglee.onOngoingWindowVisible(setVisible)
  setVisible(await window.pinglee.ongoingWindowVisible())
})
onBeforeUnmount(() => stopPolling())
</script>

<template>
  <n-config-provider :theme="naiveTheme" :theme-overrides="themeOverrides">
    <div class="frame">
      <div class="bar">
        <span class="title">{{ t('ongoingWindow.title') }}</span>
        <span class="hint">{{ shortcut ? t('ongoingWindow.hint', { k: shortcut }) : '' }}</span>
        <button class="close" :title="t('ongoingWindow.close')" @click="hide">
          <svg viewBox="0 0 24 24" width="14" height="14"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <div class="body">
        <OngoingView v-if="visible" />
      </div>
    </div>
  </n-config-provider>
</template>

<style scoped>
.frame {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  overflow: hidden;
  background: rgba(16, 16, 20, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: var(--shell-text);
}
.bar {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 36px;
  padding: 0 8px 0 16px;
  background: rgba(255, 255, 255, 0.04);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.title {
  font-size: 13px;
  font-weight: 700;
}
.hint {
  flex: 1;
  font-size: 12px;
  color: var(--muted);
}
.close {
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  cursor: pointer;
  display: grid;
  place-items: center;
}
.close:hover {
  background: rgba(255, 255, 255, 0.08);
}
.close path {
  stroke: var(--muted);
  stroke-width: 2;
  stroke-linecap: round;
}
.body {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
</style>
