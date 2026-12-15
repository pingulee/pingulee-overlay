/**
 * 채팅 알림 읽기: 아군이 채팅에 남긴 적 스펠·궁 알림("[05:12] 아리님이 점멸 사용")을 화면 글자 인식으로 읽어
 * 적 스펠·궁 체크기의 타이머를 자동으로 돌린다.
 * 한국어 클라이언트("아리님이 점멸 사용")와 중국어 클라이언트("无极剑圣使用了闪现")를 읽는다. 어느 쪽인지는 게임이 주는 적 이름으로 안다.
 *
 * 채팅창 영역: 사람마다 위치·크기가 다르므로 롤 설정 파일(game.cfg)의 값으로 정한다(chatLayout.ts).
 *   - 채팅 줄 앞의 시각 표시([mm:ss])를 화면 전체에서 찾아, 정한 자리가 맞는지 확인하고 다르면 찾은 자리로 바꾼다.
 *   - 맞춘 영역은 화면 크기와 채팅창 설정마다 따로 저장한다. 채팅창을 옮기면 설정이 달라져 새로 맞춘다.
 *   - 설정 > 오버레이의 '채팅창 학습' 버튼: 게임에서 Enter 로 채팅창을 열면 줄들을 찾아 바로 정한다.
 * 찍은 화면은 메모리에서만 쓰고 저장하거나 보내지 않는다.
 */
import { BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { homedir } from 'os'
import * as win32 from './win32'
import { chatContext, markFromChat } from './index'
import { canonicalSpellId } from './livedata'
import { rAvailable } from './timer'
import { ULT_NAMES } from './ultNames'
import { ULT_NAMES_ZH } from './ultNamesZh'
import { simplified } from './hanzi'
import { native } from '../native'
import { chatLayout, forgetLayout, type ChatLayout } from './chatLayout'

type Img = { width: number; height: number; data: Buffer }
type Word = { text: string; x: number; y: number; w: number; h: number }
type Enemy = NonNullable<ReturnType<typeof chatContext>>['enemies'][number]
type Kind = 'D' | 'F' | 'R'

// ---------------- 글자 다듬기 (chat_notifications.py) ----------------

// 적이 든 스펠을 '님이' 뒤 앞글자만으로 판정한다(OCR 정확도를 위해 전체를 읽지 않는다).
// 점멸·점화는 둘 다 '점'으로 시작하니 두 글자를 봐야 하고, 나머지는 한 글자면 충분하다.
// 강타는 정글 강타 승급 이름(원시의 강타 등)도 포함한다. 중국어 클라이언트는 공식 이름 전체를 앞글자로 둔다.
const SPELL_PREFIX: Record<string, string[]> = {
  SummonerFlash: ['점멸', '闪现', '閃現'],
  SummonerDot: ['점화', '点燃', '點燃', '引燃'],
  SummonerExhaust: ['탈', '虚弱', '虛弱'],
  SummonerTeleport: ['순', '텔', '传送', '傳送'],
  SummonerHeal: ['회', '힐', '治疗', '治療', '治愈', '治癒'],
  SummonerHaste: ['유', '고스트', '疾跑', '幽灵', '幽靈', '鬼步'],
  SummonerBoost: ['정', '净化', '淨化'],
  SummonerBarrier: ['방', '베리어', '배리어', '屏障', '光盾'],
  SummonerSmite: ['강', '원시', '풀려', '쇄도', '惩戒', '懲戒', '重击', '重擊']
}

/** 빈칸을 없애고 한자는 간체로 맞춘다(번체·간체가 섞여 읽혀도 같은 이름으로 보려고) */
const compact = (text: string): string => simplified(text.normalize('NFKC').replace(/\s+/g, ''))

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
      const marker = ZH_USED.exec(tail)
      if (marker?.index === 0) return tail.slice(marker[0].length)
    }
  }
  return null
}

// ---------------- 중국어 알림 ----------------

/** "<이름>使用了闪现" 의 '使用了'. 앞에 已·已经 이 붙기도 하고, 흐리면 使 가 빠지거나 用 만 남기도 한다. */
const ZH_USED = /(?:已经|已)?(?:(?:使|陋|吏)用了?|施放了|用了|使(?=[Rr]))/

const isChinese = (name: string): boolean => /[㐀-鿿]/.test(name)

// 중국어 글자 인식이 한 글자를 둘로 쪼개거나 닮은 글자로 읽는 것(번체 화면에서 흔하다). 간체로 맞춘 뒤의 모양이다.
const ZH_FIX: [RegExp, string][] = [
  [/岂几/g, '凯'],
  [/自月|蛆/g, '朗'],
  [/[釒钅金][兒儿兑]|鋭/g, '锐'],
  [/扌立/g, '拉'],
  [/扌[乇七]/g, '托'],
  [/亻尹/g, '伊'],
  [/阝可/g, '阿'],
  [/耳阝/g, '耶'],
  [/犭牙/g, '犽'],
  [/氵[兒儿]/g, '淣'],
  [/[沉汎泛]/g, '泛']
]
/** 이름을 견줄 때만 쓰는 모양. 점·따옴표 같은 부스러기도 뗀다 */
const zhKey = (text: string): string =>
  ZH_FIX.reduce((t, [from, to]) => t.replace(from, to), text).replace(/[^0-9A-Za-z㐀-鿿]/g, '')

/** 글자 단위 편집 거리(한자는 자모로 풀 수 없다) */
function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)))
    row = next
  }
  return row[b.length]
}

/**
 * 중국어 알림의 '使用了' 뒤에서 무엇을 썼는지 고른다. 후보는 그 적이 실제로 든 두 스펠과 궁뿐이다.
 * 스펠 이름은 두 글자라 흐리면 한 글자가 틀리게 읽힌다('丙现'). 한 글자까지 틀린 것은 후보가 하나일 때만 받는다.
 */
function chineseKinds(tail: string, dId: string | null, fId: string | null, championId: string): Set<Kind> {
  const tip = tail.replace(/^[^0-9A-Za-z㐀-鿿]+/, '').replace(/[氵冫]台/g, '治')
  if (/^[Rr]/.test(tip)) return new Set(['R'])
  const labels: [Kind, string[]][] = [
    ['D', SPELL_PREFIX[dId ?? ''] || []],
    ['F', SPELL_PREFIX[fId ?? ''] || []],
    ['R', [...(ULT_NAMES_ZH[championId] || []).map(compact), '大招', '终极技能']]
  ]
  const exact = new Set<Kind>()
  const near = new Set<Kind>()
  for (const [kind, words] of labels)
    for (const word of words) {
      if (word.length < 2 || !isChinese(word)) continue
      if (tip.startsWith(word)) exact.add(kind)
      else if (tip.length >= 2 && (tip[0] === word[0] || tip[1] === word[1])) near.add(kind)
    }
  return exact.size ? exact : near
}

/**
 * '使用了' 앞의 빨간 적 이름을 찾는다. 배경이 비쳐 '无极剑圣'이 '无剑圣'·'无极0」圣'처럼 읽히므로
 * 지금 적 다섯 명 가운데 가장 가까운 이름을 받되, 절반 넘게 다르거나 두 이름이 똑같이 가까우면 넘긴다.
 * 이름 앞에 빨간 글자가 더 남아 있으면 이름의 뒷부분만 맞은 것이므로 받지 않는다('特朗德'의 끝 글자만 보고 다른 적으로 보는 실수).
 */
function chineseTarget(words: Word[], enemies: Enemy[], img: Img): [string, Set<string>] {
  const text = words.map((w) => compact(w.text)).join('')
  const names = [...new Set(enemies.map((e) => compact(e.name)).filter(Boolean))]
  for (const marker of text.matchAll(new RegExp(ZH_USED, 'g'))) {
    const at = marker.index!
    // 보낸 사람('이름(챔피언):') 뒤부터가 적 이름이다
    const before = text.slice(0, at)
    const sender = Math.max(before.lastIndexOf(')'), before.search(/:(?!.*:)(?!\d)/)) // 시각(03:22)의 쌍점은 빼고 본다
    const from = Math.max(sender, before.lastIndexOf(']')) + 1
    // 쌍점이 읽혔으면 거기부터 '使用了'까지가 통째로 이름이다. 안 읽혔을 때만 앞쪽을 훑는다.
    const whole = sender >= 0 && from === sender + 1 && at - from <= 12
    const found: { name: string; distance: number; start: number }[] = []
    for (const name of names) {
      let best: { distance: number; start: number } | null = null
      for (let start = whole ? from : Math.max(from, at - name.length - 2); start < at; start++) {
        const distance = editDistance(zhKey(text.slice(start, at)), zhKey(name))
        if (!best || distance < best.distance) best = { distance, start }
        if (whole) break
      }
      if (best && best.distance <= Math.floor(zhKey(name).length / 2)) found.push({ name, ...best })
    }
    found.sort((a, b) => a.distance - b.distance)
    const first = found[0]
    if (!first || found[1]?.distance === first.distance) continue
    if (!redSpan(words, first.start, at, img)) continue
    if (!whole && first.start > 0 && redSpan(words, first.start - 1, first.start, img)) continue
    return [first.name + text.slice(at), new Set([first.name])]
  }
  return ['', new Set()]
}

// 글자가 작으면(FHD) 시각의 닫는 괄호가 숫자 1로 읽힌다: '[03:22]' → '03:221', '03221'. 분은 늘 두 자리이므로 끝의 1은 괄호로 본다.
function normalizeClock(text: string): string | null {
  let t = compact(text).replace(/^[^0-9]+|[^0-9]+$/g, '')
  if ((t.match(/:/g) || []).length === 1) t = t.replace(/[.·•]/g, '')
  const m = /^(\d{1,3})[:.·•]([0-5]\d)1?$/.exec(t)
  if (m) return m[1] + ':' + m[2]
  const loose = /^(\d{2})([0-5]\d)1?$/.exec(t)
  return loose ? loose[1] + ':' + loose[2] : null
}

function clockFromLine(text: string): string | null {
  // 맨 앞 숫자 자리에 부스러기가 읽히기도 한다(':〕6:44'). 틀린 시각은 뒤에서 6초 조건에 걸러진다.
  const m = /^\D{0,3}?(\d{1,3})[:.·•]([0-5]\d)1?(?=\D|$)/.exec(compact(text))
  return m ? m[1] + ':' + m[2] : null
}

/** 줄이 시각으로 시작하는지. 쌍점이 빠져 '0234 ...'처럼 읽힌 것도 센다(영역 학습에서 맨 아랫줄을 놓치지 않게). */
function startsWithClock(text: string): boolean {
  return Boolean(clockFromLine(text) || looseClockFromLine(text))
}

/** 쌍점이 빠져 '0644 ...'처럼 읽힌 줄 머리의 시각. 덜 확실하므로 다른 후보 뒤에 둔다. */
function looseClockFromLine(text: string): string | null {
  const m = /^\[?(\d{2})[•·.]?([0-5]\d)1?(?=\D)/.exec(compact(text))
  return m ? m[1] + ':' + m[2] : null
}

function selectClock(lineText: string, isolated: string, gameTime: number): string | null {
  const candidates = [clockFromLine(lineText), normalizeClock(isolated), looseClockFromLine(lineText)]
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

/** 글자를 자모로 푼다(초·중·종성 자리를 구분). 한글이 아닌 글자는 그대로 한 칸. */
function jamo(text: string): string[] {
  const out: string[] = []
  for (const ch of text) {
    const p = hangulParts(ch)
    if (!p) out.push(ch)
    else {
      out.push('c' + p[0], 'v' + p[1])
      if (p[2]) out.push('t' + p[2])
    }
  }
  return out
}

/** 자모 단위 편집 거리. 흐리게 찍혀 '판테온'이 '판E회온'처럼 글자 수까지 달라져도 가까운 이름을 찾는다. */
function jamoDistance(a: string, b: string): number {
  const x = jamo(a)
  const y = jamo(b)
  let row = y.map((_, j) => j + 1)
  for (let i = 0; i < x.length; i++) {
    let diagonal = i
    let left = i + 1
    row = row.map((up, j) => {
      const value = Math.min(up + 1, left + 1, diagonal + (x[i] === y[j] ? 0 : 1))
      diagonal = up
      left = value
      return value
    })
  }
  return y.length ? row[y.length - 1] : x.length
}

// 스펠 이름 앞 두 글자. 앞글자가 정확히 안 맞을 때 적이 든 두 스펠 중 어느 쪽에 가까운지 자모로 가린다.
const SPELL_HEAD: Record<string, string> = {
  SummonerFlash: '점멸',
  SummonerDot: '점화',
  SummonerExhaust: '탈진',
  SummonerTeleport: '순간',
  SummonerHeal: '회복',
  SummonerHaste: '유체',
  SummonerBoost: '정화',
  SummonerBarrier: '방어',
  SummonerSmite: '강타'
}

/**
 * '점'으로 시작하는 스펠(점멸·점화)을 가린다. 글자가 작으면 '점멸'이 '점엳'·'점믇'·'점띋'처럼 읽혀 자모 거리로는 못 가리지만,
 * '멸'은 받침이 남고 '화'는 받침 없이 ㅗ 계열 모음이 남는다. 이 적이 둘 중 하나만 들었으면 '점' 한 글자로 충분하다.
 */
function dotOrFlash(tip: string, dId: string | null, fId: string | null): Kind | null {
  if (tip[0] !== '점') return null
  const flash: Kind | null = dId === 'SummonerFlash' ? 'D' : fId === 'SummonerFlash' ? 'F' : null
  const ignite: Kind | null = dId === 'SummonerDot' ? 'D' : fId === 'SummonerDot' ? 'F' : null
  if (!flash || !ignite) return flash ?? ignite
  const second = tip[1] ? hangulParts(tip[1]) : null
  if (!second) return null
  const round = second[1] >= 8 && second[1] <= 11 // ㅗㅘㅙㅚ
  const closed = [4, 7, 8, 9, 10, 11, 12, 13, 14, 15, 25].includes(second[2]) // ㄴ·ㄷ·ㄹ·ㅌ 받침
  if (closed && !round) return flash
  return !second[2] && round ? ignite : null
}

/** 알림 꼬리의 앞 두 글자가 스펠 이름과 자모 몇 개나 다른지(글자가 없거나 한글이 아니면 3). */
function headDistance(tip: string, spellId: string | null): number {
  const head = spellId ? SPELL_HEAD[spellId] : undefined
  if (!head) return Infinity
  let changes = 0
  for (let i = 0; i < head.length; i++) {
    const a = hangulParts(head[i])
    const b = tip[i] ? hangulParts(tip[i]) : null
    changes += a && b ? a.filter((v, k) => v !== b[k]).length : 3
  }
  return changes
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

/**
 * 한국어 알림의 '님이' 뒤에서 무엇을 썼는지 고른다. 앞글자만 보고, 정해진 앞글자로 시작하면 인정한다.
 * 예: 초가스가 점멸을 들었고 "초가스님이점멸..." 이면 점멸. "점"만 읽히면 점멸·점화를 못 가르니 넘긴다.
 */
function koreanKinds(tail: string, dId: string | null, fId: string | null, championId: string): Set<Kind> {
  // 이름과 붙어 읽힌 따옴표·쉼표 같은 부스러기는 떼고 본다
  const tip = tail.replace(/^[^0-9A-Za-z가-힣ㄱ-ㆎᄀ-ᇿ一-鿿]+/, '')
  const hits = new Set<Kind>()
  if (dId && (SPELL_PREFIX[dId] || []).some((p: string) => tip.startsWith(p))) hits.add('D')
  if (fId && (SPELL_PREFIX[fId] || []).some((p: string) => tip.startsWith(p))) hits.add('F')
  const ultName = compact(ULT_NAMES[championId] || '')
  const pfx = (a: string, b: string): boolean => a.length > 0 && b.length > 0 && (a.startsWith(b) || b.startsWith(a))
  if (/^[Rr]/.test(tip) || (ultName && pfx(tip, ultName)) || ['궁', '궁극기'].some((w) => pfx(tip, w))) hits.add('R')
  // 궁 알림은 "<이름> 님이 R 사용" 이고 '님이 R' 까지만 맞으면 된다. 그런데 한글 인식기는 혼자 있는 영문 R 을
  // 다른 글자(P·B·日·尺 등)로 읽기도 한다. 스펠 이름은 늘 한글 두 글자 이상이므로, '님이' 바로 뒤가
  // 한글이 아닌 글자 한두 개뿐이고 곧바로 '사(용)'이 오거나 거기서 끝나면 R 로 본다.
  // (낱자모는 compact 의 NFKC 정규화로 U+1100 대가 되므로 그 범위도 넣는다.)
  else if (/^[0-9A-Za-zㄱ-ㆎᄀ-ᇿ一-鿿]{1,2}(?:사|$)/.test(tip)) hits.add('R')
  const dot = hits.size ? null : dotOrFlash(tip, dId, fId)
  if (dot) hits.add(dot)
  // 앞글자가 정확히 안 맞으면(흐려서 '점멸'이 '점열'로 읽히는 등) 이 적이 든 두 스펠 중 뚜렷이 가까운 쪽으로 본다.
  if (!hits.size && dId !== fId) {
    const d = headDistance(tip, dId)
    const f = headDistance(tip, fId)
    if (Math.min(d, f) <= 2 && Math.abs(d - f) >= 2) hits.add(d < f ? 'D' : 'F')
  }
  return hits
}

/** 경기 시작 전·오래된·중복 알림을 거르고 (슬롯, D/F/R, 몇 초 전)을 돌려준다. */
export class NotificationGate {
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
      // 준비됨·쿨타임 안내는 사용 알림이 아니다(숫자가 섞인 줄 포함)
      if (
        ['준비', '대기중', '재사용대기', '쿨타임', '미습득', 'ready', '冷却', '冷卻', '准备', '準備', '就绪', '就緒', '未学习', '未學習'].some((w) =>
          tail.toLowerCase().includes(w)
        ) ||
        /\d+(?:\.\d+)?(?:초|秒|s|%)/i.test(tail) ||
        /^[Rr][-–—:：]?\d/.test(tail)
      )
        continue
      // 적이 실제로 든 두 스펠과 궁만 후보로 둔다
      const dId = canonicalSpellId(enemy.spellD)
      const fId = canonicalSpellId(enemy.spellF)
      const hits = (isChinese(name) ? chineseKinds : koreanKinds)(tail, dId, fId, enemy.championId)
      if (hits.size !== 1) continue // 못 맞추거나 두 스펠이 앞글자가 같으면(점멸·점화) 넘긴다
      const which: Kind = [...hits][0]
      if (which === 'R' && !rAvailable(enemy.championId, enemy.level)) return null
      const spell = which === 'R' ? 'R' : which === 'D' ? dId : fId
      const key = `${used}|${enemy.slot}|${spell}`
      if (which === null || this.seen.has(key)) return null
      this.seen.add(key)
      return [enemy.slot, which, gameTime - used]
    }
    return null
  }
}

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
    const red = r >= 150 && r - Math.max(g, b) >= 75 && Math.abs(g - b) < 36
    const cyan = b >= 130 && g >= 100 && r < 140 && g - r >= 35
    const gold = r >= 170 && g >= 100 && b < 90
    const gray = lo >= 110 && hi - lo < 35
    const v = red || cyan || gold || gray ? 255 : 0
    out[i] = out[i + 1] = out[i + 2] = v
    out[i + 3] = 255
  }
  return { width: img.width, height: img.height, data: out }
}

/**
 * 색을 버리고 밝기(세 색 중 가장 큰 값)만 남긴다. 빨간 적 이름·파란 아군 이름은 어두운 배경과 밝기 차이가 작아
 * 컬러 그대로 읽으면 자주 틀리거나 빠지는데, 이렇게 하면 흰 글자만큼 밝아져 가장 잘 읽힌다.
 */
function brightness(img: Img): Img {
  const out = Buffer.alloc(img.data.length)
  for (let i = 0; i < img.data.length; i += 4) {
    out[i] = out[i + 1] = out[i + 2] = Math.max(img.data[i], img.data[i + 1], img.data[i + 2])
    out[i + 3] = 255
  }
  return { width: img.width, height: img.height, data: out }
}

/**
 * 적 이름 글자는 빨강(#ff3333). 투명한 채팅 뒤 파란 배경은 아군 증거가 아니다.
 * 글자가 작거나 흐리면 획이 배경과 섞여 어두워지므로 밝기가 아니라 빨강이 다른 색보다 뚜렷이 큰지(1.6배)로 본다.
 * 금색 안내문은 초록이 높아(g-b 큼) 걸러지고, 아군 이름(파랑)·흰 글자·어두운 배경은 해당하지 않는다.
 */
function redWord(img: Img, x: number, y: number, w: number, h: number): boolean {
  const x0 = Math.max(0, Math.floor(x))
  const y0 = Math.max(0, Math.floor(y))
  const x1 = Math.min(img.width, Math.floor(x + w))
  const y1 = Math.min(img.height, Math.floor(y + h))
  let red = 0
  for (let yy = y0; yy < y1; yy++)
    for (let xx = x0; xx < x1; xx++) {
      const [r, g, b] = rgb(img, xx, yy)
      const other = Math.max(g, b)
      if (r >= 100 && r - other >= 40 && r >= other * 1.6 && Math.abs(g - b) <= 40) red++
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

/**
 * 채팅창을 좁게 쓰면 알림이 두 줄로 꺾인다. 시각으로 시작하는 줄 바로 아래에 시각 없는 줄이 왼쪽 끝을 맞춰 붙어 있으면
 * 이은 줄도 함께 본다(원래 줄은 그대로 둔다. 같은 알림은 gate 가 한 번만 받는다).
 */
function withWrapped(lines: { text: string; words: Word[] }[]): { text: string; words: Word[] }[] {
  const out = [...lines]
  const box = (ws: Word[]): { left: number; top: number; bottom: number } => ({
    left: Math.min(...ws.map((w) => w.x)),
    top: Math.min(...ws.map((w) => w.y)),
    bottom: Math.max(...ws.map((w) => w.y + w.h))
  })
  for (let i = 0; i + 1 < lines.length; i++) {
    if (!startsWithClock(lines[i].text) || startsWithClock(lines[i + 1].text)) continue
    const a = box(lines[i].words)
    const b = box(lines[i + 1].words)
    const height = a.bottom - a.top
    if (b.top - a.bottom > height || Math.abs(b.left - a.left) > height * 2) continue
    out.push({ text: lines[i].text + ' ' + lines[i + 1].text, words: [...lines[i].words, ...lines[i + 1].words] })
  }
  return out
}

/** 글자 구간 [start, finish) 이 그림에서 빨간색(적 이름)인지 */
function redSpan(words: Word[], start: number, finish: number, img: Img): boolean {
  let offset = 0
  for (const word of words) {
    const length = compact(word.text).length
    const begin = Math.max(start, offset)
    const end = Math.min(finish, offset + length)
    if (begin < end && length) {
      const x = word.x + (word.w * (begin - offset)) / length
      if (redWord(img, x, word.y, (word.w * (end - begin)) / length, word.h)) return true
    }
    offset += length
  }
  return false
}

/**
 * '님이' 앞의 빨간 적 이름을 찾는다(보낸 사람 이름과 붙어 읽혀도).
 * 지금 적 다섯 명 중에서만 고르므로 글자가 조금 틀리게 읽혀도 자모 거리로 가장 가까운 이름을 받는다.
 * 관대한 대조는 이름 토큰 전체에만 쓴다: '판다른'의 뒤쪽 '다른'만 떼어 '가렌'으로 보는 식의 오인식을 막는다.
 * 다른 적 이름과 비슷하게 가까우면 받지 않는다.
 */
function koreanTarget(words: Word[], enemies: Enemy[], img: Img): [string, Set<string>] {
  const parts = words.map((w) => compact(w.text))
  const text = parts.join('')
  const starts: number[] = [] // 단어마다 시작하는 글자 위치
  let offset = 0
  for (const part of parts) {
    starts.push(offset)
    offset += part.length
  }
  const names = [...new Set(enemies.map((e) => compact(e.name)).filter(Boolean))]
  for (const marker of text.matchAll(/님이|님티/g)) {
    const at = marker.index!
    if (!at) continue
    // 이름 토큰 후보: '님이' 바로 앞 단어부터 세 단어까지(미스 포츈처럼 띄어 쓰는 이름).
    // 보낸 사람과 붙어 읽혔으면('이블린):판테온') 쌍점·괄호 뒤부터가 이름이다.
    const cut = Math.max(...[':', '：', ')', '）', ']'].map((c) => text.lastIndexOf(c, at - 1)))
    let last = starts.length - 1
    while (last > 0 && starts[last] >= at) last--
    const tokens: number[] = []
    for (let k = 0; k < 3 && last - k >= 0; k++) {
      if (cut >= starts[last - k]) {
        if (cut + 1 < at) tokens.push(cut + 1)
        break
      }
      tokens.push(starts[last - k])
    }
    const found: { name: string; distance: number; start: number }[] = []
    for (const expected of names) {
      let best: { distance: number; start: number } | null = null
      const consider = (distance: number, start: number): void => {
        if (!best || distance < best.distance) best = { distance, start }
      }
      // 글자 수가 같고 자모 하나까지만 다른 것은 앞에 다른 글자가 붙어 있어도 받는다(예전부터 하던 대조)
      for (let extra = 0; extra < 3; extra++) {
        const start = at - expected.length - extra
        if (start >= 0 && resolveEnemyName(text.slice(start, at), enemies) === expected) consider(0, start)
      }
      for (const start of tokens) consider(jamoDistance(text.slice(start, at).replace(/[0Oo]H/g, '애'), expected), start)
      // 이름 자모의 40%까지(짧은 이름은 하나까지) 틀려도 받는다
      const chosen = best as { distance: number; start: number } | null
      if (chosen && chosen.distance <= Math.max(1, Math.floor(jamo(expected).length * 0.4))) found.push({ name: expected, ...chosen })
    }
    found.sort((a, b) => a.distance - b.distance)
    const first = found[0]
    if (!first) continue
    if (found[1] && found[1].distance < first.distance + 2) continue // 두 이름이 비슷하게 가까우면 넘긴다
    if (!redSpan(words, first.start, at, img)) continue
    return [first.name + text.slice(at), new Set([first.name])]
  }
  return ['', new Set()]
}

// ---------------- 채팅창 영역 ----------------

export interface Region {
  x: number // 게임 화면 안의 비율
  y: number
  w: number
  h: number
}
// 채팅창을 안 옮겼을 때의 자리(왼쪽 아래)와 기본 크기. 게임 화면은 높이에 맞춰 커지므로 가로도 높이의 몇 배인지로 둔다.
// 4K(3840x2160)에서 왼쪽 위 (71, 1308), 글자가 들어가는 크기 1170x400 쯤이다.
const PANEL = { x: 0.0185, y: 0.6056, w: 1170 / 2160, h: 400 / 2160 }

/** 롤 설정의 채팅창 위치·크기로 읽을 영역을 정한다. 설정을 못 읽었으면 기본 자리. */
export function layoutRegion(layout: ChatLayout | null, width: number, height: number): Region {
  const w = (PANEL.w * (layout?.widthRatio ?? 1) * height) / width
  const h = PANEL.h * (layout?.heightRatio ?? 1)
  // 조금 넉넉하게 잡고, 오른쪽·아래 끝에 붙은 채팅창도 화면 안에 들어오게 한다
  const x = Math.max(0, Math.min((layout?.x ?? PANEL.x) - 0.01, 1 - w))
  const y = Math.max(0, Math.min((layout?.y ?? PANEL.y) - 0.01, 1 - h))
  return { x, y, w: Math.min(1 - x, w + 0.02), h: Math.min(1 - y, h + 0.01) }
}

interface Learned {
  region: Region
  learnedAt: number
  manual: boolean // 학습 버튼으로 정했는지
}

function regionFile(): string {
  return join(process.env['LOCALAPPDATA'] || homedir(), process.env['PINGLEE_DATA_NAME'] || 'pinglee', 'chat_region.json')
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

/** 화면 크기와 채팅창 설정마다 따로 기억한다(한국 롤·중국 롤처럼 설정이 다르면 섞이지 않는다) */
const screenKey = (w: number, h: number, layout: ChatLayout | null): string => `${w}x${h}` + (layout ? '|' + layout.signature : '')

/**
 * 읽을 때는 영역을 아래로 두 줄쯤 넓힌다. 알림은 6초 안의 것만 받는데 그동안 그 줄은 채팅창 맨 아래에 있다.
 * 학습할 때 맨 아랫줄의 시각이 안 읽혔으면 영역이 한 줄 위에서 끝나 가장 새 줄이 반쯤 잘리고(그러면 전혀 안 읽힌다),
 * 수동 학습한 영역은 자동으로 넓혀지지도 않는다. 넓힌 곳에 다른 글자가 있어도 시각·빨간 적 이름·'님이'가 맞아야 받는다.
 */
export function readingRegion(r: Region): Region {
  const pad = Math.max(0.012, Math.min(0.035, (r.h / 8) * 2)) // 영역은 8줄 높이쯤이다
  return { x: r.x, y: r.y, w: r.w, h: Math.min(1 - r.y, r.h + pad) }
}

/** 시각 다음에 글이 이어지는 채팅 줄인지. 화면 위 경기 시계('12:34 144 FPS')와 시계만 있는 글자는 뺀다. */
function isChatLine(text: string): boolean {
  const rest = compact(text).replace(/^\D{0,3}?\d{1,3}[:.·•]?[0-5]\d\D?/, '')
  return startsWithClock(text) && rest.length >= 3 && /[^\d\W]|[가-힣㐀-鿿]/.test(rest) && !/fps|\d+ms/i.test(rest)
}

/**
 * 시각으로 시작하는 줄들 가운데 채팅창을 고른다: 왼쪽 끝이 나란하고 위아래로 붙어 있는 가장 큰 무리.
 * 채팅창은 아래부터 쌓이므로 아래쪽 기준으로 8줄 높이를 감싼다. 좌표는 모두 화면 안의 비율이 아니라 픽셀.
 */
export function chatArea(lines: Word[][], width: number, height: number): { region: Region; lines: number } | null {
  const rows = lines.map((ws) => ({
    left: Math.min(...ws.map((w) => w.x)),
    right: Math.max(...ws.map((w) => w.x + w.w)),
    top: Math.min(...ws.map((w) => w.y)),
    bottom: Math.max(...ws.map((w) => w.y + w.h))
  }))
  if (!rows.length) return null
  rows.sort((a, b) => a.top - b.top)
  const heights = rows.map((r) => r.bottom - r.top).sort((a, b) => a - b)
  const lineH = heights[Math.floor(heights.length / 2)] || 20
  const groups: (typeof rows)[] = []
  for (const row of rows) {
    const group = groups.find((g) => Math.abs(g[0].left - row.left) <= lineH * 1.5 && row.top - g[g.length - 1].bottom <= lineH * 8)
    if (!group) groups.push([row])
    else if (row.top - group[group.length - 1].top > lineH * 0.5) group.push(row)
    else group[group.length - 1].right = Math.max(group[group.length - 1].right, row.right) // 같은 줄을 두 번 읽은 것
  }
  const best = groups.sort((a, b) => b.length - a.length || b[b.length - 1].bottom - a[a.length - 1].bottom)[0]
  const gap = lineH * 1.6
  const bottom = Math.min(height, best[best.length - 1].bottom + gap * 0.6)
  const top = Math.max(0, Math.min(best[0].top - gap * 0.4, bottom - gap * 8))
  const left = Math.max(0, Math.min(...best.map((r) => r.left)) - lineH * 0.6)
  // 긴 메시지가 오른쪽으로 길어질 수 있어 본 줄보다 넓게 잡는다(기본 폭보다 좁지 않게)
  const right = Math.min(width, Math.max(Math.max(...best.map((r) => r.right)) + lineH * 2, left + PANEL.w * height * 0.9))
  return { region: { x: left / width, y: top / height, w: (right - left) / width, h: (bottom - top) / height }, lines: best.length }
}

/**
 * 화면 전체에서 채팅 줄을 찾는다. 채팅창은 오른쪽·위쪽에도 둘 수 있다.
 * 글자 인식이 받는 그림 크기에 한계가 있어 가운데가 겹치는 왼쪽·오른쪽 두 장으로 나눠 읽는다.
 */
async function scanChat(rect: win32.GameRect, languages: string[]): Promise<{ region: Region; lines: number } | null> {
  const api = native()
  if (!api) return null
  const scale = rect.height < 1400 ? 2 : 1 // 낮은 해상도는 글자가 작아 키워 읽는다
  const tile = Math.round(rect.width * 0.55)
  const lines: Word[][] = []
  for (const sx of [0, rect.width - tile]) {
    const shot = await api.captureAsync(rect.x + sx, rect.y, tile, rect.height, scale)
    if (!shot) continue
    for (const r of await api.ocrImage(shot.data, shot.width, shot.height, languages))
      for (const line of mergedLines(r.lines))
        if (isChatLine(line.text))
          lines.push(line.words.map((w) => ({ text: w.text, x: w.x / scale + sx, y: w.y / scale, w: w.w / scale, h: w.h / scale })))
  }
  return chatArea(lines, rect.width, rect.height)
}

/** 찾은 채팅 줄이 지금 읽는 영역 안에 있는지(맨 아랫줄과 왼쪽 끝이 들어오면 된다) */
export function covers(reading: Region, found: Region): boolean {
  const slack = 0.006
  return (
    found.x >= reading.x - slack &&
    found.x < reading.x + reading.w * 0.5 &&
    found.y + found.h <= reading.y + reading.h + slack &&
    found.y + found.h > reading.y + reading.h * 0.2
  )
}

// ---------------- 학습 (설정 화면 버튼) ----------------

export type LearnState =
  | { state: 'idle'; learned: boolean; manual: boolean; config: boolean; timestampsOff: boolean }
  | { state: 'learning'; secondsLeft: number; lines: number }
  | { state: 'done'; lines: number }
  | { state: 'failed'; reason: 'no-game' | 'no-chat' | 'no-ocr' }

let learning: { until: number; best: { region: Region; lines: number } | null; key: string } | null = null
let learnTimer: NodeJS.Timeout | null = null

function broadcast(state: LearnState): void {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('chat-ocr:learn', state)
}

async function idleState(): Promise<LearnState> {
  const rect = win32.gameRect()
  const layout = await chatLayout()
  // 게임이 꺼져 있으면 화면 크기를 모르므로 지금 채팅창 설정으로 맞춰 둔 것이 있는지만 본다
  const same = (key: string): boolean => (layout ? key.endsWith('|' + layout.signature) : !key.includes('|'))
  const key = rect ? screenKey(rect.width, rect.height, layout) : Object.keys(learnedByScreen).find(same)
  const learned = key ? learnedByScreen[key] : undefined
  return {
    state: 'idle',
    learned: Boolean(learned),
    manual: Boolean(learned?.manual),
    config: Boolean(layout),
    timestampsOff: layout?.timestamps === false
  }
}

async function learnStep(): Promise<void> {
  if (!learning) return
  const left = Math.ceil((learning.until - Date.now()) / 1000)
  const rect = win32.gameRect()
  const api = native()
  if (!api) return finishLearning({ state: 'failed', reason: 'no-ocr' })
  if (rect && api.isGameForeground()) {
    try {
      const found = await scanChat(rect, langs())
      if (found && learning && (!learning.best || found.lines >= learning.best.lines)) {
        learning.best = found
        learning.key = screenKey(rect.width, rect.height, await chatLayout())
      }
    } catch {
      return finishLearning({ state: 'failed', reason: 'no-ocr' })
    }
  }
  if (!learning) return
  // 채팅 줄을 3줄 넘게 찾았거나 시간이 다 되면 끝낸다
  if ((learning.best && learning.best.lines >= 3) || left <= 0) {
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
let turn = false // 컬러 읽기와 글자색 읽기를 번갈아 한다
let busy = false
let lastScan = 0
let clockSeenAt = 0 // 지금 영역에서 채팅 줄(시각으로 시작)을 마지막으로 본 때
let misplaced = 0 // 화면에서 찾은 채팅이 학습한 영역 밖에 있던 횟수(이어서)
let retryAt = 0

function langs(): string[] {
  return ['ko', 'zh-Hans-CN']
}

/** 적 이름이 한자면 중국어 클라이언트다 */
const languagesFor = (enemies: Enemy[]): string[] => [enemies.some((e) => isChinese(e.name)) ? 'zh-Hans-CN' : 'ko']

async function readOnce(): Promise<void> {
  const api = native()
  const context = chatContext()
  if (!api || !context || learning) return
  const started = gate.started
  gate.beginFrame(context.gameTime, context.enemies)
  if (gate.started !== started) forgetLayout() // 새 게임
  const rect = win32.gameRect()
  if (!rect || !api.isGameForeground()) return
  const layout = await chatLayout()
  if (layout?.timestamps === false) return // 시각 표시가 꺼져 있으면 알림을 가릴 수 없다(설정 화면에서 안내)
  const key = screenKey(rect.width, rect.height, layout)
  const region = (): Region => learnedByScreen[key]?.region ?? layoutRegion(layout, rect.width, rect.height)

  // 설정 파일로 정한 자리가 맞는지 화면에서 확인한다. 아직 확인 못 했으면 10초마다(설정을 못 읽었으면 4초마다),
  // 확인한 뒤에는 그 자리에서 채팅 줄이 20초 넘게 안 보일 때만 본다(게임 안에서 막 옮겼을 수 있다).
  const learned = learnedByScreen[key]
  const wait = learned ? 20_000 : layout ? 10_000 : 4000
  if (Date.now() - lastScan > wait && (!learned || Date.now() - clockSeenAt > wait)) {
    lastScan = Date.now()
    const found = await scanChat(rect, languagesFor(context.enemies)).catch(() => null)
    const inside = found && covers(readingRegion(region()), found.region)
    if (inside) misplaced = 0
    // 다른 자리에서 찾은 것은 두 줄 이상일 때만 믿고, 버튼으로 학습한 자리는 두 번 이어서 어긋나야 바꾼다
    if (found && (inside ? !learned : found.lines >= 2 && (!learned?.manual || ++misplaced >= 2))) {
      misplaced = 0
      learnedByScreen[key] = { region: inside ? region() : found.region, learnedAt: Date.now(), manual: false }
      saveLearned()
    }
  }

  const r = readingRegion(region())
  const x = rect.x + Math.round(r.x * rect.width)
  const y = rect.y + Math.round(r.y * rect.height)
  const w = Math.round(r.w * rect.width)
  const h = Math.round(r.h * rect.height)
  const captured = Date.now() / 1000
  // 화면 찍기는 작업 스레드에서 한다(메인 스레드가 멈추면 오버레이 마우스 훅 때문에 마우스가 끊긴다)
  const big = await api.captureAsync(x, y, w, h, 2)
  if (!big) return
  // 글자가 작으면 잘 읽히는 배율이 글자마다 달라 2배와 3배를 번갈아 읽는다
  turn = !turn
  const color = w < 900 && turn ? await api.captureAsync(x, y, w, h, 3) : big
  for (const command of await readCaptured(api, big, color, context, gate, turn ? 'color' : 'foreground'))
    markFromChat(command[0], command[1], command[2] + (Date.now() / 1000 - captured))
}

/**
 * 찍은 채팅창 그림에서 알림을 읽어 (슬롯, D/F/R, 몇 초 전) 목록을 돌려준다.
 * 화면 찍기와 떼어 둔 것은 저장해 둔 화면으로 그대로 시험하려는 것이다(tests/chat-ocr.test.cjs).
 */
export async function readCaptured(
  api: Pick<NonNullable<ReturnType<typeof native>>, 'ocrImage'>,
  big: Img,
  color: Img | null,
  context: NonNullable<ReturnType<typeof chatContext>>,
  gate: NotificationGate,
  second: 'color' | 'foreground' | 'both' = 'both'
): Promise<[string, Kind, number][]> {
  const now = context.gameTime
  const commands: [string, Kind, number][] = []
  // 세 가지로 읽는다: 밝기만 남긴 것(가장 잘 읽힌다), 원래 색, 글자색만 남긴 것(밝은 배경 위 글자용).
  // 밝기는 매번, 나머지 둘은 게임 중에는 번갈아 읽는다(알림은 6초 동안 받으므로 각각 세 번쯤 기회가 있다).
  // 같은 알림은 gate 가 한 번만 받으므로 어느 쪽에서 읽히든 된다. 빨간색 확인은 늘 원래 색 그림으로 한다.
  const variants: { reading: Img; source: Img }[] = []
  const sharp = color ?? big
  variants.push({ reading: brightness(sharp), source: sharp })
  if (second !== 'foreground') variants.push({ reading: sharp, source: sharp })
  if (second !== 'color') variants.push({ reading: textForeground(big), source: big })

  // 적 이름이 한자면 중국어 클라이언트다: 중국어로 읽고 '使用了' 앞의 이름을 찾는다
  const chinese = context.enemies.some((e) => isChinese(e.name))
  for (const { reading, source } of variants) {
    const results = await api.ocrImage(reading.data, reading.width, reading.height, [chinese ? 'zh-Hans-CN' : 'ko'])
    for (const result of results) {
      for (const line of withWrapped(mergedLines(result.lines))) {
        if (startsWithClock(line.text)) clockSeenAt = Date.now()
        const [corrected, red] = (chinese ? chineseTarget : koreanTarget)(line.words, context.enemies, source)
        if (!red.size) continue
        // 보낸 사람 색 때문에 시각을 잘못 읽을 수 있어 회색 시각 칸만 따로 읽는다
        const height = Math.max(...line.words.map((wd) => wd.h))
        const top = Math.min(...line.words.map((wd) => wd.y))
        const left = Math.max(0, Math.round(line.words[0].x) - 2)
        const clock = clockImage(source, left, top - 3, height * 6, height + 6)
        let isolated = ''
        if (clock) {
          const read = await api.ocrImage(clock.data, clock.width, clock.height, ['ko']).catch(() => [])
          isolated = read.map((rr) => rr.lines.map((l) => l.text).join(' ')).join(' ')
        }
        const stamp = selectClock(line.text, isolated, now)
        if (!stamp) continue
        const command = gate.accept(stamp + ' ' + corrected, red, now, context.enemies)
        if (command) commands.push(command)
      }
    }
  }
  return commands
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
  ipcMain.handle('chat-ocr:cancel', async () => finishLearning(await idleState()))
  ipcMain.handle('chat-ocr:reset', () => {
    learnedByScreen = {}
    saveLearned()
    return idleState()
  })
}
