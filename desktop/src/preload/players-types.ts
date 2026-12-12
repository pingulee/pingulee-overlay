/**
 * 플레이어 검색·전적·게임 상세·메모 기능에서 메인과 화면이 같이 쓰는 형식.
 * 구성은 League Akari(MIT, Copyright (c) 2026 Hanxven)의 player-tabs / saved-player 를 따랐다.
 */
import type { MatchRow, RankEntry } from './index'

export interface PlayerBrief {
  puuid: string
  name: string
  tag: string
  level: number | null
  icon: string | null
  privacy: boolean
}

export interface RankedQueue {
  queue: string // RANKED_SOLO_5x5 등
  tier: string // 'GOLD' 또는 ''
  division: string
  lp: number
  wins: number
  losses: number
  provisional: boolean
  ratedTier: string // TFT 초고속 모드 등 점수제 큐
  ratedRating: number
  prevEndTier: string
  prevEndDivision: string
  prevHighestTier: string
  prevHighestDivision: string
  highestTier: string
  highestDivision: string
}

export interface PlayerProfile extends PlayerBrief {
  xp: number | null
  region: string
  solo: RankEntry | null
  flex: RankEntry | null
  ranked: RankedQueue[]
  highestPrevTier: string // 지난 시즌 최종(협곡 중 가장 높은)
  highestPrevDivision: string
  highestCurrentTier: string // 이번 시즌 협곡 최고
}

export interface HistoryRow extends MatchRow {
  queueId: number
  championId: number
}

export interface HistoryPage {
  connected: boolean
  matches: HistoryRow[]
  more: boolean
}

export interface DetailPlayer {
  puuid: string
  name: string
  tag: string
  championId: number
  championIcon: string | null
  level: number
  spellIcons: (string | null)[]
  itemIcons: (string | null)[]
  keystoneIcon: string | null
  subStyleIcon: string | null
  augmentIcons: (string | null)[]
  kills: number
  deaths: number
  assists: number
  cs: number
  gold: number
  damage: number // 챔피언에게 준 피해
  taken: number
  heal: number
  vision: number
  wardsPlaced: number
  multiKill: number // 가장 큰 연속 처치(2~5)
}

export interface DetailTeam {
  id: number // 100 / 200, 아레나는 하위 팀 번호
  win: boolean | null
  placement: number | null // 아레나 등수
  kills: number
  gold: number
  damage: number
  towers: number
  dragons: number
  barons: number
  bans: (string | null)[]
  players: DetailPlayer[]
}

export interface GameDetail {
  gameId: number
  created: number
  duration: number
  queue: string
  queueId: number
  mode: string
  remake: boolean
  teams: DetailTeam[]
}

export interface ChampionUsage {
  championId: number
  icon: string | null
  games: number
  wins: number
  kills: number
  deaths: number
  assists: number
}

export interface RelatedPlayer {
  puuid: string
  name: string
  tag: string
  icon: string | null
  games: number
  wins: number
  losses: number
}

export interface PlayerSummary {
  games: number // 다시 하기 제외
  wins: number
  losses: number
  winRate: number | null // 0~1
  kills: number
  deaths: number
  assists: number
  avgKda: number
  avgKp: number // 킬 관여율 0~1
  avgDamageShare: number
  avgTakenShare: number
  avgGoldShare: number
  avgCsPerMin: number
  streak: { win: boolean; count: number } | null
  champions: ChampionUsage[]
  teammates: RelatedPlayer[] // 같은 팀으로 2판 이상
  opponents: RelatedPlayer[] // 상대 팀으로 2판 이상
}

export interface Encounter {
  gameId: number
  queue: string
  at: number // 초
  opponent: boolean
  championId: number | null
  selfChampionId: number | null
}

export interface SavedPlayer {
  puuid: string
  name: string
  tag: string
  note: string
  tags: string[]
  updatedAt: number
  lastMetAt: number | null
  encounters: Encounter[]
}
