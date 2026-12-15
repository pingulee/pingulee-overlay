const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const zlib = require('node:zlib')
const ts = require('typescript')

// 채팅 알림 읽기(src/main/overlay/chatOcr.ts)를 Electron 없이 불러온다. 화면 찍기·오버레이는 빈 것으로 바꾼다.
function loadChatOcr(entry = 'chatOcr') {
  const cache = new Map()
  const stubs = new Map([
    [path.join('overlay', 'index'), { chatContext: () => null, markFromChat: () => false }],
    [path.join('overlay', 'win32'), {}],
    [path.join('main', 'native'), { native: () => null }]
  ])
  function load(file) {
    if (!path.extname(file)) file += '.ts'
    if (cache.has(file)) return cache.get(file).exports
    const mod = { exports: {} }
    cache.set(file, mod)
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true }
    }).outputText
    const req = (name) => {
      if (name === 'electron') return { BrowserWindow: { getAllWindows: () => [] }, ipcMain: { handle() {}, on() {} } }
      if (!name.startsWith('.')) return require(name)
      const resolved = path.resolve(path.dirname(file), name)
      for (const [tail, stub] of stubs) if (resolved.endsWith(tail)) return stub
      return load(resolved)
    }
    vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(req, mod, mod.exports)
    return mod.exports
  }
  return load(path.resolve(__dirname, '..', 'src/main/overlay', entry))
}

// 게임 화면을 2배로 찍는 것(captureAsync scale 2)을 흉내 낸다.
function upscale2(img) {
  const width = img.width * 2
  const height = img.height * 2
  const data = Buffer.alloc(width * height * 4)
  for (let y = 0; y < height; y++) {
    const fy = Math.min(img.height - 1, y / 2)
    const y0 = Math.floor(fy)
    const y1 = Math.min(img.height - 1, y0 + 1)
    const wy = fy - y0
    for (let x = 0; x < width; x++) {
      const fx = Math.min(img.width - 1, x / 2)
      const x0 = Math.floor(fx)
      const x1 = Math.min(img.width - 1, x0 + 1)
      const wx = fx - x0
      for (let c = 0; c < 4; c++) {
        const p = (yy, xx) => img.data[(yy * img.width + xx) * 4 + c]
        const top = p(y0, x0) * (1 - wx) + p(y0, x1) * wx
        const bottom = p(y1, x0) * (1 - wx) + p(y1, x1) * wx
        data[(y * width + x) * 4 + c] = Math.round(top * (1 - wy) + bottom * wy)
      }
    }
  }
  return { width, height, data }
}

function nativeOcr() {
  try {
    return require(path.resolve(__dirname, '..', 'native/build/Release/pinglee_native.node'))
  } catch {
    return null
  }
}

test('학습한 채팅 영역은 읽을 때 맨 아랫줄까지 내려간다', () => {
  const { readingRegion } = loadChatOcr()
  // 실제로 수동 학습된 4K 영역: 아래 끝이 76.6%라 가장 새 줄(77.1%까지)이 반쯤 잘렸다
  const learned = { x: 0.0251, y: 0.64183, w: 0.24375, h: 0.12444 }
  const padded = readingRegion(learned)
  assert.equal(padded.y, learned.y)
  assert.ok(padded.y + padded.h >= 0.785, `아래 끝 ${padded.y + padded.h}`)
  // 화면 밖으로 나가지 않는다
  const low = readingRegion({ x: 0, y: 0.9, w: 0.3, h: 0.1 })
  assert.ok(low.y + low.h <= 1)
})

test('흐리게 찍힌 "판테온 님이 점멸 사용" 알림을 읽는다', async (t) => {
  const api = nativeOcr()
  if (!api) return t.skip('네이티브 모듈이 없습니다(npm run build:native)')
  // 4K 화면의 채팅창 아래 세 줄(600x110). 2000px 로 줄였다 늘린 화면이라 실제보다 흐리다.
  const small = { width: 600, height: 110, data: zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'fixtures/chat-flash-600x110.bgra.gz'))) }
  const big = upscale2(small)
  const probe = await api.ocrImage(big.data, big.width, big.height, ['ko'])
  if (!probe.some((r) => r.lines.length)) return t.skip('Windows 한국어 글자 인식이 없습니다')

  const { readCaptured, NotificationGate } = loadChatOcr()
  const enemies = [
    { slot: 'e1', championId: 'Ahri', name: '아리', level: 5, spellD: 'SummonerFlash', spellF: 'SummonerDot' },
    { slot: 'e2', championId: 'Pantheon', name: '판테온', level: 5, spellD: 'SummonerFlash', spellF: 'SummonerDot' },
    { slot: 'e3', championId: 'Vi', name: '바이', level: 5, spellD: 'SummonerFlash', spellF: 'SummonerSmite' },
    { slot: 'e4', championId: 'Garen', name: '가렌', level: 5, spellD: 'SummonerFlash', spellF: 'SummonerDot' }
  ]
  const gate = new NotificationGate()
  gate.beginFrame(100, enemies)
  gate.beginFrame(407, enemies) // 6:47, 알림(06:44) 3초 뒤
  const commands = await readCaptured(api, big, big, { gameTime: 407, enemies }, gate)
  assert.deepEqual(commands, [['e2', 'D', 3]])
  // 같은 줄을 다시 읽어도 두 번 표시하지 않는다
  assert.deepEqual(await readCaptured(api, big, big, { gameTime: 408, enemies }, gate), [])
})

test('스펠 글자가 틀리게 읽혀도 그 적이 든 스펠 중 가까운 쪽으로 가린다', () => {
  const { NotificationGate } = loadChatOcr()
  const enemies = [
    { slot: 'e1', championId: 'Pantheon', name: '판테온', level: 5, spellD: 'SummonerFlash', spellF: 'SummonerDot' },
    { slot: 'e2', championId: 'Vi', name: '바이', level: 5, spellD: 'SummonerSmite', spellF: 'SummonerFlash' }
  ]
  const accept = (text, name) => {
    const gate = new NotificationGate()
    gate.beginFrame(100, enemies)
    gate.beginFrame(407, enemies)
    return gate.accept(text, new Set([name]), 407, enemies)
  }
  assert.deepEqual(accept('06:44 판테온님이점멸사용', '판테온'), ['e1', 'D', 3])
  assert.deepEqual(accept('06:44 판테온님이점열사용', '판테온'), ['e1', 'D', 3]) // 멸→열
  assert.deepEqual(accept('06:44 판테온님이점화사용', '판테온'), ['e1', 'F', 3])
  assert.deepEqual(accept('06:44 판테온님이점확사용', '판테온'), ['e1', 'F', 3]) // 화→확
  for (const read of ['점엳', '점믇', '점띋', '점픋', '점뜯']) assert.deepEqual(accept(`06:44 판테온님이${read}사용`, '판테온'), ['e1', 'D', 3], read)
  for (const read of ['점회', '점호', '점와']) assert.deepEqual(accept(`06:44 판테온님이${read}사용`, '판테온'), ['e1', 'F', 3], read)
  assert.deepEqual(accept('06:44 바이님이점띋사용', '바이'), ['e2', 'F', 3]) // 점화가 없으면 '점'으로 충분하다
  assert.equal(accept('06:44 판테온님이점', '판테온'), null) // '점'만으로는 점멸·점화를 못 가린다
  assert.deepEqual(accept('06:44 바이님이점멸사용', '바이'), ['e2', 'F', 3])
  assert.deepEqual(accept('06:44 바이님이강타사용', '바이'), ['e2', 'D', 3])
  assert.equal(accept('06:44 바이님이학살중입니다', '바이'), null)
  assert.equal(accept('06:30 바이님이점멸사용', '바이'), null) // 6초 넘은 알림
})

test('궁 알림은 "님이 R" 까지만 맞으면 받고, R 이 다른 글자로 읽혀도 받는다', () => {
  const { NotificationGate } = loadChatOcr()
  const enemies = [
    { slot: 'e1', championId: 'Lulu', name: '룰루', level: 6, spellD: 'SummonerFlash', spellF: 'SummonerExhaust' },
    { slot: 'e2', championId: 'Vi', name: '바이', level: 5, spellD: 'SummonerSmite', spellF: 'SummonerFlash' }
  ]
  const accept = (text, name = '룰루') => {
    const gate = new NotificationGate()
    gate.beginFrame(100, enemies)
    gate.beginFrame(407, enemies)
    return gate.accept(text, new Set([name]), 407, enemies)
  }
  assert.deepEqual(accept('06:44 룰루님이R사용'), ['e1', 'R', 3])
  assert.deepEqual(accept('06:44 룰루님이R'), ['e1', 'R', 3]) // 뒤가 안 읽혀도
  assert.deepEqual(accept('06:44 룰루님이R사돈'), ['e1', 'R', 3]) // '사용'이 틀리게 읽혀도
  for (const wrong of ['P', 'B', 'K', '日', '尺', 'ㅁ', 'F2']) assert.deepEqual(accept(`06:44 룰루님이${wrong}사용`), ['e1', 'R', 3], wrong)
  assert.deepEqual(accept("06:44 룰루님이,R사용"), ['e1', 'R', 3]) // 앞에 붙은 부스러기
  assert.equal(accept('06:44 룰루님이사용'), null) // 무엇을 썼는지 안 읽힘: 스펠일 수도 있다
  assert.deepEqual(accept('06:44 룰루님이탈진사용'), ['e1', 'F', 3]) // 스펠은 그대로 스펠
  assert.equal(accept('06:44 룰루님이R준비됨'), null) // 준비 안내는 사용이 아니다
  assert.equal(accept('06:44 룰루님이R-30초'), null)
  assert.equal(accept('06:44 바이님이R사용', '바이'), null) // 5레벨은 궁이 없다
})

// ---- 중국어 클라이언트: "无极剑圣使用了闪现" ----
const ZH_ENEMIES = [
  { slot: 'RED_1', championId: 'MasterYi', name: '无极剑圣', level: 6, spellD: 'SummonerFlash', spellF: 'SummonerSmite' },
  { slot: 'RED_2', championId: 'Warwick', name: '祖安怒兽', level: 6, spellD: 'SummonerBarrier', spellF: 'SummonerFlash' },
  { slot: 'RED_3', championId: 'Leona', name: '曙光女神', level: 6, spellD: 'SummonerFlash', spellF: 'SummonerDot' },
  { slot: 'RED_4', championId: 'Fizz', name: '潮汐海灵', level: 6, spellD: 'SummonerFlash', spellF: 'SummonerDot' },
  { slot: 'RED_5', championId: 'Sivir', name: '战争女神', level: 5, spellD: 'SummonerBarrier', spellF: 'SummonerFlash' }
]

/** 읽힌 줄 하나를 그대로 돌려주는 가짜 인식기. target 글자만 빨갛게(red=false 면 파랗게) 칠한 그림과 함께 넣는다. */
async function readZh(line, target, { red = true, time = 205 } = {}) {
  const { readCaptured, NotificationGate } = loadChatOcr()
  const cell = 12
  const img = { width: line.length * cell, height: 20, data: Buffer.alloc(line.length * cell * 20 * 4) }
  const start = line.lastIndexOf(target)
  for (let y = 0; y < 20; y++)
    for (let x = start * cell; x < (start + target.length) * cell; x++) img.data.set(red ? [51, 51, 255, 255] : [255, 180, 20, 255], (y * img.width + x) * 4)
  const asked = new Set()
  const api = {
    ocrImage: async (_d, width, _h, langs) => {
      if (width !== img.width) return [] // 시각 칸만 따로 읽는 것
      langs.forEach((l) => asked.add(l))
      return [{ lang: langs[0], lines: [{ text: line, words: [{ text: line, x: 0, y: 0, w: img.width, h: 20 }] }] }]
    }
  }
  const gate = new NotificationGate()
  gate.beginFrame(100, ZH_ENEMIES)
  gate.beginFrame(time, ZH_ENEMIES)
  const commands = await readCaptured(api, img, img, { gameTime: time, enemies: ZH_ENEMIES }, gate)
  assert.deepEqual([...asked], ['zh-Hans-CN'])
  return commands
}

test('중국판: 피즈 점멸·점화와 다른 적의 스펠 알림을 읽는다', async () => {
  const who = '[03:22]sender(痛苦之拥):'
  assert.deepEqual(await readZh(who + '潮汐海灵使用了闪现', '潮汐海灵'), [['RED_4', 'D', 3]])
  assert.deepEqual(await readZh(who + '潮汐海灵使用了引燃', '潮汐海灵'), [['RED_4', 'F', 3]])
  assert.deepEqual(await readZh(who + '潮汐海灵已使用闪现', '潮汐海灵'), [['RED_4', 'D', 3]])
  assert.deepEqual(await readZh(who + '祖安怒兽使用了屏障', '祖安怒兽'), [['RED_2', 'D', 3]])
})

test('중국판: 배경이 비쳐 글자가 틀리게 읽혀도 가장 가까운 적으로 본다', async () => {
  const who = '03:22sender(痛苦之拥):'
  // 실제 게임 화면에서 이렇게 읽혔다
  for (const name of ['无剑圣', '无极0」圣', '无极剑蟲', '及剑圣']) assert.deepEqual(await readZh(who + name + '使用了闪现', name), [['RED_1', 'D', 3]], name)
  for (const name of ['祖安繆兽', '袒安怒0']) assert.deepEqual(await readZh(who + name + '使用了闪现', name), [['RED_2', 'F', 3]], name)
  assert.deepEqual(await readZh(who + '无剑圣用了.闪现', '无剑圣'), [['RED_1', 'D', 3]])
  assert.deepEqual(await readZh(who + '潮汐海灵使用了丙现', '潮汐海灵'), [['RED_4', 'D', 3]])
  // 보낸 사람의 쌍점이 안 읽혀도 빨간 이름만 본다. 빨간 글자가 앞에 더 있으면 이름 일부만 맞은 것이라 넘긴다
  assert.deepEqual(await readZh('03:22sender潮汐海灵使用了闪现', '潮汐海灵'), [['RED_4', 'D', 3]])
  assert.deepEqual(await readZh('03:22sender口口口海灵使用了闪现', '口口口海灵'), [])
  // 두 적과 똑같이 가까우면(曙光女神·战争女神) 넘긴다
  assert.deepEqual(await readZh(who + '口口女神使用了闪现', '口口女神'), [])
})

test('중국판: 궁은 R 이나 궁 이름으로 알아보고, 사용이 아닌 줄은 받지 않는다', async () => {
  const who = '03:22sender(痛苦之拥):'
  assert.deepEqual(await readZh(who + '潮汐海灵使用了R-巨鲨强袭', '潮汐海灵'), [['RED_4', 'R', 3]])
  assert.deepEqual(await readZh(who + '潮汐海灵使用了巨鲨强袭', '潮汐海灵'), [['RED_4', 'R', 3]])
  assert.deepEqual(await readZh(who + '战争女神使用了R', '战争女神'), []) // 5레벨은 궁이 없다
  assert.deepEqual(await readZh(who + '潮汐海灵使用了', '潮汐海灵'), []) // 무엇을 썼는지 안 읽힘
  assert.deepEqual(await readZh(who + '潮汐海灵使用了闪现', '潮汐海灵', { red: false }), []) // 파란 이름은 아군
  assert.deepEqual(await readZh(who + '潮汐海灵使用了闪现', '潮汐海灵', { time: 215 }), []) // 6초 넘은 알림
  assert.deepEqual(await readZh('03:22sender(潮汐海灵):购买了控制守卫', '潮汐海灵'), [])
  assert.deepEqual(await readZh('03:22sender(潮汐海灵)击杀了战争女神', '战争女神'), [])
})

test('중국판·대만판: 모든 챔피언의 모든 스펠과 궁 알림을 읽는다', async () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/champion-names-zh.json'), 'utf8'))
  const { readCaptured, NotificationGate } = loadChatOcr()
  // [간체(중국), 번체(대만)]
  const labels = {
    SummonerFlash: ['闪现', '閃現'], SummonerTeleport: ['传送', '傳送'], SummonerDot: ['引燃', '點燃'],
    SummonerExhaust: ['虚弱', '虛弱'], SummonerHeal: ['治疗术', '治療'], SummonerHaste: ['幽灵疾步', '鬼步'],
    SummonerBoost: ['净化', '淨化'], SummonerBarrier: ['屏障', '光盾'], SummonerSmite: ['惩戒', '重擊']
  }
  const spells = Object.keys(labels)
  const ids = Object.keys(catalog)
  assert.equal(ids.length, 173)
  const ultSource = fs.readFileSync(path.join(__dirname, '../src/main/overlay/ultNamesZh.ts'), 'utf8')
  const ults = JSON.parse(ultSource.slice(ultSource.indexOf('= {') + 2))
  const read = async (body, name, enemies) => {
    const line = '03:22sender(痛苦之拥):' + body
    const img = { width: line.length * 6, height: 8, data: Buffer.alloc(line.length * 6 * 8 * 4) }
    const start = (line.indexOf(':', 6) + 1) * 6 // 보낸 사람 뒤부터가 적 이름
    for (let y = 0; y < 8; y++) for (let x = start; x < start + name.length * 6; x++) img.data.set([51, 51, 255, 255], (y * img.width + x) * 4)
    const api = { ocrImage: async (_d, w, _h, langs) => (w === img.width ? [{ lang: langs[0], lines: [{ text: line, words: [{ text: line, x: 0, y: 0, w: img.width, h: 8 }] }] }] : []) }
    const gate = new NotificationGate()
    gate.beginFrame(100, enemies)
    gate.beginFrame(205, enemies)
    return readCaptured(api, img, img, { gameTime: 205, enemies }, gate, 'color')
  }
  const failed = []
  for (const [i, id] of ids.entries())
    // 간체 별칭·본명, 번체 본명·별칭
    for (const form of [0, 1, 2, 3]) {
      const tw = form >= 2 ? 1 : 0
      // 나머지 네 적은 목록에서 이어지는 챔피언들
      const team = [0, 1, 2, 3, 4].map((k) => ids[(i + k) % ids.length])
      const name = catalog[id][form]
      for (const [n, spell] of spells.entries()) {
        const other = spells[(n + 1) % spells.length]
        const enemies = team.map((c, k) => ({ slot: 'RED_' + (k + 1), championId: c, name: catalog[c][form], level: 18, spellD: spell, spellF: other }))
        const got = JSON.stringify(await read(name + '使用了' + labels[spell][tw], name, enemies))
        if (got !== '[["RED_1","D",3]]') failed.push([id, name, spell, got])
      }
      const enemies = team.map((c, k) => ({ slot: 'RED_' + (k + 1), championId: c, name: catalog[c][form], level: 18, spellD: 'SummonerFlash', spellF: 'SummonerDot' }))
      for (const tail of ['R', ults[id][tw]]) {
        const got = JSON.stringify(await read(name + '使用了' + tail, name, enemies))
        if (got !== '[["RED_1","R",3]]') failed.push([id, name, tail, got])
      }
    }
  // 궁 체크를 하지 않는 챔피언(timer.ts 의 EXCLUDED_ULTIMATES: 충전·변신·토글 궁)의 궁만 빠진다
  const spellsFailed = failed.filter(([, , kind]) => spells.includes(kind))
  assert.deepEqual(spellsFailed, [])
  assert.deepEqual(
    [...new Set(failed.map(([id]) => id))].sort(),
    ['Anivia', 'Belveth', 'Corki', 'Elise', 'Jayce', 'Karma', 'Kassadin', 'KogMaw', 'Nidalee', 'Quinn', 'Samira', 'Shyvana', 'Teemo', 'Udyr']
  )
})

test('작은 글자에서 시각의 닫는 괄호가 1로 읽혀도 받는다', async () => {
  for (const stamp of ['[03:221', '[03221', '[03•221', '[0322]', '[03:22]'])
    assert.deepEqual(await readZh(stamp + 'sender(痛苦之拥):潮汐海灵使用了闪现', '潮汐海灵'), [['RED_4', 'D', 3]], stamp)
  // 지난 알림이 다른 시각으로 잘못 살아나지 않는다(03:02 를 30:21 로 보던 것)
  assert.deepEqual(await readZh('[03021sender(痛苦之拥):潮汐海灵使用了闪现', '潮汐海灵', { time: 30 * 60 + 24 }), [])
})

// ---- 채팅창 위치·크기: 롤 설정 파일(game.cfg) ----
const CFG = `[General]
Width=3840
[HUD]
GlobalScale=0.0000
ShowTimestamps=1
ChatScale=100
[Chat]
ReplayNativeOffsetX=0.0000
PanelWidthRatio=1.0000
PanelHeightRatio=1.0000
NativeOffsetY=0.6056
NativeOffsetX=0.0185
[ItemShop]
NativeOffsetY=-0.0269
NativeOffsetX=0.0906
[TFTChat]
NativeOffsetX=0.5`

test('롤 설정 파일에서 채팅창 위치·크기를 읽는다', () => {
  const { parseLayout } = loadChatOcr('chatLayout')
  const layout = parseLayout(CFG)
  assert.deepEqual([layout.x, layout.y, layout.widthRatio, layout.heightRatio, layout.timestamps], [0.0185, 0.6056, 1, 1, true])
  // 한 번도 안 옮겼으면 값이 없다
  const untouched = parseLayout(CFG.replace(/NativeOffsetY=0.6056\nNativeOffsetX=0.0185\n/, ''))
  assert.deepEqual([untouched.x, untouched.y], [null, null])
  assert.equal(parseLayout(CFG.replace('ShowTimestamps=1', 'ShowTimestamps=0')).timestamps, false)
  // 옮기거나 크기를 바꾸면 다른 설정으로 보고, 채팅과 상관없는 값은 보지 않는다
  assert.notEqual(parseLayout(CFG.replace('=0.0185', '=0.7000')).signature, layout.signature)
  assert.notEqual(parseLayout(CFG.replace('PanelWidthRatio=1.0000', 'PanelWidthRatio=1.4000')).signature, layout.signature)
  assert.equal(parseLayout(CFG.replace('Width=3840', 'Width=1920')).signature, layout.signature)
  assert.equal(parseLayout('').x, null)
})

test('설정 파일의 위치·크기로 읽을 영역을 정한다', () => {
  const { layoutRegion, readingRegion } = loadChatOcr()
  const { parseLayout } = loadChatOcr('chatLayout')
  const at = (changes, w = 3840, h = 2160) => layoutRegion(parseLayout(Object.entries(changes).reduce((t, [a, b]) => t.replace(a, b), CFG)), w, h)
  // 중국판 실제 설정: 실제로 알림이 읽힌 자리(왼쪽 2.5%, 아래 78.5%)를 담는다
  const real = at({})
  assert.ok(real.x <= 0.0251 && real.x + real.w >= 0.27 && real.y <= 0.6418)
  assert.ok(readingRegion(real).y + readingRegion(real).h >= 0.785)
  assert.deepEqual(layoutRegion(null, 3840, 2160), real) // 설정을 못 읽으면 기본 자리
  // 오른쪽으로 옮긴 채팅창
  const right = at({ 'NativeOffsetX=0.0185': 'NativeOffsetX=0.7200' })
  assert.ok(right.x > 0.6 && right.x <= 0.72 && right.x + right.w <= 1)
  // 크기를 키우면 영역도 커지고, 화면 밖으로는 안 나간다
  const large = at({ 'PanelWidthRatio=1.0000': 'PanelWidthRatio=1.5000', 'PanelHeightRatio=1.0000': 'PanelHeightRatio=1.5000' })
  assert.ok(large.w > real.w * 1.4 && large.h > real.h * 1.4 && large.y + large.h <= 1)
  // 가로로 긴 화면에서는 채팅창이 차지하는 가로 비율이 작다
  assert.ok(at({}, 3440, 1440).w < real.w)
})

test('화면에서 채팅 줄이 모인 곳을 어디서든 찾는다', () => {
  const { chatArea, covers, layoutRegion, readingRegion } = loadChatOcr()
  const line = (x, y, w = 600) => [{ text: '[03:22]', x, y, w: 90, h: 28 }, { text: 'sender', x: x + 100, y, w: w - 100, h: 28 }]
  const found = chatArea([line(2900, 900), line(2900, 945), line(2902, 990, 800), line(2000, 60), line(2901, 990, 500)], 3840, 2160)
  assert.equal(found.lines, 3) // 따로 떨어진 줄은 빼고, 같은 줄을 두 번 읽은 것은 하나로 센다
  const { x, y, w, h } = found.region
  assert.ok(x * 3840 <= 2900 && (x + w) * 3840 >= 3700 && y * 2160 <= 900 && (y + h) * 2160 >= 1018 && x + w <= 1)
  assert.equal(covers(readingRegion(layoutRegion(null, 3840, 2160)), found.region), false)
  assert.equal(covers(readingRegion(found.region), found.region), true)
  assert.equal(chatArea([], 3840, 2160), null)
})
