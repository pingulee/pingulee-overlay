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
  respawn: async () => ({ isDead: false, timeLeft: 0, totalTime: 0 }),
  updateStatus: async () => ({ state: 'idle', current: '1.0.0', latest: null }),
  overlaySettings: async () => ({
    features: { spell_overlay: true, ally_ultimate: true, item_value: true, augment_tiers: true },
    prefs: { capture_protection: true, position: null, size: 1 }
  }),
  chatOcrState: async () => ({ state: 'idle', learned: false, manual: false }),
  ongoingTeams: async () => ({
    stage: 'champ-select',
    queue: '개인 랭크',
    mapName: '소환사의 협곡',
    myPuuid: 'self',
    teams: {}
  }),
  automation: {
    set: () => {},
    state: async () => ({
      gameflow: { willAcceptAt: -1, willSearchMatchAt: -1, inLobby: false, friendsToBeInvited: [] },
      champions: { error: '', applied: '', upcomingPick: null, upcomingBan: null, upcomingGrab: null }
    }),
    friends: async () => []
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
        sgpAvailability: { current: 'KR', servers: ['KR', 'NA1'] },
        progress: { phase: 'ChampSelect', bench: { enabled: false, champions: [], current: null } },
        lateDodgeState: { armed: false, at: -1, threshold: 2, error: '' },
        friends: [],
        queues: [],
        currentSelection: { myTeam: [], localPlayerCellId: 0 }
      }[action] ?? true
  })
})
contextBridge.exposeInMainWorld('pinglee', api)
