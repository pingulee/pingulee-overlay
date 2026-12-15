<script setup lang="ts">
// 스펠 체크 앱 설정 창: 스펠 체크기·채팅 알림 읽기·골드 비교·스트리머 모드·시작 시 실행.
import { onMounted, reactive, ref } from 'vue'
import type { ChatLearnState } from '../../../preload/index'
import type { PingleeLiteApi } from '../../../preload/lite'

const api = (window as unknown as { pingleeLite: PingleeLiteApi }).pingleeLite

const on = reactive({ spell: true, gold: true, capture: true, autostart: false })
const chat = ref<ChatLearnState>({ state: 'idle', learned: false, manual: false, config: false, timestampsOff: false })

onMounted(async () => {
  api.onChatLearn((s) => (chat.value = s))
  const s = await api.settings()
  on.spell = s.features.spell_overlay
  on.gold = s.features.item_value
  on.capture = s.prefs.capture_protection
  on.autostart = await api.getAutostart()
  chat.value = await api.chatState()
})

async function toggleSpell(): Promise<void> {
  on.spell = (await api.setFeatures({ spell_overlay: !on.spell })).spell_overlay
}
async function toggleGold(): Promise<void> {
  on.gold = (await api.setFeatures({ item_value: !on.gold })).item_value
}
async function toggleCapture(): Promise<void> {
  on.capture = (await api.setPrefs({ capture_protection: !on.capture })).capture_protection
}
async function toggleAutostart(): Promise<void> {
  await api.setAutostart(!on.autostart)
  on.autostart = await api.getAutostart()
}

function learnChat(): void {
  if (chat.value.state === 'learning') void api.cancelLearnChat()
  else void api.learnChat()
}
async function resetChat(): Promise<void> {
  chat.value = await api.resetChat()
}

const FAILED = {
  'no-game': '학습 실패: 게임 화면을 찾지 못했습니다. 게임 중에 다시 눌러 주세요.',
  'no-chat': '학습 실패: 채팅 줄을 찾지 못했습니다. 채팅에 시각 표시가 보이는지 확인하고 Enter로 채팅창을 연 채로 다시 해 주세요.',
  'no-ocr': '학습 실패: Windows 글자 인식을 쓸 수 없습니다.'
}
function chatStatus(s: ChatLearnState): string {
  if (s.state === 'learning') return `학습 중… 게임에서 Enter로 채팅창을 열어 두세요. (${s.secondsLeft}초 남음, 찾은 줄 ${s.lines}개)`
  if (s.state === 'done') return `학습 완료: 채팅 줄 ${s.lines}개로 위치와 크기를 정했습니다.`
  if (s.state === 'failed') return FAILED[s.reason]
  if (s.timestampsOff) return '롤에서 채팅 시각 표시가 꺼져 있어 알림을 읽을 수 없습니다. 게임 설정 > 인터페이스에서 채팅 시각 표시를 켜 주세요.'
  if (s.config && !s.manual) return '롤 설정에 저장된 채팅창 위치와 크기를 씁니다.'
  if (s.manual) return '학습한 채팅창 위치를 씁니다.'
  return s.learned ? '게임 중 본 채팅 줄로 맞춘 위치를 씁니다.' : '기본 위치를 씁니다. 채팅창을 옮겼다면 학습해 주세요.'
}
</script>

<template>
  <div class="shell">
    <header class="titlebar">
      <span class="logo">pingulee</span><span class="sub">스펠 체크</span>
      <div class="no-drag buttons">
        <button aria-label="최소화" @click="api.minimize()">&#x2013;</button>
        <button aria-label="닫기" title="닫아도 트레이에서 계속 돌아갑니다" @click="api.close()">&#x2715;</button>
      </div>
    </header>

    <main>
      <section>
        <div class="row">
          <div class="label">
            <div class="title">적 스펠 &amp; 궁극기 타이머</div>
            <div class="desc">미니맵 왼쪽에 적 스펠·궁 칸을 띄웁니다. 칸을 누르면 남은 쿨타임을 셉니다. 소환사의 협곡 전용.</div>
          </div>
          <button class="switch" role="switch" aria-label="적 스펠 & 궁극기 타이머" :aria-checked="on.spell" @click="toggleSpell"><i /></button>
        </div>
        <div v-if="on.spell" class="row child">
          <div class="label">
            <div class="title">채팅 알림 읽기</div>
            <div class="desc">아군이 채팅에 남긴 적 스펠·궁 알림으로 타이머를 자동으로 돌립니다.</div>
            <div class="desc state" :class="{ warn: chat.state === 'failed' || (chat.state === 'idle' && chat.timestampsOff) }">{{ chatStatus(chat) }}</div>
            <div class="actions">
              <button class="small" @click="learnChat">{{ chat.state === 'learning' ? '학습 멈춤' : '채팅창 학습' }}</button>
              <button class="small plain" :disabled="chat.state === 'learning'" @click="resetChat">초기화</button>
            </div>
          </div>
        </div>
      </section>

      <section class="row">
        <div class="label">
          <div class="title">아군·상대 골드 비교</div>
          <div class="desc">Tab 점수판 가운데에 줄마다, 그리고 팀 합계로 아이템 가치 차이를 보여 줍니다.</div>
        </div>
        <button class="switch" role="switch" aria-label="아군·상대 골드 비교" :aria-checked="on.gold" @click="toggleGold"><i /></button>
      </section>

      <section class="row">
        <div class="label">
          <div class="title">스트리머 모드</div>
          <div class="desc">오버레이와 이 창이 녹화·방송에 찍히지 않게 하고 작업 표시줄에서도 숨깁니다. 트레이 아이콘으로 엽니다.</div>
        </div>
        <button class="switch" role="switch" aria-label="스트리머 모드" :aria-checked="on.capture" @click="toggleCapture"><i /></button>
      </section>

      <section class="row">
        <div class="label">
          <div class="title">Windows 시작 시 실행</div>
          <div class="desc">창 없이 트레이에서 시작합니다.</div>
        </div>
        <button class="switch" role="switch" aria-label="Windows 시작 시 실행" :aria-checked="on.autostart" @click="toggleAutostart"><i /></button>
      </section>
    </main>
  </div>
</template>

<style scoped>
.shell {
  --shell-bg: #141416;
  --shell-text: #e4e4e7;
  --shell-border: rgba(255, 255, 255, 0.08);
  --muted: rgba(255, 255, 255, 0.55);
}
header {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 46px;
  padding: 0 8px 0 18px;
  background: #101012;
  border-bottom: 1px solid var(--shell-border);
}
.logo {
  font-family: 'Comfortaa', 'Pretendard', sans-serif;
  font-size: 17px;
  color: #a855f7;
}
.sub {
  font-size: 13px;
  color: var(--muted);
}
.buttons {
  margin-left: auto;
  -webkit-app-region: no-drag;
}
button {
  font: inherit;
  color: inherit;
  border: 0;
  background: none;
  cursor: pointer;
}
button:focus-visible {
  outline: 2px solid #a855f7;
  outline-offset: 2px;
}
.buttons button {
  width: 34px;
  height: 30px;
  border-radius: 8px;
  font-size: 13px;
  color: var(--muted);
}
.buttons button:hover {
  background: rgba(255, 255, 255, 0.08);
  color: var(--shell-text);
}
main {
  flex: 1;
  overflow-y: auto;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
section {
  flex: none;
  background: #1a1c21;
  border: 1px solid var(--shell-border);
  border-radius: 12px;
}
.row {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px 16px;
}
.child {
  border-top: 1px solid var(--shell-border);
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
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--muted);
  word-break: keep-all;
}
.state {
  color: #c4a1f5;
}
.warn {
  color: #f87171;
}
.actions {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}
.small {
  padding: 6px 12px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  color: #fff;
  background: #9333ea;
}
.small:hover {
  background: #a855f7;
}
.small.plain {
  color: var(--shell-text);
  background: rgba(255, 255, 255, 0.08);
}
.small:disabled {
  opacity: 0.4;
  cursor: default;
}
.switch {
  flex: none;
  width: 40px;
  height: 22px;
  padding: 2px;
  border-radius: 11px;
  background: #3a3e48;
  transition: background 0.15s;
}
.switch i {
  display: block;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  transition: transform 0.15s;
}
.switch[aria-checked='true'] {
  background: #22c55e;
}
.switch[aria-checked='true'] i {
  transform: translateX(18px);
}
</style>
