const { contextBridge } = require('electron')
const api = {}
for (const name of [
  'minimize',
  'toggleMaximize',
  'close',
  'isMaximized',
  'onMaximizedChange',
  'setMinimizeToTray',
  'setTrayLabels',
  'setAutostart',
  'setAutoUpdate',
  'onUpdateStatus',
  'lcuSetDisconnected',
  'onRespawn',
  'setAutomation',
  'onChatLearn'
])
  api[name] = () => () => {}
Object.assign(api, {
  discordProfile: async () => ({
    profile: { id: 'test', name: '화면 검증', username: 'test' },
    access: 'ok',
    avatar: null
  }),
  lcuStatus: async () => ({
    connected: true,
    phase: 'ChampSelect',
    me: { puuid: 'self', name: '화면 검증', tag: 'KR1', level: 100, region: 'KR', xp: 50, icon: null },
    solo: null,
    flex: null
  }),
  listClients: async () => [],
  setTerminateShortcut: async () => true,
  setOngoingWindow: async () => true,
  setInGameSend: async () => [],
  getSettingsLock: async () => false,
  getAutostart: async () => false,
  respawn: async () => ({ isDead: false, timeLeft: 0, totalTime: 0 }),
  updateStatus: async () => ({ state: 'idle', current: '1.0.0', latest: null }),
  ongoingPlayer: async (puuid) => {
    const tiers = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER']
    const i = Number(puuid.slice(1)) || 0
    const rank = (t) => ({ tier: t, division: i >= 7 ? '' : ['I', 'II', 'III', 'IV'][i % 4], lp: 40 + i, wins: 10, losses: 8 })
    return { puuid, name: '플레이어' + i, tag: 'KR1', level: 100, icon: null, privacy: false, solo: rank(tiers[i]), flex: i % 3 ? rank(tiers[9 - i]) : null, matches: [], winRate: 55, wins: 10, losses: 8, kda: 3 }
  },
  syncPull: async () => null,
  syncPush: async () => null,
  overlaySettings: async () => ({
    features: { spell_overlay: true, ally_ultimate: true, item_value: true, augment_tiers: true },
    prefs: { capture_protection: true, position: null, size: 1 }
  }),
  chatOcrState: async () => ({ state: 'idle', learned: false, manual: false, config: true, timestampsOff: false }),
  ongoingTeams: async () => ({
    stage: 'champ-select',
    queue: '개인 랭크',
    mapName: '소환사의 협곡',
    myPuuid: 'self',
    teams: {
      ORDER: [0, 1, 2, 3, 4].map((i) => ({ puuid: 'p' + i, championId: null, position: null })),
      CHAOS: [5, 6, 7, 8, 9].map((i) => ({ puuid: 'p' + i, championId: null, position: null }))
    }
  }),
  automation: {
    set: () => {},
    state: async () => ({ gameflow: { willAcceptAt: -1 } })
  },
  players: {
    history: async () => ({ connected: true, matches: [], more: false }),
    profile: async () => null,
    savedList: async () => [],
    saved: async () => null,
    summary: async () => null
  },
  toolkit: async (action) => ({
    ok: true,
    data:
      {
        champions: [
          { id: 103, name: '아리' },
          { id: 8, name: '블라디미르' },
          { id: 9, name: '피들스틱' }
        ],
        progress: { phase: 'ChampSelect' },
        friends: [],
        currentSelection: { myTeam: [], localPlayerCellId: 0 }
      }[action] ?? true
  })
})
contextBridge.exposeInMainWorld('pinglee', api)
