/**
 * 부활 타이머: 게임 중 내가 죽으면 다시 살아날 때까지 남은 시간을 메인 창 헤더에 보여 준다.
 * League Akari(MIT, Hanxven)의 respawn-timer 를 옮겼다. Akari 는 Live Client Data 의 playerlist 를
 * 따로 읽지만, 여기서는 오버레이가 이미 읽는 allgamedata 를 같이 쓴다(요청을 늘리지 않음).
 */
import { BrowserWindow, ipcMain } from 'electron'
import { onGameData } from './overlay'

export interface RespawnInfo {
  isDead: boolean
  timeLeft: number // 초
  totalTime: number // 이번에 죽었을 때의 전체 부활 시간(초)
}

const IDLE: RespawnInfo = { isDead: false, timeLeft: 0, totalTime: 0 }
let info: RespawnInfo = IDLE

function findSelf(data: Record<string, any>): Record<string, any> | null {
  const active = data.activePlayer || {}
  const me: string = active.riotId || active.summonerName || ''
  if (!me) return null
  const players: Record<string, any>[] = Array.isArray(data.allPlayers) ? data.allPlayers : []
  return players.find((p) => p.riotId === me || p.summonerName === me) || null
}

function next(data: Record<string, any> | null): RespawnInfo {
  if (!data) return IDLE
  const self = findSelf(data)
  if (!self || !self.isDead) return IDLE
  const timeLeft = Math.max(0, Number(self.respawnTimer) || 0)
  // 막 죽었을 때 받은 남은 시간을 전체 시간으로 기억한다 (Akari 와 같음)
  const totalTime = info.isDead && info.totalTime > 0 ? info.totalTime : timeLeft
  return { isDead: true, timeLeft, totalTime }
}

export function registerRespawn(): void {
  onGameData((data) => {
    const updated = next(data)
    const changed =
      updated.isDead !== info.isDead ||
      Math.abs(updated.timeLeft - info.timeLeft) >= 0.05 ||
      updated.totalTime !== info.totalTime
    info = updated
    if (!changed) return
    for (const target of BrowserWindow.getAllWindows()) {
      if (!target.isDestroyed()) target.webContents.send('respawn:update', info)
    }
  })
  ipcMain.handle('respawn:get', () => info)
}
