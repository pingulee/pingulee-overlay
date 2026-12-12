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

// 위쪽 막대를 끌면 옮기고('move'), 가장자리를 끌면 크기를 바꾼다. 누른 동안 메인이 커서를 따라 창을 움직이고
// 위치·크기를 저장해 다음에 열 때 그대로 연다(ongoingWindow.ts).
const GRIPS = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
function grab(direction: string, e: PointerEvent): void {
  if (e.button !== 0) return
  if (direction === 'move' && (e.target as HTMLElement).closest('button')) return
  e.preventDefault()
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  window.pinglee.grabOngoingWindow(direction)
}
function release(): void {
  window.pinglee.releaseOngoingWindow()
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
      <div class="bar" :title="t('ongoingWindow.dragHint')" @pointerdown="grab('move', $event)" @pointerup="release" @pointercancel="release">
        <span class="title">{{ t('ongoingWindow.title') }}</span>
        <span class="hint">{{ shortcut ? t('ongoingWindow.hint', { k: shortcut }) : '' }}</span>
        <button class="close" :title="t('ongoingWindow.close')" @click="hide">
          <svg viewBox="0 0 24 24" width="14" height="14"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <div class="body">
        <OngoingView v-if="visible" />
      </div>
      <div
        v-for="d in GRIPS"
        :key="d"
        class="grip"
        :class="d"
        @pointerdown="grab(d, $event)"
        @pointerup="release"
        @pointercancel="release"
      />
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
.bar {
  cursor: move;
  user-select: none;
}
/* 가장자리 6px · 모서리 14px 를 끌어 크기를 바꾼다 */
.grip {
  position: absolute;
  z-index: 10;
}
.grip.n,
.grip.s {
  left: 14px;
  right: 14px;
  height: 6px;
  cursor: ns-resize;
}
.grip.e,
.grip.w {
  top: 14px;
  bottom: 14px;
  width: 6px;
  cursor: ew-resize;
}
.grip.n {
  top: 0;
}
.grip.s {
  bottom: 0;
}
.grip.e {
  right: 0;
}
.grip.w {
  left: 0;
}
.grip.ne,
.grip.nw,
.grip.se,
.grip.sw {
  width: 14px;
  height: 14px;
}
.grip.ne {
  top: 0;
  right: 0;
  cursor: nesw-resize;
}
.grip.sw {
  bottom: 0;
  left: 0;
  cursor: nesw-resize;
}
.grip.nw {
  top: 0;
  left: 0;
  cursor: nwse-resize;
}
.grip.se {
  bottom: 0;
  right: 0;
  cursor: nwse-resize;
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
  position: relative;
  z-index: 11; /* 모서리 손잡이보다 위 */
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
