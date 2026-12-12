/**
 * 자동화 공용: 설정 모양, 기본값, 도우미.
 *
 * 자동화 기능 전체는 League Akari(https://github.com/Hanxven/LeagueAkari, MIT 라이선스,
 * Copyright (c) 2026 Hanxven)의 auto-gameflow 를
 * 핑구리 구조(mobx 대신 주기적 조회)에 맞춰 옮긴 것이다.
 */
export type Lang = 'ko' | 'en' | 'zh'

export type HonorStrategy =
  | 'prefer-lobby-member'
  | 'only-lobby-member'
  | 'all-member'
  | 'all-member-including-opponent'
  | 'opt-out'

export interface AutomationSettings {
  lang: Lang
  autoAccept: boolean
  acceptDelay: number
  playAgain: boolean
  autoHonor: boolean
  honorStrategy: HonorStrategy
}

export const DEFAULT_SETTINGS: AutomationSettings = {
  lang: 'ko',
  autoAccept: false,
  acceptDelay: 0,
  playAgain: false,
  autoHonor: false,
  honorStrategy: 'prefer-lobby-member'
}

export const settings: AutomationSettings = { ...DEFAULT_SETTINGS }

export function log(...args: unknown[]): void {
  console.log('[automation]', ...args)
}

export function randomInt(min: number, maxExclusive: number): number {
  return Math.floor(Math.random() * (maxExclusive - min)) + min
}

export function sample<T>(list: T[], count: number): T[] {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1)
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy.slice(0, Math.max(0, count))
}
