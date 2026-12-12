<script setup lang="ts">
/**
 * 핑구리 로고 뒤에 보라색 불꽃 오오라를 그린다 — Python 판 aura_logo.py 와 같은 계산.
 * 불꽃 13갈래가 위로 일렁이고, 넓은 보라 빛이 숨 쉬듯 커졌다 작아진다.
 */
import { ref, onMounted, onBeforeUnmount } from 'vue'
import logoUrl from '../assets/img/pingulee.png'

const props = withDefaults(defineProps<{ logoSize?: number }>(), { logoSize: 120 })

const margin = Math.round(props.logoSize * 0.55)
const side = props.logoSize + margin * 2
const canvas = ref<HTMLCanvasElement | null>(null)

// 불꽃 갈래: (각도 위치 0~1, 속도, 위상). 위쪽 갈래가 더 길게 솟는다.
const TONGUES = Array.from({ length: 13 }, (_, i) => [i / 13, 1.5 + ((i * 7) % 5) * 0.22, i * 2.39])

// 바깥: 진보라, 가운데: 보라, 안쪽: 밝은 연보라. 크기를 조금씩 달리해 여러 번 겹쳐 가장자리를 흐리게 한다.
const LAYERS: [number, number, number[], number[]][] = []
for (const [base, offset, inner, outer] of [
  [1.12, 0.0, [126, 34, 206], [88, 28, 135]],
  [1.0, 1.7, [168, 85, 247], [126, 34, 206]],
  [0.88, 3.1, [233, 213, 255], [192, 132, 252]]
] as [number, number, number[], number[]][]) {
  for (const blur of [1.1, 1.05, 1.0, 0.95]) LAYERS.push([base * blur, offset, inner, outer])
}

function flamePath(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, t: number): void {
  const count = TONGUES.length
  const points: [number, number, number, number][] = []
  for (const [position, speed, phase] of TONGUES) {
    const angle = position * Math.PI * 2 - Math.PI / 2
    const up = Math.max(0, -Math.sin(angle)) // 위쪽일수록 1
    const sway = Math.sin(t * speed + phase) * 0.5 + Math.sin(t * speed * 1.9 + phase * 1.7) * 0.25
    const length = radius * (0.22 + 0.85 * up ** 1.5 + 0.16 * sway)
    const tipAngle = angle + 0.1 * Math.sin(t * 1.3 + phase)
    const tx = cx + Math.cos(tipAngle) * (radius + length)
    const ty = cy + Math.sin(tipAngle) * (radius + length) - length * 0.45 * up
    const gapAngle = angle + (Math.PI * 2) / count / 2
    const gx = cx + Math.cos(gapAngle) * radius * 0.98
    const gy = cy + Math.sin(gapAngle) * radius * 0.98
    points.push([tx, ty, gx, gy])
  }
  let [px, py] = [points[points.length - 1][2], points[points.length - 1][3]]
  ctx.beginPath()
  ctx.moveTo(px, py)
  for (const [tx, ty, gx, gy] of points) {
    // 갈래마다 부드러운 곡선 (골짜기 → 끝 → 골짜기)
    ctx.quadraticCurveTo((px + tx) / 2 + (ty - py) * 0.15, (py + ty) / 2, tx, ty)
    ctx.quadraticCurveTo((tx + gx) / 2 - (gy - ty) * 0.15, (ty + gy) / 2, gx, gy)
    px = gx
    py = gy
  }
  ctx.closePath()
}

let raf = 0
let last = 0
const start = performance.now()
const logo = new Image()
logo.src = logoUrl

function draw(now: number): void {
  raf = requestAnimationFrame(draw)
  if (now - last < 33) return // Python 판과 같이 약 30fps
  last = now
  const el = canvas.value
  if (!el) return
  const dpr = window.devicePixelRatio || 1
  if (el.width !== Math.round(side * dpr)) {
    el.width = Math.round(side * dpr)
    el.height = Math.round(side * dpr)
  }
  const ctx = el.getContext('2d')!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, side, side)
  const t = (now - start) / 1000
  const cx = side / 2
  const cy = side / 2 + props.logoSize * 0.06
  const radius = props.logoSize * 0.4
  const pulse = 1 + 0.04 * Math.sin(t * 2.2)

  // 1) 넓고 흐린 보라색 빛
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, (side / 2) * pulse)
  glow.addColorStop(0, 'rgba(168,85,247,0.43)')
  glow.addColorStop(0.35, 'rgba(139,92,246,0.18)')
  glow.addColorStop(0.75, 'rgba(139,92,246,0)')
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.ellipse(side / 2, side / 2, side / 2, side / 2, 0, 0, Math.PI * 2)
  ctx.fill()

  // 2) 불꽃 세 겹, 겹칠수록 밝아지게 더한다.
  ctx.globalCompositeOperation = 'lighter'
  for (const [scale, offset, inner, outer] of LAYERS) {
    flamePath(ctx, cx, cy, radius * scale, t * 1.15 + offset)
    const fill = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * scale * 1.9)
    fill.addColorStop(0.45, `rgba(${inner.join(',')},0.2)`)
    fill.addColorStop(1, `rgba(${outer.join(',')},0)`)
    ctx.fillStyle = fill
    ctx.fill()
  }
  ctx.globalCompositeOperation = 'source-over'

  // 3) 로고
  if (logo.complete && logo.naturalWidth) {
    const s = props.logoSize
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(logo, side / 2 - s / 2, side / 2 - s / 2, s, s)
  }
}

onMounted(() => {
  raf = requestAnimationFrame(draw)
})
onBeforeUnmount(() => cancelAnimationFrame(raf))
</script>

<template>
  <canvas ref="canvas" class="aura" :style="{ width: side + 'px', height: side + 'px' }" />
</template>

<style scoped>
.aura {
  display: block;
}
</style>
