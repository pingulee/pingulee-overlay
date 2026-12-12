<script setup lang="ts">
// 설정 > 자동화 페이지: 게임 흐름 / 자동 픽·밴 / 챔피언 자동 설정 / 기타.
// 기능은 League Akari(MIT, Copyright (c) 2026 Hanxven) views/automation 을 핑구리 스타일로 옮긴 것이다.
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { NSwitch, NInputNumber, NSelect, NInput } from 'naive-ui'
import { useT } from '../../i18n'
import { auto } from '../../automation'
import AutoSelectEditor from './AutoSelectEditor.vue'
import ChampConfigEditor from './ChampConfigEditor.vue'
import InviteFriends from './InviteFriends.vue'
import type { AutoRuntimeState } from '../../../../preload/automation'
import './auto.css'

const t = useT()

// 메인 프로세스의 자동화 상태(곧 시작할 매칭, 지금 모드 등)를 화면이 열려 있는 동안만 읽는다
const runtime = ref<AutoRuntimeState | null>(null)
const now = ref(Date.now())
let timer: number | null = null
async function refresh(): Promise<void> {
  try {
    runtime.value = await window.pinglee.automation.state()
  } catch {
    /* 무시 */
  }
  now.value = Date.now()
}
onMounted(() => {
  void refresh()
  timer = window.setInterval(refresh, 1000)
})
onBeforeUnmount(() => {
  if (timer !== null) clearInterval(timer)
})

const matchmakingIn = computed(() => {
  const at = runtime.value?.gameflow.willSearchMatchAt ?? -1
  return at > 0 ? Math.max(0, Math.ceil((at - now.value) / 1000)) : null
})

function cancelMatchmaking(): void {
  void window.pinglee.automation.cancelMatchmaking().then(refresh)
}

const honorOptions = computed(() =>
  (['prefer-lobby-member', 'only-lobby-member', 'all-member', 'all-member-including-opponent', 'opt-out'] as const).map(
    (v) => ({ label: t.value('automation.honor.' + v), value: v })
  )
)
const rematchOptions = computed(() =>
  (['never', 'fixed-duration', 'estimated-duration'] as const).map((v) => ({
    label: t.value('automation.rematch.' + v),
    value: v
  }))
)
const QUEUES = [
  '<DEFAULT>',
  'RANKED_SOLO_5x5',
  'RANKED_FLEX_SR',
  'NORMAL',
  'ARAM_UNRANKED_5x5',
  'KIWI',
  'CHERRY',
  'URF',
  'NORMAL_TFT',
  'RANKED_TFT',
  'RANKED_TFT_TURBO',
  'RANKED_TFT_DOUBLE_UP'
]
const inviteOptions = computed(() =>
  ['accept', 'decline', 'ignore'].map((v) => ({ label: t.value('automation.invite.' + v), value: v }))
)
function inviteStrategy(q: string): string {
  return auto.invitationStrategies[q] || (q === '<DEFAULT>' ? 'ignore' : '')
}
function setInviteStrategy(q: string, v: string | null): void {
  const next = { ...auto.invitationStrategies }
  if (!v) delete next[q]
  else next[q] = v
  auto.invitationStrategies = next
}
const queueInviteOptions = computed(() => [
  { label: t.value('queue.<DEFAULT>'), value: '' },
  ...inviteOptions.value
])

// 자동 답장 문구는 입력을 마칠 때 저장한다
const replyDraft = ref(auto.autoReplyText)
function saveReply(): void {
  auto.autoReplyText = replyDraft.value
}
</script>

<template>
  <div class="auto-page">
    <!-- 게임 흐름 -->
    <div class="group">{{ t('automation.group.gameflow') }}</div>
    <div class="row">
      <div class="label">
        <div class="title">{{ t('auto.accept') }}</div>
        <div class="desc">{{ t('auto.acceptDesc') }}</div>
      </div>
      <n-switch v-model:value="auto.autoAccept" />
    </div>
    <div class="row">
      <div class="label">
        <div class="title">{{ t('auto.delay') }}</div>
        <div class="desc">{{ t('auto.delayDesc') }}</div>
      </div>
      <n-input-number v-model:value="auto.acceptDelay" class="control small" :min="0" :max="10" :step="1" :disabled="!auto.autoAccept">
        <template #suffix>{{ t('unit.sec') }}</template>
      </n-input-number>
    </div>

    <div class="row">
      <div class="label">
        <div class="title">{{ t('automation.playAgain') }}</div>
        <div class="desc">{{ t('automation.playAgainDesc') }}</div>
      </div>
      <n-switch v-model:value="auto.playAgain" />
    </div>
    <div class="row">
      <div class="label">
        <div class="title">{{ t('automation.honor') }}</div>
        <div class="desc">{{ t('automation.honorDesc') }}</div>
      </div>
      <n-switch v-model:value="auto.autoHonor" />
    </div>
    <div class="row sub">
      <div class="label">
        <div class="title">{{ t('automation.honorStrategy') }}</div>
        <div class="desc">{{ t('automation.honorStrategyDesc') }}</div>
      </div>
      <n-select v-model:value="auto.honorStrategy" class="control wide" :options="honorOptions" :disabled="!auto.autoHonor" />
    </div>
    <div class="row">
      <div class="label">
        <div class="title">{{ t('automation.reconnect') }}</div>
        <div class="desc">{{ t('automation.reconnectDesc') }}</div>
      </div>
      <n-switch v-model:value="auto.autoReconnect" />
    </div>

    <div class="row">
      <div class="label">
        <div class="title">{{ t('automation.matchmaking') }}</div>
        <div class="desc">{{ t('automation.matchmakingDesc') }}</div>
        <div v-if="matchmakingIn !== null" class="desc accent">
          {{ t('automation.matchmakingSoon', { s: matchmakingIn }) }}
        </div>
      </div>
      <button v-if="matchmakingIn !== null" class="action-btn" @click="cancelMatchmaking">
        {{ t('automation.cancel') }}
      </button>
      <n-switch v-model:value="auto.autoMatchmaking" />
    </div>
    <div class="row sub">
      <div class="label">
        <div class="title">{{ t('automation.minMembers') }}</div>
        <div class="desc">{{ t('automation.minMembersDesc') }}</div>
      </div>
      <n-input-number v-model:value="auto.matchmakingMinMembers" class="control small" :min="1" :max="99" :step="1" :disabled="!auto.autoMatchmaking" />
    </div>
    <div class="row sub">
      <div class="label">
        <div class="title">{{ t('automation.matchmakingDelay') }}</div>
        <div class="desc">{{ t('automation.matchmakingDelayDesc') }}</div>
      </div>
      <n-input-number v-model:value="auto.matchmakingDelay" class="control small" :min="0" :step="1" :disabled="!auto.autoMatchmaking">
        <template #suffix>{{ t('unit.sec') }}</template>
      </n-input-number>
    </div>
    <div class="row sub">
      <div class="label">
        <div class="title">{{ t('automation.waitInvitees') }}</div>
        <div class="desc">{{ t('automation.waitInviteesDesc') }}</div>
      </div>
      <n-switch v-model:value="auto.matchmakingWaitInvitees" :disabled="!auto.autoMatchmaking" />
    </div>
    <div class="row">
      <div class="label">
        <div class="title">{{ t('automation.rematch') }}</div>
        <div class="desc">{{ t('automation.rematchDesc') }}</div>
      </div>
      <n-select v-model:value="auto.rematchStrategy" class="control wide" :options="rematchOptions" />
    </div>
    <div class="row sub">
      <div class="label">
        <div class="title">{{ t('automation.rematchFixed') }}</div>
        <div class="desc">{{ t('automation.rematchFixedDesc') }}</div>
      </div>
      <n-input-number
        v-model:value="auto.rematchFixedDuration"
        class="control small"
        :min="1"
        :step="1"
        :disabled="auto.rematchStrategy !== 'fixed-duration'"
      >
        <template #suffix>{{ t('unit.sec') }}</template>
      </n-input-number>
    </div>

    <div class="row">
      <div class="label">
        <div class="title">{{ t('automation.skipLeader') }}</div>
        <div class="desc">{{ t('automation.skipLeaderDesc') }}</div>
      </div>
      <n-switch v-model:value="auto.autoSkipLeader" />
    </div>

    <div class="row">
      <div class="label">
        <div class="title">{{ t('automation.invitations') }}</div>
        <div class="desc">{{ t('automation.invitationsDesc') }}</div>
      </div>
      <n-switch v-model:value="auto.autoHandleInvitations" />
    </div>
    <div class="row sub">
      <div class="label">
        <div class="title">{{ t('automation.rejectWhenAway') }}</div>
        <div class="desc">{{ t('automation.rejectWhenAwayDesc') }}</div>
      </div>
      <n-switch v-model:value="auto.rejectInvitationWhenAway" :disabled="!auto.autoHandleInvitations" />
    </div>
    <div class="row sub">
      <div class="label">
        <div class="title">{{ t('automation.invitationStrategies') }}</div>
        <div class="desc">{{ t('automation.invitationStrategiesDesc') }}</div>
      </div>
    </div>
    <div class="queues">
      <div v-for="q in QUEUES" :key="q" class="queue">
        <span class="qname">{{ t('queue.' + q) }}</span>
        <n-select
          size="small"
          class="qsel"
          :value="inviteStrategy(q)"
          :options="q === '<DEFAULT>' ? inviteOptions : queueInviteOptions"
          :disabled="!auto.autoHandleInvitations"
          @update:value="(v: string) => setInviteStrategy(q, v)"
        />
      </div>
    </div>

    <div class="row">
      <div class="label">
        <div class="title">{{ t('automation.aramSide') }}</div>
        <div class="desc">{{ t('automation.aramSideDesc') }}</div>
      </div>
      <n-switch v-model:value="auto.aramTeamSide" />
    </div>
    <div class="row sub">
      <div class="label">
        <div class="title">{{ t('automation.aramSideVisible') }}</div>
        <div class="desc">{{ t('automation.aramSideVisibleDesc') }}</div>
      </div>
      <n-switch v-model:value="auto.aramTeamSideVisible" :disabled="!auto.aramTeamSide" />
    </div>

    <!-- 자동 픽·밴 -->
    <div class="group">{{ t('automation.group.select') }}</div>
    <AutoSelectEditor :runtime="runtime" />

    <!-- 챔피언 자동 설정 -->
    <div class="group">{{ t('automation.group.champConfig') }}</div>
    <div class="row">
      <div class="label">
        <div class="title">{{ t('automation.champConfig') }}</div>
        <div class="desc">{{ t('automation.champConfigDesc') }}</div>
      </div>
      <n-switch v-model:value="auto.champConfig" />
    </div>
    <ChampConfigEditor />

    <!-- 기타 -->
    <div class="group">{{ t('automation.group.misc') }}</div>
    <div class="row">
      <div class="label">
        <div class="title">{{ t('automation.autoReply') }}</div>
        <div class="desc">{{ t('automation.autoReplyDesc') }}</div>
      </div>
      <n-switch v-model:value="auto.autoReply" />
    </div>
    <div class="row sub">
      <div class="label">
        <div class="title">{{ t('automation.autoReplyAway') }}</div>
        <div class="desc">{{ t('automation.autoReplyAwayDesc') }}</div>
      </div>
      <n-switch v-model:value="auto.autoReplyOnAway" :disabled="!auto.autoReply" />
    </div>
    <div class="row sub">
      <div class="label">
        <div class="title">{{ t('automation.autoReplyText') }}</div>
        <div class="desc">{{ t('automation.autoReplyTextDesc') }}</div>
      </div>
      <n-input
        v-model:value="replyDraft"
        class="control wide"
        :maxlength="200"
        placeholder=""
        @blur="saveReply"
        @keyup.enter="saveReply"
      />
    </div>
    <InviteFriends :runtime="runtime" @changed="refresh" />
  </div>
</template>

<style scoped>
.queues {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 8px 18px;
  padding: 6px 0 16px 18px;
  border-bottom: 1px solid var(--shell-border);
}
.queue {
  display: flex;
  align-items: center;
  gap: 10px;
}
.qname {
  flex: 1;
  font-size: 13px;
}
.qsel {
  width: 120px;
}
</style>
