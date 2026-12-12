<script setup lang="ts">
// 친구가 온라인이 되면 로비 초대를 한 번 보내도록 예약한다.
// League Akari(MIT, Copyright (c) 2026 Hanxven) views/automation/AutoMisc.vue 의 친구 초대를 옮김.
import { ref, computed, onMounted } from 'vue'
import { useT } from '../../i18n'
import type { AutoFriend, AutoRuntimeState } from '../../../../preload/automation'

const props = defineProps<{ runtime: AutoRuntimeState | null }>()
const emit = defineEmits<{ (e: 'changed'): void }>()
const t = useT()

const friends = ref<AutoFriend[]>([])
const query = ref('')

async function refresh(): Promise<void> {
  friends.value = (await window.pinglee.automation.friends()) || []
}
onMounted(refresh)

const scheduled = computed(() => props.runtime?.gameflow.friendsToBeInvited || [])
const inLobby = computed(() => Boolean(props.runtime?.gameflow.inLobby))

const ORDER: Record<string, number> = { chat: 0, away: 1, dnd: 2, mobile: 3, offline: 4 }
const list = computed(() => {
  const q = query.value.trim().toLowerCase()
  return friends.value
    .filter((f) => !q || `${f.name}#${f.tag}`.toLowerCase().includes(q))
    .sort(
      (a, b) =>
        Number(scheduled.value.includes(b.puuid)) - Number(scheduled.value.includes(a.puuid)) ||
        (ORDER[a.availability] ?? 5) - (ORDER[b.availability] ?? 5) ||
        a.name.localeCompare(b.name)
    )
    .slice(0, 60)
})

function statusText(a: string): string {
  const key = a === 'chat' ? 'online' : a
  const text = t.value('automation.inviteFriends.' + key)
  return text.startsWith('automation.') ? a : text
}

async function toggle(puuid: string): Promise<void> {
  const next = scheduled.value.includes(puuid)
    ? scheduled.value.filter((p) => p !== puuid)
    : [...scheduled.value, puuid]
  await window.pinglee.automation.inviteFriends(next)
  emit('changed')
}
</script>

<template>
  <div class="row">
    <div class="label">
      <div class="title">{{ t('automation.inviteFriends') }}</div>
      <div class="desc">{{ t('automation.inviteFriendsDesc') }}</div>
      <div v-if="!inLobby" class="desc accent">{{ t('automation.inviteFriends.notInLobby') }}</div>
    </div>
    <input v-model="query" class="auto-input" :placeholder="t('automation.inviteFriends.search')" />
    <button class="action-btn" @click="refresh">{{ t('automation.reload') }}</button>
  </div>
  <div class="friends">
    <div v-if="!friends.length" class="auto-empty">{{ t('automation.inviteFriends.none') }}</div>
    <div v-for="f in list" :key="f.puuid" class="friend">
      <span class="state" :class="f.availability" />
      <span class="fname">{{ f.name }}<span class="tag">#{{ f.tag }}</span></span>
      <span class="ftext">{{ statusText(f.availability) }}</span>
      <button
        class="action-btn sm"
        :class="{ primary: scheduled.includes(f.puuid) }"
        :disabled="!inLobby && !scheduled.includes(f.puuid)"
        @click="toggle(f.puuid)"
      >
        {{ scheduled.includes(f.puuid) ? t('automation.inviteFriends.unschedule') : t('automation.inviteFriends.schedule') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.auto-input {
  width: 200px;
}
.friends {
  max-height: 260px;
  overflow: auto;
  padding: 8px 0 14px;
  border-bottom: 1px solid var(--shell-border);
}
.friend {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 5px 4px;
  border-radius: 6px;
}
.friend:hover {
  background: var(--row-hover);
}
.state {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #6b7280;
}
.state.chat {
  background: #22c55e;
}
.state.away {
  background: #ef4444;
}
.state.dnd {
  background: #3b82f6;
}
.fname {
  flex: 1;
  font-size: 13px;
}
.tag {
  color: var(--muted);
  margin-left: 2px;
}
.ftext {
  font-size: 12px;
  color: var(--muted);
  width: 70px;
}
.action-btn.sm {
  height: 28px;
  padding: 0 12px;
  font-size: 12px;
}
</style>
