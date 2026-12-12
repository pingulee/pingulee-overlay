import type { PingleeOverlayApi } from '../../../preload/overlay'

declare global {
  interface Window {
    pingleeOverlay: PingleeOverlayApi
  }
}

export {}
