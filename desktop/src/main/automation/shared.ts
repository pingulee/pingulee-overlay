/**
 * 자동화 공용: 설정 모양, 기본값, 채팅으로 보내는 문구(ko/en/zh), LCU 채팅 도우미.
 *
 * 자동화 기능 전체는 League Akari(https://github.com/Hanxven/LeagueAkari, MIT 라이선스,
 * Copyright (c) 2026 Hanxven)의 auto-gameflow / auto-misc 를
 * 핑구리 구조(mobx 대신 주기적 조회)에 맞춰 옮긴 것이다.
 */
import * as lcu from '../lcu'

export type Lang = 'ko' | 'en' | 'zh'

export type HonorStrategy =
  | 'prefer-lobby-member'
  | 'only-lobby-member'
  | 'all-member'
  | 'all-member-including-opponent'
  | 'opt-out'

export type RematchStrategy = 'never' | 'fixed-duration' | 'estimated-duration'
export interface AutomationSettings {
  lang: Lang
  // 게임 흐름
  autoAccept: boolean
  acceptDelay: number
  playAgain: boolean
  autoReconnect: boolean
  autoHonor: boolean
  honorStrategy: HonorStrategy
  autoMatchmaking: boolean
  matchmakingMinMembers: number
  matchmakingDelay: number
  matchmakingWaitInvitees: boolean
  rematchStrategy: RematchStrategy
  rematchFixedDuration: number
  autoSkipLeader: boolean
  autoHandleInvitations: boolean
  rejectInvitationWhenAway: boolean
  invitationStrategies: Record<string, string>
  aramTeamSide: boolean
  aramTeamSideVisible: boolean
  // 기타
  autoReply: boolean
  autoReplyOnAway: boolean
  autoReplyText: string
}

export const DEFAULT_SETTINGS: AutomationSettings = {
  lang: 'ko',
  autoAccept: false,
  acceptDelay: 0,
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

export const settings: AutomationSettings = { ...DEFAULT_SETTINGS }

type Texts = Record<string, string>
const TEXT: Record<Lang, Texts> = {
  ko: {
    app: '핑구리',
    'mm.canceled': '자동 매칭을 취소했습니다',
    'mm.canceled.waiting-for-invitees': '자동 매칭 취소: 초대한 사람을 기다리는 중',
    'mm.canceled.not-the-leader': '자동 매칭 취소: 방장이 아닙니다',
    'mm.canceled.waiting-for-penalty-time': '자동 매칭 취소: 대기 페널티 시간을 기다리는 중',
    'mm.in': '{seconds}초 뒤 자동으로 매칭을 시작합니다',
    'skipLeader': '방장을 넘기는 중입니다',
    'aram.1': '우리 팀은 블루(왼쪽 아래) 진영입니다',
    'aram.2': '우리 팀은 레드(오른쪽 위) 진영입니다',
    'invite.sent': '{name} 님에게 초대를 보냈습니다',
    'cc.spells': '{name} 소환사 주문을 [{spell1}] [{spell2}](으)로 바꿨습니다',
    'cc.spellsPos': '{name} - {position} 소환사 주문을 [{spell1}] [{spell2}](으)로 바꿨습니다',
    'cc.spellsError': '{name} 소환사 주문을 바꾸지 못했습니다',
    'cc.runes': '{name} 룬을 {primary} / {sub} ({all})(으)로 바꿨습니다',
    'cc.runesPos': '{name} - {position} 룬을 {primary} / {sub} ({all})(으)로 바꿨습니다',
    'cc.runesError': '{name} 룬을 바꾸지 못했습니다',
    'cc.enabled': '챔피언 자동 설정이 켜져 있습니다. 설정한 챔피언: {names}',
    'cc.enabledNone': '챔피언 자동 설정이 켜져 있지만 설정한 챔피언이 없습니다',
    'pos.top': '탑',
    'pos.jungle': '정글',
    'pos.middle': '미드',
    'pos.bottom': '원딜',
    'pos.utility': '서포터'
  },
  en: {
    app: 'pinglee',
    'mm.canceled': 'Auto matchmaking canceled',
    'mm.canceled.waiting-for-invitees': 'Auto matchmaking canceled, waiting for invitees',
    'mm.canceled.not-the-leader': 'Auto matchmaking canceled, you are not the party leader',
    'mm.canceled.waiting-for-penalty-time': 'Auto matchmaking canceled, waiting for the penalty timer',
    'mm.in': 'Auto matchmaking in {seconds} seconds',
    'skipLeader': 'Passing party leadership',
    'aram.1': 'Your team is on the blue side (bottom left)',
    'aram.2': 'Your team is on the red side (top right)',
    'invite.sent': 'Invitation sent to {name}',
    'cc.spells': '{name} summoner spells set to [{spell1}] [{spell2}]',
    'cc.spellsPos': '{name} - {position} summoner spells set to [{spell1}] [{spell2}]',
    'cc.spellsError': 'Failed to set summoner spells for {name}',
    'cc.runes': '{name} runes set to {primary} / {sub} ({all})',
    'cc.runesPos': '{name} - {position} runes set to {primary} / {sub} ({all})',
    'cc.runesError': 'Failed to set runes for {name}',
    'cc.enabled': 'Auto champion setup is on. Configured champions: {names}',
    'cc.enabledNone': 'Auto champion setup is on, but no champion is configured',
    'pos.top': 'Top',
    'pos.jungle': 'Jungle',
    'pos.middle': 'Mid',
    'pos.bottom': 'Bot',
    'pos.utility': 'Support'
  },
  zh: {
    app: 'pinglee',
    'mm.canceled': '已取消自动匹配',
    'mm.canceled.waiting-for-invitees': '已取消自动匹配：正在等待受邀玩家',
    'mm.canceled.not-the-leader': '已取消自动匹配：你不是房主',
    'mm.canceled.waiting-for-penalty-time': '已取消自动匹配：正在等待惩罚计时',
    'mm.in': '{seconds} 秒后自动开始匹配',
    'skipLeader': '正在移交房主',
    'aram.1': '我方位于蓝色方（左下）',
    'aram.2': '我方位于红色方（右上）',
    'invite.sent': '已向 {name} 发送邀请',
    'cc.spells': '{name} 的召唤师技能已设为 [{spell1}] [{spell2}]',
    'cc.spellsPos': '{name} - {position} 的召唤师技能已设为 [{spell1}] [{spell2}]',
    'cc.spellsError': '无法设置 {name} 的召唤师技能',
    'cc.runes': '{name} 的符文已设为 {primary} / {sub}（{all}）',
    'cc.runesPos': '{name} - {position} 的符文已设为 {primary} / {sub}（{all}）',
    'cc.runesError': '无法设置 {name} 的符文',
    'cc.enabled': '已开启英雄自动配置，已配置的英雄：{names}',
    'cc.enabledNone': '已开启英雄自动配置，但没有配置任何英雄',
    'pos.top': '上单',
    'pos.jungle': '打野',
    'pos.middle': '中单',
    'pos.bottom': '下路',
    'pos.utility': '辅助'
  }
}

export function tr(key: string, params?: Record<string, string | number>): string {
  let text = TEXT[settings.lang]?.[key] ?? TEXT.en[key] ?? key
  if (params) for (const [k, v] of Object.entries(params)) text = text.split(`{${k}}`).join(String(v))
  return text
}

export function prefixed(message: string): string {
  return `[${tr('app')}] ${message}`
}

export function log(...args: unknown[]): void {
  console.log('[automation]', ...args)
}

// ---- 채팅 ----
export interface Conversation {
  id: string
  type: string
  lastMessage?: { id: string; type: string; fromSummonerId?: number; fromId?: string; body?: string } | null
}

export async function conversations(): Promise<Conversation[]> {
  return (await lcu.get<Conversation[]>('/lol-chat/v1/conversations')) || []
}

export async function conversationId(kind: 'customGame' | 'championSelect'): Promise<string | null> {
  const list = await conversations()
  const found = list.find((c) => c.type === kind && (kind !== 'championSelect' || c.id.includes('lol-champ-select')))
  return found?.id ?? null
}

/** type 'celebration' 은 나에게만 보이는 시스템 알림처럼 표시된다. */
export async function chatSend(id: string, message: string, type = 'chat'): Promise<boolean> {
  const res = await lcu.request('POST', `/lol-chat/v1/conversations/${encodeURIComponent(id)}/messages`, {
    body: message,
    type
  })
  return res.ok
}

// ---- 게임 데이터 이름 표 (채팅 문구에 쓰는 이름) ----
interface Named {
  id: number
  name: string
}
let names: { champions: Map<number, string>; spells: Map<number, string>; perks: Map<number, string>; styles: Map<number, string> } | null = null

export async function nameTables(): Promise<NonNullable<typeof names>> {
  if (names && names.champions.size) return names
  const [champions, spells, perks, styles] = await Promise.all([
    lcu.get<Named[]>('/lol-game-data/assets/v1/champion-summary.json'),
    lcu.get<Named[]>('/lol-game-data/assets/v1/summoner-spells.json'),
    lcu.get<Named[]>('/lol-game-data/assets/v1/perks.json'),
    lcu.get<{ styles: Named[] }>('/lol-game-data/assets/v1/perkstyles.json')
  ])
  const toMap = (rows: Named[] | null | undefined): Map<number, string> =>
    new Map((rows || []).map((r) => [Number(r.id), String(r.name)]))
  names = { champions: toMap(champions), spells: toMap(spells), perks: toMap(perks), styles: toMap(styles?.styles) }
  return names
}

export function clearNameTables(): void {
  names = null
}

export async function championName(id: number): Promise<string> {
  const t = await nameTables()
  return t.champions.get(id) || String(id)
}

export function randomInt(min: number, maxExclusive: number): number {
  return Math.floor(Math.random() * (maxExclusive - min)) + min
}

export function sample<T>(list: T[], count: number): T[] {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1)
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy.slice(0, Math.max(0, count))
}
