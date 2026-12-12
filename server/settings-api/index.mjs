/**
 * 핑구리 설정 동기화 API (AWS Lambda, Node.js 20, 서울 리전).
 * 주소: https://api.pingulee.com/v1/settings  (API Gateway HTTP API → 이 함수)
 *
 * 본인 확인: 앱이 Discord 로그인으로 받은 토큰을 Authorization: Bearer 로 보낸다.
 * 이 함수가 Discord /users/@me 에 물어 Discord ID 를 얻고, 그 ID 의 설정만 읽고 쓴다.
 * 토큰은 저장하지 않는다(같은 실행 환경 안에서 5분 동안 토큰의 해시 → ID 만 기억한다).
 *
 *   GET /v1/settings  → { settings: object | null, updatedAt: number }
 *   PUT /v1/settings  { settings: object } → { updatedAt: number }
 */
import { createHash } from 'node:crypto'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb'

const TABLE = process.env.TABLE || 'pingulee-settings'
const MAX_BYTES = 64 * 1024
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const idCache = new Map() // sha256(token) → { id, until }

const reply = (status, body) => ({
  statusCode: status,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  body: JSON.stringify(body)
})

async function discordId(event) {
  const auth = event.headers?.authorization || ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
  if (!token || token.length > 200) return null
  const key = createHash('sha256').update(token).digest('hex')
  const hit = idCache.get(key)
  if (hit && hit.until > Date.now()) return hit.id
  const res = await fetch('https://discord.com/api/v10/users/@me', {
    headers: { Authorization: 'Bearer ' + token },
    signal: AbortSignal.timeout(5000)
  })
  if (!res.ok) return null
  const user = await res.json()
  if (!user || typeof user.id !== 'string' || !/^\d{5,25}$/.test(user.id)) return null
  if (idCache.size > 1000) idCache.clear()
  idCache.set(key, { id: user.id, until: Date.now() + 5 * 60_000 })
  return user.id
}

export async function handler(event) {
  const method = event.requestContext?.http?.method
  const path = event.rawPath
  if (path !== '/v1/settings') return reply(404, { error: 'not-found' })

  let id
  try {
    id = await discordId(event)
  } catch {
    return reply(502, { error: 'discord-unreachable' })
  }
  if (!id) return reply(401, { error: 'unauthorized' })

  if (method === 'GET') {
    const { Item } = await db.send(new GetCommand({ TableName: TABLE, Key: { discordId: id } }))
    if (!Item) return reply(200, { settings: null, updatedAt: 0 })
    return reply(200, { settings: JSON.parse(Item.settings), updatedAt: Item.updatedAt })
  }

  if (method === 'PUT') {
    const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf-8') : event.body || ''
    if (Buffer.byteLength(raw) > MAX_BYTES) return reply(413, { error: 'too-large' })
    let body
    try {
      body = JSON.parse(raw)
    } catch {
      return reply(400, { error: 'bad-json' })
    }
    const settings = body?.settings
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return reply(400, { error: 'bad-settings' })
    const updatedAt = Date.now()
    await db.send(
      new PutCommand({ TableName: TABLE, Item: { discordId: id, settings: JSON.stringify(settings), updatedAt } })
    )
    return reply(200, { updatedAt })
  }

  return reply(405, { error: 'method-not-allowed' })
}
