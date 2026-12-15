/**
 * 스펠 체크 앱(핑구리에서 스펠 체크기와 골드 비교만 떼어 낸 앱)의 저장 위치.
 * 다른 모듈은 불러올 때 바로 저장 파일을 읽으므로, lite/index.ts 가 맨 먼저 불러와야 한다.
 * 핑구리와 설정이 섞이지 않게 폴더를 따로 쓴다: %LOCALAPPDATA%\pingulee-spell
 */
import { app } from 'electron'
import { copyFileSync, existsSync, mkdirSync } from 'fs'
import { homedir } from 'os'
import { join } from 'path'

const NAME = 'pingulee-spell'
process.env['PINGLEE_DATA_NAME'] = NAME
app.setName(NAME)
app.setPath('userData', join(app.getPath('appData'), NAME))

// 핑구리에서 이미 학습한 채팅창 위치가 있으면 처음 한 번만 가져온다.
try {
  const root = process.env['LOCALAPPDATA'] || homedir()
  const from = join(root, 'pinglee', 'chat_region.json')
  const to = join(root, NAME, 'chat_region.json')
  if (existsSync(from) && !existsSync(to)) {
    mkdirSync(join(root, NAME), { recursive: true })
    copyFileSync(from, to)
  }
} catch {
  /* 없으면 기본 위치를 쓴다 */
}
