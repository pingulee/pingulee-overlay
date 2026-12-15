/**
 * 기능 오버레이: 게임 화면 전체를 덮는 클릭 통과 창에 아래 셋을 그린다.
 * Python 판 feature_overlay.py, hud_reader.py, game_context.py(scoreboard_gold), opgg_stats.py 를 옮겼다.
 *   - 골드 비교(item_value): Tab 점수판 가운데에 줄별·팀 합계 아이템 가치 차이
 *   - 아군 궁극기(ally_ultimate): 아군 초상화 위 초록 보석(궁 준비 표시)이 꺼지는 순간을 화면에서 잡고,
 *     그때부터 궁 쿨타임(챔피언·레벨·아이템 가속, 공식 API 값)을 계산해 센다. 화면에 쿨 숫자가 보이면 그 값을 더 믿는다
 *   - 증강 등급(augment_tiers): 칼바람 나락(무작위 총력전: 아수라장)·아레나에서 증강 선택 창의 글자를 읽어
 *     OP.GG 공개 페이지의 내 챔피언 증강 등급을 증강 이름 바로 위에 보여 준다(맞추는 계산은 augmentMatch.ts)
 * 화면은 게임 창이 맨 앞일 때 정해진 작은 영역만 찍는다(채팅·시계는 읽지 않는다).
 */
import { BrowserWindow, screen } from 'electron'
import { join } from 'path'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { homedir } from 'os'
import * as win32 from './win32'
import { mapNumber, parse } from './livedata'
import { rAvailable, estimatedRank, ultimateCooldown, cooldownWithHaste } from './timer'
import { GAME } from './gamedata'
import { loadFeatures, loadPrefs, type Features } from './settings'
import { onGameData, markAuxWindow } from './index'
import { native } from '../native'
import * as lcu from '../lcu'
import { matchAugments, normalized, type CatalogEntry } from './augmentMatch'
import type { AllyUlt, AugmentMatch, FeatureFrame, Scoreboard } from '../../shared/features'

type Json = Record<string, any>

const VK_TAB = 0x09
const VK_RETURN = 0x0d
const VK_ESCAPE = 0x1b
let win: BrowserWindow | null = null
let raw: Json | null = null
let rawAt = 0
let features: Features = loadFeatures()
let featuresAt = 0
let tabDown = false
// 채팅 입력 중인지: 롤은 Enter 로 채팅을 열고(보내면 닫힘), Esc 로 닫는다. 입력 중 Tab 에는 점수판이 안 뜬다
let chatOpen = false
let enterDown = false
let escDown = false
let lastBounds = ''
let shown = false
let lastGameTime: number | null = null

function currentFeatures(): Features {
  if (Date.now() - featuresAt > 1000) {
    features = loadFeatures()
    featuresAt = Date.now()
  }
  return features
}

// ---------------- 골드 비교 (game_context.scoreboard_gold) ----------------

let itemTotals: Map<number, number> | null = null
let itemTotalsLoading = false
async function loadItemTotals(): Promise<void> {
  if (itemTotals || itemTotalsLoading) return
  itemTotalsLoading = true
  try {
    // 하위 아이템까지 포함한 전체 가격. 게임 데이터(Live Client)의 price 는 조합 비용뿐이다.
    const rows = await lcu.get<{ id: number; priceTotal: number }[]>('/lol-game-data/assets/v1/items.json', 15000)
    if (rows?.length) itemTotals = new Map(rows.map((r) => [r.id, r.priceTotal]))
  } finally {
    itemTotalsLoading = false
  }
}

function identity(p: Json): string {
  return p?.riotId || p?.summonerName || ''
}

function inventoryValue(items: unknown): number | null {
  if (!Array.isArray(items)) return null
  let total = 0
  for (const item of items as Json[]) {
    if (!item || typeof item !== 'object') return null
    if (item.slot === 6) continue // 장신구
    const full = itemTotals?.get(Number(item.itemID))
    const price = typeof full === 'number' && full >= 0 ? full : item.price
    const count = item.count ?? 1
    if (typeof price !== 'number' || typeof count !== 'number' || price < 0 || count < 0) return null
    total += price * count
  }
  return Math.round(total)
}

const ROLE_ORDER = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
function scoreboardOrder(players: Json[]): Json[] {
  // 탭 점수판과 같은 순서: 모두 포지션이 있으면 포지션 순서
  const positions = players.map((p) => p.position)
  if (players.length && positions.every((p) => ROLE_ORDER.includes(p)) && new Set(positions).size === players.length)
    return [...players].sort((a, b) => ROLE_ORDER.indexOf(a.position) - ROLE_ORDER.indexOf(b.position))
  return players
}

function scoreboard(data: Json): Scoreboard | null {
  const players: Json[] = Array.isArray(data.allPlayers) ? data.allPlayers : []
  const me = identity(data.activePlayer || {})
  const own = players.find((p) => identity(p) && identity(p) === me)
  if (!own) return null
  // 게임 점수판은 내 진영과 상관없이 왼쪽이 블루(ORDER), 오른쪽이 레드(CHAOS)다.
  const left = scoreboardOrder(players.filter((p) => p.team === 'ORDER')).map((p) => inventoryValue(p.items))
  const right = scoreboardOrder(players.filter((p) => p.team !== 'ORDER')).map((p) => inventoryValue(p.items))
  const rows: Scoreboard['rows'] = []
  for (let i = 0; i < Math.min(5, Math.max(left.length, right.length)); i++) {
    const a = left[i]
    const b = right[i]
    rows.push(a == null || b == null ? null : { left: a, right: b, difference: a - b })
  }
  let totals: Scoreboard['totals'] = null
  if (left.length && right.length && [...left, ...right].every((v) => v != null)) {
    const l = (left as number[]).reduce((s, v) => s + v, 0)
    const r = (right as number[]).reduce((s, v) => s + v, 0)
    totals = { left: l, right: r, difference: l - r }
  }
  return { mineLeft: own.team === 'ORDER', rows, totals }
}

// ---------------- 아군 궁극기 (hud_reader.VisibleTimer) ----------------

/**
 * 게임이 보여 준 쿨 숫자로 끝나는 시각을 좁혀 간다. 숫자 N 을 본 순간 실제 남은 시간은 N-1 초과 N 이하다.
 * 읽을 때마다 범위를 겹쳐 좁히고, 두 번 연속 앞뒤가 맞아야 보여 준다(잘못 읽은 숫자 방지).
 */
class VisibleTimer {
  value: number | null = null
  seenAt = 0
  ready = false
  low: number | null = null
  high: number | null = null
  windowAt = 0
  confirmed = false

  observe(value: number | null, ready: boolean, now: number): void {
    if (ready) {
      this.ready = true
      this.value = this.low = this.high = null
      this.seenAt = now
      this.confirmed = false
      return
    }
    if (value == null) return
    this.ready = false
    let low = now + value - 1
    let high = now + value
    if (this.low != null && this.high != null && now - this.windowAt < 3) {
      const jl = Math.max(low, this.low)
      const jh = Math.min(high, this.high)
      if (jl <= jh) {
        low = jl
        high = jh
        this.confirmed = true
      } else if (jl - jh < 0.75) {
        low = high = (jl + jh) / 2 // 캡처 시각 오차로 살짝 어긋난 경우
        this.confirmed = true
      } else this.confirmed = false // 새로 궁을 썼거나 잘못 읽음
    } else this.confirmed = false
    this.low = low
    this.high = high
    this.windowAt = now
    if (this.confirmed) {
      this.value = (low + high) / 2
      this.seenAt = now
    }
  }

  state(now: number): ['ready' | 'cooldown', number] | null {
    if (now - this.seenAt > 3.5) return null
    if (this.ready) return ['ready', 0]
    if (this.value != null && this.confirmed) return ['cooldown', Math.max(0, this.value - now)]
    return null
  }
}

let timers = [0, 1, 2, 3].map(() => new VisibleTimer())

/**
 * 초록 보석으로 궁 사용 순간을 잡아 쿨타임을 계산한다.
 * 준비(초록)를 한 번 본 뒤 초록이 두 번 연속 안 보이면 그 첫 순간에 궁을 쓴 것으로 본다.
 * 죽어 있는 동안은 초상화가 흑백이라 판단하지 않는다. 앱을 켰을 때 이미 쿨이면 다음 준비부터 센다.
 */
class GemTimer {
  champion = ''
  readyStreak = 0 // 초록을 연속으로 본 횟수(한 번 깜빡여서 준비로 오판하지 않게)
  ready = false
  missSince: number | null = null // 처음 어두워진 시각(궁 쓴 시각으로 본다)
  misses = 0
  endsAt: number | null = null

  reset(champion: string): void {
    this.champion = champion
    this.readyStreak = 0
    this.ready = false
    this.missSince = null
    this.misses = 0
    this.endsAt = null
  }

  observe(green: number, now: number, cooldown: () => number): void {
    if (green > 0.35) {
      // 초록 보석이 보이면 준비 완료. 쿨 숫자를 지운다(계산이 조금 길게 나와도 여기서 바로잡힌다).
      if (++this.readyStreak >= 2) {
        this.ready = true
        this.endsAt = null
      }
      this.missSince = null
      this.misses = 0
      return
    }
    this.readyStreak = 0
    if (green > 0.15) return // 애매한 밝기는 넘긴다
    if (!this.ready || this.endsAt !== null) return
    if (this.missSince === null) this.missSince = now
    // 이펙트가 잠깐 보석을 가린 것과 실제 사용을 가르려고 연속 3프레임(약 0.75초) 어두우면 사용으로 본다
    if (++this.misses >= 3) {
      const cd = cooldown()
      if (cd > 0) this.endsAt = this.missSince + cd // 끝나는 시각은 처음 어두워진 때를 기준으로
      this.ready = false
    }
  }

  remaining(now: number): number | null {
    return this.endsAt !== null && this.endsAt > now ? this.endsAt - now : null
  }
}

let gems = [0, 1, 2, 3].map(() => new GemTimer())
let gemBusy = false

/** BGRA 그림의 (x, y, w, h) 칸 가운데(가로 30~70%, 세로 25~70%)에서 초록 픽셀 비율. native GreenRatio 와 같은 기준 */
function greenRatio(img: { width: number; data: Buffer }, x: number, y: number, w: number, h: number): number {
  let total = 0
  let green = 0
  for (let yy = Math.floor(y + h * 0.25); yy < Math.ceil(y + h * 0.7); yy++)
    for (let xx = Math.floor(x + w * 0.3); xx < Math.ceil(x + w * 0.7); xx++) {
      const i = (yy * img.width + xx) * 4
      const b = img.data[i]
      const g = img.data[i + 1]
      const r = img.data[i + 2]
      total++
      if (g > 110 && g > r * 1.3 && g > b * 1.05) green++
    }
  return total ? green / total : 0
}

function allies(data: Json): ReturnType<typeof parse>['players'] {
  const snap = parse(data)
  return snap.players.filter((p) => p.team === snap.myTeam && !p.isSelf).slice(0, 4)
}

/** 0.25초마다 아군 초상화 넷을 한 번에 찍어 초록 보석을 본다(작업 스레드에서 찍는다) */
async function watchGems(): Promise<void> {
  const api = native()
  const data = Date.now() - rawAt < 3000 ? raw : null
  if (gemBusy || !api || !data || !currentFeatures().ally_ultimate) return
  const rect = win32.gameRect()
  if (!rect || !api.isGameForeground()) return
  gemBusy = true
  const token = epoch
  try {
    const boxes = allyBoxes(rect.width, rect.height)
    const left = Math.min(...boxes.map((b) => b.x))
    const top = Math.min(...boxes.map((b) => b.y))
    const right = Math.max(...boxes.map((b) => b.x + b.w))
    const bottom = Math.max(...boxes.map((b) => b.y + b.h))
    const now = Date.now() / 1000
    const img = await api.captureAsync(rect.x + left, rect.y + top, right - left, bottom - top, 1)
    if (!img || token !== epoch) return
    allies(data).forEach((p, i) => {
      const gem = gems[i]
      if (gem.champion !== p.championId) gem.reset(p.championId)
      if (!rAvailable(p.championId, p.level)) return gem.reset(p.championId)
      if (p.isDead) return
      const b = boxes[i]
      gem.observe(greenRatio(img, b.x - left, b.y - top, b.w, b.h), now, () => {
        const haste = p.items.reduce((sum, id) => sum + (GAME.items[id]?.[0] ?? 0), 0)
        return cooldownWithHaste(ultimateCooldown(p.championId, estimatedRank(p.championId, p.level)), haste)
      })
    })
  } catch {
    /* 다음 차례에 */
  } finally {
    gemBusy = false
  }
}

function duration(text: string): number | null {
  const t = text.replace(/\s+/g, '').replace('：', ':')
  let value: number
  if (/^\d{1,2}:[0-5]\d$/.test(t)) {
    const [m, s] = t.split(':').map(Number)
    value = m * 60 + s
  } else if (/^\d{1,3}$/.test(t)) value = Number(t)
  else return null
  return value > 0 && value <= 600 ? value : null
}

/** 아군 초상화 위 궁 쿨 숫자 칸(게임 화면 물리 픽셀, 1080 기준 실측 값을 비례) */
function allyBoxes(width: number, height: number): { x: number; y: number; w: number; h: number }[] {
  const f = height / 1080
  return [251, 179, 107, 35].map((offset) => {
    const cx = width - offset * f
    const cy = height - 382 * f
    return { x: Math.round(cx - 13 * f), y: Math.round(cy - 10 * f), w: Math.round(26 * f), h: Math.round(21 * f) }
  })
}

// ---------------- 증강 등급 (opgg_stats.py) ----------------

type Mode = 'aram-mayhem' | 'arena'
let catalog: CatalogEntry[] = []
let catalogKey = ''
let catalogBusy = false
let catalogRetryAt = 0
let augmentMatches: AugmentMatch[] = []
let lastMatchesAt = 0
let ownChampion = ''
let ownChampionIcon: string | null = null
let ocrLangs: string[] = ['ko']

function flightText(doc: string): string {
  const parts: string[] = []
  for (const m of doc.matchAll(/self\.__next_f\.push\((\[.*?\])\)<\/script>/g)) {
    try {
      const row = JSON.parse(m[1])
      if (row.length > 1 && typeof row[1] === 'string') parts.push(row[1])
    } catch {
      /* 무시 */
    }
  }
  return parts.join('')
}

function* walk(value: unknown): Generator<Json> {
  if (Array.isArray(value)) for (const child of value) yield* walk(child)
  else if (value && typeof value === 'object') {
    yield value as Json
    for (const child of Object.values(value)) yield* walk(child)
  }
}

// 캐시 파일 모양이 바뀌면 올린다(2: 증강 설명 추가). 예전 모양의 파일은 다시 받는다.
const CACHE_VERSION = 2

function parseAugments(doc: string, mode: Mode, championId: number | null): Json {
  const text = flightText(doc)
  const found = new Map<string, Json>()
  for (const line of text.split('\n')) {
    const m = /^[0-9a-f]+:(.*)$/.exec(line)
    if (!m) continue
    let record: unknown
    try {
      record = JSON.parse(m[1])
    } catch {
      continue
    }
    for (const obj of walk(record)) {
      const icon = String(obj.largeIcon || obj.image_url || obj.image || '')
      if (!obj.name || !icon.includes('augment/')) continue
      const entry: Json = { name: obj.name, id: obj.id, icon, mode }
      // 설명: 이름이 틀리게 읽혀도 카드의 설명 글로 증강을 알아보는 데 쓴다
      if (typeof obj.desc === 'string' && obj.desc) entry.desc = obj.desc.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
      if (Number.isInteger(obj.tier)) entry.tier = obj.tier
      for (const [src, dst] of [['win_rate', 'win_rate'], ['pick_rate', 'pick_rate'], ['performance', 'performance'], ['popular', 'pick_rate']])
        if (typeof obj[src] === 'number') entry[dst] = obj[src]
      if (championId != null && Array.isArray(obj.champions)) {
        const specific = obj.champions.find((c: Json) => c?.id === championId)
        if (specific) for (const k of ['tier', 'performance', 'popular']) if (k in specific) entry[k] = specific[k]
      }
      found.set(normalized(String(entry.name)), entry)
    }
  }
  const patch = /"patch":"([0-9.]+)"/.exec(text)
  return { source: 'OP.GG', version: CACHE_VERSION, mode, patch: patch ? patch[1] : null, fetched_at: Date.now() / 1000, augments: [...found.values()] }
}

async function download(url: string): Promise<string> {
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'op.gg' || !/^\/(ko|zh-cn|zh-tw)\/lol\/modes\//.test(parsed.pathname))
    throw new Error('허용되지 않은 통계 주소입니다')
  const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15000) })
  if (res.status !== 200) throw new Error('통계 페이지를 확인할 수 없습니다')
  const body = await res.text()
  if (body.length > 8_000_000) throw new Error('통계 응답이 너무 큽니다')
  return body
}

function augmentFolder(): string {
  return join(process.env['LOCALAPPDATA'] || homedir(), process.env['PINGLEE_DATA_NAME'] || 'pinglee', 'augments')
}

/** Python 판과 같은 캐시 파일(하루 동안 다시 받지 않는다). 못 받으면 예전 캐시를 쓴다. */
async function loadAugments(mode: Mode, slug: string, championId: number | null, locale = 'ko'): Promise<Json> {
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error('챔피언 이름을 확인할 수 없습니다')
  const folder = augmentFolder()
  mkdirSync(folder, { recursive: true })
  const path = join(folder, `${mode}-${slug}${locale === 'ko' ? '' : '-' + locale}.json`)
  let previous: Json | null = null
  try {
    previous = JSON.parse(readFileSync(path, 'utf-8'))
    if (previous && previous.version === CACHE_VERSION && Date.now() / 1000 - (previous.fetched_at || 0) < 86400 && previous.augments?.length)
      return previous
  } catch {
    /* 없음 */
  }
  try {
    const url = `https://op.gg/${locale}/lol/modes/${mode}/${slug}/augments`
    const result = parseAugments(await download(url), mode, championId)
    if (!result.augments.length) throw new Error('증강 통계가 없는 페이지입니다')
    result.url = url
    writeFileSync(path + '.tmp', JSON.stringify(result), 'utf-8')
    renameSync(path + '.tmp', path)
    return result
  } catch (error) {
    if (previous?.augments?.length) return { ...previous, stale: true }
    throw error
  }
}

let championKeys: Map<string, number> | null = null
async function championKey(alias: string): Promise<number | null> {
  if (!championKeys) {
    const rows = await lcu.get<{ id: number; alias: string }[]>('/lol-game-data/assets/v1/champion-summary.json', 15000)
    if (rows?.length) championKeys = new Map(rows.map((r) => [r.alias.toLowerCase(), r.id]))
  }
  return championKeys?.get(alias.toLowerCase()) ?? null
}

function augmentMode(data: Json): Mode | null {
  const map = mapNumber(data)
  if (map === 12) return 'aram-mayhem'
  if (map === 30 || String(data.gameData?.gameMode).toUpperCase() === 'CHERRY') return 'arena'
  return null
}

async function prepareCatalog(data: Json, mode: Mode): Promise<void> {
  const own = parse(data).players.find((p) => p.isSelf)
  if (!own?.championId) return
  ownChampion = own.championId
  const key = mode + '|' + own.championId
  if (catalogKey === key || catalogBusy || Date.now() < catalogRetryAt) return
  catalogKey = key
  catalogBusy = true
  catalog = []
  try {
    const slug = own.championId === 'MonkeyKing' ? 'wukong' : own.championId.toLowerCase()
    const id = await championKey(own.championId)
    ownChampionIcon = id != null ? await lcu.championIcon(id) : null
    const locale = String((await lcu.get<{ locale?: string }>('/riotclient/region-locale'))?.locale || '')
    const chinese = locale.toLowerCase().startsWith('zh')
    ocrLangs = chinese ? ['zh-Hans-CN', 'ko'] : ['ko']
    const primary = await loadAugments(mode, slug, id)
    // 중국어 클라이언트: 같은 증강 ID 의 지역별 이름을 함께 찾는다(등급은 원본 값을 쓴다)
    const translations: Json[] = []
    if (chinese)
      for (const loc of ['zh-cn', 'zh-tw'])
        try {
          translations.push(await loadAugments(mode, slug, id, loc))
        } catch {
          /* 무시 */
        }
    if (catalogKey !== key) return
    catalog = (primary.augments as Json[]).map((e) => {
      const aliases = new Set<string>([e.name])
      if (e.id != null)
        for (const t of translations)
          for (const other of t.augments || []) if (String(other.id) === String(e.id)) aliases.add(other.name)
      return { name: e.name, tier: e.tier, win_rate: e.win_rate, aliases: [...aliases], desc: e.desc }
    })
  } catch (error) {
    console.warn('[features] 증강 통계를 받지 못했습니다', error)
    catalogKey = ''
    catalogRetryAt = Date.now() + 60_000
  } finally {
    catalogBusy = false
  }
}

// ---------------- 화면 읽기 ----------------

let reading = false
let epoch = 0

async function readScreen(): Promise<void> {
  const api = native()
  const data = raw
  const rect = win32.gameRect()
  if (!api || !data || !rect || reading || !api.isGameForeground()) return
  const f = currentFeatures()
  const mode = augmentMode(data)
  const readAllies = f.ally_ultimate
  const readAugments = f.augment_tiers && mode !== null && catalog.length > 0
  if (!readAllies && !readAugments) return
  reading = true
  const token = epoch
  const regions: { x: number; y: number; w: number; h: number; scale: number; multi?: boolean }[] = []
  if (readAllies)
    for (const b of allyBoxes(rect.width, rect.height)) regions.push({ x: rect.x + b.x, y: rect.y + b.y, w: b.w, h: b.h, scale: 4 })
  const crop = {
    x: Math.round(rect.width * 0.18),
    y: Math.round(rect.height * 0.22),
    w: Math.round(rect.width * 0.64),
    h: Math.round(rect.height * 0.48)
  }
  // 낮은 해상도에서는 증강 이름·설명 글자가 작아 두 배로 키워 읽는다
  if (readAugments)
    regions.push({ x: rect.x + crop.x, y: rect.y + crop.y, w: crop.w, h: crop.h, scale: rect.height < 1400 ? 2 : 1, multi: true })
  // 글자 읽기에 시간이 걸리므로 숫자는 화면을 찍은 시각 기준으로 센다.
  const captured = Date.now() / 1000
  try {
    const results = await api.ocrRegions(regions, ocrLangs)
    if (token !== epoch) return
    let i = 0
    if (readAllies) {
      for (let a = 0; a < 4; a++, i++) {
        const r = results[i]
        if (!r) continue
        if (r.green > 0.35) timers[a].observe(null, true, captured)
        else timers[a].observe(duration(r.lines.map((l) => l.text).join('')), false, captured)
      }
    }
    if (readAugments) {
      // 카드가 둘 이상 나란히 읽혔을 때만 결과가 온다. 한 번 못 읽었다고 바로 지우지 않는다(카드 반짝임 등):
      // 선택 창이 닫히면 frame() 이 잠시 뒤 지운다.
      const found = matchAugments(results[i]?.lines || [], catalog, rect.height)
      if (found.length) {
        augmentMatches = found.map((m) => ({
          entry: { name: m.entry.name, tier: m.entry.tier, win_rate: m.entry.win_rate },
          x: (crop.x + m.cx) / rect.width,
          y: (crop.y + m.cy) / rect.height,
          top: (crop.y + m.top) / rect.height
        }))
        lastMatchesAt = Date.now()
      }
    }
  } catch (error) {
    console.warn('[features] 화면 글자 읽기 실패', error)
  } finally {
    reading = false
  }
}

// ---------------- 창 ----------------

function createWindow(): BrowserWindow {
  const w = new BrowserWindow({
    width: 1,
    height: 1,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    alwaysOnTop: true,
    title: 'pinglee features',
    webPreferences: {
      preload: join(__dirname, '../preload/features.js'),
      sandbox: false,
      backgroundThrottling: false
    }
  })
  markAuxWindow(w)
  w.setAlwaysOnTop(true, 'screen-saver')
  w.setIgnoreMouseEvents(true)
  w.setContentProtection(loadPrefs().capture_protection)
  if (process.env['ELECTRON_RENDERER_URL']) w.loadURL(process.env['ELECTRON_RENDERER_URL'] + '/features.html')
  else w.loadFile(join(__dirname, '../renderer/features.html'))
  w.webContents.on('render-process-gone', () => {
    if (!w.isDestroyed()) setTimeout(() => !w.isDestroyed() && w.webContents.reload(), 1000)
  })
  w.on('closed', () => {
    if (win === w) win = null
  })
  return w
}

function send(channel: string, value: unknown): void {
  const c = win && !win.isDestroyed() ? win.webContents : null
  if (!c || c.isDestroyed() || c.isLoading()) return
  try {
    c.send(channel, value)
  } catch {
    /* 다음에 다시 */
  }
}

function frame(data: Json): FeatureFrame {
  const f = currentFeatures()
  const now = Date.now() / 1000
  const ults: AllyUlt[] = []
  if (f.ally_ultimate) {
    allies(data).forEach((p, index) => {
      if (!rAvailable(p.championId, p.level)) return
      // 화면에 쿨 숫자가 보이면(읽혔으면) 그 값, 아니면 보석이 꺼진 순간부터 계산한 값
      const s = timers[index].state(now)
      if (s) return void ults.push({ index, state: s[0], endsAt: Date.now() + s[1] * 1000 })
      const left = gems[index].remaining(now)
      if (left !== null) ults.push({ index, state: 'cooldown', endsAt: Date.now() + left * 1000 })
    })
  }
  if (Date.now() - lastMatchesAt > 1800) augmentMatches = []
  const augments = f.augment_tiers ? augmentMatches : []
  return {
    scoreboard: f.item_value ? scoreboard(data) : null,
    ults,
    augments,
    champion: ownChampion,
    // 그림은 증강 선택 창이 떠 있을 때만 보낸다(평소 0.25초마다 보내기엔 크다)
    championIcon: augments.length ? ownChampionIcon : null
  }
}

function tick(): void {
  // 게임 데이터가 3초 넘게 안 오면(오버레이가 꺼짐 등) 게임이 없는 것으로 본다
  const data = Date.now() - rawAt < 3000 ? raw : null
  const f = currentFeatures()
  const wanted = f.item_value || f.ally_ultimate || f.augment_tiers
  const rect = data && wanted ? win32.gameRect() : null
  if (!rect || !data) {
    if (win && shown) {
      win.hide()
      shown = false
    }
    return
  }
  // 새 경기면 지난 경기 값을 지운다
  const gameTime = Number(data.gameData?.gameTime) || 0
  if (lastGameTime !== null && gameTime < lastGameTime - 5) {
    epoch++
    timers = [0, 1, 2, 3].map(() => new VisibleTimer())
    gems = [0, 1, 2, 3].map(() => new GemTimer())
    augmentMatches = []
  }
  lastGameTime = gameTime
  if (f.item_value) void loadItemTotals()
  const mode = augmentMode(data)
  if (f.augment_tiers && mode) void prepareCatalog(data, mode)

  if (!win || win.isDestroyed()) win = createWindow()
  const area = screen.screenToDipRect(null, rect)
  const key = JSON.stringify(area)
  if (key !== lastBounds) {
    win.setBounds(area)
    lastBounds = key
  }
  send('features:frame', frame(data))
  if (!shown) {
    win.showInactive()
    win.setAlwaysOnTop(true, 'screen-saver')
    shown = true
  }
}

/** Tab 키: 롤 창이 맨 앞일 때만. 떼는 즉시 골드 비교를 지우도록 따로 자주 본다. */
function watchTab(): void {
  // 8ms 마다 도는 곳이라 키가 바뀐 때만 롤 창이 앞에 있는지 확인한다
  const front = (): boolean => {
    const game = win32.findGame()
    return Boolean(game) && win32.foregroundWindow() === game
  }
  const enter = win32.keyDown(VK_RETURN)
  const esc = win32.keyDown(VK_ESCAPE)
  if (enter && !enterDown && front()) chatOpen = !chatOpen
  if (esc && !escDown && front()) chatOpen = false
  enterDown = enter
  escDown = esc
  if (!raw) chatOpen = false // 게임이 끝나면 처음 상태로
  let down = win32.keyDown(VK_TAB) && !chatOpen
  if (down !== tabDown) {
    if (down) down = front()
    if (down !== tabDown) {
      tabDown = down
      send('features:tab', down)
    }
  }
}

export function registerFeatures(): void {
  if (process.platform !== 'win32') return
  onGameData((data) => {
    raw = data
    rawAt = Date.now()
    if (!data) {
      lastGameTime = null
      catalogKey = ''
      catalog = []
    }
  })
  setInterval(tick, 250)
  setInterval(watchTab, 8)
  setInterval(() => void watchGems(), 250)
  // 평소에는 1초마다 읽고, 증강 등급을 보여 주는 동안에는 0.5초마다 읽는다(다시 뽑기로 카드가 바뀌면 빨리 따라가게)
  let readTick = 0
  setInterval(() => {
    if (++readTick % 2 === 0 || augmentMatches.length > 0) void readScreen()
  }, 500)
}
