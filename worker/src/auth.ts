import { credentialStamp, jsonBody, me, type Ctx } from './context'
import { checkPasswordHash, DUMMY_HASH, generatePasswordHash } from './passwords'
import { first, rateLimit, run } from './study'
import { ApiError, clen, now, safeEqual } from './util'

const USERNAME_RE = /^[가-힣a-zA-Z0-9_-]{2,20}$/

async function doLogin(c: Ctx, uid: string, isAdmin: boolean) {
  c.session = { auth: true, user: uid, admin: isAdmin }
  c.session.stamp = (await credentialStamp(c, uid))[0] || ''
  return { ok: true, user: uid, admin: isAdmin }
}

export async function login(c: Ctx) {
  const body = jsonBody(c)
  const uid = String(body.username ?? '').trim()
  const pw = String(body.password ?? '')
  await rateLimit(c, 'login-ip', 30, 600, c.ip)
  await rateLimit(c, 'login-account-ip', 5, 600, `${uid}:${c.ip}`)
  if (clen(pw) > 128) throw new ApiError('아이디 또는 비밀번호가 맞지 않습니다.', 401)
  // .env 계정(관리자) 우선
  const real = c.cfg.users.get(uid)
  if (real !== undefined && safeEqual(pw, real)) return doLogin(c, uid, true)
  // 가입 계정(DB)
  const row = await first(c, 'SELECT * FROM users WHERE username=?', uid)
  // 아이디 존재 여부 추측 방지용 더미 검증
  const ok = row ? checkPasswordHash(row.pw_hash, pw) : (checkPasswordHash(DUMMY_HASH, pw), false)
  if (ok) return doLogin(c, uid, !!row!.is_admin)
  throw new ApiError('아이디 또는 비밀번호가 맞지 않습니다.', 401)
}

export async function signup(c: Ctx) {
  if (!c.cfg.signupEnabled) throw new ApiError('현재 신규 가입을 받지 않습니다.', 403)
  await rateLimit(c, 'signup', 5, 3600, c.ip)
  const body = jsonBody(c)
  const uid = String(body.username ?? '').trim()
  const pw = String(body.password ?? '')
  const code = String(body.code ?? '').trim()
  if (!USERNAME_RE.test(uid)) throw new ApiError('아이디는 한글·영문·숫자·_- 2~20자로 입력하세요.')
  if (!(clen(pw) >= 10 && clen(pw) <= 128)) throw new ApiError('비밀번호는 10~128자로 입력하세요.')
  if (c.cfg.signupCode && !safeEqual(code, c.cfg.signupCode)) throw new ApiError('초대코드가 맞지 않습니다.', 403)
  if (c.cfg.users.has(uid)) throw new ApiError('이미 사용 중인 아이디입니다.', 409)
  // 가입 계정은 일반 유저. 관리자는 APP_USERS 계정이다.
  const res = await run(c, 'INSERT OR IGNORE INTO users(username,pw_hash,is_admin,created_at) VALUES(?,?,0,?)',
    uid, generatePasswordHash(pw), now(c.cfg.timezone))
  if (res.meta.changes !== 1) throw new ApiError('이미 사용 중인 아이디입니다.', 409)
  return doLogin(c, uid, false)
}

export function logout(c: Ctx) {
  c.session = {}
  return { ok: true }
}

export async function changePassword(c: Ctx) {
  const uid = me(c)
  if (c.cfg.users.has(uid)) throw new ApiError('관리자 계정의 비밀번호는 서버 설정에서 변경해 주세요.', 400)
  const body = jsonBody(c)
  await rateLimit(c, 'password', 5, 600, uid)
  const row = await first(c, 'SELECT pw_hash FROM users WHERE username=?', uid)
  const old = String(body.old_password ?? '')
  const neu = String(body.new_password ?? '')
  if (!row || clen(old) > 128 || !checkPasswordHash(row.pw_hash, old)) throw new ApiError('현재 비밀번호가 맞지 않습니다.', 403)
  if (!(clen(neu) >= 10 && clen(neu) <= 128)) throw new ApiError('새 비밀번호는 10~128자로 입력하세요.')
  await run(c, 'UPDATE users SET pw_hash=? WHERE username=?', generatePasswordHash(neu), uid)
  return doLogin(c, uid, !!c.session.admin)
}

export function meInfo(c: Ctx) {
  return {
    authenticated: !!c.session.auth,
    user: c.session.user ?? null,
    admin: !!c.session.admin,
    model: c.cfg.model,
    signup_open: c.cfg.signupEnabled,
    signup_needs_code: !!c.cfg.signupCode,
    user_daily_limit: c.cfg.userDailyLimit,
  }
}
