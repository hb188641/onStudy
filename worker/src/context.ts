import { config, type Config, type Env } from './config'
import { ApiError, hmacHex, safeEqual } from './util'

export interface Session {
  auth?: boolean
  user?: string
  admin?: boolean
  stamp?: string
}

/** Everything a handler needs; also rebuilt inside the job runner, like Flask's test_request_context. */
export interface Ctx {
  env: Env
  cfg: Config
  db: D1Database
  session: Session
  ip: string
  deadline: number
  path: string
  body: unknown
  params: Record<string, string>
  query: Record<string, string>
}

export function makeCtx(env: Env, init: Partial<Ctx> & { path: string }): Ctx {
  return {
    env,
    cfg: config(env),
    db: env.DB,
    session: {},
    ip: 'unknown',
    deadline: Date.now() + 600_000,
    body: undefined,
    params: {},
    query: {},
    ...init,
  }
}

export const me = (c: Ctx) => (c.session.auth ? c.session.user || '' : '')

export function loginRequired(c: Ctx) {
  if (!c.session.auth) throw new ApiError('로그인이 필요합니다.', 401)
}

export function adminRequired(c: Ctx) {
  loginRequired(c)
  if (!c.session.admin) throw new ApiError('관리자만 볼 수 있습니다.', 403)
}

export function jsonBody(c: Ctx): Record<string, any> {
  const b = c.body
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new ApiError('잘못된 요청입니다.', 400)
  return b as Record<string, any>
}

// ---------------------------------------------------------------- 세션 쿠키 (Flask 서명 쿠키 대체)
const COOKIE = 'session'
export const SESSION_DAYS = 30

const b64url = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64url = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0)))

export async function readSession(secret: string, cookieHeader: string | null): Promise<Session> {
  const raw = (cookieHeader || '').split(/;\s*/).find((p) => p.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1)
  if (!raw) return {}
  const [payload, sig] = raw.split('.')
  if (!payload || !sig) return {}
  if (!safeEqual(await hmacHex(secret, 'session:' + payload), sig)) return {}
  try {
    const data = JSON.parse(unb64url(payload))
    if (typeof data !== 'object' || !data || (data.exp && data.exp < Date.now() / 1000)) return {}
    delete data.exp
    return data as Session
  } catch {
    return {}
  }
}

export async function sessionCookie(c: Ctx): Promise<string> {
  const secure = c.cfg.cookieSecure ? '; Secure' : ''
  if (!c.session.auth) return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`
  const exp = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400
  const payload = b64url(JSON.stringify({ ...c.session, exp }))
  const sig = await hmacHex(c.cfg.secretKey, 'session:' + payload)
  return `${COOKIE}=${payload}.${sig}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`
}

export async function credentialStamp(c: Ctx, uid: string): Promise<[string | null, boolean]> {
  let credential: string
  let admin: boolean
  if (c.cfg.users.has(uid)) {
    credential = c.cfg.users.get(uid)!
    admin = true
  } else {
    const row = await c.db.prepare('SELECT pw_hash,is_admin FROM users WHERE username=?').bind(uid).first<{ pw_hash: string; is_admin: number }>()
    if (!row) return [null, false]
    credential = row.pw_hash
    admin = !!row.is_admin
  }
  return [await hmacHex(c.cfg.secretKey, credential), admin]
}

/** Drop the session when the account's password changed (Flask validate_session). */
export async function validateSession(c: Ctx) {
  if (!c.session.auth) return
  const [stamp, admin] = await credentialStamp(c, c.session.user || '')
  if (!stamp || !safeEqual(stamp, c.session.stamp || '')) c.session = {}
  else c.session.admin = admin
}
