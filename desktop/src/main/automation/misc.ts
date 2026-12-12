/**
 * 자동 답장: 1:1 채팅으로 새 메시지가 오면 정해 둔 문구로 답한다. ('자리 비움일 때만' 선택 가능)
 * League Akari(MIT, Copyright (c) 2026 Hanxven) src/main/shards/auto-misc 의 자동 답장을 옮긴 것이다.
 * 이벤트 대신 2초마다 대화방 목록의 마지막 메시지를 보고, 앱을 켠 뒤 처음 본 메시지에는 답하지 않는다.
 */
import * as lcu from '../lcu'
import { settings, log, conversations, chatSend } from './shared'

const lastSeen = new Map<string, string>()
let me: { summonerId?: number; id?: string; availability?: string } | null = null
let lastRun = 0

export function needsTick(): boolean {
  return settings.autoReply && Boolean(settings.autoReplyText)
}

export function reset(): void {
  lastSeen.clear()
  me = null
}

export async function tick(): Promise<void> {
  if (!needsTick()) {
    lastSeen.clear()
    return
  }
  if (Date.now() - lastRun < 2000) return
  lastRun = Date.now()
  me = await lcu.get<{ summonerId?: number; id?: string; availability?: string }>('/lol-chat/v1/me')
  if (!me) return
  const list = await conversations()
  for (const c of list) {
    if (c.type !== 'chat' || !c.lastMessage) continue
    const msg = c.lastMessage
    const prev = lastSeen.get(c.id)
    lastSeen.set(c.id, msg.id)
    if (prev === undefined || prev === msg.id) continue
    if (msg.type !== 'chat') continue
    const fromMe = (me.summonerId && msg.fromSummonerId === me.summonerId) || (me.id && msg.fromId === me.id)
    if (fromMe) continue
    if (settings.autoReplyOnAway && me.availability !== 'away') continue
    const ok = await chatSend(c.id, settings.autoReplyText)
    log('auto reply', c.id, ok)
  }
}
