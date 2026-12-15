const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function load(file) {
  const full = path.join(__dirname, '../src/main/overlay', file)
  const code = ts.transpileModule(fs.readFileSync(full, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  }).outputText
  const mod = { exports: {} }
  new Function('require', 'module', 'exports', code)((id) => (id.startsWith('./') ? load(id.slice(2) + '.ts') : require(id)), mod, mod.exports)
  return mod.exports
}
const { parse, rawChampionToDdragon } = load('livedata.ts')
const { GAME } = load('gamedata.ts')

const spell = (id) => ({ displayName: '闪现', rawDisplayName: `GeneratedTip_SummonerSpell_${id}_DisplayName` })
const player = (riotId, team, championName, rawChampionName) => ({
  riotId, team, championName, rawChampionName, level: 1, items: [],
  summonerSpells: { summonerSpellOne: spell('SummonerFlash'), summonerSpellTwo: spell('SummonerHeal') }
})

test('중국어 클라이언트에서도 내부 이름 모양이 다른 세라핀을 알아본다', () => {
  const snap = parse({
    gameData: { gameTime: 63, gameMode: 'PRACTICETOOL', mapNumber: 11 },
    activePlayer: { riotId: '나#KR1' },
    allPlayers: [
      player('나#KR1', 'ORDER', '痛苦之拥', 'game_character_displayname_Evelynn'),
      player('적1#KR1', 'CHAOS', '星籁歌姬', 'Character_Seraphine_Name'),
      player('적2#KR1', 'CHAOS', '寒冰射手', 'game_character_displayname_Ashe')
    ]
  })
  assert.deepEqual(snap.players.map((p) => p.championId), ['Evelynn', 'Seraphine', 'Ashe'])
  assert.deepEqual([snap.players[1].spellD, snap.players[1].spellF], ['SummonerFlash', 'SummonerHeal'])
})

test('모든 챔피언의 내부 이름을 두 모양 모두 풀고, 대소문자가 달라도 같은 챔피언으로 본다', () => {
  for (const id of Object.keys(GAME.champions)) {
    assert.equal(rawChampionToDdragon('game_character_displayname_' + id), id)
    assert.equal(rawChampionToDdragon(`Character_${id}_Name`), id)
  }
  assert.equal(rawChampionToDdragon('game_character_displayname_FiddleSticks'), 'Fiddlesticks')
  assert.equal(rawChampionToDdragon(''), '')
})
