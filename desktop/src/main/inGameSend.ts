/**
 * 게임 채팅 보내기: 단축키를 누르면 정해 둔 문구나 팀 전적 요약을 채팅으로 보낸다.
 * League Akari(MIT, Hanxven)의 in-game-send 를 옮겼다.
 *   - 챔피언 선택·로비: 롤 클라이언트 채팅방으로 한 번에 보낸다 (LCU /lol-chat).
 *   - 게임 중: 게임 창이 맨 앞일 때만 Enter → 글자 입력 → Enter 를 키 입력으로 흉내 낸다 (C++ 애드온 SendInput).
 * Akari 의 프리셋 가운데 고정 문구와 전적 평가(팀 전적 요약)를 옮겼다.
 * 정글 성향·같이 큐 분석·자바스크립트 템플릿은 옮기지 않았다.
 */
import { globalShortcut, ipcMain } from 'electron'
import * as lcu from './lcu'
import * as ongoing from './ongoing'
import { native } from './native'

const VK_RETURN = 13
const KEY_DELAY = 20 // Akari IN_GAME_SEND_ENTER_KEY_INTERNAL_DELAY
const MAX_LINE = 150 // 게임 채팅 한 줄 글자 수에 맞춘 여유 값

export type SummaryTarget = 'friendly' | 'enemy' | 'all'

export interface FixedText {
  id: string
  title: string
  content: string
  shortcut: string | null
}

export interface InGameSendConfig {
  enabled: boolean
  interval: number // 줄 사이 간격(ms)
  cancelShortcut: string | null
  texts: FixedText[]
  summary: {
    shortcuts: Record<SummaryTarget, string | null>
    rank: boolean
    winRate: boolean
    kda: boolean
  }
}

export type SendResult = 'ok' | 'empty' | 'no-target' | 'not-foreground' | 'no-native' | 'cancelled' | 'failed'

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

let config: InGameSendConfig | null = null
let registered: string[] = []
let current: { cancelled: boolean } | null = null

// ---- 챔피언 이름 ----
let championNames: Record<number, string> | null = null
async function champions(): Promise<Record<number, string>> {
  if (championNames) return championNames
  const rows = await lcu.get<{ id: number; name: string }[]>('/lol-game-data/assets/v1/champion-summary.json', 15000)
  const map: Record<number, string> = {}
  for (const r of rows || []) if (r && r.id > 0) map[r.id] = r.name
  if (Object.keys(map).length) championNames = map
  return map
}

// ---- 팀 전적 요약 ----
const SHORT_TIER: Record<string, string> = {
  IRON: 'I', BRONZE: 'B', SILVER: 'S', GOLD: 'G', PLATINUM: 'P', EMERALD: 'E',
  DIAMOND: 'D', MASTER: 'M', GRANDMASTER: 'GM', CHALLENGER: 'C'
}
const DIVISION: Record<string, string> = { I: '1', II: '2', III: '3', IV: '4' }

function rankText(e: lcu.RankEntry | null): string {
  if (!e || !e.tier) return 'Unranked'
  const tier = SHORT_TIER[e.tier] || e.tier
  const division = ['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(e.tier) ? '' : DIVISION[e.division] || e.division
  return `${tier}${division} ${e.lp}LP`
}

export async function summaryLines(target: SummaryTarget): Promise<string[]> {
  const s = config?.summary ?? { rank: true, winRate: true, kda: true }
  const data = await ongoing.teams()
  const groups = Object.values(data.teams)
  const mine = groups.find((g) => g.some((m) => m.puuid === data.myPuuid))
  const members =
    target === 'all' || !mine || groups.length < 2
      ? groups.flat()
      : target === 'friendly'
        ? mine
        : groups.filter((g) => g !== mine).flat()
  const names = await champions()
  const lines: string[] = []
  for (const m of members) {
    if (m.hidden) continue // 랭크 챔피언 선택에서 Riot 이 숨긴 플레이어
    const info = await ongoing.player(m.puuid)
    if (!info) continue
    const champ = m.championId ? names[m.championId] : ''
    const who = champ ? `${champ}(${info.name})` : info.name
    const parts = [who]
    if (s.rank) parts.push(rankText(info.solo))
    if (s.winRate) parts.push(info.winRate != null ? `${info.winRate}% (${info.wins + info.losses})` : '-')
    if (s.kda) parts.push(info.kda != null ? `KDA ${info.kda.toFixed(2)}` : 'KDA -')
    lines.push(parts.join(' | ').slice(0, MAX_LINE))
  }
  return lines
}

// ---- 보내기 ----
async function sendToClientChat(phase: string, lines: string[]): Promise<SendResult> {
  const conversations = await lcu.get<Record<string, any>[]>('/lol-chat/v1/conversations')
  const type = phase === 'ChampSelect' ? 'championSelect' : 'customGame'
  const room = (conversations || []).find((c) => c.type === type)
  if (!room) return 'no-target'
  const res = await lcu.request('POST', `/lol-chat/v1/conversations/${encodeURIComponent(room.id)}/messages`, {
    body: lines.join('\n'),
    type: 'chat'
  })
  return res.ok ? 'ok' : 'failed'
}

async function sendInGame(lines: string[], task: { cancelled: boolean }): Promise<SendResult> {
  const api = native()
  if (!api) return 'no-native'
  if (!api.isGameForeground()) return 'not-foreground'
  const enter = async (): Promise<void> => {
    api.sendKey(VK_RETURN, true)
    await sleep(KEY_DELAY)
    api.sendKey(VK_RETURN, false)
  }
  for (let i = 0; i < lines.length; i++) {
    if (task.cancelled) return 'cancelled'
    // 보내는 중에 다른 창으로 넘어가면 그 창에 글자가 들어가지 않도록 멈춘다.
    if (!api.isGameForeground()) return 'not-foreground'
    await enter()
    await sleep(KEY_DELAY)
    if (task.cancelled) return 'cancelled'
    api.sendString(lines[i].slice(0, MAX_LINE))
    await sleep(KEY_DELAY)
    if (task.cancelled) return 'cancelled'
    await enter()
    if (i !== lines.length - 1) await sleep(config?.interval ?? 65)
  }
  return 'ok'
}

export async function sendLines(raw: string[]): Promise<SendResult> {
  if (current) current.cancelled = true // 보내던 것이 있으면 멈추고 새로 보낸다 (Akari 와 같음)
  const lines = raw.map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim().length > 0)
  if (!lines.length) return 'empty'
  const phase = (await lcu.get<string>('/lol-gameflow/v1/gameflow-phase')) || 'None'
  if (phase === 'ChampSelect' || phase === 'Lobby') return sendToClientChat(phase, lines)
  if (phase !== 'InProgress') return 'no-target'
  const task = { cancelled: false }
  current = task
  try {
    return await sendInGame(lines, task)
  } finally {
    if (current === task) current = null
  }
}

export function cancelSending(): void {
  if (current) current.cancelled = true
}

// ---- 단축키 ----
function unregisterAll(): void {
  for (const acc of registered) globalShortcut.unregister(acc)
  registered = []
}

/** 설정을 적용하고 단축키를 등록한다. 등록하지 못한 단축키 목록을 돌려준다. */
export function configureInGameSend(next: InGameSendConfig): string[] {
  config = next
  unregisterAll()
  if (!next.enabled) return []
  const failed: string[] = []
  const bind = (acc: string | null, run: () => void): void => {
    if (!acc) return
    if (registered.includes(acc)) {
      failed.push(acc) // 같은 단축키를 두 곳에 쓰면 뒤의 것은 등록하지 않는다
      return
    }
    try {
      if (globalShortcut.register(acc, run)) registered.push(acc)
      else failed.push(acc)
    } catch {
      failed.push(acc)
    }
  }
  bind(next.cancelShortcut, cancelSending)
  for (const text of next.texts) bind(text.shortcut, () => void sendLines(text.content.split(/\r?\n/)))
  for (const target of ['friendly', 'enemy', 'all'] as SummaryTarget[]) {
    bind(next.summary.shortcuts[target], () => void summaryLines(target).then(sendLines))
  }
  return failed
}

export function registerInGameSend(): void {
  ipcMain.handle('in-game-send:configure', (_e, c: InGameSendConfig) => configureInGameSend(c))
  ipcMain.handle('in-game-send:summary', (_e, target: SummaryTarget) => summaryLines(target))
  // 설정 화면의 '보내기' 시험 버튼: 핑구리 창이 앞에 있으면 게임 중에는 보내지지 않는다(not-foreground).
  ipcMain.handle('in-game-send:send', (_e, lines: string[]) => sendLines(lines))
}
