/**
 * 핑구리 C++ 애드온(native/src/addon.cc)을 불러온다.
 * 개발 실행: native/build/Release/pinglee_native.node
 * 설치본: resources/native/pinglee_native.node (package.json build.extraResources)
 */
import { app } from 'electron'
import { createRequire } from 'module'
import { join } from 'path'
import { existsSync } from 'fs'

export interface NativeApi {
  terminateForegroundGame(): boolean
  fixLeagueClientWindow(zoom: number, width: number, height: number): 'ok' | 'no-window' | 'error'
  isGameForeground(): boolean
  sendKey(vk: number, down: boolean): boolean
  sendString(text: string): boolean
  /** 화면 영역을 찍어 Windows 글자 인식으로 읽는다(native/src/ocr.cc). */
  ocrRegions(
    regions: { x: number; y: number; w: number; h: number; scale?: number; multi?: boolean }[],
    langs: string[]
  ): Promise<{ green: number; lines: { text: string; x: number; y: number; w: number; h: number }[] }[]>
  /** 화면 영역을 scale 배로 찍어 BGRA 픽셀로 돌려준다. */
  capture(x: number, y: number, w: number, h: number, scale: number): { width: number; height: number; data: Buffer } | null
  /** capture 와 같지만 작업 스레드에서 찍는다(메인 스레드를 멈추지 않음). */
  captureAsync(x: number, y: number, w: number, h: number, scale: number): Promise<{ width: number; height: number; data: Buffer } | null>
  /** BGRA 이미지를 언어마다 읽는다(단어 좌표 포함). */
  ocrImage(
    data: Buffer,
    width: number,
    height: number,
    langs: string[]
  ): Promise<{ lang: string; lines: { text: string; words: { text: string; x: number; y: number; w: number; h: number }[] }[] }[]>
}

let cached: NativeApi | null | undefined

export function native(): NativeApi | null {
  if (cached !== undefined) return cached
  cached = null
  if (process.platform !== 'win32') return cached
  const candidates = app.isPackaged
    ? [join(process.resourcesPath, 'native', 'pinglee_native.node')]
    : [join(app.getAppPath(), 'native', 'build', 'Release', 'pinglee_native.node')]
  for (const file of candidates) {
    if (!existsSync(file)) continue
    try {
      cached = createRequire(__filename)(file) as NativeApi
      break
    } catch (e) {
      console.error('[native] 불러오기 실패', file, e)
    }
  }
  return cached
}
