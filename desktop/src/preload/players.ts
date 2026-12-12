/** 플레이어 검색·전적·게임 상세·메모 IPC (window.pinglee.players). */
import { ipcRenderer } from 'electron'
import type {
  GameDetail,
  HistoryPage,
  PlayerBrief,
  PlayerProfile,
  PlayerSummary,
  SavedPlayer
} from './players-types'

export const playersApi = {
  search: (query: string): Promise<PlayerBrief | null> => ipcRenderer.invoke('players:search', query),
  summoner: (puuid: string): Promise<PlayerBrief | null> => ipcRenderer.invoke('players:summoner', puuid),
  profile: (puuid: string): Promise<PlayerProfile | null> => ipcRenderer.invoke('players:profile', puuid),
  history: (puuid: string, begin: number, count: number, force = false): Promise<HistoryPage> =>
    ipcRenderer.invoke('players:history', puuid, begin, count, force),
  game: (gameId: number): Promise<GameDetail | null> => ipcRenderer.invoke('players:game', gameId),
  summary: (puuid: string, gameIds: number[]): Promise<PlayerSummary> =>
    ipcRenderer.invoke('players:summary', puuid, gameIds),
  saved: (puuid: string): Promise<SavedPlayer | null> => ipcRenderer.invoke('players:saved', puuid),
  savedMany: (puuids: string[]): Promise<Record<string, SavedPlayer>> =>
    ipcRenderer.invoke('players:saved-many', puuids),
  savedList: (): Promise<SavedPlayer[]> => ipcRenderer.invoke('players:saved-list'),
  saveNote: (
    puuid: string,
    value: { note: string; tags: string[]; name?: string; tag?: string }
  ): Promise<SavedPlayer | null> => ipcRenderer.invoke('players:save-note', puuid, value),
  deleteEncounter: (puuid: string, gameId: number): Promise<SavedPlayer | null> =>
    ipcRenderer.invoke('players:delete-encounter', puuid, gameId)
}
