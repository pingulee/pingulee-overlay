// 스펠 체크 앱(src/main/lite) 설정 창 전용 preload.
import { contextBridge, ipcRenderer } from 'electron'
import type { ChatLearnState } from './index'

type Features = { spell_overlay: boolean; item_value: boolean }
type Prefs = { capture_protection: boolean }

const api = {
  settings: (): Promise<{ features: Features; prefs: Prefs }> => ipcRenderer.invoke('overlay:settings'),
  setFeatures: (changes: Partial<Features>): Promise<Features> => ipcRenderer.invoke('overlay:set-features', changes),
  setPrefs: (changes: Partial<Prefs>): Promise<Prefs> => ipcRenderer.invoke('overlay:set-prefs', changes),
  getAutostart: (): Promise<boolean> => ipcRenderer.invoke('app:get-autostart'),
  setAutostart: (value: boolean): Promise<void> => ipcRenderer.invoke('app:set-autostart', value),
  chatState: (): Promise<ChatLearnState> => ipcRenderer.invoke('chat-ocr:state'),
  learnChat: (): Promise<void> => ipcRenderer.invoke('chat-ocr:learn'),
  cancelLearnChat: (): Promise<void> => ipcRenderer.invoke('chat-ocr:cancel'),
  resetChat: (): Promise<ChatLearnState> => ipcRenderer.invoke('chat-ocr:reset'),
  onChatLearn: (cb: (s: ChatLearnState) => void): void => {
    ipcRenderer.on('chat-ocr:learn', (_e, s: ChatLearnState) => cb(s))
  },
  minimize: (): void => ipcRenderer.send('window:minimize'),
  close: (): void => ipcRenderer.send('window:close')
}

contextBridge.exposeInMainWorld('pingleeLite', api)

export type PingleeLiteApi = typeof api
