/**
 * 롤 설정 파일(game.cfg)에서 채팅창 위치·크기를 읽는다. 파일만 읽고 게임 프로세스는 건드리지 않는다.
 *   [Chat] NativeOffsetX/Y : 채팅창 왼쪽 위(게임 화면 안의 비율). 한 번도 안 옮겼으면 없다 → 기본 자리(왼쪽 아래)
 *   [Chat] PanelWidthRatio/PanelHeightRatio : 기본 크기의 몇 배인지
 *   [HUD] ChatScale, GlobalScale : 글자·HUD 크기,  ShowTimestamps : 채팅 시각 표시
 * 한국 서버는 <설치 폴더>\Config, 중국 서버는 <설치 폴더>\Game\Config 에 있다.
 */
import { execFile } from 'child_process'
import { readFileSync, statSync } from 'fs'
import { dirname, join } from 'path'

export interface ChatLayout {
  x: number | null
  y: number | null
  widthRatio: number
  heightRatio: number
  timestamps: boolean
  /** 위치·크기가 같은지 견주는 값. 채팅창을 옮기거나 크기를 바꾸면 달라진다. */
  signature: string
}

export function parseLayout(text: string): ChatLayout {
  const values = new Map<string, string>()
  let section = ''
  for (const line of text.split(/\r?\n/)) {
    const head = /^\s*\[(.+?)\]/.exec(line)
    if (head) section = head[1].toLowerCase()
    else {
      const at = line.indexOf('=')
      if (at > 0) values.set(section + '.' + line.slice(0, at).trim().toLowerCase(), line.slice(at + 1).trim())
    }
  }
  const number = (key: string): number | null => {
    const value = values.get(key)
    return value && Number.isFinite(Number(value)) ? Number(value) : null
  }
  const x = number('chat.nativeoffsetx')
  const y = number('chat.nativeoffsety')
  const moved = x !== null && y !== null && x >= 0 && y >= 0 && x < 1 && y < 1 && (x > 0 || y > 0)
  const ratio = (key: string): number => Math.max(0.3, Math.min(4, number(key) || 1))
  const widthRatio = ratio('chat.panelwidthratio')
  const heightRatio = ratio('chat.panelheightratio')
  return {
    x: moved ? x : null,
    y: moved ? y : null,
    widthRatio,
    heightRatio,
    timestamps: values.get('hud.showtimestamps') !== '0',
    signature: [x ?? '-', y ?? '-', widthRatio, heightRatio, number('hud.chatscale') ?? '-', number('hud.globalscale') ?? '-'].join(',')
  }
}

/** 켜져 있는 롤 클라이언트(게임이 아니라 로비 프로그램)의 실행 파일 경로들 */
function clientPaths(): Promise<string[]> {
  const command =
    "[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new(); Get-CimInstance Win32_Process -Filter \"Name='LeagueClientUx.exe' OR Name='LeagueClient.exe'\" | ForEach-Object ExecutablePath"
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { windowsHide: true, timeout: 8000 }, (error, stdout) =>
      resolve(error ? [] : stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean))
    )
  })
}

function changedAt(path: string): number {
  try {
    return statSync(path).mtimeMs
  } catch {
    return 0
  }
}

let file = ''
let readAt = 0
let layout: ChatLayout | null = null
let searchAt = 0
let searching: Promise<void> | null = null

async function search(): Promise<void> {
  const roots = (await clientPaths()).map((p) => dirname(p))
  let files = roots.flatMap((r) => [join(r, 'Config', 'game.cfg'), join(r, '..', 'Game', 'Config', 'game.cfg')])
  // 게임 중 클라이언트를 닫는 설정이면 프로세스가 없다: 기본 설치 폴더를 본다
  if (!files.some(changedAt))
    files = ['C:', 'D:', 'E:'].map((d) => join(d + '\\', 'Riot Games', 'League of Legends', 'Config', 'game.cfg'))
  // 롤이 둘 깔려 있으면 게임을 켤 때 고쳐 쓴, 가장 최근 것이 지금 게임의 설정이다
  const found = files.filter(changedAt).sort((a, b) => changedAt(b) - changedAt(a))[0]
  if (found && found !== file) {
    file = found
    readAt = 0
  }
}

/** 새 게임이 시작되면 부른다: 다른 롤(한국·중국)을 켰을 수 있으니 설정 파일을 다시 찾는다. */
export function forgetLayout(): void {
  file = ''
  layout = null
  searchAt = 0
}

/** 지금 롤의 채팅창 설정. 파일을 못 찾으면 null(1분 뒤 다시 찾는다). 파일이 바뀌면 다시 읽는다. */
export async function chatLayout(): Promise<ChatLayout | null> {
  if (!file && !searching && Date.now() - searchAt > 60_000) {
    searchAt = Date.now()
    searching = search().finally(() => (searching = null))
  }
  if (!file && searching) await searching
  const at = file ? changedAt(file) : 0
  if (!at) return layout
  if (at !== readAt) {
    try {
      layout = parseLayout(readFileSync(file, 'utf-8'))
      readAt = at
    } catch {
      /* 게임이 쓰는 중이면 다음에 다시 읽는다 */
    }
  }
  return layout
}
