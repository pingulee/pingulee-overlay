/**
 * 자동화 모듈 입구. 설정을 받아 두고, 켜진 기능이 하나라도 있으면 0.5초마다 클라이언트 상태를 보고 각 기능을 돌린다.
 * 게임 흐름과 기타 기능은 1초마다.
 * League Akari(MIT, Copyright (c) 2026 Hanxven)의 자동화 기능을 옮긴 것이다. 자세한 출처는 각 파일 머리 주석.
 */
import { ipcMain } from 'electron'
import * as lcu from '../lcu'
import { settings, DEFAULT_SETTINGS, clearNameTables, type AutomationSettings } from './shared'
import * as gameflow from './gameflow'
import * as misc from './misc'

export type { AutomationSettings } from './shared'

let timer: NodeJS.Timeout | null = null
let busy = false
let count = 0
let connected = false

function anyEnabled(): boolean {
  return gameflow.needsTick() || misc.needsTick()
}

function resetAll(): void {
  gameflow.reset()
  misc.reset()
}

async function loop(): Promise<void> {
  if (busy) return
  busy = true
  count++
  try {
    if (!anyEnabled()) return
    const phase = await lcu.get<string>('/lol-gameflow/v1/gameflow-phase')
    if (phase == null) {
      if (connected) {
        connected = false
        resetAll()
        clearNameTables()
      }
      return
    }
    connected = true
    if (count % 2 === 0) {
      if (gameflow.needsTick()) await gameflow.tick(phase)
      if (misc.needsTick()) await misc.tick()
    }
  } catch (e) {
    console.warn('[automation] tick failed', e)
  } finally {
    busy = false
  }
}

/** 설정 바꾸기. 일부만 보내도 된다. (예전 { autoAccept, acceptDelay } 형태도 그대로 받는다) */
export function configure(next: Partial<AutomationSettings>): void {
  Object.assign(settings, { ...DEFAULT_SETTINGS, ...settings, ...next })
  if (!settings.autoMatchmaking) gameflow.cancelAutoMatchmaking('normal')
  if (anyEnabled() && !timer) {
    timer = setInterval(() => void loop(), 500)
  } else if (!anyEnabled() && timer) {
    clearInterval(timer)
    timer = null
    resetAll()
  }
}

async function friends(): Promise<unknown> {
  const list =
    (await lcu.get<{ puuid: string; gameName: string; gameTag: string; availability: string; icon?: number }[]>(
      '/lol-chat/v1/friends'
    )) || []
  return list
    .filter((f) => f.puuid)
    .map((f) => ({ puuid: f.puuid, name: f.gameName, tag: f.gameTag, availability: f.availability }))
}

let registered = false

/** IPC 등록 (main/index.ts 에서 한 번 부른다) */
export function init(): void {
  if (registered) return
  registered = true
  ipcMain.handle('automation:state', async () => {
    // 게임 흐름 기능이 꺼져 있으면 로비 여부를 따로 확인한다 (친구 초대 예약 버튼용)
    if (!timer || !gameflow.needsTick()) {
      const phase = await lcu.get<string>('/lol-gameflow/v1/gameflow-phase')
      gameflow.state.inLobby = phase === 'Lobby' || phase === 'Matchmaking' || phase === 'ReadyCheck'
    }
    return { gameflow: { ...gameflow.state } }
  })
  ipcMain.handle('automation:friends', () => friends())
  ipcMain.handle('automation:invite-friends', (_e, puuids: string[]) => {
    gameflow.setFriendsToBeInvited(Array.isArray(puuids) ? puuids.map(String) : [])
    configure({})
    return gameflow.state.friendsToBeInvited
  })
  ipcMain.handle('automation:cancel-accept', () => gameflow.suppressAccept())
  ipcMain.handle('automation:cancel-matchmaking', () => gameflow.cancelAutoMatchmaking('normal'))
}
