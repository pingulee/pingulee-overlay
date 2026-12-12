// 게임 오버레이 창 전용 preload. 앱 창의 preload(index.ts)와 따로 둔다.
import { contextBridge, ipcRenderer } from 'electron'
import type { OverlayFrame, SpellKind } from '../shared/overlay'

const api = {
  onFrame: (cb: (frame: OverlayFrame) => void) => {
    ipcRenderer.on('overlay:frame', (_e, frame: OverlayFrame) => cb(frame))
  },
  onEditing: (cb: (editing: boolean) => void) => {
    ipcRenderer.on('overlay:editing', (_e, editing: boolean) => cb(editing))
  },
  click: (slot: string, kind: SpellKind | 'portrait', alt: boolean) => ipcRenderer.send('overlay:click', slot, kind, alt),
  toggleEditing: () => ipcRenderer.send('overlay:toggle-edit'),
  drag: (phase: 'start' | 'move' | 'end') => ipcRenderer.send('overlay:drag', phase),
  resize: (delta: number) => ipcRenderer.send('overlay:resize', delta),
  grip: (phase: 'start' | 'move' | 'end', corner: 'left' | 'right' = 'right') => ipcRenderer.send('overlay:grip', phase, corner)
}

contextBridge.exposeInMainWorld('pingleeOverlay', api)

export type PingleeOverlayApi = typeof api
