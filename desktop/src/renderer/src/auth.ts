import { ref } from 'vue'
import type { DiscordProfile, DiscordAccess } from '../../preload/index'

export const profile = ref<DiscordProfile | null>(null)
export const avatar = ref<string | null>(null)
export const ready = ref(false)
// 핑구리 Discord 서버 가입 여부. 'ok' 일 때만 본 화면을 쓸 수 있다.
export const access = ref<DiscordAccess>('relogin')

export async function refresh(): Promise<void> {
  const state = await window.pinglee.discordProfile()
  profile.value = state.profile
  avatar.value = state.avatar
  access.value = state.profile ? state.access || 'relogin' : 'relogin'
  ready.value = true
}

export async function login(doneText: string): Promise<string | null> {
  const state = await window.pinglee.discordLogin(doneText)
  if (state.profile) {
    profile.value = state.profile
    avatar.value = state.avatar
    access.value = state.access || 'relogin'
    return null
  }
  return state.error || 'cancelled'
}

export async function logout(): Promise<void> {
  await window.pinglee.discordLogout()
  profile.value = null
  avatar.value = null
  access.value = 'relogin'
}

/** 서버에 가입한 뒤 '다시 확인' */
export async function recheck(): Promise<void> {
  access.value = await window.pinglee.discordCheck()
}
