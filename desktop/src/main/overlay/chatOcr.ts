/**
 * 채팅 알림 읽기: 아군이 채팅에 남긴 적 스펠·궁 알림("[05:12] 아리님이 점멸 사용")을 화면 글자 인식으로 읽어
 * 적 스펠·궁 체크기의 타이머를 자동으로 돌린다.
 * Python 판 chat_ocr.py, chat_notifications.py 를 옮겼다(한국어 클라이언트 기준. 중국어는 정확히 일치하는 이름만).
 *
 * 채팅창 영역: 사람마다 채팅창 위치·크기가 다르므로, 채팅 줄 앞의 시각 표시([mm:ss])를 찾아 영역을 정한다.
 *   - 설정 > 오버레이의 '채팅창 학습' 버튼: 게임에서 Enter 로 채팅창을 열면 줄들을 찾아 영역을 저장한다.
 *   - 학습 전에는 기본 위치(Python 판과 같은 값)를 쓰고, 게임 중 채팅 줄이 보이면 영역을 조금씩 넓혀 맞춘다.
 * 찍은 화면은 메모리에서만 쓰고 저장하거나 보내지 않는다.
 */
import { BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { homedir } from 'os'
import * as win32 from './win32'
import { chatContext, markFromChat } from './index'
import { canonicalSpellId } from './livedata'
import { rAvailable, EXCLUDED_ULTIMATES } from './timer'
import { ULT_NAMES } from './ultNames'
import { native } from '../native'

type Img = { width: number; height: number; data: Buffer }
type Word = { text: string; x: number; y: number; w: number; h: number }
type Enemy = NonNullable<ReturnType<typeof chatContext>>['enemies'][number]
type Kind = 'D' | 'F' | 'R'

// ---------------- 글자 다듬기 (chat_notifications.py) ----------------

const SPELLS: Record<string, string> = {
  점멸: 'SummonerFlash', 순간이동: 'SummonerTeleport', 점화: 'SummonerDot', 탈진: 'SummonerExhaust', 달진: 'SummonerExhaust',
  회복: 'SummonerHeal', 유체화: 'SummonerHaste', 정화: 'SummonerBoost', 방어막: 'SummonerBarrier', 강타: 'SummonerSmite',
  텔레포트: 'SummonerTeleport', 텔포: 'SummonerTeleport', 해방된순간이동: 'SummonerTeleport', 베리어: 'SummonerBarrier',
  배리어: 'SummonerBarrier', 힐: 'SummonerHeal', 고스트: 'SummonerHaste', 원시의강타: 'SummonerSmite', 풀려난강타: 'SummonerSmite',
  강력순간이동: 'SummonerTeleport',
  闪现: 'SummonerFlash', 閃現: 'SummonerFlash', 传送: 'SummonerTeleport', 傳送: 'SummonerTeleport', 引燃: 'SummonerDot',
  点燃: 'SummonerDot', 點燃: 'SummonerDot', 虚弱: 'SummonerExhaust', 虛弱: 'SummonerExhaust', 治疗术: 'SummonerHeal',
  治疗: 'SummonerHeal', 治癒: 'SummonerHeal', 治愈: 'SummonerHeal', 治癒術: 'SummonerHeal', 疾跑: 'SummonerHaste',
  幽灵疾步: 'SummonerHaste', 幽靈疾步: 'SummonerHaste', 净化: 'SummonerBoost', 淨化: 'SummonerBoost', 净化术: 'SummonerBoost',
  屏障: 'SummonerBarrier', 光盾: 'SummonerBarrier', 惩戒: 'SummonerSmite', 懲戒: 'SummonerSmite', 鬼步: 'SummonerHaste',
  重击: 'SummonerSmite', 重擊: 'SummonerSmite', 治療: 'SummonerHeal', 治療術: 'SummonerHeal'
}

const compact = (text: string): string => text.normalize('NFKC').replace(/\s+/g, '')

function notificationTail(text: string, name: string): string | null {
  text = compact(text)
  name = compact(name)
  const colon = text.search(/[:：]/)
  const message = colon >= 0 ? text.slice(colon + 1) : text
  for (const candidate of [text, message]) {
    if (candidate.startsWith(name + '님티')) return candidate.slice(name.length + 2)
    if (candidate.startsWith(name + '님이')) return candidate.slice(name.length + 2)
    if (candidate.startsWith(name)) {
      const tail = candidate.slice(name.length)
      for (const marker of ['已使用了', '已经使用了', '已使用', '已经使用', '使用了', '施放了']) {
        if (tail.startsWith(marker)) {
          const used = tail.slice(marker.length)
          if (/^[Rr](?:$|[-–—:一]|[㐀-鿿])/.test(used)) return 'R使用'
          return used + '使用'
        }
      }
    }
  }
  return null
}

function normalizeClock(text: string): string | null {
  let t = compact(text).replace(/^[^0-9]+|[^0-9]+$/g, '')
  if ((t.match(/:/g) || []).length === 1) t = t.replace(/[.·•]/g, '')
  const m = /^(\d{1,3})[:.·•]([0-5]\d)$/.exec(t)
  if (m) return m[1] + ':' + m[2]
  if (/^\d{4,5}$/.test(t) && Number(t.slice(-2)) < 60) return t.slice(0, -2) + ':' + t.slice(-2)
  return null
}

function clockFromLine(text: string): string | null {
  const m = /^\[?(\d{1,3})[:.·•]([0-5]\d)(?=\D|$)/.exec(compact(text))
  return m ? m[1] + ':' + m[2] : null
}

function selectClock(lineText: string, isolated: string, gameTime: number): string | null {
  const candidates = [clockFromLine(lineText), normalizeClock(isolated)]
  for (const stamp of candidates) {
    if (!stamp) continue
    const [m, s] = stamp.split(':').map(Number)
    const age = gameTime - (m * 60 + s)
    if (age >= 0 && age <= 6) return stamp
  }
  return candidates.find(Boolean) ?? null
}

function hangulParts(ch: string): number[] | null {
  const n = ch.charCodeAt(0) - 0xac00
  return n >= 0 && n < 11172 ? [Math.floor(n / 588), Math.floor((n % 588) / 28), n % 28] : null
}

/** Windows 한국어 OCR 이 '애'를 0H/OH 로 읽는 것과 자모 하나 틀린 것을 지금 적 이름으로만 바로잡는다. */
function resolveEnemyName(observed: string, enemies: Enemy[]): string | null {
  observed = compact(observed).replace(/[0Oo]H/g, '애')
  const candidates = new Set(enemies.map((e) => compact(e.name)).filter(Boolean))
  if (candidates.has(observed)) return observed
  const close: string[] = []
  for (const name of candidates) {
    if (name.length !== observed.length) continue
    let changes = 0
    for (let i = 0; i < name.length; i++) {
      if (name[i] === observed[i]) continue
      const a = hangulParts(name[i])
      const b = hangulParts(observed[i])
      changes += a && b ? a.filter((v, k) => v !== b[k]).length : 2
    }
    if (changes === 1) close.push(name)
  }
  return close.length === 1 ? close[0] : null
}

/** 경기 시작 전·오래된·중복 알림을 거르고 (슬롯, D/F/R, 몇 초 전)을 돌려준다. */
class NotificationGate {
  started: number | null = null
  lastTime = 0
  roster = ''
  seen = new Set<string>()

  beginFrame(gameTime: number, enemies: Enemy[]): void {
    const roster = enemies.map((e) => e.slot + e.championId).sort().join('|')
    if (this.started === null || roster !== this.roster || gameTime < this.lastTime - 5) {
      this.started = gameTime
      this.seen.clear()
      this.roster = roster
    }
    this.lastTime = gameTime
  }

  accept(text: string, red: Set<string>, gameTime: number, enemies: Enemy[]): [string, Kind, number] | null {
    const stamp = /^\s*\[?\s*(\d{1,3})\s*:\s*([0-5]\d)\s*\]?/.exec(text)
    if (!stamp || this.started === null) return null
    const used = Number(stamp[1]) * 60 + Number(stamp[2])
    if (used <= this.started || gameTime - used < 0 || gameTime - used > 6) return null
    const body = compact(text.slice(stamp[0].length))
    for (const enemy of enemies) {
      const name = compact(enemy.name)
      if (!name || !red.has(name)) continue
      const tail = notificationTail(body, name)
      if (tail === null) continue
      let label: string
      if (/^[Rr]/.test(tail)) {
        // 준비됨·쿨타임 안내는 사용 알림이 아니다
        if (
          ['준비', '대기중', '재사용대기', '쿨타임', '미습득', 'ready', '冷却', '准备', '就绪', '未学习'].some((w) =>
            tail.toLowerCase().includes(w)
          ) ||
          /\d+(?:\.\d+)?(?:초|秒|s|%)/i.test(tail) ||
          /^[Rr][-–—:：]?\d/.test(tail)
        )
          continue
        label = 'R'
      } else if (tail.endsWith('사용') || tail.endsWith('使用')) label = tail.slice(0, -2)
      else continue
      let which: Kind | null = null
      let spell = SPELLS[label]
      if (spell) {
        which = canonicalSpellId(enemy.spellD) === spell ? 'D' : canonicalSpellId(enemy.spellF) === spell ? 'F' : null
      } else {
        if (/^[Rr]/.test(label) && label.length > 1) label = label.slice(1).replace(/^[-–—:：]+/, '')
        const ult = compact(ULT_NAMES[enemy.championId] || '')
        if (!['궁', '궁극기', 'R', 'r', '终极技能', '終極技能', '大招'].includes(label) && label !== ult) continue
        if (!rAvailable(enemy.championId, enemy.level)) return null
        spell = 'R'
        which = 'R'
      }
      const key = `${used}|${enemy.slot}|${spell}`
      if (which === null || this.seen.has(key)) return null
      this.seen.add(key)
      return [enemy.slot, which, gameTime - used]
    }
    return null
  }
}
void EXCLUDED_ULTIMATES

// ---------------- 이미지 처리 ----------------

function rgb(img: Img, x: number, y: number): [number, number, number] {
  const i = (y * img.width + x) * 4
  return [img.data[i + 2], img.data[i + 1], img.data[i]]
}

function upscale(img: Img, k: number): Img {
  const w = img.width * k
  const h = img.height * k
  const out = Buffer.alloc(w * h * 4)
  for (let y = 0; y < h; y++) {
    const sy = Math.floor(y / k)
    for (let x = 0; x < w; x++) img.data.copy(out, (y * w + x) * 4, (sy * img.width + Math.floor(x / k)) * 4, (sy * img.width + Math.floor(x / k)) * 4 + 4)
  }
  return { width: w, height: h, data: out }
}

/** 채팅 글자색(빨강·청록·금색·회색)만 흰색으로 남긴다. */
function textForeground(img: Img): Img {
  const out = Buffer.alloc(img.data.length)
  for (let i = 0; i < img.data.length; i += 4) {
    const b = img.data[i]
    const g = img.data[i + 1]
    const r = img.data[i + 2]
    const hi = Math.max(r, g, b)
    const lo = Math.min(r, g, b)
    const red = r >= 170 && r - Math.max(g, b) >= 80 && Math.abs(g - b) < 36
    const cyan = b >= 130 && g >= 100 && r < 140 && g - r >= 35
    const gold = r >= 170 && g >= 100 && b < 90
    const gray = lo >= 110 && hi - lo < 35
    const v = red || cyan || gold || gray ? 255 : 0
    out[i] = out[i + 1] = out[i + 2] = v
    out[i + 3] = 255
  }
  return { width: img.width, height: img.height, data: out }
}

/** 적 이름 글자는 빨강(#ff3333). 투명한 채팅 뒤 파란 배경은 아군 증거가 아니다. */
function redWord(img: Img, x: number, y: number, w: number, h: number): boolean {
  const x0 = Math.max(0, Math.floor(x))
  const y0 = Math.max(0, Math.floor(y))
  const x1 = Math.min(img.width, Math.floor(x + w))
  const y1 = Math.min(img.height, Math.floor(y + h))
  let red = 0
  for (let yy = y0; yy < y1; yy++)
    for (let xx = x0; xx < x1; xx++) {
      const [r, g, b] = rgb(img, xx, yy)
      if (r >= 180 && r - Math.max(g, b) >= 90 && Math.abs(g - b) <= 28) red++
    }
  return red >= Math.max(5, (x1 - x0) * (y1 - y0) * 0.015)
}

/** 시각 칸만 잘라 회색 글자만 흰색으로, 3배로 키운다. */
function clockImage(img: Img, left: number, top: number, w: number, h: number): Img | null {
  const x0 = Math.max(0, Math.round(left))
  const y0 = Math.max(0, Math.round(top))
  const x1 = Math.min(img.width, Math.round(left + w))
  const y1 = Math.min(img.height, Math.round(top + h))
  if (x1 - x0 < 4 || y1 - y0 < 4) return null
  const cw = x1 - x0
  const ch = y1 - y0
  const out = Buffer.alloc(cw * ch * 4)
  for (let y = 0; y < ch; y++)
    for (let x = 0; x < cw; x++) {
      const [r, g, b] = rgb(img, x0 + x, y0 + y)
      const v = Math.min(r, g, b) > 110 && Math.max(r, g, b) - Math.min(r, g, b) < 35 ? 255 : 0
      const i = (y * cw + x) * 4
      out[i] = out[i + 1] = out[i + 2] = v
      out[i + 3] = 255
    }
  return upscale({ width: cw, height: ch, data: out }, 3)
}

/** 같은 줄에 나뉘어 읽힌 조각을 다시 잇는다. */
function mergedLines(lines: { words: Word[] }[]): { text: string; words: Word[] }[] {
  const groups: { top: number; bottom: number; left: number; right: number; words: Word[] }[] = []
  const rows = lines
    .filter((l) => l.words.length)
    .map((l) => ({
      top: Math.min(...l.words.map((w) => w.y)),
      bottom: Math.max(...l.words.map((w) => w.y + w.h)),
      left: Math.min(...l.words.map((w) => w.x)),
      right: Math.max(...l.words.map((w) => w.x + w.w)),
      words: [...l.words]
    }))
    .sort((a, b) => a.top - b.top || a.left - b.left)
  for (const row of rows) {
    const match = groups.find((g) => {
      const overlap = Math.min(row.bottom, g.bottom) - Math.max(row.top, g.top)
      const height = Math.min(row.bottom - row.top, g.bottom - g.top)
      const separate = row.right <= g.left || row.left >= g.right
      return separate && height > 0 && overlap >= height * 0.6
    })
    if (!match) groups.push(row)
    else {
      match.top = Math.min(match.top, row.top)
      match.bottom = Math.max(match.bottom, row.bottom)
      match.left = Math.min(match.left, row.left)
      match.right = Math.max(match.right, row.right)
      match.words.push(...row.words)
    }
  }
  return groups
    .sort((a, b) => a.top - b.top || a.left - b.left)
    .map((g) => {
      const words = g.words.sort((a, b) => a.x - b.x)
      return { text: words.map((w) => w.text).join(' '), words }
    })
}

/** '님이' 앞의 빨간 적 이름을 찾는다(보낸 사람 이름과 붙어 읽혀도). */
function koreanTarget(words: Word[], enemies: Enemy[], img: Img): [string, Set<string>] {
  const text = words.map((w) => compact(w.text)).join('')
  for (const marker of text.matchAll(/님이|님티/g)) {
    const at = marker.index!
    const matches = new Set<string>()
    for (const enemy of enemies) {
      const expected = compact(enemy.name)
      if (!expected) continue
      for (let extra = 0; extra < 3; extra++) {
        const start = at - expected.length - extra
        if (start < 0) continue
        if (resolveEnemyName(text.slice(start, at), enemies) !== expected) continue
        let offset = 0
        for (const word of words) {
          const length = compact(word.text).length
          const begin = Math.max(start, offset)
          const finish = Math.min(at, offset + length)
          if (begin < finish && length) {
            const x = word.x + (word.w * (begin - offset)) / length
            if (redWord(img, x, word.y, (word.w * (finish - begin)) / length, word.h)) {
              matches.add(expected)
              break
            }
          }
          offset += length
        }
      }
    }
    if (matches.size === 1) {
      const name = [...matches][0]
      return [name + text.slice(at), matches]
    }
  }
  return ['', new Set()]
}

// ---------------- 채팅창 영역 ----------------

interface Region {
  x: number // 게임 화면 안의 비율
  y: number
  w: number
  h: number
}
// Python 판 기본값: 왼쪽 아래 (4K 기준 1170x370, 위에서 1320)
const DEFAULT_REGION: Region = { x: 0, y: 1320 / 2160, w: 1170 / 3840, h: 370 / 2160 }

interface Learned {
  region: Region
  learnedAt: number
  manual: boolean // 학습 버튼으로 정했는지
}

function regionFile(): string {
  return join(process.env['LOCALAPPDATA'] || homedir(), 'pinglee', 'chat_region.json')
}

let learnedByScreen: Record<string, Learned> = {}
try {
  learnedByScreen = JSON.parse(readFileSync(regionFile(), 'utf-8'))
} catch {
  learnedByScreen = {}
}

function saveLearned(): void {
  try {
    mkdirSync(join(regionFile(), '..'), { recursive: true })
    writeFileSync(regionFile() + '.tmp', JSON.stringify(learnedByScreen), 'utf-8')
    renameSync(regionFile() + '.tmp', regionFile())
  } catch {
    /* 무시 */
  }
}

const screenKey = (w: number, h: number): string => `${w}x${h}`

function currentRegion(w: number, h: number): Region {
  return learnedByScreen[screenKey(w, h)]?.region ?? DEFAULT_REGION
}

/**
 * 넓은 범위(화면 왼쪽 55%, 위 30%~아래 96%)를 읽어 시각 표시로 시작하는 채팅 줄을 찾고,
 * 그 줄들을 감싸는 영역(채팅창은 아래부터 쌓이므로 아래쪽 기준으로 8줄 높이)을 돌려준다.
 */
async function scanChat(rect: win32.GameRect): Promise<{ region: Region; lines: number } | null> {
  const api = native()
  if (!api) return null
  const sx = 0
  const sy = Math.round(rect.height * 0.3)
  const sw = Math.round(rect.width * 0.55)
  const sh = Math.round(rect.height * 0.66)
  const shot = await api.captureAsync(rect.x + sx, rect.y + sy, sw, sh, 1)
  if (!shot) return null
  const results = await api.ocrImage(shot.data, shot.width, shot.height, langs())
  const stamped: Word[][] = []
  for (const r of results)
    for (const line of mergedLines(r.lines)) if (clockFromLine(line.text)) stamped.push(line.words)
  if (!stamped.length) return null
  const left = Math.min(...stamped.map((ws) => ws[0].x))
  const right = Math.max(...stamped.flatMap((ws) => ws.map((w) => w.x + w.w)))
  const top = Math.min(...stamped.flatMap((ws) => ws.map((w) => w.y)))
  const bottom = Math.max(...stamped.flatMap((ws) => ws.map((w) => w.y + w.h)))
  const heights = stamped.flatMap((ws) => ws.map((w) => w.h)).sort((a, b) => a - b)
  const lineH = heights[Math.floor(heights.length / 2)] || 20
  const gap = lineH * 1.6
  const regionBottom = bottom + gap * 0.6
  const regionTop = Math.min(top - gap * 0.4, regionBottom - gap * 8)
  const regionLeft = Math.max(0, left - lineH * 0.6)
  // 긴 메시지가 오른쪽으로 길어질 수 있어 본 줄보다 넓게 잡는다(기본 폭보다 좁지 않게)
  const regionRight = Math.max(right + lineH * 2, regionLeft + DEFAULT_REGION.w * rect.width * 0.8)
  const clamp = (v: number): number => Math.max(0, Math.min(1, v))
  const x = clamp((sx + regionLeft) / rect.width)
  const y = clamp((sy + Math.max(0, regionTop)) / rect.height)
  return {
    region: {
      x,
      y,
      w: Math.min(1 - x, (regionRight - regionLeft) / rect.width),
      h: Math.min(1 - y, (Math.min(sh, regionBottom) - Math.max(0, regionTop)) / rect.height)
    },
    lines: stamped.length
  }
}

/** 두 영역을 함께 감싸는 영역 */
function union(a: Region, b: Region): Region {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
}

// ---------------- 학습 (설정 화면 버튼) ----------------

export type LearnState =
  | { state: 'idle'; learned: boolean; manual: boolean }
  | { state: 'learning'; secondsLeft: number; lines: number }
  | { state: 'done'; lines: number }
  | { state: 'failed'; reason: 'no-game' | 'no-chat' | 'no-ocr' }

let learning: { until: number; best: { region: Region; lines: number } | null; key: string } | null = null
let learnTimer: NodeJS.Timeout | null = null

function broadcast(state: LearnState): void {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('chat-ocr:learn', state)
}

function idleState(): LearnState {
  const rect = win32.gameRect()
  const key = rect ? screenKey(rect.width, rect.height) : Object.keys(learnedByScreen)[0]
  const learned = key ? learnedByScreen[key] : undefined
  return { state: 'idle', learned: Boolean(learned), manual: Boolean(learned?.manual) }
}

async function learnStep(): Promise<void> {
  if (!learning) return
  const left = Math.ceil((learning.until - Date.now()) / 1000)
  const rect = win32.gameRect()
  const api = native()
  if (!api) return finishLearning({ state: 'failed', reason: 'no-ocr' })
  if (rect && api.isGameForeground()) {
    try {
      const found = await scanChat(rect)
      if (found && learning && (!learning.best || found.lines >= learning.best.lines)) {
        learning.best = found
        learning.key = screenKey(rect.width, rect.height)
      }
    } catch {
      return finishLearning({ state: 'failed', reason: 'no-ocr' })
    }
  }
  if (!learning) return
  // 채팅 줄을 4줄 넘게 찾았거나 시간이 다 되면 끝낸다
  if ((learning.best && learning.best.lines >= 4) || left <= 0) {
    if (!learning.best) return finishLearning({ state: 'failed', reason: win32.gameRect() ? 'no-chat' : 'no-game' })
    learnedByScreen[learning.key] = { region: learning.best.region, learnedAt: Date.now(), manual: true }
    saveLearned()
    return finishLearning({ state: 'done', lines: learning.best.lines })
  }
  broadcast({ state: 'learning', secondsLeft: left, lines: learning.best?.lines ?? 0 })
  learnTimer = setTimeout(() => void learnStep(), 1000)
}

function finishLearning(state: LearnState): void {
  learning = null
  if (learnTimer) clearTimeout(learnTimer)
  learnTimer = null
  broadcast(state)
}

// ---------------- 알림 읽기 ----------------

const gate = new NotificationGate()
let busy = false
let lastScan = 0
let retryAt = 0

function langs(): string[] {
  return ['ko', 'zh-Hans-CN']
}

async function readOnce(): Promise<void> {
  const api = native()
  const context = chatContext()
  if (!api || !context || learning) return
  gate.beginFrame(context.gameTime, context.enemies)
  const rect = win32.gameRect()
  if (!rect || !api.isGameForeground()) return
  const now = context.gameTime
  const key = screenKey(rect.width, rect.height)

  // 학습하지 않은 화면: 15초마다 채팅 줄을 찾아 영역을 넓혀 맞춘다(학습 버튼으로 정한 영역은 그대로 둔다)
  if (!learnedByScreen[key]?.manual && Date.now() - lastScan > 15000) {
    lastScan = Date.now()
    const found = await scanChat(rect).catch(() => null)
    if (found) {
      const previous = learnedByScreen[key]?.region
      learnedByScreen[key] = { region: previous ? union(previous, found.region) : found.region, learnedAt: Date.now(), manual: false }
      saveLearned()
    }
  }

  const r = currentRegion(rect.width, rect.height)
  const x = rect.x + Math.round(r.x * rect.width)
  const y = rect.y + Math.round(r.y * rect.height)
  const w = Math.round(r.w * rect.width)
  const h = Math.round(r.h * rect.height)
  const captured = Date.now() / 1000
  // 화면 찍기는 작업 스레드에서 한다(메인 스레드가 멈추면 오버레이 마우스 훅 때문에 마우스가 끊긴다)
  const big = await api.captureAsync(x, y, w, h, 2)
  if (!big) return
  // 두 가지로 읽는다: 원래 색(작으면 3배로 키워서), 글자색만 남긴 것(2배)
  const color = w < 900 ? await api.captureAsync(x, y, w, h, 3) : big
  const variants: { reading: Img; source: Img }[] = []
  if (color) variants.push({ reading: color, source: color })
  variants.push({ reading: textForeground(big), source: big })

  for (const { reading, source } of variants) {
    const results = await api.ocrImage(reading.data, reading.width, reading.height, ['ko'])
    for (const result of results) {
      for (const line of mergedLines(result.lines)) {
        const [corrected, red] = koreanTarget(line.words, context.enemies, source)
        if (!red.size) continue
        // 보낸 사람 색 때문에 시각을 잘못 읽을 수 있어 회색 시각 칸만 따로 읽는다
        const height = Math.max(...line.words.map((wd) => wd.h))
        const top = Math.min(...line.words.map((wd) => wd.y))
        const left = Math.max(0, Math.round(Math.min(...line.words.map((wd) => wd.x))) - 2)
        const clock = clockImage(source, left, top - 3, height * 6, height + 6)
        let isolated = ''
        if (clock) {
          const read = await api.ocrImage(clock.data, clock.width, clock.height, ['ko']).catch(() => [])
          isolated = read.map((rr) => rr.lines.map((l) => l.text).join(' ')).join(' ')
        }
        const stamp = selectClock(line.text, isolated, now)
        if (!stamp) continue
        const command = gate.accept(stamp + ' ' + corrected, red, now, context.enemies)
        if (command) markFromChat(command[0], command[1], command[2] + (Date.now() / 1000 - captured))
      }
    }
  }
}

async function loop(): Promise<void> {
  if (busy || Date.now() < retryAt) return
  busy = true
  try {
    await readOnce()
  } catch (error) {
    console.warn('[chat-ocr] 읽기 실패', error)
    retryAt = Date.now() + 2000
  } finally {
    busy = false
  }
}

export function registerChatOcr(): void {
  if (process.platform !== 'win32') return
  // 알림은 6초 안의 것만 받으므로 1초마다 읽어도 충분하다
  setInterval(() => void loop(), 1000)
  ipcMain.handle('chat-ocr:state', () => (learning ? { state: 'learning', secondsLeft: 0, lines: 0 } : idleState()))
  ipcMain.handle('chat-ocr:learn', () => {
    if (learning) return
    learning = { until: Date.now() + 60_000, best: null, key: '' }
    broadcast({ state: 'learning', secondsLeft: 60, lines: 0 })
    learnTimer = setTimeout(() => void learnStep(), 500)
  })
  ipcMain.handle('chat-ocr:cancel', () => finishLearning(idleState()))
  ipcMain.handle('chat-ocr:reset', () => {
    learnedByScreen = {}
    saveLearned()
    return idleState()
  })
}
