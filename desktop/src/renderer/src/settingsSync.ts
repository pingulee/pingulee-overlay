/**
 * 계정별 설정 동기화 (렌더러 쪽).
 * - 앱 창이 뜨기 전에 서버에 저장된 내 설정을 받아 이 컴퓨터에 적용한다(다른 컴퓨터에서 바꾼 게 더 새로울 때).
 * - 그 뒤로는 5초마다 설정을 살펴, 바뀐 채로 한 번 더 그대로면(입력이 끝났으면) 서버에 올린다.
 * 대상: 앱 저장소의 pinglee.* 값 전부와 오버레이 기능·위치·크기. 컴퓨터마다 다른 값(윈도우 시작 시 실행)은 뺀다.
 */
const SYNC_AT = 'pinglee.syncAt' // '계정ID:서버 시각' 마지막으로 맞춘 때
const DIRTY = 'pinglee.syncDirty' // '계정ID' 올리지 못한 변경이 있음
const SKIP = new Set([SYNC_AT, DIRTY, 'pinglee.autostart'])

interface Snapshot {
  v: 1
  local: Record<string, string>
  overlay: { features: unknown; prefs: unknown }
}

function localValues(): Record<string, string> {
  const out: Record<string, string> = {}
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key || !key.startsWith('pinglee.') || SKIP.has(key)) continue
    out[key] = localStorage.getItem(key) ?? ''
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)))
}

async function snapshot(): Promise<Snapshot> {
  const o = await window.pinglee.overlaySettings()
  return { v: 1, local: localValues(), overlay: { features: o.features, prefs: o.prefs } }
}

function stamp(key: string): { account: string; value: string } | null {
  const raw = localStorage.getItem(key)
  if (!raw) return null
  const i = raw.indexOf(':')
  return i < 0 ? { account: raw, value: '' } : { account: raw.slice(0, i), value: raw.slice(i + 1) }
}

async function apply(s: Snapshot): Promise<void> {
  if (!s || s.v !== 1 || typeof s.local !== 'object') return
  for (const key of Object.keys(localValues())) localStorage.removeItem(key)
  for (const [key, value] of Object.entries(s.local))
    if (key.startsWith('pinglee.') && !SKIP.has(key) && typeof value === 'string') localStorage.setItem(key, value)
  if (s.overlay?.features && typeof s.overlay.features === 'object')
    await window.pinglee.setOverlayFeatures(s.overlay.features as never)
  if (s.overlay?.prefs && typeof s.overlay.prefs === 'object') await window.pinglee.setOverlayPrefs(s.overlay.prefs as never)
}

let account = ''
let lastPushed = ''
let pending = ''
let pushing = false

async function push(text: string): Promise<void> {
  if (pushing) return
  pushing = true
  try {
    const res = await window.pinglee.syncPush(JSON.parse(text))
    if (res) {
      account = res.account
      lastPushed = text
      localStorage.setItem(SYNC_AT, `${res.account}:${res.updatedAt}`)
      localStorage.removeItem(DIRTY)
    }
  } finally {
    pushing = false
  }
}

/** 앱 창을 띄우기 전에 한 번. 받지 못하면(오프라인 등) 이 컴퓨터 설정 그대로 간다. 최대 5초. */
export async function pullBeforeStart(): Promise<void> {
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), 5000))
  const res = await Promise.race([Promise.resolve().then(() => window.pinglee.syncPull()).catch(() => null), timeout])
  if (!res) return
  account = res.account
  const synced = stamp(SYNC_AT)
  const syncedAt = synced?.account === res.account ? Number(synced.value) || 0 : 0
  const dirty = stamp(DIRTY)?.account === res.account
  if (res.settings && res.updatedAt > syncedAt) {
    // 다른 곳에서 바꾼 설정이 더 새롭다
    await apply(res.settings as unknown as Snapshot)
    localStorage.setItem(SYNC_AT, `${res.account}:${res.updatedAt}`)
    localStorage.removeItem(DIRTY)
    lastPushed = JSON.stringify(await snapshot())
  } else if (res.settings && !dirty) {
    lastPushed = JSON.stringify(await snapshot())
  }
  // 서버에 아무것도 없거나 올리지 못한 변경이 있으면 lastPushed 가 비어 있어 곧 올라간다
}

/** 앱 창이 뜬 뒤: 바뀐 설정을 서버에 올린다. */
export function watchChanges(): void {
  setInterval(async () => {
    if (!account || pushing) return
    let text: string
    try {
      text = JSON.stringify(await snapshot())
    } catch {
      return
    }
    if (text === lastPushed) {
      pending = ''
      return
    }
    localStorage.setItem(DIRTY, account)
    if (text === pending) await push(text)
    else pending = text
  }, 5000)
}
