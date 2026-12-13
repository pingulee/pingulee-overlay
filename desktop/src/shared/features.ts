// 게임 화면 전체를 덮는 기능 오버레이(main/overlay/features.ts → renderer/src/features/main.ts)가 주고받는 모양.
// Python 판 feature_overlay.py 와 같은 기능: 탭 점수판 골드 비교, 아군 궁극기 쿨타임, 증강 등급.

export interface GoldRow {
  left: number
  right: number
  difference: number
}

export interface Scoreboard {
  /** 내 팀이 점수판 왼쪽(블루, ORDER)인가 */
  mineLeft: boolean
  rows: (GoldRow | null)[]
  totals: GoldRow | null
}

export interface AllyUlt {
  index: number // 화면 오른쪽 아래 아군 초상화 0~3
  state: 'ready' | 'cooldown'
  endsAt: number // cooldown 일 때 끝나는 시각(Date.now 기준 ms)
}

export interface AugmentEntry {
  name: string
  tier?: number
  win_rate?: number
}

export interface AugmentMatch {
  entry: AugmentEntry
  // 증강 이름 줄의 가운데(카드 가운데와 같다). 게임 화면 안의 비율(0~1)
  x: number
  y: number
  // 이름 줄의 윗단(비율). 등급 패널은 이 바로 위에 그린다
  top: number
}

export interface FeatureFrame {
  scoreboard: Scoreboard | null // 골드 비교를 켰고 점수판을 만들 수 있을 때
  ults: AllyUlt[]
  augments: AugmentMatch[]
  champion: string // 증강 패널 제목(내 챔피언)
  championIcon: string | null // 내 챔피언 그림(data URL). 증강을 보여 줄 때만 온다
}
