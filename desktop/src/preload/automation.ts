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
  autoReply: boolean
  autoReplyOnAway: boolean
  autoReplyText: string
}

export interface AutoRuntimeState {
  gameflow: {
    willAcceptAt: number
    willSearchMatchAt: number
    activityStartStatus: string
    friendsToBeInvited: string[]
    inLobby: boolean
  }
}

export interface AutoFriend {
  puuid: string
  name: string
  tag: string
  availability: string
}

export const automationApi = {
  set: (value: Partial<AutomationSettings>) => ipcRenderer.send('automation:set', value),
  state: (): Promise<AutoRuntimeState> => ipcRenderer.invoke('automation:state'),
  friends: (): Promise<AutoFriend[]> => ipcRenderer.invoke('automation:friends'),
  inviteFriends: (puuids: string[]): Promise<string[]> => ipcRenderer.invoke('automation:invite-friends', puuids),
  cancelAccept: (): Promise<void> => ipcRenderer.invoke('automation:cancel-accept'),
  cancelMatchmaking: (): Promise<void> => ipcRenderer.invoke('automation:cancel-matchmaking')
}
