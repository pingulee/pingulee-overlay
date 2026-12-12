// 자동화 설정. 저장해 두고 바뀔 때마다 메인 프로세스에 보낸다. (기능은 League Akari, MIT, Copyright (c) 2026 Hanxven 에서 옮김)
import { reactive, computed, watch } from 'vue'
import { lang } from './i18n'
import type { AutomationSettings } from '../../preload/automation'

const KEY = 'pinglee.automation'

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
    autoReply: false,
    autoReplyOnAway: false,
    autoReplyText: ''
  }
}

function load(): Omit<AutomationSettings, 'lang'> {
  const base = defaults()
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (saved && typeof saved === 'object') {
      // 없앤 자동 픽·밴, 챔피언별 룬·주문 설정 값은 버린다
      for (const k of ['pickConfig', 'banConfig', 'champConfig', 'runes', 'spells', 'normalModeEnabled', 'expectedChampions', 'selectTeammateIntendedChampion', 'showIntent', 'pickStrategy', 'lockInDelaySeconds', 'banEnabled', 'bannedChampions', 'banTeammateIntendedChampion', 'banDelaySeconds', 'benchModeEnabled', 'benchExpectedChampions', 'benchSelectFirstAvailableChampion', 'benchHandleTradeEnabled', 'grabDelaySeconds', 'champConfigEnabled', 'runesV2', 'summonerSpells'])
        delete saved[k]
      return { ...base, ...saved }
    }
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
window.addEventListener('storage', e => { if (e.key === KEY && e.newValue) { try { Object.assign(auto, defaults(), JSON.parse(e.newValue)) } catch { /* 무시 */ } } })

// 예전 이름 (설정 화면 등에서 쓰던 것)
export const autoAccept = computed({
  get: () => auto.autoAccept,
  set: (v: boolean) => (auto.autoAccept = v)
})
export const acceptDelay = computed({
  get: () => auto.acceptDelay,
  set: (v: number) => (auto.acceptDelay = v)
})
