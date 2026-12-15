import { contextBridge, ipcRenderer } from 'electron'
import { automationApi } from './automation'
import { playersApi } from './players'

export interface ClientEntry {
  kind: 'tcls' | 'wegame' | 'riot'
  title: string
  path: string
  icon?: string | null
}

export type ChatLearnState =
  | { state: 'idle'; learned: boolean; manual: boolean; config: boolean; timestampsOff: boolean }
  | { state: 'learning'; secondsLeft: number; lines: number }
  | { state: 'done'; lines: number }
  | { state: 'failed'; reason: 'no-game' | 'no-chat' | 'no-ocr' }

export interface RespawnInfo {
  isDead: boolean
  timeLeft: number
  totalTime: number
}

export interface TeamMember {
  puuid: string
  championId: number | null
  position: string | null
  hidden?: boolean // 랭크 챔피언 선택에서 이름이 숨겨진 플레이어
}

export interface OngoingTeams {
  stage: 'unavailable' | 'lobby' | 'champ-select' | 'in-game'
  queue: string | null
  mapName: string | null
  myPuuid: string | null
  teams: Record<string, TeamMember[]>
}

export interface PlayerInfo {
  puuid: string
  name: string
  tag: string
  level: number | null
  icon: string | null
  privacy: boolean
  solo: RankEntry | null
  flex: RankEntry | null
  matches: MatchRow[]
  winRate: number | null
  wins: number
  losses: number
  kda: number | null
}

// DeepLoL 로 조회한 프로·스트리머 정보(deeplol.ts)
export interface ProStreamer {
  status: string // 'pro' | 'streamer' 등
  name: string
  team: string | null
  streams: { label: string; url: string }[] // 방송 주소
}

export interface UpdateStatus {
  state: 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'ready' | 'error' | 'dev'
  current: string
  latest: string | null
  percent: number
  error: string | null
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
  queueId: number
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
  getAutostart: (): Promise<boolean> => ipcRenderer.invoke('app:get-autostart'),
  lcuStatus: (): Promise<LcuStatus> => ipcRenderer.invoke('lcu:status'),
  lcuMatches: (begin: number, count: number): Promise<MatchHistory> =>
    ipcRenderer.invoke('lcu:matches', begin, count),
  lcuSetDisconnected: (value: boolean) => ipcRenderer.send('lcu:set-disconnected', value),
  ongoingTeams: (): Promise<OngoingTeams> => ipcRenderer.invoke('ongoing:teams'),
  // 부활 타이머 (main/respawn.ts)
  respawn: (): Promise<RespawnInfo> => ipcRenderer.invoke('respawn:get'),
  onRespawn: (cb: (info: RespawnInfo) => void): void => {
    ipcRenderer.on('respawn:update', (_e, info: RespawnInfo) => cb(info))
  },
  // 진행 중인 게임 창 (main/ongoingWindow.ts)
  setOngoingWindow: (v: { enabled: boolean; shortcut: string | null }): Promise<boolean> =>
    ipcRenderer.invoke('ongoing-window:configure', v),
  hideOngoingWindow: (): void => ipcRenderer.send('ongoing-window:hide'),
  /** 진행 중인 게임 창을 끌어 옮기거나('move') 가장자리(n·s·e·w 조합)로 크기를 바꾸기 시작한다. 버튼을 떼면 끝난다. */
  grabOngoingWindow: (direction: string): void => ipcRenderer.send('ongoing-window:grab', direction),
  releaseOngoingWindow: (): void => ipcRenderer.send('ongoing-window:grab-end'),
  // 채팅창 학습 (main/overlay/chatOcr.ts)
  chatOcrState: (): Promise<ChatLearnState> => ipcRenderer.invoke('chat-ocr:state'),
  learnChat: (): Promise<void> => ipcRenderer.invoke('chat-ocr:learn'),
  cancelLearnChat: (): Promise<void> => ipcRenderer.invoke('chat-ocr:cancel'),
  resetChatRegion: (): Promise<ChatLearnState> => ipcRenderer.invoke('chat-ocr:reset'),
  onChatLearn: (cb: (s: ChatLearnState) => void): (() => void) => {
    const listener = (_e: unknown, s: ChatLearnState): void => cb(s)
    ipcRenderer.on('chat-ocr:learn', listener)
    return () => ipcRenderer.removeListener('chat-ocr:learn', listener)
  },
  toggleOngoingWindow: (): void => ipcRenderer.send('ongoing-window:toggle'),
  ongoingWindowVisible: (): Promise<boolean> => ipcRenderer.invoke('ongoing-window:visible-get'),
  onOngoingWindowVisible: (cb: (visible: boolean) => void): void => {
    ipcRenderer.on('ongoing-window:visible', (_e, visible: boolean) => cb(visible))
  },
  ongoingPlayer: (puuid: string, force = false): Promise<PlayerInfo | null> =>
    ipcRenderer.invoke('ongoing:player', puuid, force),
  championIcon: (id: number): Promise<string | null> => ipcRenderer.invoke('ongoing:champion-icon', id),
  deeplolTag: (name: string, tag: string, region: string): Promise<ProStreamer | null> =>
    ipcRenderer.invoke('deeplol:tag', name, tag, region),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('app:open-external', url),
  getSettingsLock: (): Promise<boolean | null> => ipcRenderer.invoke('client:lock-get'),
  setSettingsLock: (locked: boolean): Promise<boolean | null> => ipcRenderer.invoke('client:lock-set', locked),
  fixClientWindow: (w: number, h: number): Promise<'ok' | 'not-connected' | 'no-window' | 'error'> =>
    ipcRenderer.invoke('client:fix-window', w, h),
  updateCheck: (): Promise<UpdateStatus> => ipcRenderer.invoke('update:check'),
  updateStatus: (): Promise<UpdateStatus> => ipcRenderer.invoke('update:status'),
  setAutoUpdate: (value: boolean) => ipcRenderer.send('update:set-auto', value),
  updateDownload: () => ipcRenderer.send('update:download'),
  updateInstall: () => ipcRenderer.send('update:install'),
  onUpdateStatus: (cb: (s: UpdateStatus) => void) => {
    ipcRenderer.on('update:status', (_e, s: UpdateStatus) => cb(s))
  },
  setAutomation: (value: { autoAccept: boolean; acceptDelay: number }) => ipcRenderer.send('automation:set', value),
  // 자동화 (설정 > 자동화): 게임 흐름·픽밴·챔피언 설정·자동 답장
  automation: automationApi,
  // 게임 오버레이 설정 (설정 화면 '오버레이' 탭)
  overlaySettings: (): Promise<OverlaySettings> => ipcRenderer.invoke('overlay:settings'),
  setOverlayFeatures: (changes: Partial<OverlayFeatures>): Promise<OverlayFeatures> =>
    ipcRenderer.invoke('overlay:set-features', changes),
  setOverlayPrefs: (changes: Partial<OverlayPrefs>): Promise<OverlayPrefs> =>
    ipcRenderer.invoke('overlay:set-prefs', changes),
  setOverlayEditing: (value: boolean): Promise<boolean> => ipcRenderer.invoke('overlay:set-editing', value),
  // 계정별 설정 동기화 (src/main/settingsSync.ts)
  syncPull: (): Promise<{ account: string; settings: Record<string, unknown> | null; updatedAt: number } | null> =>
    ipcRenderer.invoke('sync:pull'),
  syncPush: (settings: unknown): Promise<{ account: string; updatedAt: number } | null> =>
    ipcRenderer.invoke('sync:push', settings),
  // 도구 탭: 액션 이름과 인자를 보내고 { ok, data } / { ok: false, error } 를 받는다 (src/main/toolkit.ts)
  toolkit: (action: string, ...args: unknown[]): Promise<{ ok: boolean; data?: any; error?: string }> =>
    ipcRenderer.invoke('toolkit:call', action, ...args),
  // 플레이어 검색·전적·메모 (players.ts)
  players: playersApi
}

contextBridge.exposeInMainWorld('pinglee', api)

export type PingleeApi = typeof api
