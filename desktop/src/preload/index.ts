import { contextBridge, ipcRenderer } from 'electron'

export interface ClientEntry {
  kind: 'tcls' | 'wegame' | 'riot'
  title: string
  path: string
  icon?: string | null
}

export interface DiscordProfile {
  id: string
  name: string
  username: string
  avatar: string | null
}

export type DiscordAccess = 'ok' | 'not-member' | 'relogin' | 'offline'

export interface DiscordState {
  profile: DiscordProfile | null
  access?: DiscordAccess
  avatar: string | null
  error?: string
}

export interface RankEntry {
  tier: string
  division: string
  lp: number
  wins: number
  losses: number
}

export interface LcuStatus {
  connected: boolean
  phase: string | null
  me: {
    name: string
    tag: string
    level: number | null
    xp: number | null // 다음 레벨까지 진행률 0~100
    region: string
    icon: string | null
    puuid: string
  } | null
  solo: RankEntry | null
  flex: RankEntry | null
}

export interface MatchRow {
  gameId: number
  created: number
  duration: number
  queue: string
  result: 'win' | 'loss' | 'remake'
  championIcon: string | null
  level: number | null
  spellIcons: (string | null)[]
  itemIcons: (string | null)[]
  keystoneIcon: string | null
  kills: number
  deaths: number
  assists: number
  cs: number
}

export interface MatchHistory {
  connected: boolean
  matches: MatchRow[]
  more: boolean
}

// 게임 오버레이 설정. 기능 키는 Python 판 features.json 과 같다.
export interface OverlayFeatures {
  spell_overlay: boolean
  enemy_ultimate: boolean
  ally_ultimate: boolean
  item_value: boolean
  trinket: boolean
  augment_tiers: boolean
}

export interface OverlayPrefs {
  capture_protection: boolean
  position: { x: number; y: number } | null
  size: number
}

export interface OverlaySettings {
  features: OverlayFeatures
  prefs: OverlayPrefs
  editing: boolean
}

const api = {
  minimize: () => ipcRenderer.send('window:minimize'),
  toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
  close: () => ipcRenderer.send('window:close'),
  isMaximized: (): Promise<boolean> => ipcRenderer.invoke('window:is-maximized'),
  onMaximizedChange: (cb: (maximized: boolean) => void) => {
    const handler = (_e: unknown, value: boolean) => cb(value)
    ipcRenderer.on('window:maximized', handler)
    return () => ipcRenderer.removeListener('window:maximized', handler)
  },
  listClients: (): Promise<ClientEntry[]> => ipcRenderer.invoke('clients:list'),
  launchClient: (entry: ClientEntry): Promise<boolean> => ipcRenderer.invoke('clients:launch', entry),
  discordProfile: (): Promise<DiscordState> => ipcRenderer.invoke('discord:profile'),
  discordLogin: (doneText: string): Promise<DiscordState> => ipcRenderer.invoke('discord:login', doneText),
  discordLogout: (): Promise<boolean> => ipcRenderer.invoke('discord:logout'),
  discordCheck: (): Promise<DiscordAccess> => ipcRenderer.invoke('discord:check'),
  discordInvite: () => ipcRenderer.send('discord:invite'),
  setMinimizeToTray: (value: boolean) => ipcRenderer.send('app:set-minimize-to-tray', value),
  setTrayLabels: (labels: { open: string; quit: string }) => ipcRenderer.send('app:tray-labels', labels),
  setAutostart: (value: boolean) => ipcRenderer.send('app:set-autostart', value),
  lcuStatus: (): Promise<LcuStatus> => ipcRenderer.invoke('lcu:status'),
  lcuMatches: (begin: number, count: number): Promise<MatchHistory> =>
    ipcRenderer.invoke('lcu:matches', begin, count),
  lcuSetDisconnected: (value: boolean) => ipcRenderer.send('lcu:set-disconnected', value),
  setAutomation: (value: { autoAccept: boolean; acceptDelay: number }) => ipcRenderer.send('automation:set', value),
  // 게임 오버레이 설정 (설정 화면 '오버레이' 탭)
  overlaySettings: (): Promise<OverlaySettings> => ipcRenderer.invoke('overlay:settings'),
  setOverlayFeatures: (changes: Partial<OverlayFeatures>): Promise<OverlayFeatures> =>
    ipcRenderer.invoke('overlay:set-features', changes),
  setOverlayPrefs: (changes: Partial<OverlayPrefs>): Promise<OverlayPrefs> =>
    ipcRenderer.invoke('overlay:set-prefs', changes),
  setOverlayEditing: (value: boolean): Promise<boolean> => ipcRenderer.invoke('overlay:set-editing', value)
}

contextBridge.exposeInMainWorld('pinglee', api)

export type PingleeApi = typeof api
