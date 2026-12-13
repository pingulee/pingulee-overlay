const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/main/overlay/augmentMatch.ts'), 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
}).outputText
const mod = { exports: {} }
new Function('require', 'module', 'exports', code)(require, mod, mod.exports)
const { matchAugments } = mod.exports
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/augment-select.json'), 'utf8'))
const names = (found) => found.map((f) => f.entry.name)
const WANT = ['대마법사', '무한 반복', '데굴데굴 눈덩이!']

test('증강 선택 창: 이름이 틀리게 읽혀도(무한 반복 → 하 바보) 세 장을 모두 찾는다', () => {
  for (const [size, lines] of Object.entries(fixture.lines)) {
    const [width, height] = size.split('x').map(Number)
    // 실제로 읽힌 줄에 '무한 반복'은 없다: 설명 글로 알아봐야 한다
    assert.ok(!lines.some((l) => l.text === '무한 반복'), size)
    const found = matchAugments(lines, fixture.catalog, height)
    assert.deepEqual(names(found), WANT, size)
    // 카드 가운데(화면의 30.8%·50%·69.2%)와 이름 높이(41.1%)를 짚는다: 패널을 이름 바로 위에 그린다
    const x = found.map((f) => (Math.round(width * 0.18) + f.cx) / width)
    const y = found.map((f) => (Math.round(height * 0.22) + f.cy) / height)
    ;[0.308, 0.5, 0.692].forEach((want, i) => assert.ok(Math.abs(x[i] - want) < 0.012, `${size} x${i} ${x[i]}`))
    y.forEach((v, i) => assert.ok(Math.abs(v - 0.411) < 0.012, `${size} y${i} ${v}`))
    // 이름 줄의 윗단은 가운데보다 조금 위(글자 반 줄)이고, 세 장이 같은 높이다
    found.forEach((f, i) => {
      assert.ok(f.top < f.cy && f.cy - f.top < height * 0.03, `${size} top${i} ${f.top} ${f.cy}`)
      assert.ok(Math.abs(f.top - found[0].top) < height * 0.012, `${size} top${i} ${f.top}`)
    })
  }
})

test('증강 선택 창: 이름 줄이 하나도 안 읽힌 카드는 옆 카드의 높이에 맞춘다', () => {
  const lines = fixture.lines['2560x1440'].filter((l) => !/바보/.test(l.text))
  const found = matchAugments(lines, fixture.catalog, 1440)
  assert.deepEqual(names(found), WANT)
  assert.ok(Math.abs(found[1].cy - found[0].cy) < 1)
  assert.ok(Math.abs(found[1].top - found[0].top) < 1)
})

test('증강 선택 창이 아니면 아무것도 내지 않는다', () => {
  const line = (text, x, y, w = 200, h = 30) => ({ text, x, y, w, h })
  // 평소 화면에 흩어진 글자
  assert.deepEqual(matchAugments([line('아군이 처치되었습니다', 900, 100), line('미니언 생성까지 30초', 880, 160)], fixture.catalog, 1440), [])
  // 증강 이름이 한 줄만 보일 때(채팅·알림 등): 카드가 나란히 둘 이상이어야 한다
  assert.deepEqual(matchAugments([line('대마법사', 300, 260), line('안녕하세요', 900, 700)], fixture.catalog, 1440), [])
  // 이름이 둘이어도 높이가 다르면(나란한 카드가 아니면) 아니다
  assert.deepEqual(matchAugments([line('대마법사', 300, 260), line('데굴데굴 눈덩이!', 1200, 700)], fixture.catalog, 1440), [])
  // 같은 증강이 두 번 읽힌 것은 한 장이다
  assert.deepEqual(matchAugments([line('대마법사', 300, 260), line('대마법사', 1200, 260)], fixture.catalog, 1440), [])
  assert.deepEqual(matchAugments([], fixture.catalog, 1440), [])
  assert.deepEqual(matchAugments([line('대마법사', 300, 260), line('데굴데굴 눈덩이!', 1200, 260)], [], 1440), [])
})

test('이름만 읽혀도(설명 없는 목록) 나란한 두 장이면 찾고, 한두 글자 틀린 이름도 받는다', () => {
  const line = (text, x, y, w = 200, h = 30) => ({ text, x, y, w, h })
  const bare = fixture.catalog.map((e) => ({ name: e.name, tier: e.tier, aliases: [e.name] }))
  assert.deepEqual(names(matchAugments([line('대마법사', 300, 260), line('데굴데굴 눈덩이!', 1200, 260)], bare, 1440)), ['대마법사', '데굴데굴 눈덩이!'])
  assert.deepEqual(names(matchAugments([line('대마볍사', 300, 260), line('데글데굴 눈덩이', 1200, 260)], bare, 1440)), ['대마법사', '데굴데굴 눈덩이!'])
  // 전혀 다른 글자는 받지 않는다
  assert.deepEqual(matchAugments([line('하 바보', 300, 260), line('가나다라', 1200, 260)], bare, 1440), [])
})
