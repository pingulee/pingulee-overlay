<script setup lang="ts">
// 기타: 채팅 상태·오프라인 고정·상태 메시지, 소환사 배경·배너·프레스티지 테두리·토큰·감정 표현.
// League Akari(MIT, Copyright (c) 2026 Hanxven) misc/ChatAvailability.vue, ChatStatusMessage.vue,
// SummonerProfile.vue 이식. (가짜 랭크 표시 FakeRanked 는 옮기지 않는다.)
import { ref, computed, onMounted, watch } from 'vue'
import { NSelect, NSwitch, NInput } from 'naive-ui'
import { tk, useRun, askConfirm, flash, lockOffline, statusOnLogin, statusMessage } from '../../toolkit'
import { status } from '../../lcu'

const { t, run } = useRun()

// ---- 채팅 상태 ----
const availability = ref<string | null>(null)
const AVAILABILITIES = ['chat', 'mobile', 'away', 'dnd', 'offline', 'spectating', 'online']
const availabilityOptions = computed(() =>
  AVAILABILITIES.map((v) => ({ label: t.value('tk.chat.' + v), value: v }))
)

async function loadMe(): Promise<void> {
  try {
    const me = await tk<{ availability: string | null; statusMessage: string }>('chatMe')
    availability.value = me.availability
  } catch {
    availability.value = null
  }
}
async function changeAvailability(v: string): Promise<void> {
  // Akari 처럼: 온라인·자리 비움으로 바꾸면 오프라인 고정을 푼다.
  if ((v === 'chat' || v === 'away') && lockOffline.value) lockOffline.value = false
  await run(() => tk('setAvailability', v))
  void loadMe()
}
watch(lockOffline, (v) => {
  if (v) window.setTimeout(loadMe, 800)
})

// ---- 상태 메시지 ----
const draft = ref(statusMessage.value)
const saving = ref(false)
async function saveStatus(): Promise<void> {
  if (saving.value) return
  saving.value = true
  statusMessage.value = draft.value
  if (!status.value.connected) {
    flash(t.value('tk.chat.saved'))
  } else {
    await run(() => tk('setStatusMessage', draft.value), t.value('tk.chat.applied'))
  }
  saving.value = false
}

// ---- 소환사 배경 ----
const champions = ref<{ id: number; name: string }[]>([])
const skins = ref<{ id: number; name: string; augments: string[] }[]>([])
const championId = ref<number | null>(null)
const skinId = ref<number | null>(null)
const augment = ref<string | null>(null)
const applying = ref(false)

const championOptions = computed(() => champions.value.map((c) => ({ label: c.name, value: c.id })))
const skinOptions = computed(() => skins.value.map((s) => ({ label: s.name, value: s.id })))
const augmentOptions = computed(() => {
  const s = skins.value.find((x) => x.id === skinId.value)
  if (!s || !s.augments.length) return []
  return [
    { label: t.value('tk.sum.augmentUnset'), value: '' },
    ...s.augments.map((a) => ({ label: `${t.value('tk.sum.augment')} ${a}`, value: a }))
  ]
})

watch(championId, async (id) => {
  skins.value = []
  skinId.value = null
  augment.value = null
  if (!id) return
  const list = await run(() => tk<typeof skins.value>('skins', id))
  if (list && championId.value === id) {
    skins.value = list
    skinId.value = list[0]?.id ?? null
  }
})
watch(skinId, () => (augment.value = null))

async function applyBackground(): Promise<void> {
  if (!skinId.value || applying.value) return
  applying.value = true
  await run(() => tk('setBackground', skinId.value, augment.value), t.value('tk.done'))
  applying.value = false
}

// ---- 프로필 정리 (확인 후 실행) ----
const level = computed(() => status.value.me?.level ?? 0)
const running = ref('')
async function profileAction(action: string, nameKey: string): Promise<void> {
  const name = t.value(nameKey)
  if (!(await askConfirm(name, t.value('tk.sum.confirm', { name })))) return
  running.value = action
  await run(() => tk(action), t.value('tk.done'))
  running.value = ''
}

async function init(): Promise<void> {
  if (!status.value.connected) return
  void loadMe()
  if (!champions.value.length) {
    const list = await tk<typeof champions.value>('champions').catch(() => null)
    if (list) champions.value = list
  }
}
onMounted(init)
watch(
  () => status.value.connected,
  (c) => {
    if (c) void init()
    else availability.value = null
  }
)
</script>

<template>
  <div class="group">{{ t('tk.chat.group') }}</div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('tk.chat.availability') }}</div>
      <div class="desc">{{ t('tk.chat.availabilityDesc') }}</div>
    </div>
    <n-select
      class="control"
      :value="availability"
      :options="availabilityOptions"
      :disabled="!status.connected || availability === null"
      @update:value="changeAvailability"
    />
  </div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('tk.chat.lockOffline') }}</div>
      <div class="desc">{{ t('tk.chat.lockOfflineDesc') }}</div>
    </div>
    <n-switch v-model:value="lockOffline" />
  </div>
  <div class="row top">
    <div class="label">
      <div class="title">{{ t('tk.chat.status') }}</div>
      <div class="desc">{{ t('tk.chat.statusDesc') }}</div>
    </div>
    <div class="status-box">
      <n-input
        v-model:value="draft"
        type="textarea"
        :autosize="{ minRows: 3, maxRows: 6 }"
        :placeholder="t('tk.chat.statusPh')"
        :disabled="saving"
      />
      <div class="status-actions">
        <label class="check">
          <input v-model="statusOnLogin" type="checkbox" />
          {{ t('tk.chat.statusOnLogin') }}
        </label>
        <button class="action-btn primary" :disabled="saving" @click="saveStatus">{{ t('tk.chat.save') }}</button>
      </div>
    </div>
  </div>

  <div class="group">{{ t('tk.sum.group') }}</div>
  <div class="row top">
    <div class="label">
      <div class="title">{{ t('tk.sum.background') }}</div>
      <div class="desc">{{ t('tk.sum.backgroundDesc') }}</div>
    </div>
    <div class="controls bg">
      <n-select
        v-model:value="championId"
        class="control"
        filterable
        :placeholder="t('tk.sum.championPh')"
        :options="championOptions"
        :disabled="!status.connected"
      />
      <n-select
        v-model:value="skinId"
        class="control wide"
        filterable
        :consistent-menu-width="false"
        :placeholder="t('tk.sum.skinPh')"
        :options="skinOptions"
        :disabled="!skins.length"
      />
      <n-select
        v-if="augmentOptions.length"
        v-model:value="augment"
        class="control"
        :placeholder="t('tk.sum.augmentPh')"
        :options="augmentOptions"
      />
      <button class="action-btn primary" :disabled="!skinId || applying" @click="applyBackground">
        {{ t('tk.apply') }}
      </button>
    </div>
  </div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('tk.sum.banner') }}</div>
      <div class="desc">{{ t('tk.sum.bannerDesc') }}</div>
    </div>
    <button class="action-btn" :disabled="!status.connected || !!running" @click="profileAction('bannerAccent', 'tk.sum.banner')">
      {{ t('tk.run') }}
    </button>
  </div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('tk.sum.prestige') }}</div>
      <div class="desc">{{ t('tk.sum.prestigeDesc') }}</div>
      <div v-if="status.connected && level < 525" class="desc warn">{{ t('tk.sum.prestigeLow', { level }) }}</div>
    </div>
    <button
      class="action-btn"
      :disabled="!status.connected || level < 525 || !!running"
      @click="profileAction('removePrestigeCrest', 'tk.sum.prestige')"
    >
      {{ t('tk.run') }}
    </button>
  </div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('tk.sum.tokens') }}</div>
      <div class="desc">{{ t('tk.sum.tokensDesc') }}</div>
    </div>
    <button class="action-btn" :disabled="!status.connected || !!running" @click="profileAction('removeTokens', 'tk.sum.tokens')">
      {{ t('tk.run') }}
    </button>
  </div>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('tk.sum.emotes') }}</div>
      <div class="desc">{{ t('tk.sum.emotesDesc') }}</div>
    </div>
    <button class="action-btn" :disabled="!status.connected || !!running" @click="profileAction('clearEmotes', 'tk.sum.emotes')">
      {{ t('tk.run') }}
    </button>
  </div>
</template>

<style scoped>
.status-box {
  width: 360px;
  max-width: 50%;
  flex: 0 0 auto;
}
.status-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 8px;
}
.controls.bg {
  max-width: 60%;
}
</style>
