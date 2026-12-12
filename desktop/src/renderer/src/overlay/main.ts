// 게임 오버레이 그리기. Python 판 minimal_ui._draw_card 와 같은 모양:
// 둥근 초상화 + 금색 테두리, D/F/R 칸, 쿨타임 중에는 어둡게 덮고 남은 시간을 흰 글자(검은 테두리)로.
import {
  columns,
  contains,
  formatRemaining,
  gearRect,
  windowSize,
  resizeDirection,
  RESIZE_CURSOR,
  type Direction,
  portraitRect,
  readyCells,
  spellRect,
  type OverlayFrame,
  type Rect
} from '../../../shared/overlay'

const canvas = document.getElementById('overlay') as HTMLCanvasElement
const ctx = canvas.getContext('2d')!
const api = window.pingleeOverlay

let frame: OverlayFrame = { at: Date.now(), scale: 1, rows: [], gear: false, editing: false, lang: 'ko' }
let editing = false
let gearHover = false

// ---- 아이콘 ----
const images = new Map<string, HTMLImageElement>()

function image(path: string): HTMLImageElement | null {
  if (!path) return null
  let img = images.get(path)
  if (!img) {
    img = new Image()
    img.src = './overlay/' + path
    img.onload = () => draw()
    images.set(path, img)
  }
  return img.complete && img.naturalWidth > 0 ? img : null
}

function canonicalSpell(id: string): string {
  if (id.includes('SummonerFlash') || id.includes('HextechFlash')) return 'SummonerFlash'
  if (id.includes('SummonerSmite')) return 'SummonerSmite'
  if (id.includes('SummonerTeleport')) return 'SummonerTeleport'
  return id
}

/** 라이엇 아이콘 가장자리에 박힌 어두운 테두리(1/32)는 잘라 내고 그린다 (high_dpi.py 와 같음). */
function drawIcon(img: HTMLImageElement, rect: Rect): void {
  const inset = Math.max(1, Math.floor(Math.min(img.naturalWidth, img.naturalHeight) / 32))
  const sw = img.naturalWidth - inset * 2
  const sh = img.naturalHeight - inset * 2
  // 비율을 지키며 칸을 덮는다 (KeepAspectRatioByExpanding)
  const ratio = Math.max(rect.w / sw, rect.h / sh)
  const w = sw * ratio
  const h = sh * ratio
  ctx.drawImage(img, inset, inset, sw, sh, rect.x + (rect.w - w) / 2, rect.y + (rect.h - h) / 2, w, h)
}

// ---- 설정(톱니) 표시 ----
/** 톱니바퀴: 평소에는 흐리게, 마우스를 올리면 밝게, 위치 조정 중에는 금색. */
function drawGear(rect: Rect): void {
  const cx = rect.x + rect.w / 2
  const cy = rect.y + rect.h / 2
  // 창 가장자리에 붙어 있어 반지름을 칸보다 조금 작게 해야 잘리지 않는다
  const outer = rect.w / 2 - 1
  if (editing) {
    // 위치 조정 중: 금색 동그라미 안 체크 표시. 누르면 위치·크기를 저장하고 끝낸다
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, outer, 0, Math.PI * 2)
    ctx.fillStyle = gearHover ? '#E2C88E' : '#C8AA6E'
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(cx - outer * 0.48, cy + outer * 0.02)
    ctx.lineTo(cx - outer * 0.12, cy + outer * 0.38)
    ctx.lineTo(cx + outer * 0.5, cy - outer * 0.34)
    ctx.lineWidth = 1.8
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#1A1408'
    ctx.stroke()
    ctx.restore()
    return
  }
  const inner = outer * 0.72
  const teeth = 8
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, outer + 0.5, 0, Math.PI * 2)
  ctx.fillStyle = editing ? 'rgba(20, 16, 8, 0.85)' : 'rgba(0, 0, 0, 0.55)'
  ctx.fill()
  ctx.beginPath()
  for (let i = 0; i < teeth * 2; i++) {
    const r = i % 2 === 0 ? outer * 0.92 : inner
    const a0 = (i / (teeth * 2)) * Math.PI * 2 - Math.PI / (teeth * 2)
    const a1 = ((i + 1) / (teeth * 2)) * Math.PI * 2 - Math.PI / (teeth * 2)
    ctx.arc(cx, cy, r, a0, a1)
  }
  ctx.closePath()
  ctx.moveTo(cx + outer * 0.32, cy)
  ctx.arc(cx, cy, outer * 0.32, 0, Math.PI * 2, true)
  ctx.fillStyle = editing ? '#C8AA6E' : gearHover ? 'rgba(240, 230, 210, 0.95)' : 'rgba(200, 190, 170, 0.55)'
  ctx.fill('evenodd')
  ctx.restore()
}

// ---- 그리기 ----
function drawCountdown(rect: Rect, remaining: number): void {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.588)'
  ctx.fillRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2)
  const text = formatRemaining(remaining)
  let size = 15
  for (; size > 7; size--) {
    ctx.font = `bold ${size}px "Segoe UI"`
    if (ctx.measureText(text).width <= rect.w - 2) break
  }
  const metrics = ctx.measureText(text)
  const x = rect.x + rect.w / 2
  const y = rect.y + rect.h / 2 + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.lineWidth = 2.2
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)'
  ctx.strokeText(text, x, y)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(text, x, y)
}

function draw(): void {
  const dpr = window.devicePixelRatio || 1
  const width = window.innerWidth
  const height = window.innerHeight
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    canvas.style.width = width + 'px'
    canvas.style.height = height + 'px'
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.setTransform(dpr * frame.scale, 0, 0, dpr * frame.scale, 0, 0)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  // 본체와 이 창의 시계가 몇 ms 어긋나면 음수가 되어 쓰지 않은 칸(0)에 1 이 떴다
  const passed = Math.max(0, (Date.now() - frame.at) / 1000)
  frame.rows.forEach((player, row) => {
    // 초상화: 둥글게 자르고 금색 테두리
    const portrait = portraitRect(row)
    const champ = image(`champions/${player.championId}.png`)
    const cx = portrait.x + portrait.w / 2
    const cy = portrait.y + portrait.h / 2
    if (champ) {
      ctx.save()
      ctx.beginPath()
      ctx.arc(cx, cy, portrait.w / 2, 0, Math.PI * 2)
      ctx.clip()
      drawIcon(champ, portrait)
      ctx.restore()
      ctx.beginPath()
      ctx.arc(cx, cy, portrait.w / 2 - 0.8, 0, Math.PI * 2)
      ctx.lineWidth = 1.6
      ctx.strokeStyle = '#C8AA6E'
      ctx.stroke()
    }
    if (player.cosmic) {
      const badge = image('cosmic_insight.png')
      if (badge) ctx.drawImage(badge, portrait.x + portrait.w - 16, portrait.y + 1, 14, 14)
    }

    columns(player).forEach((kind, column) => {
      const rect = spellRect(row, column)
      const path =
        kind === 'D'
          ? `spells/${canonicalSpell(player.spellD)}.png`
          : kind === 'F'
            ? `spells/${canonicalSpell(player.spellF)}.png`
            : `ults/${player.ultIcon}`
      const icon = (kind === 'D' && !player.spellD) || (kind === 'F' && !player.spellF) ? null : image(path)
      if (icon) drawIcon(icon, rect)
      ctx.lineWidth = 1
      ctx.strokeStyle = '#785A28'
      ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1)
      const remaining = player.remaining[kind] - passed
      if (player.remaining[kind] > 0 && remaining > 0) drawCountdown(rect, remaining)
    })
  })
  if (frame.rows.length && (frame.gear || editing)) drawGear(gearRect())
  if (editing && frame.rows.length) {
    // 오른쪽 위는 체크 버튼 자리라 손잡이 표시는 나머지 세 모서리에만 그린다(오른쪽 위 옆선도 끌 수 있음)
    const { width, height } = windowSize(frame.rows.length, true)
    drawGrip(2, 2, 1, 1)
    drawGrip(2, height - 2, 1, -1)
    drawGrip(width - 2, height - 2, -1, -1)
  }
}

/** 위치 조정 중 크기 조절할 방향 (톱니·체크 위는 제외) */
function gripAt(x: number, y: number): Direction | null {
  if (!editing || !frame.rows.length || contains(gearRect(), x, y)) return null
  return resizeDirection(frame.rows.length, x, y)
}

/** 위치 조정 중 모서리 손잡이: (x, y) 모서리에서 안쪽으로 대각선 금색 줄 세 개 */
function drawGrip(x: number, y: number, sx: number, sy: number): void {
  ctx.save()
  ctx.strokeStyle = '#C8AA6E'
  ctx.lineWidth = 1.6
  ctx.lineCap = 'round'
  for (const d of [4, 8, 12]) {
    ctx.beginPath()
    ctx.moveTo(x + sx * d, y)
    ctx.lineTo(x, y + sy * d)
    ctx.stroke()
  }
  ctx.restore()
}

// ---- 입력 ----
function localPoint(e: MouseEvent): { x: number; y: number } {
  return { x: e.clientX / frame.scale, y: e.clientY / frame.scale }
}

let dragging = false
let resizing = false
let gripDir: Direction = 'se'

canvas.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return
  // 오른쪽 위 톱니: 위치 조정 모드 켜기/끄기 (끌 때 위치 저장)
  const p = localPoint(e)
  if ((frame.gear || editing) && contains(gearRect(), p.x, p.y)) {
    api.toggleEditing()
    return
  }
  // 위치 조정 중 사방 옆선·모서리: 끌어서 크기 바꾸기
  const dir = gripAt(p.x, p.y)
  if (dir) {
    resizing = true
    gripDir = dir
    api.grip('start', dir)
    return
  }
  if (editing) {
    dragging = true
    api.drag('start')
    return
  }
  const { x, y } = localPoint(e)
  const row = frame.rows.findIndex((_p, i) => contains(portraitRect(i), x, y))
  if (row >= 0) {
    api.click(frame.rows[row].slot, 'portrait', e.altKey)
    return
  }
  const cell = readyCells(frame).find((c) => contains(c.rect, x, y))
  if (cell) api.click(cell.slot, cell.kind, e.altKey)
})

window.addEventListener('mousemove', (e) => {
  if (dragging && e.buttons & 1) api.drag('move')
  if (resizing && e.buttons & 1) api.grip('move', gripDir)
  // 클릭이 게임으로 통과되는 동안에도 마우스 움직임은 전달된다 (forward: true).
  const { x, y } = localPoint(e)
  const hover = contains(gearRect(), x, y)
  // 톱니·체크 위는 손가락, 옆선·모서리 위는 크기 조절 커서, 나머지는 기본(조정 중엔 이동 커서)
  const dir = resizing ? gripDir : gripAt(x, y)
  canvas.style.cursor = dir ? RESIZE_CURSOR[dir] : hover && (frame.gear || editing) ? 'pointer' : ''
  if (hover !== gearHover) {
    gearHover = hover
    draw()
  }
})

document.addEventListener('mouseleave', () => {
  if (!gearHover) return
  gearHover = false
  draw()
})

window.addEventListener('mouseup', () => {
  if (resizing) {
    resizing = false
    api.grip('end', gripDir)
  }
  if (!dragging) return
  dragging = false
  api.drag('end')
})

canvas.addEventListener(
  'wheel',
  (e) => {
    if (!editing) return
    e.preventDefault()
    api.resize(e.deltaY < 0 ? 0.05 : -0.05)
  },
  { passive: false }
)

canvas.addEventListener('contextmenu', (e) => e.preventDefault())

api.onFrame((next) => {
  frame = next
  draw()
})

api.onEditing((value) => {
  editing = value
  document.body.classList.toggle('editing', value)
  if (!value) dragging = resizing = false
  draw()
})

window.addEventListener('resize', draw)
