import { contextBridge, ipcRenderer } from 'electron'

export interface ClientEntry {
  kind: 'tcls' | 'wegame' | 'riot'
  title: string
  path: string
}

export interface DiscordProfile {
  id: string
  name: string
  username: string
  avatar: string | null
}

export interface DiscordState {
  profile: DiscordProfile | null
  avatar: string | null
  error?: string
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
  setMinimizeToTray: (value: boolean) => ipcRenderer.send('app:set-minimize-to-tray', value),
  setTrayLabels: (labels: { open: string; quit: string }) => ipcRenderer.send('app:tray-labels', labels)
}

contextBridge.exposeInMainWorld('pinglee', api)

export type PingleeApi = typeof api
