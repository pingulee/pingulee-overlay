/**
 * 자동화 모듈 입구. 설정을 받아 두고, 켜진 기능이 하나라도 있으면 0.5초마다 클라이언트 상태를 보고 각 기능을 돌린다.
 * 게임 흐름은 1초마다, 챔피언 선택(픽·밴)은 0.5초마다.
 * League Akari(MIT, Copyright (c) 2026 Hanxven)의 자동화 기능을 옮긴 것이다. 자세한 출처는 각 파일 머리 주석.
 */
import { ipcMain } from 'electron'
import * as lcu from '../lcu'
import { settings, DEFAULT_SETTINGS, clearNameTables, type AutomationSettings } from './shared'
import * as gameflow from './gameflow'
import * as select from './select'
import * as champConfig from './champConfig'
import * as misc from './misc'

export type { AutomationSettings } from './shared'

let timer: NodeJS.Timeout | null = null
let busy = false
let count = 0
let connected = false

function anyEnabled(): boolean {
  return gameflow.needsTick() || select.needsTick() || champConfig.needsTick() || misc.needsTick()
}

function resetAll(): void {
  gameflow.reset()
  select.reset()
  champConfig.reset()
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
    if (select.needsTick()) await select.tick(phase)
    if (count % 2 === 0) {
      if (gameflow.needsTick()) await gameflow.tick(phase)
      if (champConfig.needsTick()) await champConfig.tick(phase)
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

// ---- 화면에서 쓰는 게임 데이터 ----
interface RawStyle {
  id: number
  name: string
  iconPath: string
  allowedSubStyles?: number[]
  slots?: { type: string; perks: number[] }[]
}

async function gameData(): Promise<unknown> {
  const [champions, styles, perks, spells] = await Promise.all([
    lcu.get<{ id: number; name: string; alias: string }[]>('/lol-game-data/assets/v1/champion-summary.json'),
    lcu.get<{ styles: RawStyle[] }>('/lol-game-data/assets/v1/perkstyles.json'),
    lcu.get<{ id: number; name: string; iconPath: string; shortDesc?: string }[]>('/lol-game-data/assets/v1/perks.json'),
    lcu.get<{ id: number; name: string; iconPath: string; gameModes?: string[] }[]>('/lol-game-data/assets/v1/summoner-spells.json')
  ])
  if (!champions) return null
  return {
    // 60000 번대 id 는 특수 모드용 변형 챔피언이라 뺀다
    champions: champions.filter((c) => c.id > 0 && c.id < 10000).map((c) => ({ id: c.id, name: c.name, alias: c.alias })),
    styles: (styles?.styles || []).map((s) => ({
      id: s.id,
      name: s.name,
      iconPath: s.iconPath,
      allowedSubStyles: s.allowedSubStyles || [],
      slots: (s.slots || []).map((x) => ({ type: x.type, perks: x.perks }))
    })),
    perks: (perks || []).map((p) => ({ id: p.id, name: p.name, iconPath: p.iconPath, shortDesc: p.shortDesc || '' })),
    spells: (spells || []).filter((s) => s.id > 0).map((s) => ({ id: s.id, name: s.name, iconPath: s.iconPath, gameModes: s.gameModes || [] }))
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
  ipcMain.handle('automation:game-data', () => gameData())
  ipcMain.handle('automation:asset', (_e, path: string) => lcu.assetByPath(path))
  ipcMain.handle('automation:state', async () => {
    // 게임 흐름 기능이 꺼져 있으면 로비 여부를 따로 확인한다 (친구 초대 예약 버튼용)
    if (!timer || !gameflow.needsTick()) {
      const phase = await lcu.get<string>('/lol-gameflow/v1/gameflow-phase')
      gameflow.state.inLobby = phase === 'Lobby' || phase === 'Matchmaking' || phase === 'ReadyCheck'
    }
    return { gameflow: { ...gameflow.state }, select: { ...select.state } }
  })
  ipcMain.handle('automation:friends', () => friends())
  ipcMain.handle('automation:invite-friends', (_e, puuids: string[]) => {
    gameflow.setFriendsToBeInvited(Array.isArray(puuids) ? puuids.map(String) : [])
    configure({})
    return gameflow.state.friendsToBeInvited
  })
  ipcMain.handle('automation:temporarily-disable', (_e, value: boolean) => {
    select.setTemporarilyDisabled(Boolean(value))
    return select.state.temporarilyDisabled
  })
  ipcMain.handle('automation:cancel-matchmaking', () => gameflow.cancelAutoMatchmaking('normal'))
}
