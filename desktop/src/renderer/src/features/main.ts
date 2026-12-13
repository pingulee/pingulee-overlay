// 기능 오버레이 그리기: 탭 점수판 골드 비교, 아군 궁극기 쿨, 증강 등급.
// Python 판 feature_overlay.py 의 draw_* 함수와 같은 크기·색(1080p 기준 값을 화면 높이에 비례)이다.
import type { FeatureFrame, AugmentMatch } from '../../../shared/features'

const BLUE = '#47B6FE'
const RED = '#E8423E'
const GOLD = '#C8AA6E'
// 탭 점수판 위치 (1080p 기준). 4K 게임 녹화에서 측정한 값.
const BOARD_TOP = 236
const FIRST_ROW = 346
const ROW_GAP = 76
const LINE_SHIFT = -1.3 // 게임의 금색 세로줄은 화면 정가운데보다 살짝 왼쪽

const canvas = document.getElementById('features') as HTMLCanvasElement
const ctx = canvas.getContext('2d')!
let frame: FeatureFrame | null = null
let tab = false
let tabQuiet = false // 증강이 보이는 동안 누른 Tab: 뗄 때까지 골드 비교를 숨긴다

function resize(): void {
  const ratio = window.devicePixelRatio || 1
  canvas.width = Math.round(window.innerWidth * ratio)
  canvas.height = Math.round(window.innerHeight * ratio)
  canvas.style.width = window.innerWidth + 'px'
  canvas.style.height = window.innerHeight + 'px'
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
}

const lineX = (w: number, h: number): number => w / 2 + (LINE_SHIFT * h) / 1080
const font = (px: number, weight = 700): string => `${weight} ${Math.max(7, Math.round(px))}px "Segoe UI", sans-serif`

/** 마름모: 앞선 팀 색으로 물든 안쪽과 화살표, 같으면 금색 = */
function drawMarker(x: number, y: number, half: number, diff: number, left: string, right: string): void {
  const leader = diff === 0 ? null : diff > 0 ? left : right
  ctx.beginPath()
  ctx.moveTo(x, y - half)
  ctx.lineTo(x + half, y)
  ctx.lineTo(x, y + half)
  ctx.lineTo(x - half, y)
  ctx.closePath()
  ctx.fillStyle = leader === null ? '#172126' : leader === BLUE ? '#14324D' : '#43161D'
  ctx.fill()
  ctx.lineWidth = Math.max(1.5, half * 0.15)
  ctx.lineJoin = 'miter'
  ctx.strokeStyle = '#353B3C'
  ctx.stroke()
  if (leader === null) {
    ctx.fillStyle = GOLD
    for (const offset of [-0.17, 0.17]) ctx.fillRect(x - half * 0.36, y + offset * half - half * 0.065, half * 0.72, half * 0.13)
    return
  }
  const sign = diff > 0 ? -1 : 1
  ctx.fillStyle = leader
  const triangle = (cx: number, size: number): void => {
    ctx.beginPath()
    ctx.moveTo(cx + sign * size * 0.32, y)
    ctx.lineTo(cx - sign * size * 0.24, y - size * 0.35)
    ctx.lineTo(cx - sign * size * 0.24, y + size * 0.35)
    ctx.closePath()
    ctx.fill()
  }
  if (Math.abs(diff) >= 1000) {
    // 1000골드 이상 차이: 삼각형 두 개
    const size = half * 0.8
    for (const shift of [-0.15, 0.15]) triangle(x + shift * half + sign * size * 0.053, size)
  } else triangle(x + sign * half * 0.053, half)
}

function drawDifference(cx: number, cy: number, value: number, color: string, size: number, f: number): void {
  ctx.font = font(size)
  const text = String(value)
  const w = ctx.measureText(text).width + 6 * f
  const h = size * 1.35
  ctx.fillStyle = 'rgba(8,16,20,0.84)'
  ctx.beginPath()
  ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 2 * f)
  ctx.fill()
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, cx, cy + 0.5 * f)
}

function drawCoin(cx: number, cy: number, f: number): void {
  ctx.lineWidth = 1.3 * f
  ctx.strokeStyle = '#D6A85A'
  ctx.beginPath()
  ctx.ellipse(cx - 2 * f, cy + 1.75 * f, 4 * f, 2.75 * f, 0, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillStyle = '#D6A85A'
  ctx.beginPath()
  ctx.ellipse(cx + 1.25 * f, cy - 1.5 * f, 4.25 * f, 3 * f, 0, 0, Math.PI * 2)
  ctx.fill()
}

function drawScoreboard(w: number, h: number): void {
  const board = frame?.scoreboard
  if (!board) return
  const f = h / 1080
  // 색은 진영이 아니라 유불리: 내 팀이 앞서면 파랑, 뒤지면 빨강
  const left = board.mineLeft ? BLUE : RED
  const right = board.mineLeft ? RED : BLUE
  board.rows.forEach((row, i) => {
    if (!row) return
    const x = lineX(w, h)
    const y = (FIRST_ROW + i * ROW_GAP) * f - 6 * f
    drawMarker(x, y, 14.5 * f, row.difference, left, right)
    if (row.difference)
      drawDifference(x, y + 18 * f, Math.abs(row.difference), row.difference > 0 ? left : right, 10.5 * f, f)
  })
  const totals = board.totals
  if (!totals) return
  const cx = lineX(w, h)
  const cy = BOARD_TOP * f
  const diamond = 18.5 * f
  const rx = cx - 90 * f
  const ry = cy - 9.5 * f
  ctx.fillStyle = 'rgba(22,38,40,0.94)'
  ctx.fillRect(rx, ry, 180 * f, 19 * f)
  ctx.lineWidth = 1.3 * f
  ctx.strokeStyle = GOLD
  ctx.strokeRect(rx, ry, 180 * f, 19 * f)
  ctx.font = font(12.5 * f)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  const coin = 9 * f
  const gap = 4 * f
  // 마름모 양옆 칸 정가운데에 [동전 + 숫자]
  for (const [start, end, value, color] of [
    [rx, cx - diamond * 0.75, totals.left, left],
    [cx + diamond * 0.75, rx + 180 * f, totals.right, right]
  ] as [number, number, number, string][]) {
    const text = String(value)
    const tw = ctx.measureText(text).width
    const x0 = (start + end) / 2 - (coin + gap + tw) / 2
    drawCoin(x0 + coin / 2 + 1.5 * f, cy, f)
    ctx.fillStyle = color
    ctx.font = font(12.5 * f)
    ctx.fillText(text, x0 + coin + gap, cy + 0.5 * f)
  }
  drawMarker(cx, cy, diamond, totals.difference, left, right)
  if (totals.difference)
    drawDifference(cx, cy + 13 * f, Math.abs(totals.difference), totals.difference > 0 ? left : right, 11.5 * f, f)
}

/** 아군 궁 쿨: 초상화 아래 보석 자리에 남은 초(Blitz 처럼 테두리 있는 굵은 흰 숫자). 준비되면 초록 보석이 보이므로 그리지 않는다. */
function drawUlts(w: number, h: number): void {
  const f = h / 1080
  const now = Date.now()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const ult of frame?.ults || []) {
    if (ult.state !== 'cooldown') continue
    const offset = [251, 179, 107, 35][ult.index]
    const cx = w - offset * f + 1 * f
    const cy = h - 386 * f + 10.5 * f
    const seconds = Math.max(1, Math.ceil((ult.endsAt - now) / 1000))
    const text = seconds < 100 ? String(seconds).padStart(2, '0') : String(seconds)
    ctx.font = font(14 * f, 900)
    // 보석을 덮는 둥근 어두운 바탕(글자가 밝은 초상화 위에서도 보이게)
    const bw = Math.max(22 * f, ctx.measureText(text).width + 8 * f)
    const bh = 15 * f
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)'
    ctx.beginPath()
    ctx.roundRect(cx - bw / 2, cy - bh / 2, bw, bh, 7 * f)
    ctx.fill()
    // 굵은 흰 숫자에 검은 테두리
    ctx.lineJoin = 'round'
    ctx.miterLimit = 2
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)'
    ctx.lineWidth = 3 * f
    ctx.strokeText(text, cx, cy + 0.5 * f)
    ctx.fillStyle = '#FFFFFF'
    ctx.fillText(text, cx, cy + 0.5 * f)
  }
}

const TIER_COLOR: Record<number, string> = { 0: '#FFCE50', 1: '#F8BC36', 2: '#C5CDE0', 3: '#CB9B76', 4: '#A18BBF', 5: '#8995A5' }
const TIER_LABEL: Record<number, string> = { 0: 'OP', 1: 'S', 2: 'A', 3: 'B', 4: 'C', 5: 'D' }

// 내 챔피언 그림(증강을 보여 줄 때만 프레임에 실려 온다). 다 불러오면 다시 그린다.
let iconSrc = ''
let iconImage: HTMLImageElement | null = null
function championImage(): HTMLImageElement | null {
  const src = frame?.championIcon
  if (!src) return null
  if (src !== iconSrc) {
    iconSrc = src
    iconImage = new Image()
    iconImage.onload = () => draw()
    iconImage.src = src
  }
  return iconImage && iconImage.complete && iconImage.naturalWidth ? iconImage : null
}

/**
 * 증강 이름 바로 위(Blitz 와 같은 자리)에 어두운 패널: 윗줄에 내 챔피언 이름과 그림, 아랫줄에 "Tier"와 방패 모양 등급 배지.
 * m.x 는 증강 이름 줄의 가운데(= 카드 가운데), m.top 은 이름 줄의 윗단이다.
 */
function drawAugment(m: AugmentMatch, w: number, h: number): void {
  const f = h / 1080
  const tier = m.entry.tier
  if (typeof tier !== 'number' && typeof m.entry.win_rate !== 'number') return
  const pw = 116 * f
  const ph = 64 * f
  const cx = m.x * w
  const x = cx - pw / 2
  const y = m.top * h - 4 * f - ph
  ctx.fillStyle = 'rgba(12,13,19,0.94)'
  ctx.beginPath()
  ctx.roundRect(x, y, pw, ph, 4 * f)
  ctx.fill()
  ctx.lineWidth = Math.max(1, f)
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'
  ctx.stroke()

  // 윗줄: 챔피언 이름 + 그림(둘을 합쳐 가운데 정렬)
  const label = (frame?.champion || m.entry.name).toUpperCase()
  const icon = championImage()
  const iw = icon ? 18 * f : 0
  const gap = icon ? 6 * f : 0
  ctx.font = font(10.5 * f)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  const room = pw - 14 * f - iw - gap
  const tw = Math.min(ctx.measureText(label).width, room)
  const left = cx - (tw + gap + iw) / 2
  const rowY = y + 18 * f
  ctx.fillStyle = '#C9CDD8'
  ctx.fillText(label, left, rowY + 0.5 * f, room)
  if (icon) {
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(left + tw + gap, rowY - iw / 2, iw, iw, 3 * f)
    ctx.clip()
    ctx.drawImage(icon, left + tw + gap, rowY - iw / 2, iw, iw)
    ctx.restore()
  }

  // 아랫줄: Tier + 등급 배지
  if (typeof tier === 'number') {
    const color = TIER_COLOR[tier] || '#BCC5D4'
    const center = cx + 15 * f
    const sw = 19 * f
    const sh = 23 * f
    const top = y + 34 * f
    ctx.beginPath()
    ctx.moveTo(center - sw / 2, top + 2.5 * f)
    ctx.lineTo(center, top)
    ctx.lineTo(center + sw / 2, top + 2.5 * f)
    ctx.lineTo(center + sw / 2, top + sh * 0.67)
    ctx.lineTo(center, top + sh)
    ctx.lineTo(center - sw / 2, top + sh * 0.67)
    ctx.closePath()
    const gradient = ctx.createLinearGradient(center, top, center, top + sh)
    gradient.addColorStop(0, color)
    gradient.addColorStop(1, shade(color, 0.8))
    ctx.fillStyle = gradient
    ctx.fill()
    ctx.lineWidth = Math.max(1, f)
    ctx.strokeStyle = shade(color, 1.25)
    ctx.stroke()
    const text = TIER_LABEL[tier] ?? String(tier)
    ctx.fillStyle = '#221E17'
    ctx.font = font((text.length > 1 ? 10 : 13) * f, 800)
    ctx.textAlign = 'center'
    ctx.fillText(text, center, top + sh * 0.44)
    ctx.fillStyle = '#E5E6EC'
    ctx.font = font(11.5 * f)
    ctx.textAlign = 'right'
    ctx.fillText('Tier', center - sw / 2 - 7 * f, top + sh / 2)
  } else if (typeof m.entry.win_rate === 'number') {
    ctx.fillStyle = '#E5E6EC'
    ctx.font = font(12 * f)
    ctx.textAlign = 'center'
    ctx.fillText(`${m.entry.win_rate.toFixed(1)}% WR`, cx, y + 46 * f)
  }
}

function shade(hex: string, factor: number): string {
  const n = parseInt(hex.slice(1), 16)
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * factor))))
  return `rgb(${c[0]},${c[1]},${c[2]})`
}

function draw(): void {
  const w = window.innerWidth
  const h = window.innerHeight
  ctx.clearRect(0, 0, w, h)
  if (!frame) return
  // 증강 선택 창이 떠 있는 동안에는 Tab 을 눌러도 골드 비교를 그리지 않는다(증강 카드와 등급을 가리지 않게).
  // 누른 채로 증강을 잠깐 못 읽어도 다시 나타나지 않도록, 그 Tab 을 뗄 때까지 유지한다.
  if (tab && frame.augments.length) tabQuiet = true
  if (tab && !tabQuiet) drawScoreboard(w, h)
  drawUlts(w, h)
  for (const m of frame.augments) drawAugment(m, w, h)
}

window.addEventListener('resize', () => {
  resize()
  draw()
})
resize()
window.pingleeFeatures.onFrame((next) => {
  frame = next
  draw()
})
window.pingleeFeatures.onTab((down) => {
  tab = down
  if (!down) tabQuiet = false
  draw()
})
// 궁 쿨 숫자가 바뀌는 순간을 놓치지 않도록 자주 다시 그린다
setInterval(() => {
  if (frame?.ults.some((u) => u.state === 'cooldown')) draw()
}, 100)
