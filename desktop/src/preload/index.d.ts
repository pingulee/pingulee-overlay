import type { PingleeApi } from './index'

declare global {
  interface Window {
    pinglee: PingleeApi
  }
}

export {}
