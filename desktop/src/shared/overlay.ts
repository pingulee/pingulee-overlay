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

export const SAVE_H = 22
/** 위치 조정 중 카드 위에 더하는 띠(톱니·저장 버튼 자리). 카드는 이만큼 아래로 내려 그린다. */
export const EDIT_TOP = SAVE_H + 6

/** 위치 조정 중에는 카드 위에 톱니·저장 버튼 띠를 더한다. */
export function windowSize(count: number, editing = false): { width: number; height: number } {
  return { width: CARD_W + 14, height: 14 + count * (CARD_H + GAP) - GAP + (editing ? EDIT_TOP : 0) }
}

/** 위치 조정 중 오른쪽 위, 톱니 바로 왼쪽의 저장 버튼 */
export function saveRect(): Rect {
  const gear = gearRect(true)
  return { x: gear.x - 4 - 60, y: (EDIT_TOP - SAVE_H) / 2, w: 60, h: SAVE_H }
}

export type Corner = 'left' | 'right'

/** 위치 조정 중 아래 양쪽 모서리의 크기 조절 손잡이. 끌어서 크기를 바꾼다. */
export function gripRect(count: number, corner: Corner): Rect {
  const size = windowSize(count, true)
  return { x: corner === 'right' ? size.width - 18 : 2, y: size.height - 18, w: 16, h: 16 }
}

export const SAVE_TEXT = { ko: '저장', en: 'Save', zh: '保存' } as const

export function portraitRect(row: number): Rect {
  const y = PAD + row * (CARD_H + GAP)
  return { x: PAD + 3, y: y + 2, w: 34, h: 34 }
}

export function spellRect(row: number, column: number): Rect {
  const y = PAD + row * (CARD_H + GAP)
  return { x: PAD + 44 + column * 34, y: y + 3, w: 30, h: 30 }
}

/** 오른쪽 위 설정(톱니) 표시. 누르면 위치 조정 모드를 켜고 끈다. 카드 칸(x<149)과 겹치지 않는다. */
export function gearRect(editing = false): Rect {
  return { x: CARD_W + 14 - 15, y: editing ? (EDIT_TOP - 14) / 2 : 1, w: 14, h: 14 }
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
