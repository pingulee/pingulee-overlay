/**
 * 증강 선택 창에서 읽은 글자 줄을 OP.GG 증강 목록과 맞춘다(화면·Electron 과 무관한 순수 계산).
 *
 * 게임 글꼴은 장식이 많아 이름이 한두 글자씩 다르게 읽힌다('무한 반복' → '하 바보').
 * 그래서 이름이 정확히 같을 때만 받던 방식 대신,
 *   1) 이름을 자모 단위로 견줘 비슷하면 받고,
 *   2) 이름이 크게 틀려도 카드의 설명 글이 목록의 설명과 겹치면 받는다.
 * 잘못 띄우지 않도록 카드가 둘 이상, 같은 높이에 나란히 있을 때만 결과를 낸다.
 */

export interface OcrLine {
  text: string
  x: number
  y: number
  w: number
  h: number
}

export interface CatalogEntry {
  name: string
  tier?: number
  win_rate?: number
  /** 지역별 이름(중국어 클라이언트 등). name 을 포함한다 */
  aliases: string[]
  /** 증강 설명(태그 제거 전 원문이어도 된다) */
  desc?: string
}

export interface Found<T extends CatalogEntry = CatalogEntry> {
  entry: T
  /** 이름 줄의 가운데(읽은 그림 안의 좌표). 이름은 카드 가운데에 정렬돼 있어 카드 가운데와 같다 */
  cx: number
  cy: number
  /** 이름 줄의 윗단. 등급 패널을 이름 바로 위에 얹을 때 쓴다 */
  top: number
}

export function normalized(text: string): string {
  return text.normalize('NFKC').replace(/[^\p{L}\p{N}_]/gu, '').toLowerCase()
}

/** 한글을 초성·중성·종성으로 풀어 견준다: 받침 하나 틀린 것과 글자 전체가 틀린 것을 구분하려고 */
const jamo = (key: string): string => key.normalize('NFD')

function distance(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++)
      row.push(Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)))
    previous = row
  }
  return previous[b.length]
}

function similarity(a: string, b: string): number {
  const longest = Math.max(a.length, b.length)
  return longest ? 1 - distance(a, b) / longest : 0
}

function grams(text: string): Set<string> {
  const out = new Set<string>()
  for (let i = 0; i + 3 <= text.length; i++) out.add(text.slice(i, i + 3))
  return out
}

interface Prepared<T> {
  entry: T
  keys: string[] // 이름(별칭)들: 정규화한 글자
  jamoKeys: string[]
  desc: Set<string> // 설명의 자모 3-gram
}

const preparedCache = new WeakMap<object, Prepared<any>[]>()
function prepare<T extends CatalogEntry>(catalog: T[]): Prepared<T>[] {
  const hit = preparedCache.get(catalog)
  if (hit) return hit
  const out = catalog.map((entry) => {
    const keys = [...new Set((entry.aliases.length ? entry.aliases : [entry.name]).map(normalized))].filter(Boolean)
    const text = normalized(String(entry.desc || '').replace(/<[^>]*>/g, ' '))
    return { entry, keys, jamoKeys: keys.map(jamo), desc: grams(jamo(text)) }
  })
  preparedCache.set(catalog, out)
  return out
}

const NAME_MIN = 0.8 // 이름이 이만큼 비슷하면 그 증강으로 본다
const DESC_MIN = 0.6 // 설명의 이만큼이 카드에서 읽히면 그 증강으로 본다
const DESC_MARGIN = 0.08 // 설명으로 고를 때 2등과 벌어져야 하는 차이(비슷한 설명의 증강을 헷갈리지 않게)
const DESC_GRAMS = 12 // 너무 짧은 설명은 믿지 않는다

/** 한 줄과 증강 이름이 얼마나 비슷한가(0~1). 짧은 이름은 정확히 같을 때만 인정한다. */
function nameScore(lineKey: string, lineJamo: string, p: Prepared<unknown>): number {
  let best = 0
  for (let i = 0; i < p.keys.length; i++) {
    if (p.keys[i] === lineKey) return 1
    if (p.jamoKeys[i].length < 6 || lineJamo.length < 4) continue
    best = Math.max(best, similarity(lineJamo, p.jamoKeys[i]))
  }
  return best
}

/**
 * @param lines  읽은 줄(같은 그림 안의 좌표)
 * @param height 게임 화면 높이(읽은 그림과 같은 단위). 카드 간격을 가늠하는 데 쓴다.
 */
export function matchAugments<T extends CatalogEntry>(lines: OcrLine[], catalog: T[], height: number): Found<T>[] {
  if (!catalog.length || lines.length < 2) return []
  const list = prepare(catalog)
  const rows = lines
    .map((l) => ({ ...l, cx: l.x + l.w / 2, cy: l.y + l.h / 2, key: normalized(l.text) }))
    .filter((l) => l.key)
    .map((l) => ({ ...l, jamo: jamo(l.key) }))
    .sort((a, b) => a.cx - b.cx)

  // 카드마다 글이 가운데 정렬이라 줄의 가운데가 카드별로 모인다. 가운데가 멀어지면 다음 카드다.
  const columns: (typeof rows)[] = []
  for (const row of rows) {
    const last = columns[columns.length - 1]
    if (last && row.cx - last[last.length - 1].cx <= height * 0.1) last.push(row)
    else columns.push([row])
  }

  const found: (Found<T> & { anchored: boolean })[] = []
  for (const column of columns) {
    const text = grams(column.map((l) => l.jamo).join(''))
    let best: { p: Prepared<T>; name: number; desc: number; line: (typeof rows)[number] | null } | null = null
    let bestScore = -1
    let second = -1
    for (const p of list) {
      let name = 0
      let line: (typeof rows)[number] | null = null
      for (const l of column) {
        const s = nameScore(l.key, l.jamo, p)
        if (s > name) {
          name = s
          line = l
        }
      }
      let desc = 0
      if (p.desc.size >= DESC_GRAMS) {
        let hit = 0
        for (const g of p.desc) if (text.has(g)) hit++
        desc = hit / p.desc.size
      }
      if (name < NAME_MIN && desc < DESC_MIN) continue
      // 이름이 맞으면 이름을 가장 믿고, 설명은 같은 점수일 때 가른다
      const score = name >= NAME_MIN ? 2 + name * 2 + desc * 0.5 : desc + name * 0.3
      if (score > bestScore) {
        second = bestScore
        bestScore = score
        best = { p, name, desc, line }
      } else if (score > second) second = score
    }
    if (!best) continue
    if (best.name < NAME_MIN && bestScore - second < DESC_MARGIN) continue
    // 이름 줄: 이름이 어느 정도 맞은 줄, 아니면 카드에서 가장 위에 있는 큰 글자 줄(이름이 맨 위에 크게 있다)
    let line = best.name >= 0.4 ? best.line : null
    const anchored = line !== null
    if (!line) {
      const heights = column.map((l) => l.h).sort((a, b) => a - b)
      const median = heights[Math.floor(heights.length / 2)]
      const tops = [...column].sort((a, b) => a.cy - b.cy)
      line = tops.find((l) => l.h >= median * 1.2) || tops[0]
    }
    found.push({ entry: best.p.entry, cx: line.cx, cy: line.cy, top: line.y, anchored })
  }
  // 이름 줄을 못 찾은 카드는 높이를 짐작한 것이라, 이름 줄을 찾은 카드의 높이에 맞춘다(이름은 모두 같은 높이다)
  const sure = found.filter((f) => f.anchored).sort((a, b) => a.cy - b.cy)
  if (sure.length) {
    const middle = sure[Math.floor(sure.length / 2)]
    for (const f of found)
      if (!f.anchored) {
        f.cy = middle.cy
        f.top = middle.top
      }
  }

  // 같은 증강이 두 번 나오면 하나만, 그리고 같은 높이에 나란한 카드끼리만 남긴다
  const distinct = [...new Map(found.map((f) => [normalized(f.entry.name), f])).values()]
  let group: typeof found = []
  for (const base of distinct) {
    const near = distinct.filter((f) => Math.abs(f.cy - base.cy) <= height * 0.04)
    if (near.length > group.length) group = near
  }
  if (group.length < 2) return []
  return group.sort((a, b) => a.cx - b.cx).map(({ entry, cx, cy, top }) => ({ entry, cx, cy, top }))
}
