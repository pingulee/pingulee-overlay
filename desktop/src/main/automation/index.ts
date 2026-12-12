/**
 * 자동화 모듈 입구. 설정을 받아 두고, 켜진 기능이 하나라도 있으면 0.5초마다 클라이언트 상태를 보고 각 기능을 돌린다.
 * 게임 흐름 기능은 1초마다.
 * League Akari(MIT, Copyright (c) 2026 Hanxven)의 자동화 기능을 옮긴 것이다. 자세한 출처는 각 파일 머리 주석.
 */
import { ipcMain } from 'electron'
import * as lcu from '../lcu'
import { settings, DEFAULT_SETTINGS, type AutomationSettings } from './shared'
import * as gameflow from './gameflow'

export type { AutomationSettings } from './shared'

let timer: NodeJS.Timeout | null = null
let busy = false
let count = 0
let connected = false

function anyEnabled(): boolean {
  return gameflow.needsTick()
}

function resetAll(): void {
  gameflow.reset()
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
      }
      return
    }
    connected = true
    if (count % 2 === 0) {
      await gameflow.tick(phase)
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
  if (anyEnabled() && !timer) {
    timer = setInterval(() => void loop(), 500)
  } else if (!anyEnabled() && timer) {
    clearInterval(timer)
    timer = null
    resetAll()
  }
}

let registered = false

/** IPC 등록 (main/index.ts 에서 한 번 부른다) */
export function init(): void {
  if (registered) return
  registered = true
  ipcMain.handle('automation:state', () => ({ gameflow: { ...gameflow.state } }))
  ipcMain.handle('automation:cancel-accept', () => gameflow.suppressAccept())
}
