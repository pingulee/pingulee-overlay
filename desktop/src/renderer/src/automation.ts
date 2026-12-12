// 자동화 설정. 저장해 두고 바뀔 때마다 메인 프로세스에 보낸다. (기능은 League Akari, MIT, Copyright (c) 2026 Hanxven 에서 옮김)
import { reactive, ref, computed, watch, shallowRef } from 'vue'
import { lang } from './i18n'
import type {
  AutomationSettings,
  AutoGameData,
  PickConfig,
  BanConfig
} from '../../preload/automation'

const KEY = 'pinglee.automation'

function emptyPositions(): Record<string, number[]> {
  return { default: [], top: [], jungle: [], middle: [], bottom: [], utility: [] }
}

export function emptyPick(): PickConfig {
  return {
    enabled: false,
    champions: emptyPositions(),
    delaySeconds: 0,
    ignoreIntent: false,
    strategy: 'show-and-lock-in',
    showIntent: false,
    benchSelectFirstAvailableChampion: false,
    benchSwapAccumulatedDelaySeconds: 2.9,
    benchHandleTradeEnabled: false
  }
}

export function emptyBan(): BanConfig {
  return { enabled: false, champions: emptyPositions(), strategy: 'show-and-lock-in', delaySeconds: 0 }
}

function defaults(): Omit<AutomationSettings, 'lang'> {
  return {
    // 예전 자동 수락 설정을 그대로 이어받는다
    autoAccept: localStorage.getItem('pinglee.autoAccept') === 'true',
    acceptDelay: Number(localStorage.getItem('pinglee.acceptDelay') ?? '0') || 0,
    playAgain: false,
    autoReconnect: false,
    autoHonor: false,
    honorStrategy: 'prefer-lobby-member',
    autoMatchmaking: false,
    matchmakingMinMembers: 1,
    matchmakingDelay: 5,
    matchmakingWaitInvitees: true,
    rematchStrategy: 'never',
    rematchFixedDuration: 2,
    autoSkipLeader: false,
    autoHandleInvitations: false,
    rejectInvitationWhenAway: false,
    invitationStrategies: {},
    aramTeamSide: false,
    aramTeamSideVisible: false,
    pickConfig: {},
    banConfig: {},
    champConfig: false,
    runes: {},
    spells: {},
    autoReply: false,
    autoReplyOnAway: false,
    autoReplyText: ''
  }
}

function load(): Omit<AutomationSettings, 'lang'> {
  const base = defaults()
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (saved && typeof saved === 'object') return { ...base, ...saved }
  } catch {
    /* 무시 */
  }
  return base
}

export const auto = reactive(load())

function sync(): void {
  const plain = JSON.parse(JSON.stringify(auto))
  localStorage.setItem(KEY, JSON.stringify(plain))
  // 다른 곳(예전 코드)이 읽던 키도 맞춰 둔다
  localStorage.setItem('pinglee.autoAccept', String(auto.autoAccept))
  localStorage.setItem('pinglee.acceptDelay', String(auto.acceptDelay))
  window.pinglee.automation.set({ ...plain, lang: lang.value })
}

watch([() => auto, lang], sync, { deep: true })
// 앱이 켜질 때 저장된 설정을 바로 적용
sync()

// 예전 이름 (설정 화면 등에서 쓰던 것)
export const autoAccept = computed({
  get: () => auto.autoAccept,
  set: (v: boolean) => (auto.autoAccept = v)
})
export const acceptDelay = computed({
  get: () => auto.acceptDelay,
  set: (v: number) => (auto.acceptDelay = v)
})

export function pickConfig(groupId: string): PickConfig {
  if (!auto.pickConfig[groupId]) auto.pickConfig[groupId] = emptyPick()
  return auto.pickConfig[groupId]
}

export function banConfig(groupId: string): BanConfig {
  if (!auto.banConfig[groupId]) auto.banConfig[groupId] = emptyBan()
  return auto.banConfig[groupId]
}

// ---- 게임 데이터 (챔피언·룬·주문 이름과 아이콘 경로). 클라이언트가 켜져 있어야 받을 수 있다. ----
export const gameData = shallowRef<AutoGameData | null>(null)
export const gameDataLoading = ref(false)

export async function loadGameData(force = false): Promise<void> {
  if ((gameData.value && !force) || gameDataLoading.value) return
  gameDataLoading.value = true
  try {
    gameData.value = (await window.pinglee.automation.gameData()) || gameData.value
  } finally {
    gameDataLoading.value = false
  }
}

export const championNames = computed(() => {
  const map = new Map<number, string>()
  for (const c of gameData.value?.champions || []) map.set(c.id, c.name)
  return map
})

// ---- 아이콘 (data URL) 캐시 ----
const iconCache = reactive(new Map<string, string | null>())
const pending = new Set<string>()

export function assetUrl(path: string | null | undefined): string | null {
  if (!path) return null
  if (iconCache.has(path)) return iconCache.get(path) ?? null
  if (!pending.has(path)) {
    pending.add(path)
    void window.pinglee.automation.asset(path).then((url) => {
      iconCache.set(path, url)
      pending.delete(path)
    })
  }
  return null
}

export function championIconUrl(id: number): string | null {
  const key = 'champ:' + id
  if (iconCache.has(key)) return iconCache.get(key) ?? null
  if (!pending.has(key)) {
    pending.add(key)
    void window.pinglee.championIcon(id).then((url) => {
      iconCache.set(key, url)
      pending.delete(key)
    })
  }
  return null
}
