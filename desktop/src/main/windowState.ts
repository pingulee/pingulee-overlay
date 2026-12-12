/**
 * 앱 창 위치·크기·최대화 기억 (Python 판 window_memory.py 와 같은 역할).
 * %LOCALAPPDATA%\pinglee\window.json 에 저장하고, 다음에 열 때 그대로 되살린다.
 * 모니터 구성이 바뀌어 저장한 자리가 화면 밖이면 기본 위치(가운데)로 연다.
 */
import { BrowserWindow, screen } from 'electron'
import { join } from 'path'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'

export interface WindowState {
  x?: number
  y?: number
  width: number
  height: number
  maximized: boolean
}

/** 창 상태 파일 경로. 앱 창은 window.json, 다른 창은 이름을 따로 준다(ongoingWindow.ts). */
export function stateFile(name = 'window.json'): string {
  const dir = join(process.env['LOCALAPPDATA'] || process.cwd(), 'pinglee')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return join(dir, name)
}
const file = (): string => stateFile()

/** 창 제목줄 쪽이 어느 모니터 작업 영역 안에 충분히(100×40) 들어오는지 */
export function visible(x: number, y: number, width: number): boolean {
  return screen.getAllDisplays().some(({ workArea: a }) => {
    const w = Math.min(x + width, a.x + a.width) - Math.max(x, a.x)
    const h = Math.min(y + 40, a.y + a.height) - Math.max(y, a.y)
    return w >= 100 && h >= 40
  })
}

export function loadWindowState(def: { width: number; height: number; minWidth: number; minHeight: number }): WindowState {
  try {
    const s = JSON.parse(readFileSync(file(), 'utf8')) as Partial<WindowState>
    const width = Math.max(def.minWidth, Math.round(Number(s.width) || def.width))
    const height = Math.max(def.minHeight, Math.round(Number(s.height) || def.height))
    const out: WindowState = { width, height, maximized: !!s.maximized }
    if (Number.isFinite(s.x) && Number.isFinite(s.y) && visible(s.x!, s.y!, width)) {
      out.x = Math.round(s.x!)
      out.y = Math.round(s.y!)
    }
    return out
  } catch {
    return { width: def.width, height: def.height, maximized: false }
  }
}

/** 옮기거나 크기를 바꾸거나 닫거나 숨길 때 저장한다. 최대화 중에는 최대화 전 크기를 저장한다. */
export function trackWindowState(win: BrowserWindow): void {
  let timer: ReturnType<typeof setTimeout> | null = null
  const save = (): void => {
    if (win.isDestroyed() || win.isMinimized()) return
    const b = win.getNormalBounds()
    const state: WindowState = { x: b.x, y: b.y, width: b.width, height: b.height, maximized: win.isMaximized() }
    try {
      writeFileSync(file(), JSON.stringify(state))
    } catch {
      /* 저장 실패는 무시 */
    }
  }
  const later = (): void => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(save, 500)
  }
  win.on('move', later)
  win.on('resize', later)
  win.on('maximize', save)
  win.on('unmaximize', save)
  win.on('hide', save)
  win.on('close', save)
}
