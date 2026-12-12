/**
 * Discord 로그인 (OAuth2 implicit grant, 비밀 키 없이) — Python 판 discord_auth.py와 동일.
 *
 * 흐름:
 * 1. 127.0.0.1:53134 에 잠깐 로컬 서버를 띄운다.
 * 2. 기본 브라우저로 Discord 승인 페이지를 연다.
 * 3. 승인하면 .../callback#access_token=... 으로 돌아오고, 콜백 페이지 스크립트가 /token 으로 넘긴다.
 * 4. 토큰으로 내 프로필(이름·아바타)과 가입한 서버 목록을 읽는다.
 *    핑구리 Discord 서버(GUILD_ID)에 가입한 사람만 앱을 쓸 수 있다.
 *    토큰은 앱을 켤 때 다시 확인하려고 Windows 보호 저장소(safeStorage)로 암호화해 둔다.
 *    프로필은 %LOCALAPPDATA%\pinglee\discord.json (Python 판과 같은 경로·같은 서명).
 */
import { shell, safeStorage } from 'electron'
import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'http'
import { createHmac, timingSafeEqual, randomBytes } from 'crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'fs'
import { join, dirname } from 'path'
import fontPath from '../../resources/Pretendard-SemiBold.ttf?asset'
import titleFontPath from '../../resources/Comfortaa-Regular.woff2?asset'
import logoPath from '../../resources/logo-192.png?asset'

const CLIENT_ID = '1581245307658961038' // Discord 앱 'pingulee overlay' Client ID (공개 값)
const REDIRECT_PORT = 53134
const REDIRECT_URI = `http://127.0.0.1:${REDIRECT_PORT}/callback`
const SCOPES = 'identify guilds'

// 핑구리 Discord 서버. 여기에 가입한 사람만 쓸 수 있다.
export const GUILD_ID = '881260917675917383'
export const INVITE_URL = 'https://discord.gg/UGzgMF9ZKt'
// 네트워크 문제로 확인을 못 할 때, 마지막 '가입 확인' 결과를 이 기간까지 믿어 준다.
const OFFLINE_GRACE_MS = 3 * 24 * 3600 * 1000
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

function tokenPath(): string {
  return join(localAppData(), 'pinglee', 'discord-token.bin')
}

function memberPath(): string {
  return join(localAppData(), 'pinglee', 'discord-member.json')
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
  for (const p of [profilePath(), avatarPath(), tokenPath(), memberPath()]) {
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

// ---- 토큰 보관 (암호화) ----
function saveToken(token: string, expiresInSec: number): void {
  if (!safeStorage.isEncryptionAvailable()) return
  const body = JSON.stringify({ token, expiresAt: Date.now() + expiresInSec * 1000 })
  mkdirSync(dirname(tokenPath()), { recursive: true })
  writeFileSync(tokenPath(), safeStorage.encryptString(body))
}

export function loadToken(): string | null {
  try {
    if (!safeStorage.isEncryptionAvailable()) return null
    const data = JSON.parse(safeStorage.decryptString(readFileSync(tokenPath())))
    if (typeof data.token !== 'string' || !(data.expiresAt > Date.now() + 60_000)) return null
    return data.token
  } catch {
    return null
  }
}

// ---- 서버 가입 확인 ----
/** ok: 가입함 / not-member: 가입 안 함 / relogin: 토큰이 없거나 만료 / offline: 확인 못 함 */
export type Access = 'ok' | 'not-member' | 'relogin' | 'offline'

function saveMember(id: string, member: boolean): void {
  try {
    mkdirSync(dirname(memberPath()), { recursive: true })
    writeFileSync(memberPath(), JSON.stringify({ id, member, checkedAt: Date.now() }), 'utf-8')
  } catch {
    /* 무시 */
  }
}

function cachedMember(id: string): boolean {
  try {
    const data = JSON.parse(readFileSync(memberPath(), 'utf-8'))
    return data.id === id && data.member === true && Date.now() - data.checkedAt < OFFLINE_GRACE_MS
  } catch {
    return false
  }
}

export async function checkAccess(profile: DiscordProfile | null): Promise<Access> {
  if (!profile) return 'relogin'
  const token = loadToken()
  if (!token) return 'relogin'
  let res: Response
  try {
    res = await fetch(API + '/users/@me/guilds', {
      headers: { Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(8000)
    })
  } catch {
    return cachedMember(profile.id) ? 'ok' : 'offline'
  }
  if (res.status === 401 || res.status === 403) return 'relogin'
  if (!res.ok) return cachedMember(profile.id) ? 'ok' : 'offline'
  const guilds = (await res.json()) as { id: string }[]
  const member = Array.isArray(guilds) && guilds.some((g) => g.id === GUILD_ID)
  saveMember(profile.id, member)
  return member ? 'ok' : 'not-member'
}

export function openInvite(): void {
  void shell.openExternal(INVITE_URL)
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

// 브라우저에 뜨는 로그인 완료 페이지. 앱 로그인 화면과 같은 모양(로고 + Comfortaa 제목 + Pretendard 본문).
const CALLBACK_PAGE = (doneText: string): string => `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>pingulee</title>
<link rel="icon" type="image/png" href="/logo.png">
<style>
@font-face{font-family:Pretendard;src:url(/font.ttf) format('truetype');font-weight:600}
@font-face{font-family:Comfortaa;src:url(/title.woff2) format('woff2')}
html,body{height:100%;margin:0}
body{background:#141416;color:#e4e4e7;font-family:Pretendard,"Malgun Gothic",sans-serif;
 display:flex;align-items:center;justify-content:center;-webkit-font-smoothing:antialiased}
.card{display:flex;flex-direction:column;align-items:center;text-align:center;padding:40px 48px}
img{width:96px;height:96px;filter:drop-shadow(0 0 24px rgba(168,85,247,.55))}
h1{font-family:Comfortaa,sans-serif;font-weight:700;font-size:30px;margin:14px 0 0;letter-spacing:.5px}
#m{margin-top:22px;font-size:15px;font-weight:600;line-height:1.6;color:rgba(255,255,255,.72);max-width:380px;word-break:keep-all}
#m.done{color:#e4e4e7}
.check{display:none;width:44px;height:44px;margin-top:26px;border-radius:50%;background:#22c55e;
 align-items:center;justify-content:center}
.check.on{display:flex}
.check svg{width:22px;height:22px;stroke:#fff;stroke-width:3;fill:none;stroke-linecap:round;stroke-linejoin:round}
</style></head>
<body><div class="card">
<img src="/logo.png" alt="">
<h1>pingulee</h1>
<div class="check" id="c"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>
<div id="m">&middot; &middot; &middot;</div>
</div><script>
const p=new URLSearchParams(location.hash.slice(1));
fetch('/token',{method:'POST',headers:{'Content-Type':'application/json'},
 body:JSON.stringify({token:p.get('access_token'),state:p.get('state'),expires:p.get('expires_in'),error:new URLSearchParams(location.search).get('error')})})
.then(()=>{const m=document.getElementById('m');m.textContent=${JSON.stringify(doneText)};m.className='done';
 document.getElementById('c').className='check on'});
</script></body></html>`

const STATIC: Record<string, [string, string]> = {
  '/font.ttf': [fontPath, 'font/ttf'],
  '/title.woff2': [titleFontPath, 'font/woff2'],
  '/logo.png': [logoPath, 'image/png'],
  '/favicon.ico': [logoPath, 'image/png'] // 브라우저가 따로 찾는 탭 아이콘
}

export interface LoginResult {
  profile?: DiscordProfile
  access?: Access
  error?: string
}

/** 브라우저 로그인을 한 번 진행한다. */
export function login(doneText: string, timeoutMs = 180000): Promise<LoginResult> {
  return new Promise((resolve) => {
    const state = randomBytes(16).toString('base64url')
    let server: Server | null = null
    let settled = false
    let timer: NodeJS.Timeout

    const finish = async (data: { token?: string; state?: string; error?: string; expires?: string }) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (server) {
        const s = server
        server = null
        setTimeout(() => s.close(), 5000)
      }
      if (data.error || !data.token) return resolve({ error: data.error || 'cancelled' })
      if (data.state !== state) return resolve({ error: 'state mismatch' })
      try {
        const profile = await fetchProfile(data.token)
        saveProfile(profile)
        saveToken(data.token, Number(data.expires) || 604800)
        const access = await checkAccess(profile)
        resolve({ profile, access })
      } catch (e) {
        resolve({ error: e instanceof Error ? e.message : String(e) })
      }
    }

    const handler = (req: IncomingMessage, res: ServerResponse): void => {
      const url = req.url || ''
      if (req.method === 'GET' && url.startsWith('/callback')) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(CALLBACK_PAGE(doneText))
      } else if (req.method === 'GET' && STATIC[url]) {
        const [file, type] = STATIC[url]
        try {
          const body = readFileSync(file)
          res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' })
          res.end(body)
        } catch {
          res.writeHead(404)
          res.end()
        }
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
