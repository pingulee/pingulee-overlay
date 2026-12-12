/**
 * 쿨타임 타이머 엔진. Python 판 engine/timer.py, ability_rules.py, data_source.py 의 계산을 그대로 옮겼다.
 *   실제 쿨타임 = 기본 쿨타임 / (1 + 가속 / 100)
 *   소환사 주문 가속 = 아이템 합 + 우주적 통찰 18
 *   궁 가속(스킬 가속) = 아이템 합
 * 시각은 모두 초 단위 Date.now()/1000.
 */
import { GAME } from './gamedata'

// ---- ability_rules.py ----
const EARLY_R = new Set(['Udyr', 'Elise', 'Jayce', 'Nidalee', 'Karma'])
// 여러 번 쓰거나 충전·토글·변신·자원형 궁은 "쓰고 나면 한동안 못 씀" 구간이 없어 빼 둔다.
export const EXCLUDED_ULTIMATES = new Set([
  'Teemo', 'Karma', 'Kassadin', 'Udyr', 'Elise', 'Jayce', 'Nidalee',
  'Anivia', 'Quinn', 'Corki', 'KogMaw', 'Samira', 'Belveth', 'Shyvana'
])

export function rAvailable(champion: string, level: number): boolean {
  return !EXCLUDED_ULTIMATES.has(champion) && (Math.trunc(level) || 1) >= (EARLY_R.has(champion) ? 1 : 6)
}

export function estimatedRank(champion: string, level: number): number {
  level = Math.max(1, Math.trunc(level) || 1)
  const normal = [6, 11, 16].filter((t) => level >= t).length
  if (champion === 'Jayce') return 1
  if (champion === 'Udyr') return level >= 16 ? 6 : Math.min(5, Math.floor((level + 1) / 2))
  return EARLY_R.has(champion) ? normal + 1 : normal
}

// ---- data_store.py ----
export function spellCooldown(id: string): number {
  return GAME.spells[id] ?? 0
}

export function ultimateCooldown(champion: string, rank: number): number {
  if (rank <= 0) return 0
  const cds = GAME.champions[champion]?.ult
  if (!cds || !cds.length) return 0
  return cds[Math.min(rank - 1, cds.length - 1)]
}

export function ultIcon(champion: string): string {
  return GAME.champions[champion]?.icon || `${champion}R.png`
}

export function cooldownWithHaste(base: number, haste: number): number {
  return base <= 0 ? 0 : base / (1 + haste / 100)
}

export const COSMIC_SPELL_HASTE = 18

export class PlayerState {
  level = 1
  items: string[] = []
  spellD = ''
  spellF = ''
  spellDUsedAt: number | null = null
  spellFUsedAt: number | null = null
  ultUsedAt: number | null = null
  spellDCdAtUse = 0
  spellFCdAtUse = 0
  ultCdAtUse = 0
  cosmic = false

  constructor(
    readonly slot: string,
    readonly championId: string
  ) {}

  setLevel(level: number): void {
    this.level = Math.max(1, Math.min(18, Math.trunc(level) || 1))
  }

  get ultRank(): number {
    return estimatedRank(this.championId, this.level)
  }

  get abilityHaste(): number {
    return this.items.reduce((sum, id) => sum + (GAME.items[id]?.[0] ?? 0), 0)
  }

  get summonerSpellHaste(): number {
    const items = this.items.reduce((sum, id) => sum + (GAME.items[id]?.[1] ?? 0), 0)
    return items + (this.cosmic ? COSMIC_SPELL_HASTE : 0)
  }

  setCosmic(enabled: boolean): void {
    if (this.cosmic === enabled) return
    this.cosmic = enabled
    // 이미 돌고 있는 타이머에도 바뀐 가속을 적용한다.
    const haste = this.summonerSpellHaste
    if (this.spellDUsedAt !== null) this.spellDCdAtUse = cooldownWithHaste(spellCooldown(this.spellD), haste)
    if (this.spellFUsedAt !== null) this.spellFCdAtUse = cooldownWithHaste(spellCooldown(this.spellF), haste)
    if (this.ultUsedAt !== null)
      this.ultCdAtUse = cooldownWithHaste(ultimateCooldown(this.championId, this.ultRank), this.abilityHaste)
  }

  /** data_source._spell_remaining: 쓸 때 잡아 둔 쿨타임 기준. */
  spellRemaining(which: 'D' | 'F', now: number): number {
    const usedAt = which === 'D' ? this.spellDUsedAt : this.spellFUsedAt
    const cd = which === 'D' ? this.spellDCdAtUse : this.spellFCdAtUse
    if (usedAt === null) return 0
    return Math.max(0, cd - (now - usedAt))
  }

  /** data_source._ult_remaining: 지금 랭크·스킬 가속으로 다시 계산한다. */
  ultRemaining(now: number): number {
    if (this.ultUsedAt === null) return 0
    const base = ultimateCooldown(this.championId, this.ultRank)
    if (base <= 0) return 0
    return Math.max(0, base / (1 + this.abilityHaste / 100) - (now - this.ultUsedAt))
  }
}

export class TimerEngine {
  players = new Map<string, PlayerState>()

  register(slot: string, championId: string): PlayerState {
    const existing = this.players.get(slot)
    const player = new PlayerState(slot, championId)
    // 다시 등록해도 손으로 켠 룬 설정은 유지한다.
    if (existing) player.cosmic = existing.cosmic
    this.players.set(slot, player)
    return player
  }

  markSpell(slot: string, which: 'D' | 'F', now = Date.now() / 1000): void {
    const p = this.players.get(slot)
    if (!p) return
    const cd = cooldownWithHaste(spellCooldown(which === 'D' ? p.spellD : p.spellF), p.summonerSpellHaste)
    if (which === 'D') {
      p.spellDUsedAt = now
      p.spellDCdAtUse = cd
    } else {
      p.spellFUsedAt = now
      p.spellFCdAtUse = cd
    }
  }

  markUlt(slot: string, now = Date.now() / 1000): void {
    const p = this.players.get(slot)
    if (!p) return
    p.ultUsedAt = now
    p.ultCdAtUse = cooldownWithHaste(ultimateCooldown(p.championId, p.ultRank), p.abilityHaste)
  }
}
