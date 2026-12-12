// 전적·플레이어 화면에서 같이 쓰는 표기
import { lang } from './i18n'

export const TIER_COLORS: Record<string, string> = {
  IRON: '#8c7b75',
  BRONZE: '#c07d4a',
  SILVER: '#9aa4af',
  GOLD: '#e6b54a',
  PLATINUM: '#4fc1b6',
  EMERALD: '#3bd16f',
  DIAMOND: '#8b6cf6',
  MASTER: '#b44be1',
  GRANDMASTER: '#ef4444',
  CHALLENGER: '#f4c874'
}

export function tierName(tier: string, division = ''): string {
  if (!tier) return ''
  const name = tier.charAt(0) + tier.slice(1).toLowerCase()
  return division && !['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(tier) ? `${name} ${division}` : name
}

export function kdaRatio(k: number, d: number, a: number): string {
  if (d === 0) return k + a > 0 ? 'Perfect' : '0.00:1'
  return ((k + a) / d).toFixed(2) + ':1'
}

export function duration(sec: number): string {
  const mm = Math.floor(sec / 60)
  const ss = sec % 60
  return `${mm}:${ss.toString().padStart(2, '0')}`
}

function locale(): string {
  return lang.value === 'ko' ? 'ko-KR' : lang.value === 'zh' ? 'zh-CN' : 'en-US'
}

export function ago(createdSec: number): string {
  const diff = Date.now() / 1000 - createdSec
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' })
  if (diff < 3600) return rtf.format(-Math.round(diff / 60), 'minute')
  if (diff < 86400) return rtf.format(-Math.round(diff / 3600), 'hour')
  if (diff < 86400 * 60) return rtf.format(-Math.round(diff / 86400), 'day')
  return new Date(createdSec * 1000).toLocaleDateString(locale())
}

export function dateTime(sec: number): string {
  return new Date(sec * 1000).toLocaleString(locale(), {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

export function kilo(n: number): string {
  return n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n)
}

export function pct(v: number): string {
  return Math.round(v * 100) + '%'
}
