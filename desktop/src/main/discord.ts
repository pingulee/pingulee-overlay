/**
 * Discord 로그인 (OAuth2 implicit grant, 비밀 키 없이) — Python 판 discord_auth.py와 동일.
 *
 * 흐름:
 * 1. 127.0.0.1:53134 에 잠깐 로컬 서버를 띄운다.
 * 2. 기본 브라우저로 Discord 승인 페이지를 연다.
 * 3. 승인하면 .../callback#access_token=... 으로 돌아오고, 콜백 페이지 스크립트가 /token 으로 넘긴다.
 * 4. 토큰으로 내 프로필(이름·아바타)만 읽고, 토큰은 저장하지 않는다.
 *    프로필은 %LOCALAPPDATA%\pinglee\discord.json (Python 판과 같은 경로·같은 서명).
 */
import { shell } from 'electron'
import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'http'
import { createHmac, timingSafeEqual, randomBytes } from 'crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'fs'
import { join, dirname } from 'path'

const CLIENT_ID = '1581245307658961038' // Discord 앱 'pingulee overlay' Client ID (공개 값)
const REDIRECT_PORT = 53134
const REDIRECT_URI = `http://127.0.0.1:${REDIRECT_PORT}/callback`
const SCOPES = 'identify'
const API = 'https://discord.com/api/v10'

// Python app_secret._LOGIN_KEY 와 동일해야 기존 로그인이 그대로 인정된다.
const LOGIN_KEY = Buffer.from('pinglee/pingulee-overlay::login-signature::v1::b7Q2m9Xr4Lp8', 'utf-8')

export interface DiscordProfile {
  id: string
  name: string
  username: string
  avatar: string | null
  sig?: string
}

function localAppData(): string {
  return process.env['LOCALAPPDATA'] || process.cwd()
}

function profilePath(): string {
  return join(localAppData(), 'pinglee', 'discord.json')
}

function avatarPath(): string {
  return join(localAppData(), 'pinglee', 'discord-avatar.png')
}

/** Python json.dumps(core, ensure_ascii=False, sort_keys=True) 와 같은 문자열을 만든다. */
function pythonJson(core: Record<string, string | null>): string {
  const keys = Object.keys(core).sort()
  const parts = keys.map((k) => `${JSON.stringify(k)}: ${JSON.stringify(core[k] ?? null)}`)
  return `{${parts.join(', ')}}`
}

function signature(profile: DiscordProfile): string {
  const core: Record<string, string | null> = {
    id: profile.id ?? null,
    username: profile.username ?? null,
    name: profile.name ?? null,
    avatar: profile.avatar ?? null
  }
  return createHmac('sha256', LOGIN_KEY).update(pythonJson(core), 'utf-8').digest('hex')
}

export function loadProfile(): DiscordProfile | null {
  let data: DiscordProfile
  try {
    data = JSON.parse(readFileSync(profilePath(), 'utf-8'))
  } catch {
    return null
  }
  if (!data || typeof data !== 'object' || !data.id) return null
  const sig = data.sig
  if (typeof sig !== 'string') return null
  const expected = signature(data)
  if (sig.length !== expected.length) return null
  try {
    if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null
  } catch {
    return null
  }
  return data
}

function saveProfile(profile: DiscordProfile): void {
  const withSig: DiscordProfile = { ...profile, sig: signature(profile) }
  const path = profilePath()
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(withSig), 'utf-8')
}

export function signOut(): void {
  for (const p of [profilePath(), avatarPath()]) {
    try {
      unlinkSync(p)
    } catch {
      /* 없으면 무시 */
    }
  }
}

/** 아바타 PNG 를 data URL 로 읽어 렌더러에서 바로 쓰게 한다. */
export function avatarDataUrl(profile: DiscordProfile | null): string | null {
  if (!profile?.avatar || !existsSync(profile.avatar)) return null
  try {
    const bytes = readFileSync(profile.avatar)
    return 'data:image/png;base64,' + bytes.toString('base64')
  } catch {
    return null
  }
}

function authorizeUrl(state: string): string {
  const query = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'token',
    redirect_uri: REDIRECT_URI,
    scope: SCOPES,
    state,
    prompt: 'consent'
  })
  return 'https://discord.com/oauth2/authorize?' + query.toString()
}

async function fetchProfile(token: string): Promise<DiscordProfile> {
  const res = await fetch(API + '/users/@me', { headers: { Authorization: 'Bearer ' + token } })
  if (!res.ok) throw new Error('HTTP ' + res.status)
  const user = (await res.json()) as {
    id: string
    username: string
    global_name?: string | null
    avatar?: string | null
  }
  const profile: DiscordProfile = {
    id: user.id,
    name: user.global_name || user.username,
    username: user.username,
    avatar: null
  }
  if (user.avatar) {
    try {
      const img = await fetch(
        `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128`
      )
      if (img.ok) {
        const buf = Buffer.from(await img.arrayBuffer())
        mkdirSync(dirname(avatarPath()), { recursive: true })
        writeFileSync(avatarPath(), buf)
        profile.avatar = avatarPath()
      }
    } catch {
      /* 아바타 실패는 무시 */
    }
  }
  return profile
}

const CALLBACK_PAGE = (doneText: string): string => `<!doctype html><html><head><meta charset="utf-8"><title>pinglee</title>
<style>body{background:#141416;color:#e6e6ea;font-family:"Segoe UI","Malgun Gothic",sans-serif;display:flex;
align-items:center;justify-content:center;height:100vh;margin:0}div{font-size:18px}</style></head>
<body><div id="m">pinglee</div><script>
const p=new URLSearchParams(location.hash.slice(1));
fetch('/token',{method:'POST',headers:{'Content-Type':'application/json'},
 body:JSON.stringify({token:p.get('access_token'),state:p.get('state'),error:new URLSearchParams(location.search).get('error')})})
.then(()=>{document.getElementById('m').textContent=${JSON.stringify(doneText)}});
</script></body></html>`

export interface LoginResult {
  profile?: DiscordProfile
  error?: string
}

/** 브라우저 로그인을 한 번 진행한다. */
export function login(doneText: string, timeoutMs = 180000): Promise<LoginResult> {
  return new Promise((resolve) => {
    const state = randomBytes(16).toString('base64url')
    let server: Server | null = null
    let settled = false
    let timer: NodeJS.Timeout

    const finish = async (data: { token?: string; state?: string; error?: string }) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (server) {
        const s = server
        server = null
        s.close()
      }
      if (data.error || !data.token) return resolve({ error: data.error || 'cancelled' })
      if (data.state !== state) return resolve({ error: 'state mismatch' })
      try {
        const profile = await fetchProfile(data.token)
        saveProfile(profile)
        resolve({ profile })
      } catch (e) {
        resolve({ error: e instanceof Error ? e.message : String(e) })
      }
    }

    const handler = (req: IncomingMessage, res: ServerResponse): void => {
      const url = req.url || ''
      if (req.method === 'GET' && url.startsWith('/callback')) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(CALLBACK_PAGE(doneText))
      } else if (req.method === 'POST' && url === '/token') {
        let body = ''
        req.on('data', (c) => {
          body += c
          if (body.length > 8192) req.destroy()
        })
        req.on('end', () => {
          res.writeHead(204)
          res.end()
          let data = {}
          try {
            data = JSON.parse(body || '{}')
          } catch {
            /* 무시 */
          }
          finish(data)
        })
      } else {
        res.writeHead(404)
        res.end()
      }
    }

    server = createServer(handler)
    server.on('error', (e) => resolve({ error: e instanceof Error ? e.message : String(e) }))
    server.listen(REDIRECT_PORT, '127.0.0.1', () => {
      timer = setTimeout(() => finish({ error: 'timeout' }), timeoutMs)
      shell.openExternal(authorizeUrl(state))
    })
  })
}
