import { ref } from 'vue'
import type { DiscordProfile } from '../../preload/index'

export const profile = ref<DiscordProfile | null>(null)
export const avatar = ref<string | null>(null)
export const ready = ref(false)

export async function refresh(): Promise<void> {
  const state = await window.pinglee.discordProfile()
  profile.value = state.profile
  avatar.value = state.avatar
  ready.value = true
}

export async function login(doneText: string): Promise<string | null> {
  const state = await window.pinglee.discordLogin(doneText)
  if (state.profile) {
    profile.value = state.profile
    avatar.value = state.avatar
    return null
  }
  return state.error || 'cancelled'
}

export async function logout(): Promise<void> {
  await window.pinglee.discordLogout()
  profile.value = null
  avatar.value = null
}
