// 자동화(설정 > 자동화) 화면이 메인 프로세스와 주고받는 것. 모양은 src/main/automation/shared.ts 와 같다.
import { ipcRenderer } from 'electron'

export type AutoLang = 'ko' | 'en' | 'zh'
export type HonorStrategy =
  | 'prefer-lobby-member'
  | 'only-lobby-member'
  | 'all-member'
  | 'all-member-including-opponent'
  | 'opt-out'
export type RematchStrategy = 'never' | 'fixed-duration' | 'estimated-duration'
export type PickBanStrategy = 'just-show' | 'show-and-lock-in' | 'lock-in-immediately'

export interface PickConfig {
  enabled: boolean
  champions: Record<string, number[]>
  delaySeconds: number
  ignoreIntent: boolean
  strategy: PickBanStrategy
  showIntent: boolean
  benchSelectFirstAvailableChampion: boolean
  benchSwapAccumulatedDelaySeconds: number
  benchHandleTradeEnabled: boolean
}

export interface BanConfig {
  enabled: boolean
  champions: Record<string, number[]>
  strategy: PickBanStrategy
  delaySeconds: number
}

export interface RunesConfig {
  primaryStyleId: number
  subStyleId: number
  selectedPerkIds: number[]
}

export interface SpellsConfig {
  spell1Id: number
  spell2Id: number
}

export interface AutomationSettings {
  lang: AutoLang
  autoAccept: boolean
  acceptDelay: number
  playAgain: boolean
  autoReconnect: boolean
  autoHonor: boolean
  honorStrategy: HonorStrategy
  autoMatchmaking: boolean
  matchmakingMinMembers: number
  matchmakingDelay: number
  matchmakingWaitInvitees: boolean
  rematchStrategy: RematchStrategy
  rematchFixedDuration: number
  autoSkipLeader: boolean
  autoHandleInvitations: boolean
  rejectInvitationWhenAway: boolean
  invitationStrategies: Record<string, string>
  aramTeamSide: boolean
  aramTeamSideVisible: boolean
  pickConfig: Record<string, PickConfig>
  banConfig: Record<string, BanConfig>
  champConfig: boolean
  runes: Record<string, Record<string, RunesConfig | null>>
  spells: Record<string, Record<string, SpellsConfig | null>>
  autoReply: boolean
  autoReplyOnAway: boolean
  autoReplyText: string
}

export interface AutoGameData {
  champions: { id: number; name: string; alias: string }[]
  styles: {
    id: number
    name: string
    iconPath: string
    allowedSubStyles: number[]
    slots: { type: string; perks: number[] }[]
  }[]
  perks: { id: number; name: string; iconPath: string; shortDesc: string }[]
  spells: { id: number; name: string; iconPath: string; gameModes: string[] }[]
}

export interface AutoRuntimeState {
  gameflow: {
    willAcceptAt: number
    willSearchMatchAt: number
    activityStartStatus: string
    friendsToBeInvited: string[]
    inLobby: boolean
  }
  select: { inChampSelect: boolean; activeGroupId: string | null; temporarilyDisabled: boolean }
}

export interface AutoFriend {
  puuid: string
  name: string
  tag: string
  availability: string
}

export const automationApi = {
  set: (value: Partial<AutomationSettings>) => ipcRenderer.send('automation:set', value),
  gameData: (): Promise<AutoGameData | null> => ipcRenderer.invoke('automation:game-data'),
  asset: (path: string): Promise<string | null> => ipcRenderer.invoke('automation:asset', path),
  state: (): Promise<AutoRuntimeState> => ipcRenderer.invoke('automation:state'),
  friends: (): Promise<AutoFriend[]> => ipcRenderer.invoke('automation:friends'),
  inviteFriends: (puuids: string[]): Promise<string[]> => ipcRenderer.invoke('automation:invite-friends', puuids),
  temporarilyDisable: (value: boolean): Promise<boolean> => ipcRenderer.invoke('automation:temporarily-disable', value),
  cancelMatchmaking: (): Promise<void> => ipcRenderer.invoke('automation:cancel-matchmaking')
}
