if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process')
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const result = spawnSync(require('electron'), [__filename], { env, windowsHide: true, stdio: 'inherit' })
  process.exit(result.status ?? 1)
}
const { app, BrowserWindow } = require('electron')
const path = require('path'),
  fs = require('fs')
const output = process.env.PINGLEE_UI_OUTPUT || path.resolve(__dirname, '../../work/ui-smoke')
fs.mkdirSync(output, { recursive: true })
const renderer = path.resolve(__dirname, '../out/renderer/index.html')
app.setPath('userData', path.join(output, 'ui-profile'))
app.disableHardwareAcceleration()
app
  .whenReady()
  .then(async () => {
    const win = new BrowserWindow({
      width: 1120,
      height: 780,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'fixtures/ui-preload.cjs'),
        sandbox: false,
        offscreen: true,
        backgroundThrottling: false
      }
    })
    const errors = []
    win.webContents.on('console-message', (_, level, message) => {
      if (level >= 3) errors.push(message)
    })
    win.webContents.on('render-process-gone', (_, d) => errors.push(d.reason))
    const pause = () => new Promise((r) => setTimeout(r, 350))
    const click = async (text, selector = 'button') => {
      const ok = await win.webContents.executeJavaScript(
        `(()=>{const b=[...document.querySelectorAll(${JSON.stringify(selector)})].find(b=>b.textContent.trim()===${JSON.stringify(text)});if(!b)return false;b.click();return true})()`
      )
      if (!ok) throw Error('버튼 없음: ' + text)
      await pause()
      console.log('확인:', text)
    }
    await win.loadFile(renderer)
    await pause()
    await click('설정')
    await click('자동화')
    fs.writeFileSync(path.join(output, '자동화설정.png'), (await win.webContents.capturePage()).toPNG())
    await click('도구')
    fs.writeFileSync(path.join(output, '도구.png'), (await win.webContents.capturePage()).toPNG())
    await click('진행 중인 게임')
    await pause()
    await pause()
    fs.writeFileSync(path.join(output, '진행중.png'), (await win.webContents.capturePage()).toPNG())
    await click('설정')
    await click('오버레이')
    fs.writeFileSync(path.join(output, '오버레이설정.png'), (await win.webContents.capturePage()).toPNG())
    await click('클라이언트')
    fs.writeFileSync(path.join(output, '클라이언트설정.png'), (await win.webContents.capturePage()).toPNG())
    // 오른쪽 위 아이콘: 테마는 누를 때마다 바뀌고, 언어는 눌러서 고른다. 설정 > 프로그램에는 없다.
    const js = (code) => win.webContents.executeJavaScript(code)
    const must = (ok, what) => {
      if (!ok) throw Error('확인 실패: ' + what)
      console.log('확인:', what)
    }
    await click('프로그램')
    must(!(await js(`[...document.querySelectorAll('.row .title')].some(e=>['언어','테마'].includes(e.textContent.trim()))`)), '설정 > 프로그램에 언어·테마 없음')
    const before = await js(`localStorage.getItem('pinglee.theme') || 'dark'`)
    await js(`document.querySelector('button[title^="테마"]').click()`)
    await pause()
    must((await js(`localStorage.getItem('pinglee.theme')`)) !== before, '테마 아이콘으로 테마 전환')
    fs.writeFileSync(path.join(output, '테마전환.png'), (await win.webContents.capturePage()).toPNG())
    await js(`document.querySelector('button[title^="테마"]').click()`)
    await pause()
    must((await js(`localStorage.getItem('pinglee.theme') || 'dark'`)) === before, '한 번 더 누르면 원래 테마')
    await js(`document.querySelector('button[title="언어"]').click()`)
    await pause()
    fs.writeFileSync(path.join(output, '언어선택.png'), (await win.webContents.capturePage()).toPNG())
    await click('English', '.n-base-select-option')
    must(await js(`[...document.querySelectorAll('.tab')].some(b=>b.textContent.trim()==='Settings')`), '언어 아이콘으로 영어 전환')
    await js(`document.querySelector('button[title="Language"]').click()`)
    await pause()
    await click('한국어', '.n-base-select-option')
    must(await js(`[...document.querySelectorAll('.tab')].some(b=>b.textContent.trim()==='설정')`), '다시 한국어')
    // 오른쪽 위 아이콘은 붙어 있고(서로 4px 안쪽), 마우스를 올리면 기울어진다
    const gaps = await js(`(()=>{const b=[...document.querySelectorAll('.tools .notes-btn')].map(e=>e.getBoundingClientRect());return b.slice(1).map((r,i)=>Math.round(r.left-b[i].right))})()`)
    must(gaps.length === 2 && gaps.every((g) => g >= 0 && g <= 4), '오른쪽 위 아이콘 간격 ' + JSON.stringify(gaps))
    const spot = await js(`(()=>{const r=document.querySelector('button[title^="테마"]').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()`)
    win.webContents.sendInputEvent({ type: 'mouseMove', x: spot.x, y: spot.y })
    await pause()
    const tilted = await js(`getComputedStyle(document.querySelector('button[title^="테마"] svg')).transform`)
    must(tilted !== 'none' && tilted !== 'matrix(1, 0, 0, 1, 0, 0)', '마우스를 올리면 아이콘이 기울어짐 ' + tilted)
    fs.writeFileSync(path.join(output, '아이콘기울임.png'), (await win.webContents.capturePage()).toPNG())
    win.webContents.sendInputEvent({ type: 'mouseMove', x: 300, y: 400 })
    await pause()
    win.setSize(980, 700)
    await win.webContents.executeJavaScript("localStorage.setItem('pinglee.theme','light')")
    console.log(JSON.stringify({ 오류: errors }))
    win.destroy()
    app.exit(errors.length ? 1 : 0)
  })
  .catch((e) => {
    console.error(e)
    app.exit(1)
  })
