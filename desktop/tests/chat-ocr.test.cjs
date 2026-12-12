const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const zlib = require('node:zlib')
const ts = require('typescript')

// 채팅 알림 읽기(src/main/overlay/chatOcr.ts)를 Electron 없이 불러온다. 화면 찍기·오버레이는 빈 것으로 바꾼다.
function loadChatOcr() {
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
  return load(path.resolve(__dirname, '..', 'src/main/overlay/chatOcr'))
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

