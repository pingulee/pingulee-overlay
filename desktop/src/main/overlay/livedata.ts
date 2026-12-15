/**
 * 롤 게임의 Live Client Data API (https://127.0.0.1:2999/liveclientdata) 읽기.
 * Python 판 engine/live_client.py, spell_rules.py, cosmic_sync.py(룬 확인), game_context.py 를 옮겼다.
 */
import { request, Agent } from 'https'
import { request as httpRequest } from 'http'
import { GAME } from './gamedata'

// 개발·시험용으로만 주소를 바꿀 수 있다 (가짜 allgamedata 서버).
const BASE = process.env['PINGLEE_LCA_BASE'] || 'https://127.0.0.1:2999/liveclientdata'
// 롤 게임은 자체 서명 인증서를 쓴다. 공식 문서도 검증을 끄라고 안내한다.
const agent = new Agent({ rejectUnauthorized: false, keepAlive: true })

type Json = Record<string, any>

export interface LcaPlayer {
  slot: string
  championId: string
  level: number
  items: string[]
  spellD: string | null
  spellF: string | null
  team: string
  isSelf: boolean
  position: string
  /** 게임 언어로 된 챔피언 이름(채팅 알림 확인용) */
  championName: string
  isDead: boolean
}

export interface LcaSnapshot {
  gameTime: number
  myTeam: string
  players: LcaPlayer[]
  /** (slot|champion) → 룬으로 확인한 우주적 통찰 여부. 모르면 없음. */
  cosmicKnown: Map<string, boolean>
  spellTrackingEnabled: boolean
}

export function fetchAllGameData(): Promise<Json | null> {
  return new Promise((resolve) => {
    const url = new URL(BASE + '/allgamedata')
    const secure = url.protocol === 'https:'
    const req = (secure ? request : httpRequest)(
      url,
      { method: 'GET', agent: secure ? agent : undefined, timeout: 600 },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume()
          return resolve(null)
        }
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf-8')))
          } catch {
            resolve(null)
          }
        })
        res.on('error', () => resolve(null))
      }
    )
    req.on('timeout', () => req.destroy())
    req.on('error', () => resolve(null))
    req.end()
  })
}

// ---- 챔피언 이름 → DDragon id ----
const DISPLAY_TO_DDRAGON: Record<string, string> = {
  Wukong: 'MonkeyKing',
  'Nunu & Willump': 'Nunu',
  'Renata Glasc': 'Renata',
  "Cho'Gath": 'Chogath',
  "Kai'Sa": 'Kaisa',
  "Kha'Zix": 'Khazix',
  "Kog'Maw": 'KogMaw',
  LeBlanc: 'Leblanc',
  "Rek'Sai": 'RekSai',
  "Vel'Koz": 'Velkoz',
  'Dr. Mundo': 'DrMundo',
  'Jarvan IV': 'JarvanIV',
  'Master Yi': 'MasterYi',
  'Miss Fortune': 'MissFortune',
  'Twisted Fate': 'TwistedFate',
  'Tahm Kench': 'TahmKench',
  'Xin Zhao': 'XinZhao',
  'Aurelion Sol': 'AurelionSol',
  'Lee Sin': 'LeeSin',
  "K'Sante": 'KSante',
  "Bel'Veth": 'Belveth'
}

const LOCALIZED_TO_ID = new Map(Object.entries(GAME.champions).map(([id, c]) => [c.name.trim(), id]))

export function championNameToDdragon(display: string): string {
  if (!display) return ''
  if (DISPLAY_TO_DDRAGON[display]) return DISPLAY_TO_DDRAGON[display]
  const localized = LOCALIZED_TO_ID.get(display)
  if (localized) return localized
  return display.replace(/[^A-Za-z0-9]/g, '')
}

const KNOWN_IDS = new Map(Object.keys(GAME.champions).map((id) => [id.toLowerCase(), id]))

/**
 * 게임이 주는 내부 이름에서 챔피언 id 를 뽑는다. 게임 언어와 무관하다.
 * 대부분 'game_character_displayname_Ashe' 이지만 세라핀은 'Character_Seraphine_Name' 으로 온다.
 * 모양이 또 달라져도 빠지지 않도록, 아는 모양이 아니면 '_' 로 나눈 조각 가운데 챔피언 id 를 찾는다.
 */
export function rawChampionToDdragon(raw: string): string {
  const name = /^game_character_displayname_(.+)$/i.exec(raw)?.[1]
  if (name) return DISPLAY_TO_DDRAGON[name] ?? KNOWN_IDS.get(name.toLowerCase()) ?? name
  for (const part of raw.split('_')) {
    const id = KNOWN_IDS.get(part.toLowerCase())
    if (id) return id
  }
  return ''
}

// ---- 소환사 주문 이름 → id ----
const SPELL_NAME_TO_ID: Record<string, string> = {
  Flash: 'SummonerFlash', 점멸: 'SummonerFlash',
  Ignite: 'SummonerDot', 점화: 'SummonerDot',
  Teleport: 'SummonerTeleport', 순간이동: 'SummonerTeleport',
  Heal: 'SummonerHeal', 회복: 'SummonerHeal',
  Exhaust: 'SummonerExhaust', 탈진: 'SummonerExhaust',
  Barrier: 'SummonerBarrier', 방어막: 'SummonerBarrier',
  Cleanse: 'SummonerBoost', 정화: 'SummonerBoost',
  Ghost: 'SummonerHaste', 유체화: 'SummonerHaste',
  Smite: 'SummonerSmite', 강타: 'SummonerSmite'
}

const RAW_SPELL_REMAP: Record<string, string> = {
  S12_SummonerTeleportUpgrade: 'SummonerTeleport',
  SummonerTeleportUpgrade: 'SummonerTeleport'
}

function rawSpellToId(raw: string): string | null {
  const prefix = 'GeneratedTip_SummonerSpell_'
  const suffix = '_DisplayName'
  if (!raw.startsWith(prefix) || !raw.endsWith(suffix)) return null
  const extracted = raw.slice(prefix.length, raw.length - suffix.length)
  return RAW_SPELL_REMAP[extracted] ?? extracted
}

function spellId(spell: Json | undefined): string | null {
  return SPELL_NAME_TO_ID[spell?.displayName ?? ''] || rawSpellToId(spell?.rawDisplayName ?? '')
}

// ---- spell_rules.py: 강화 주문을 기본 주문으로, 처음 본 주문을 경기 내내 유지 ----
export function canonicalSpellId(id: string | null): string | null {
  if (!id) return id
  if (id.includes('SummonerFlash') || id.includes('HextechFlash')) return 'SummonerFlash'
  if (id.includes('SummonerSmite')) return 'SummonerSmite'
  if (id.includes('SummonerTeleport')) return 'SummonerTeleport'
  return id
}

const SUPPORTED_SPELLS = new Set([
  'SummonerBarrier', 'SummonerBoost', 'SummonerDot', 'SummonerExhaust', 'SummonerFlash',
  'SummonerHaste', 'SummonerHeal', 'SummonerSmite', 'SummonerTeleport'
])

export class SpellLoadouts {
  private initial = new Map<string, { spellD?: string; spellF?: string }>()
  private lastGameTime: number | null = null

  apply(gameTime: number, players: LcaPlayer[]): void {
    if (this.lastGameTime !== null && gameTime < this.lastGameTime - 5) this.initial.clear()
    this.lastGameTime = gameTime
    const active = new Set<string>()
    for (const player of players) {
      const identity = player.slot + '|' + player.championId
      active.add(identity)
      let spells = this.initial.get(identity)
      if (!spells) this.initial.set(identity, (spells = {}))
      for (const field of ['spellD', 'spellF'] as const) {
        const current = canonicalSpellId(player[field])
        if (spells[field] === undefined && current && SUPPORTED_SPELLS.has(current)) spells[field] = current
        player[field] = spells[field] ?? current
      }
    }
    for (const key of [...this.initial.keys()]) if (!active.has(key)) this.initial.delete(key)
  }
}

// ---- cosmic_sync.confirmed: 룬으로 우주적 통찰(8347) 여부 ----
export function cosmicConfirmed(runes: Json | undefined, full?: Json | null): boolean | null {
  runes = runes || {}
  if (runes.secondaryRuneTree?.id === 8300) return true
  if (full && full.generalRunes != null) return (full.generalRunes as Json[]).some((r) => r?.id === 8347)
  const trees = [runes.primaryRuneTree?.id, runes.secondaryRuneTree?.id]
  if (trees.includes(8300)) return true
  if (trees.every(Boolean)) return false
  return null
}

// ---- game_context.py: 소환사의 협곡(맵 11)의 일반·연습 모드에서만 스펠 추적 ----
export function mapNumber(raw: Json): number | null {
  const data = raw.gameData || {}
  const value = data.mapNumber || String(data.mapName ?? '').replace(/^Map/, '')
  const n = Number.parseInt(String(value), 10)
  return Number.isFinite(n) && String(n) === String(value).trim() ? n : null
}

export function summonersRift(raw: Json): boolean {
  const mode = String(raw.gameData?.gameMode ?? '').toUpperCase()
  return mapNumber(raw) === 11 && (mode === 'CLASSIC' || mode === 'PRACTICETOOL')
}

export function parse(data: Json): LcaSnapshot {
  // 연습 모드 허수아비는 이름 없는 플레이어로 오고 스펠·아이템 자리에 오류가 들어 있다. 챔피언이 아니다.
  const allPlayers: Json[] = (Array.isArray(data.allPlayers) ? data.allPlayers : []).filter(
    (p: Json) => p && typeof p === 'object' && (p.rawChampionName || p.championName)
  )
  const gs = data.gameData || data.gameStats || {}
  const gameTime = Number(gs.gameTime) || 0
  const activePlayer = data.activePlayer || {}
  const activeName = activePlayer.summonerName || activePlayer.riotIdGameName || ''
  const isSelf = (p: Json) =>
    p.summonerName === activeName ||
    p.riotIdGameName === activeName ||
    (Boolean(activePlayer.riotId) && p.riotId === activePlayer.riotId)

  let myTeam = ''
  for (const p of allPlayers) {
    if (isSelf(p)) {
      myTeam = p.team || ''
      break
    }
  }

  const counters: Record<string, number> = { ORDER: 0, CHAOS: 0 }
  const players: LcaPlayer[] = []
  const cosmicKnown = new Map<string, boolean>()
  for (const p of allPlayers) {
    const team = p.team || ''
    counters[team] = (counters[team] || 0) + 1
    const enemy = team !== myTeam && myTeam !== ''
    const slot = `${enemy ? 'RED' : 'BLUE'}_${counters[team]}`
    const championId = rawChampionToDdragon(p.rawChampionName || '') || championNameToDdragon(p.championName || '')
    const items = (Array.isArray(p.items) ? p.items : []).filter((it: Json) => it?.itemID).map((it: Json) => String(it.itemID))
    const spells = p.summonerSpells || {}
    const self = isSelf(p)
    const player: LcaPlayer = {
      slot,
      championId,
      level: Number.parseInt(p.level, 10) || 1,
      items,
      spellD: spellId(spells.summonerSpellOne),
      spellF: spellId(spells.summonerSpellTwo),
      team,
      isSelf: self,
      position: p.position || '',
      championName: String(p.championName || ''),
      isDead: Boolean(p.isDead)
    }
    players.push(player)
    const cosmic = cosmicConfirmed(p.runes, self ? activePlayer.fullRunes : null)
    if (cosmic !== null) cosmicKnown.set(slot + '|' + championId, cosmic)
  }
  return { gameTime, myTeam, players, cosmicKnown, spellTrackingEnabled: summonersRift(data) }
}
