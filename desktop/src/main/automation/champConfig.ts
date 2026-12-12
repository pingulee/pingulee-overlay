/**
 * 챔피언 자동 설정: 챔피언을 고르면 미리 정해 둔 룬 페이지와 소환사 주문을 적용한다.
 * League Akari(MIT, Copyright (c) 2026 Hanxven) src/main/shards/auto-champ-config 를 옮긴 것이다.
 *
 * 설정 키: 랭크는 ranked-<포지션> (없으면 ranked-default), 일반은 normal, 그 밖에는 모드별 키.
 */
import * as lcu from '../lcu'
import { settings, tr, prefixed, log, conversationId, chatSend, nameTables, type RunesConfig, type SpellsConfig } from './shared'

export const GAME_MODE_TYPE_MAP: Record<string, string> = {
  CLASSIC: 'normal',
  ARAM: 'aram',
  URF: 'urf',
  NEXUSBLITZ: 'nexusblitz',
  ULTBOOK: 'ultbook'
}

export function resolveKey(
  configs: Record<string, unknown> | undefined,
  gameMode: string,
  queueType: string,
  position: string
): string | null {
  if (gameMode === 'CLASSIC') {
    if (queueType.startsWith('RANKED_')) {
      const key = `ranked-${position}`
      return configs?.[key] ? key : 'ranked-default'
    }
    return 'normal'
  }
  return GAME_MODE_TYPE_MAP[gameMode] ?? null
}

interface Context {
  gameMode: string
  queueType: string
  position: string
}

let prevKey = ''
let announcedFor = ''

async function context(): Promise<Context | null> {
  const [flow, session] = await Promise.all([
    lcu.get<{ gameData?: { queue?: { gameMode?: string; type?: string } } }>('/lol-gameflow/v1/session'),
    lcu.get<{ localPlayerCellId: number; myTeam: { cellId: number; assignedPosition: string }[] }>('/lol-champ-select/v1/session')
  ])
  if (!flow || !session) return null
  const self = session.myTeam.find((p) => p.cellId === session.localPlayerCellId)
  if (!self) return null
  return {
    gameMode: flow.gameData?.queue?.gameMode || '',
    queueType: flow.gameData?.queue?.type || '',
    position: self.assignedPosition || ''
  }
}

async function send(message: string): Promise<void> {
  const chat = await conversationId('championSelect')
  if (chat) await chatSend(chat, prefixed(message), 'celebration')
}

async function applyRunes(championId: number, config: RunesConfig, position: string): Promise<void> {
  const t = await nameTables()
  const name = t.champions.get(championId) || String(championId)
  const pos = position ? tr('pos.' + position) : ''
  const pageName = `[${tr('app')}] ${pos ? `${name} - ${pos}` : name}`
  const params = {
    name,
    position: pos,
    primary: t.styles.get(config.primaryStyleId) || String(config.primaryStyleId),
    sub: t.styles.get(config.subStyleId) || String(config.subStyleId),
    all: config.selectedPerkIds.map((id) => t.perks.get(id) || id).join(', ')
  }
  const page = {
    isRecommendationOverride: false,
    isTemporary: false,
    name: pageName,
    primaryStyleId: config.primaryStyleId,
    selectedPerkIds: config.selectedPerkIds,
    subStyleId: config.subStyleId
  }
  try {
    const inventory = await lcu.get<{ canAddCustomPage?: boolean }>('/lol-perks/v1/inventory')
    let id: number | null = null
    if (inventory?.canAddCustomPage) {
      const added = await lcu.request<{ id: number }>('POST', '/lol-perks/v1/pages/', {
        name: pageName,
        isEditable: true,
        primaryStyleId: String(config.primaryStyleId)
      })
      if (!added.ok || !added.data) throw new Error(added.message)
      id = added.data.id
    } else {
      const pages = await lcu.get<{ id: number }[]>('/lol-perks/v1/pages')
      if (!pages?.length) return
      id = pages[0].id
    }
    const put = await lcu.request('PUT', `/lol-perks/v1/pages/${id}`, { ...page, id })
    if (!put.ok) throw new Error(put.message)
    await lcu.request('PUT', '/lol-perks/v1/currentpage', id)
    await send(tr(pos ? 'cc.runesPos' : 'cc.runes', params))
    log('runes applied', championId)
  } catch (e) {
    log('runes failed', e)
    await send(tr('cc.runesError', { name: pos ? `${name} - ${pos}` : name }))
  }
}

async function applySpells(championId: number, config: SpellsConfig, position: string): Promise<void> {
  const t = await nameTables()
  const name = t.champions.get(championId) || String(championId)
  const pos = position ? tr('pos.' + position) : ''
  const res = await lcu.request('PATCH', '/lol-champ-select/v1/session/my-selection', {
    spell1Id: config.spell1Id,
    spell2Id: config.spell2Id
  })
  if (res.ok) {
    await send(
      tr(pos ? 'cc.spellsPos' : 'cc.spells', {
        name,
        position: pos,
        spell1: t.spells.get(config.spell1Id) || config.spell1Id,
        spell2: t.spells.get(config.spell2Id) || config.spell2Id
      })
    )
  } else {
    log('spells failed', res.message)
    await send(tr('cc.spellsError', { name: pos ? `${name} - ${pos}` : name }))
  }
}

/** 챔피언 선택 채팅방이 생기면 설정해 둔 챔피언 목록을 한 번 알린다. */
async function announce(ctx: Context): Promise<void> {
  const chat = await conversationId('championSelect')
  if (!chat || chat === announcedFor) return
  announcedFor = chat
  const ranked = ctx.queueType.startsWith('RANKED_')
  const key =
    ctx.gameMode === 'CLASSIC' ? (ranked ? `ranked-${ctx.position}` : 'normal') : GAME_MODE_TYPE_MAP[ctx.gameMode] || null
  if (!key) return
  const ids = new Set<number>()
  for (const table of [settings.runes, settings.spells]) {
    for (const [champ, configs] of Object.entries(table)) {
      if (configs[key] || (ranked && configs['ranked-default'])) ids.add(Number(champ))
    }
  }
  const t = await nameTables()
  const names = [...ids].map((id) => t.champions.get(id) || id).slice(0, 16)
  await chatSend(chat, prefixed(names.length ? tr('cc.enabled', { names: names.join(', ') }) : tr('cc.enabledNone')), 'celebration')
}

export function needsTick(): boolean {
  return settings.champConfig
}

export function reset(): void {
  prevKey = ''
  announcedFor = ''
}

export async function tick(phase: string): Promise<void> {
  if (phase !== 'ChampSelect' || !settings.champConfig) {
    if (phase !== 'ChampSelect') reset()
    return
  }
  const championId = await lcu.get<number>('/lol-champ-select/v1/current-champion')
  const ctx = await context()
  if (!ctx) return
  await announce(ctx)
  const key = String(championId || 0)
  if (key === prevKey) return
  prevKey = key
  if (!championId) return
  // 룬과 주문은 각자 포지션 설정이 있는지 따로 본다
  const runesKey = resolveKey(settings.runes[championId], ctx.gameMode, ctx.queueType, ctx.position)
  const spellsKey = resolveKey(settings.spells[championId], ctx.gameMode, ctx.queueType, ctx.position)
  const runes = runesKey ? settings.runes[championId]?.[runesKey] : null
  const spells = spellsKey ? settings.spells[championId]?.[spellsKey] : null
  if (runes) await applyRunes(championId, runes, ctx.position)
  if (spells && spells.spell1Id && spells.spell2Id) await applySpells(championId, spells, ctx.position)
}
