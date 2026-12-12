const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

// 실제 LCU에 쓰지 않고 동일한 TypeScript 모듈을 모의 클라이언트와 실행한다.
function harness() {
  const cache = new Map(),
    reads = new Map(),
    writes = []
  const lcu = {
    get: async (endpoint) => reads.get(endpoint) ?? null,
    request: async (method, endpoint, body) => {
      writes.push({ method, endpoint, body })
      return { ok: true, status: 200, data: endpoint === '/lol-perks/v1/pages' ? { id: 7 } : null }
    }
  }
  function load(file) {
    file = path.resolve(__dirname, '..', file)
    if (!path.extname(file)) file += '.ts'
    if (cache.has(file)) return cache.get(file).exports
    const mod = { exports: {} }
    cache.set(file, mod)
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true }
    }).outputText
    const req = (name) => {
      const resolved = path.resolve(path.dirname(file), name)
      if (name.startsWith('.') && resolved.endsWith(path.join('main', 'lcu'))) return lcu
      if (name.startsWith('.')) return load(resolved)
      return require(name)
    }
    vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(req, mod, mod.exports)
    return mod.exports
  }
  const shared = load('src/main/automation/shared')
  return { load, reads, writes, lcu, settings: shared.settings }
}
function session() {
  return {
    localPlayerCellId: 0,
    myTeam: [
      { cellId: 0, championId: 0, assignedPosition: 'middle' },
      { cellId: 1, championId: 99, championPickIntent: 2 }
    ],
    theirTeam: [],
    actions: [[{ id: 1, actorCellId: 0, type: 'pick', completed: false, isInProgress: true, championId: 0 }]],
    benchEnabled: false,
    benchChampions: [],
    bans: { myTeamBans: [4], theirTeamBans: [] },
    timer: { phase: 'BAN_PICK', adjustedTimeLeftInPhase: 20000, totalTimeInPhase: 20000 }
  }
}
test('SGP 형식을 전적과 상세 화면에 사용할 LCU 형식으로 변환한다', () => {
  const h = harness()
  const sgp = h.load('src/main/sgp')
  const game = sgp.normalize({
    json: {
      gameId: 123,
      gameCreation: 1000,
      participants: [
        {
          participantId: 1,
          puuid: 'a',
          championId: 8,
          spell1Id: 4,
          spell2Id: 14,
          riotIdGameName: '시험',
          riotIdTagline: 'KR1',
          perks: { styles: [] }
        }
      ],
      teams: [{ teamId: 100, win: true, objectives: { tower: { kills: 5 } } }]
    }
  })
  assert.equal(game.gameId, 123)
  assert.equal(game.participants[0].spell1Id, 4)
  assert.equal(game.participantIdentities[0].player.gameName, '시험')
  assert.equal(game.teams[0].towerKills, 5)
  assert.equal(sgp.normalize({ metadata: {} }), null)
})
test('같은 게임의 상대 팀 참가자를 사전 구성 팀으로 잘못 묶지 않는다', () => {
  const h = harness()
  const { premades } = h.load('src/main/ongoingAnalysis')
  const g = (id, team) => ({
    gameId: id,
    participantIdentities: [
      { participantId: 1, player: { puuid: 'a' } },
      { participantId: 2, player: { puuid: 'b' } }
    ],
    participants: [
      { participantId: 1, teamId: 100 },
      { participantId: 2, teamId: team }
    ]
  })
  assert.equal(premades({ a: [g(1, 200)], b: [g(1, 200)] }, 1).length, 0)
  assert.equal(premades({ a: [g(1, 100), g(1, 100)], b: [g(1, 100)] }, 2).length, 0)
  assert.equal(premades({ a: [g(1, 100)], b: [g(1, 100)] }, 1)[0].games, 1)
})
