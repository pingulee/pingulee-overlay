/**
 * 롤 게임 창 위치·상태와 키 상태를 읽는 Win32 호출 (koffi FFI).
 * Python 판 chat_ocr.game_rect, game_focus.py, mouse_passthrough.py 와 같은 함수를 쓴다.
 *
 * koffi를 고른 까닭: 50ms마다 부르는 가벼운 호출이라 PowerShell·별도 도우미 프로세스는 너무 느리고,
 * 네이티브 애드온을 직접 빌드하면 Electron 버전마다 다시 빌드해야 한다. koffi는 N-API 기반 미리 빌드된
 * 바이너리라 Electron에서 그대로 돌고, user32 함수 몇 개만 선언하면 된다.
 */
import { createRequire } from 'module'

export const GAME_TITLE = 'League of Legends (TM) Client'
export const VK_MENU = 0x12

export interface GameRect {
  /** 물리 픽셀 기준 클라이언트 영역의 화면 좌표 */
  x: number
  y: number
  width: number
  height: number
}

interface Api {
  FindWindowW: (cls: string | null, title: string | null) => number | bigint
  IsIconic: (hwnd: number | bigint) => boolean
  GetClientRect: (hwnd: number | bigint, rect: Record<string, number>) => boolean
  ClientToScreen: (hwnd: number | bigint, point: Record<string, number>) => boolean
  GetForegroundWindow: () => number | bigint
  GetAsyncKeyState: (key: number) => number
}

let api: Api | null | undefined

function load(): Api | null {
  if (api !== undefined) return api
  api = null
  if (process.platform !== 'win32') return api
  try {
    // koffi는 네이티브 모듈이라 번들하지 않고 실행 중에 불러온다.
    const koffi = createRequire(__filename)('koffi')
    const user32 = koffi.load('user32.dll')
    const RECT = koffi.struct('PINGLEE_RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' })
    const POINT = koffi.struct('PINGLEE_POINT', { x: 'long', y: 'long' })
    api = {
      FindWindowW: user32.func('intptr_t __stdcall FindWindowW(const char16_t *cls, const char16_t *title)'),
      IsIconic: user32.func('bool __stdcall IsIconic(intptr_t hwnd)'),
      GetClientRect: user32.func('bool __stdcall GetClientRect(intptr_t hwnd, _Out_ PINGLEE_RECT *rect)'),
      ClientToScreen: user32.func('bool __stdcall ClientToScreen(intptr_t hwnd, _Inout_ PINGLEE_POINT *point)'),
      GetForegroundWindow: user32.func('intptr_t __stdcall GetForegroundWindow()'),
      GetAsyncKeyState: user32.func('short __stdcall GetAsyncKeyState(int key)')
    }
    void RECT
    void POINT
  } catch (error) {
    console.error('[overlay] Win32 함수를 불러오지 못했습니다', error)
    api = null
  }
  return api
}

export function available(): boolean {
  return load() !== null
}

export function findGame(): number | bigint {
  const a = load()
  return a ? a.FindWindowW(null, GAME_TITLE) : 0
}

/** 롤 게임 창이 있고 최소화되지 않았으면 클라이언트 영역(물리 픽셀). 640x480 보다 작으면 없음으로 본다. */
export function gameRect(hwnd = findGame()): GameRect | null {
  const a = load()
  if (!a || !hwnd || a.IsIconic(hwnd)) return null
  const rect = { left: 0, top: 0, right: 0, bottom: 0 }
  const point = { x: 0, y: 0 }
  if (!a.GetClientRect(hwnd, rect)) return null
  a.ClientToScreen(hwnd, point)
  if (rect.right < 640 || rect.bottom < 480) return null
  return { x: point.x, y: point.y, width: rect.right, height: rect.bottom }
}

export function foregroundWindow(): number | bigint {
  const a = load()
  return a ? a.GetForegroundWindow() : 0
}

export function keyDown(key: number): boolean {
  const a = load()
  return a ? (a.GetAsyncKeyState(key) & 0x8000) !== 0 : false
}
