// League Akari ongoing-game의 사전 구성 팀 및 팀별 최근 전적 분석.
import * as ongoing from './ongoing'
import { rawHistory } from './players'
import * as lcu from './lcu'
import * as sgp from './sgp'
import { calculateTogetherTimes } from '../shared/akari/team-up-calc'
import { analyzeMatchHistory, analyzeTeamMatchHistory } from '../shared/akari/analysis'
export interface Premade {
  players: string[]
  games: number
}
export function premades(histories: Record<string, any[]>, threshold: number): Premade[] {
  const ids = Object.keys(histories)
  const games = [
    ...new Map(
      Object.values(histories)
        .flat()
        .map((g) => [g.gameId, g])
    ).values()
  ]
  const matches: { id: string; players: string[] }[] = []
  for (const g of games) {
    const groups = new Map<number, string[]>()
    for (const identity of g.participantIdentities || []) {
      const id = identity.player?.puuid
      const participant = g.participants?.find((p: any) => p.participantId === identity.participantId)
      if (!id || !participant || !ids.includes(id)) continue
      const team = participant.stats?.playerSubteamId || participant.teamId
      if (team == null) continue
      const list = groups.get(team) || []
      list.push(id)
      groups.set(team, list)
    }
    for (const [team, players] of groups) matches.push({ id: `${g.gameId}:${team}`, players: [...new Set(players)] })
  }
  return calculateTogetherTimes(matches, ids, threshold).map((g) => ({ players: g.players, games: g.times }))
}
export async function analyze(threshold = 6, count = 20, timelineCount = 2): Promise<any> {
  const data = await ongoing.teams()
  const members = Object.values(data.teams)
    .flat()
    .filter((m) => !m.hidden)
  const histories: Record<string, any[]> = {}
  const profiles: Record<string, any> = {}
  const timelines: Record<number, any> = {}
  // 클라이언트에 요청을 과도하게 몰아넣지 않는다.
  for (let i = 0; i < members.length; i += 2)
    await Promise.all(
      members.slice(i, i + 2).map(async (m) => {
        const [localHistory, info, mastery] = await Promise.all([
          rawHistory(m.puuid),
          ongoing.player(m.puuid),
          lcu.get<any[]>(`/lol-champion-mastery/v1/${encodeURIComponent(m.puuid)}/champion-mastery`)
        ])
        let history = localHistory
        if (!history?.length || history.some((g) => g.participants?.length < 2)) {
          try {
            history = await sgp.history(m.puuid, 0, count)
          } catch {
            /* 로컬 조회 결과 유지 */
          }
        }
        histories[m.puuid] = (history || []).slice(0, Math.max(1, Math.min(100, count)))
        profiles[m.puuid] = {
          analysis: analyzeMatchHistory(
            histories[m.puuid].map((game) => ({ game: game as any, isDetailed: game.participants?.length > 1 })),
            m.puuid
          ),
          name: info?.name || m.puuid,
          tag: info?.tag || '',
          mastery: (mastery || []).sort((a, b) => b.championPoints - a.championPoints).slice(0, 5)
        }
      })
    )
  const recent = [
    ...new Map(
      Object.values(histories)
        .flatMap((games) => games.slice(0, Math.max(0, Math.min(8, timelineCount))))
        .map((g) => [g.gameId, g])
    ).values()
  ]
  for (let i = 0; i < recent.length; i += 2)
    await Promise.all(
      recent.slice(i, i + 2).map(async (g) => {
        let timeline = await lcu.get<any>(`/lol-match-history/v1/game-timelines/${g.gameId}`)
        if (!timeline) {
          try {
            const server = (await sgp.availability()).current
            const raw = await sgp.timeline(g.gameId, server)
            timeline = raw.json || raw
          } catch {
            /* 제공되지 않는 시간선은 생략 */
          }
        }
        if (Array.isArray(timeline?.frames)) timelines[g.gameId] = timeline
      })
    )
  for (const id of Object.keys(profiles))
    profiles[id].analysis = analyzeMatchHistory(
      histories[id].map((game) => ({ game: game as any, isDetailed: game.participants?.length > 1 })),
      id,
      null,
      timelines
    )
  const teams = Object.fromEntries(
    Object.entries(data.teams).map(([key, list]) => {
      const matches = list.flatMap((m) => histories[m.puuid] || [])
      const unique = [...new Map(matches.map((g) => [g.gameId, g])).values()]
      return [
        key,
        {
          members: list.map((m) => m.puuid),
          sampledGames: unique.length,
          summary: analyzeTeamMatchHistory(list.map((m) => profiles[m.puuid]?.analysis).filter(Boolean)),
          premades: premades(
            Object.fromEntries(list.filter((m) => !m.hidden).map((m) => [m.puuid, histories[m.puuid] || []])),
            Math.max(1, Math.min(20, threshold))
          )
        }
      ]
    })
  )
  return { profiles, teams, timelines }
}
