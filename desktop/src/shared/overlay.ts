// 게임 오버레이: 메인 프로세스와 오버레이 화면이 함께 쓰는 자료형과 카드 배치.
// 배치 숫자는 Python 판 minimal_ui.py 의 _draw_card / _resize_to_contents 와 같다.

export type SpellKind = 'D' | 'F' | 'R'

export interface OverlayPlayer {
  slot: string
  championId: string
  level: number
  spellD: string
  spellF: string
  /** 남은 시간(초). 0 이면 쓸 수 있음. */
  remaining: Record<SpellKind, number>
  /** R 칸을 그릴지 (궁을 배운 챔피언). */
  showUlt: boolean
  ultIcon: string
  cosmic: boolean
}

export interface OverlayFrame {
  /** 메인에서 남은 시간을 잰 시각(Date.now). 화면은 이 뒤로 흐른 시간만큼 빼서 그린다. */
  at: number
  scale: number
  rows: OverlayPlayer[]
  /** 마우스가 오버레이 근처에 있어 오른쪽 위 톱니를 보여 줄지 */
  gear: boolean
  /** 위치 조정 중이면 아래에 저장 버튼을 그린다 */
  editing: boolean
  /** 앱 언어(저장 버튼 글자) */
  lang: 'ko' | 'en' | 'zh'
}

export const CARD_W = 150
export const CARD_H = 38
export const GAP = 3
export const PAD = 7

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export function windowSize(count: number, _editing = false): { width: number; height: number } {
  return { width: CARD_W + 14, height: 14 + count * (CARD_H + GAP) - GAP }
}

/** 크기 조절 방향: 끄는 옆선·모서리 (n 위, s 아래, e 오른쪽, w 왼쪽) */
export type Direction = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

const EDGE = 7 // 옆선에서 이 안쪽까지 크기 조절
const CORNER = 16 // 모서리는 조금 더 넓게

/** 위치 조정 중 (x, y)가 크기 조절 옆선·모서리 위면 그 방향. 사방 어디서든 끌어서 크기를 바꾼다. */
export function resizeDirection(count: number, x: number, y: number): Direction | null {
  const { width, height } = windowSize(count, true)
  if (x < 0 || y < 0 || x > width || y > height) return null
  const nearW = x < CORNER
  const nearE = x > width - CORNER
  const nearN = y < CORNER
  const nearS = y > height - CORNER
  if (nearN && nearW) return 'nw'
  if (nearN && nearE) return 'ne'
  if (nearS && nearW) return 'sw'
  if (nearS && nearE) return 'se'
  if (y < EDGE) return 'n'
  if (y > height - EDGE) return 's'
  if (x < EDGE) return 'w'
  if (x > width - EDGE) return 'e'
  return null
}

export const RESIZE_CURSOR: Record<Direction, string> = {
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize'
}

export function portraitRect(row: number): Rect {
  const y = PAD + row * (CARD_H + GAP)
  return { x: PAD + 3, y: y + 2, w: 34, h: 34 }
}

export function spellRect(row: number, column: number): Rect {
  const y = PAD + row * (CARD_H + GAP)
  return { x: PAD + 44 + column * 34, y: y + 3, w: 30, h: 30 }
}

/** 오른쪽 위 모서리 설정(톱니) 표시. 누르면 위치 조정 모드를 켜고, 조정 중에는 체크 표시가 되어 누르면 저장하고 끝낸다. */
export function gearRect(): Rect {
  return { x: CARD_W + 14 - 14, y: 0, w: 14, h: 14 }
}

export function columns(player: OverlayPlayer): SpellKind[] {
  return player.showUlt ? ['D', 'F', 'R'] : ['D', 'F']
}

export function contains(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h
}

/** 쿨타임이 멈춰 있는(쓸 수 있는) 칸. 이 칸 위에서만 클릭을 받는다. 좌표는 배율 적용 전. */
export function readyCells(frame: OverlayFrame, now = Date.now()): { slot: string; kind: SpellKind; rect: Rect }[] {
  const cells: { slot: string; kind: SpellKind; rect: Rect }[] = []
  const passed = (now - frame.at) / 1000
  frame.rows.forEach((player, row) => {
    columns(player).forEach((kind, column) => {
      if (player.remaining[kind] - passed <= 0) cells.push({ slot: player.slot, kind, rect: spellRect(row, column) })
    })
  })
  return cells
}

/** Python _fmt_time(auto)에서 끝의 s 를 뗀 것: 60초 미만 "45", 이상 "4:14". 0 은 보이지 않는다. */
export function formatRemaining(remaining: number): string {
  // 게임처럼 올림한다(반올림하면 마지막 0.5초 동안 0 이 떴다 사라진다).
  const s = Math.max(1, Math.ceil(remaining))
  if (remaining < 60) return String(s)
  const m = Math.floor(s / 60)
  return `${m}:${String(s - m * 60).padStart(2, '0')}`
}
