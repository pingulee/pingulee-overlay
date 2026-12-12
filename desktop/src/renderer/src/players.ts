// 열려 있는 플레이어 탭 (League Akari(MIT, Hanxven)의 player-tabs 처럼 여러 명을 열어 두고 닫을 수 있다).
import { ref } from 'vue'

export interface OpenPlayer {
  puuid: string
  name: string
  tag: string
  icon: string | null
}

export const openPlayers = ref<OpenPlayer[]>([])
// 지금 보고 있는 플레이어 탭. null 이면 헤더의 일반 탭(전적·진행 중인 게임·설정)을 본다.
export const activePlayer = ref<string | null>(null)
// 내 puuid 를 열려고 하면 플레이어 탭 대신 '내 전적' 탭으로 보낸다.
export const showMyHistory = ref(0)
export const MAX_OPEN = 8

export function openPlayer(puuid: string, hint?: Partial<OpenPlayer>, myPuuid?: string | null): void {
  if (!puuid) return
  if (myPuuid && puuid === myPuuid) {
    activePlayer.value = null
    showMyHistory.value++
    return
  }
  const found = openPlayers.value.find((p) => p.puuid === puuid)
  if (found) {
    if (hint?.name) Object.assign(found, { name: hint.name, tag: hint.tag ?? found.tag })
  } else {
    openPlayers.value.push({
      puuid,
      name: hint?.name || '',
      tag: hint?.tag || '',
      icon: hint?.icon ?? null
    })
    if (openPlayers.value.length > MAX_OPEN) openPlayers.value.shift()
  }
  activePlayer.value = puuid
  if (!found?.name || !found?.icon) void fillBrief(puuid)
}

async function fillBrief(puuid: string): Promise<void> {
  const b = await window.pinglee.players.summoner(puuid)
  const p = openPlayers.value.find((x) => x.puuid === puuid)
  if (b && p) Object.assign(p, { name: b.name, tag: b.tag, icon: b.icon })
}

export function closePlayer(puuid: string): void {
  const i = openPlayers.value.findIndex((p) => p.puuid === puuid)
  if (i < 0) return
  openPlayers.value.splice(i, 1)
  if (activePlayer.value === puuid) {
    const next = openPlayers.value[Math.min(i, openPlayers.value.length - 1)]
    activePlayer.value = next ? next.puuid : null
  }
}
