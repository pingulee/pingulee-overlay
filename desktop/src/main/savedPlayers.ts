/**
 * 플레이어 메모·태그와 "만난 적 있음"(같이 했던 판) 기록.
 * League Akari(MIT, Copyright (c) 2026 Hanxven)의 saved-player 묶음(SavedPlayer / EncounteredGame)을 옮겼다.
 * Akari 는 SQLite 에 두지만 핑구리는 %LOCALAPPDATA%\pinglee\players.json 한 파일에 둔다.
 * 기록은 Akari 처럼 내 계정(selfPuuid)별로 나눈다.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'
import * as lcu from './lcu'
import type { Encounter, SavedPlayer } from '../preload/players-types'

type Store = Record<string, Record<string, SavedPlayer>> // selfPuuid → puuid → 기록

const MAX_ENCOUNTERS = 50
const MAX_TAGS = 12
const MAX_NOTE = 2000

function file(): string {
  return join(process.env['LOCALAPPDATA'] || process.cwd(), 'pinglee', 'players.json')
}

let store: Store | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null

function load(): Store {
  if (store) return store
  try {
    store = existsSync(file()) ? (JSON.parse(readFileSync(file(), 'utf-8')) as Store) : {}
  } catch {
    store = {}
  }
  return store
}

function flush(): void {
  if (!store) return
  try {
    mkdirSync(join(file(), '..'), { recursive: true })
    const tmp = file() + '.tmp'
    writeFileSync(tmp, JSON.stringify(store), 'utf-8')
    renameSync(tmp, file())
  } catch {
    /* 무시 */
  }
}

function scheduleSave(): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    flush()
  }, 400)
}

let myPuuidCache: { at: number; puuid: string | null } = { at: 0, puuid: null }
async function selfPuuid(): Promise<string | null> {
  if (myPuuidCache.puuid && Date.now() - myPuuidCache.at < 30000) return myPuuidCache.puuid
  const me = await lcu.get<Record<string, unknown>>('/lol-summoner/v1/current-summoner')
  myPuuidCache = { at: Date.now(), puuid: me?.puuid ? String(me.puuid) : null }
  return myPuuidCache.puuid
}

function bucket(self: string): Record<string, SavedPlayer> {
  const s = load()
  return (s[self] ??= {})
}

function blank(puuid: string): SavedPlayer {
  return { puuid, name: '', tag: '', note: '', tags: [], updatedAt: 0, lastMetAt: null, encounters: [] }
}

// 지금 하고 있는 게임은 "만난 적 있음"에 세지 않는다.
let activeGameId: number | null = null

function view(p: SavedPlayer | undefined): SavedPlayer | null {
  if (!p) return null
  const encounters = activeGameId ? p.encounters.filter((e) => e.gameId !== activeGameId) : p.encounters
  return { ...p, tags: [...p.tags], encounters }
}

export async function get(puuid: string): Promise<SavedPlayer | null> {
  const self = await selfPuuid()
  if (!self) return null
  return view(bucket(self)[puuid])
}

export async function getMany(puuids: string[]): Promise<Record<string, SavedPlayer>> {
  const self = await selfPuuid()
  const out: Record<string, SavedPlayer> = {}
  if (!self) return out
  const b = bucket(self)
  for (const id of puuids) {
    const v = view(b[id])
    if (v) out[id] = v
  }
  return out
}

/** 메모나 태그가 있는 플레이어 목록(최근 수정 순). */
export async function list(): Promise<SavedPlayer[]> {
  const self = await selfPuuid()
  if (!self) return []
  return Object.values(bucket(self))
    .filter((p) => p.note || p.tags.length)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((p) => view(p)!)
}

export async function saveNote(
  puuid: string,
  v: { note: string; tags: string[]; name?: string; tag?: string }
): Promise<SavedPlayer | null> {
  const self = await selfPuuid()
  if (!self || !puuid) return null
  const b = bucket(self)
  const p = b[puuid] || blank(puuid)
  p.note = String(v.note || '').slice(0, MAX_NOTE)
  const tags = (v.tags || []).map((t) => String(t).trim()).filter(Boolean)
  p.tags = [...new Set(tags)].slice(0, MAX_TAGS).map((t) => t.slice(0, 24))
  if (v.name) p.name = v.name
  if (v.tag) p.tag = v.tag
  p.updatedAt = Date.now()
  b[puuid] = p
  // 메모도 태그도 만난 기록도 없으면 지운다.
  if (!p.note && !p.tags.length && !p.encounters.length) delete b[puuid]
  scheduleSave()
  return view(b[puuid])
}

export async function deleteEncounter(puuid: string, gameId: number): Promise<SavedPlayer | null> {
  const self = await selfPuuid()
  if (!self) return null
  const b = bucket(self)
  const p = b[puuid]
  if (!p) return null
  p.encounters = p.encounters.filter((e) => e.gameId !== gameId)
  if (!p.note && !p.tags.length && !p.encounters.length) delete b[puuid]
  scheduleSave()
  return view(b[puuid])
}

// ---- 게임이 시작되면 같이 하는 사람들을 기록한다 (Akari 의 saveEncounteredGame) ----
const IN_GAME = ['GameStart', 'InProgress', 'Reconnect', 'WaitingForStats', 'PreEndOfGame', 'EndOfGame']
let recorded: number | null = null
let timer: ReturnType<typeof setInterval> | null = null

async function tick(): Promise<void> {
  const session = await lcu.get<Record<string, any>>('/lol-gameflow/v1/session')
  const phase: string = session?.phase || 'None'
  const gd = session?.gameData
  if (!IN_GAME.includes(phase) || !gd?.gameId) {
    activeGameId = null
    return
  }
  const gameId = Number(gd.gameId)
  activeGameId = gameId
  if (recorded === gameId) return
  const self = await selfPuuid()
  if (!self) return
  const valid = (m: any): boolean => typeof m?.puuid === 'string' && !!m.puuid && !m.puuid.startsWith('00000000')
  const one: any[] = (gd.teamOne || []).filter(valid)
  const two: any[] = (gd.teamTwo || []).filter(valid)
  if (!one.length && !two.length) return
  recorded = gameId
  const champ: Record<string, number> = {}
  for (const c of gd.playerChampionSelections || []) if (c?.puuid) champ[c.puuid] = c.championId
  const cherry = gd.queue?.type === 'CHERRY'
  const mineInOne = one.some((m) => m.puuid === self)
  const queues = await lcu.loadQueues()
  const queue = queues[Number(gd.queue?.id ?? -1)] || ''
  const selfChampionId = champ[self] || [...one, ...two].find((m) => m.puuid === self)?.championId || null
  const b = bucket(self)
  const now = Math.floor(Date.now() / 1000)
  for (const m of [...one, ...two]) {
    if (m.puuid === self) continue
    const opponent = cherry ? true : one.includes(m) !== mineInOne
    const p = b[m.puuid] || blank(m.puuid)
    if (!p.encounters.some((e) => e.gameId === gameId)) {
      const e: Encounter = {
        gameId,
        queue,
        at: now,
        opponent,
        championId: m.championId || champ[m.puuid] || null,
        selfChampionId
      }
      p.encounters = [e, ...p.encounters].slice(0, MAX_ENCOUNTERS)
    }
    p.lastMetAt = now
    if (!p.name) {
      const s = await lcu.get<Record<string, any>>('/lol-summoner/v2/summoners/puuid/' + m.puuid)
      if (s) {
        p.name = String(s.gameName || '')
        p.tag = String(s.tagLine || '')
      }
    }
    b[m.puuid] = p
  }
  scheduleSave()
}

export function startRecorder(): void {
  if (timer) return
  timer = setInterval(() => void tick().catch(() => undefined), 5000)
}
