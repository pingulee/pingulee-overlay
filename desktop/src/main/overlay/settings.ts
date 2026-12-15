/**
 * 오버레이 설정 저장.
 * - 기능 켜기/끄기: %LOCALAPPDATA%\pinglee\features.json (Python 판 feature_settings.py 와 같은 파일·같은 키)
 * - 캡처에서 숨기기·위치 등 Electron 판 전용 값: %LOCALAPPDATA%\pinglee\overlay.json
 *   (Python 판은 features.json 을 쓸 때 모르는 키를 지우므로 따로 둔다.)
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { homedir } from 'os'
import { dirname, join } from 'path'

export const FEATURE_DEFAULTS = {
  spell_overlay: true,
  enemy_ultimate: true,
  ally_ultimate: true,
  item_value: true,
  trinket: true,
  augment_tiers: true
}
export type FeatureKey = keyof typeof FEATURE_DEFAULTS
export type Features = Record<FeatureKey, boolean>

export interface OverlayPrefs {
  capture_protection: boolean
  /** 레이아웃 편집기로 옮긴 위치: 게임 화면 안의 비율(0~1)과 크기 배율. 없으면 미니맵 왼쪽. */
  position: { x: number; y: number } | null
  size: number
}
const PREF_DEFAULTS: OverlayPrefs = { capture_protection: true, position: null, size: 1 }

function folder(): string {
  return join(process.env['LOCALAPPDATA'] || homedir(), process.env['PINGLEE_DATA_NAME'] || 'pinglee')
}

function readJson(path: string): Record<string, unknown> {
  try {
    const data = JSON.parse(readFileSync(path, 'utf-8'))
    return data && typeof data === 'object' ? data : {}
  } catch {
    return {}
  }
}

function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true })
  const temporary = path.replace(/\.json$/, '.tmp')
  writeFileSync(temporary, JSON.stringify(value, null, 2), 'utf-8')
  renameSync(temporary, path)
}

const featuresPath = () => join(folder(), 'features.json')
const prefsPath = () => join(folder(), 'overlay.json')

export function loadFeatures(): Features {
  const values: Features = { ...FEATURE_DEFAULTS }
  for (const [key, value] of Object.entries(readJson(featuresPath())))
    if (key in FEATURE_DEFAULTS && typeof value === 'boolean') values[key as FeatureKey] = value
  return values
}

export function saveFeatures(changes: Partial<Features>): Features {
  const updated = loadFeatures()
  for (const [key, value] of Object.entries(changes))
    if (key in FEATURE_DEFAULTS) updated[key as FeatureKey] = Boolean(value)
  writeJson(featuresPath(), updated)
  return updated
}

export function loadPrefs(): OverlayPrefs {
  const data = readJson(prefsPath())
  const prefs = { ...PREF_DEFAULTS }
  if (typeof data.capture_protection === 'boolean') prefs.capture_protection = data.capture_protection
  const pos = data.position as { x?: unknown; y?: unknown } | null
  if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') prefs.position = { x: pos.x, y: pos.y }
  if (typeof data.size === 'number' && data.size >= 0.5 && data.size <= 2) prefs.size = data.size
  return prefs
}

export function savePrefs(changes: Partial<OverlayPrefs>): OverlayPrefs {
  const updated = { ...loadPrefs(), ...changes }
  writeJson(prefsPath(), updated)
  return updated
}
