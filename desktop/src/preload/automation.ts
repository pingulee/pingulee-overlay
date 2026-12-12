// 자동화(설정 > 자동화) 화면이 메인 프로세스와 주고받는 것. 모양은 src/main/automation/shared.ts 와 같다.
import { ipcRenderer } from 'electron'

export type AutoLang = 'ko' | 'en' | 'zh'
export type HonorStrategy =
  | 'prefer-lobby-member'
  | 'only-lobby-member'
  | 'all-member'
  | 'all-member-including-opponent'
  | 'opt-out'
export interface AutomationSettings {
  lang: AutoLang
  autoAccept: boolean
  acceptDelay: number
  playAgain: boolean
  autoHonor: boolean
  honorStrategy: HonorStrategy
}

export interface AutoRuntimeState {
  gameflow: { willAcceptAt: number }
}

export const automationApi = {
  set: (value: Partial<AutomationSettings>) => ipcRenderer.send('automation:set', value),
  state: (): Promise<AutoRuntimeState> => ipcRenderer.invoke('automation:state'),
  cancelAccept: (): Promise<void> => ipcRenderer.invoke('automation:cancel-accept')
}
