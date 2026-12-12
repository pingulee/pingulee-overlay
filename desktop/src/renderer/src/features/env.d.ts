import type { PingleeFeaturesApi } from '../../../preload/features'

declare global {
  interface Window {
    pingleeFeatures: PingleeFeaturesApi
  }
}

export {}
