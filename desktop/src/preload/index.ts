import { contextBridge, ipcRenderer } from 'electron'

export interface ClientEntry {
  kind: 'tcls' | 'wegame' | 'riot'
  title: string
  path: string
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
  launchClient: (entry: ClientEntry): Promise<boolean> => ipcRenderer.invoke('clients:launch', entry)
}

contextBridge.exposeInMainWorld('pinglee', api)

export type PingleeApi = typeof api
