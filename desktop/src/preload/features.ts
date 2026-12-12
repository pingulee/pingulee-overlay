// 기능 오버레이 창(골드 비교·아군 궁·증강 등급) 전용 preload.
import { contextBridge, ipcRenderer } from 'electron'
import type { FeatureFrame } from '../shared/features'

const api = {
  onFrame: (cb: (frame: FeatureFrame) => void) => {
    ipcRenderer.on('features:frame', (_e, frame: FeatureFrame) => cb(frame))
  },
  onTab: (cb: (down: boolean) => void) => {
    ipcRenderer.on('features:tab', (_e, down: boolean) => cb(down))
  }
}

contextBridge.exposeInMainWorld('pingleeFeatures', api)

export type PingleeFeaturesApi = typeof api
