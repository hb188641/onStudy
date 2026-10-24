import { Hono, type Context } from 'hono'
import { changePassword, login, logout, meInfo, signup } from './auth'
import type { Env } from './config'
import { adminRequired, loginRequired, makeCtx, readSession, sessionCookie, validateSession, type Ctx } from './context'
import { jobStatus, pendingJobs, startJob } from './jobs'
import * as study from './study'
import { ApiError } from './util'

export { JobRunner } from './jobs'

type Access = 'public' | 'login' | 'admin'
type Handler = (c: Ctx, hc: Context<{ Bindings: Env }>) => unknown | Promise<unknown>

const app = new Hono<{ Bindings: Env }>()

function securityHeaders(res: Response, api: boolean): Response {
  const out = new Response(res.body, res)
  out.headers.set('X-Content-Type-Options', 'nosniff')
  out.headers.set('X-Frame-Options', 'DENY')
  out.headers.set('Referrer-Policy', 'same-origin')
  if (api) out.headers.set('Cache-Control', 'no-store')
  return out
}

const errorJson = (message: string, status: number) =>
  new Response(JSON.stringify({ error: message }), { status, headers: { 'Content-Type': 'application/json' } })

/** Flask before_request + decorators + error handlers, around one API handler. */
function api(access: Access, fn: Handler, okStatus = 200) {
  return async (hc: Context<{ Bindings: Env }>) => {
    const req = hc.req.raw
    const url = new URL(req.url)
    const env = hc.env
    let c: Ctx | null = null
    let res: Response
    let hadCookie = false
    try {
      c = makeCtx(env, {
        path: url.pathname,
        ip: req.headers.get('CF-Connecting-IP') || 'unknown',
        params: hc.req.param() as Record<string, string>,
        query: Object.fromEntries(url.searchParams),
      })
      const cookie = req.headers.get('Cookie')
      hadCookie = !!cookie && /(?:^|;\s*)session=/.test(cookie)
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
        const origin = req.headers.get('Origin')
        if (origin && origin.replace(/\/$/, '') !== url.origin) throw new ApiError('다른 사이트에서 보낸 요청은 허용하지 않습니다.', 403)
      }
      c.session = await readSession(c.cfg.secretKey, cookie)
      await validateSession(c)
      if (access === 'login') loginRequired(c)
      if (access === 'admin') adminRequired(c)
      const length = Number(req.headers.get('Content-Length') || 0)
      if (length > c.cfg.maxUploadBytes + 1024 * 1024) throw new ApiError('요청 크기가 너무 큽니다.', 413)
      if ((req.headers.get('Content-Type') || '').includes('application/json')) c.body = await req.json().catch(() => undefined)
      const out = await fn(c, hc)
      res = out instanceof Response ? out : Response.json(out, { status: okStatus })
    } catch (e) {
      if (e instanceof ApiError) res = errorJson(e.message, e.status)
      else {
        console.error('unexpected error', e)
        res = errorJson('서버 오류가 발생했습니다. 서버 로그를 확인하세요.', 500)
      }
    }
    res = securityHeaders(res, true)
    // Refresh the 30-day cookie on every authenticated request (Flask SESSION_REFRESH_EACH_REQUEST).
    if (c && (c.session.auth || hadCookie)) {
      try { res.headers.append('Set-Cookie', await sessionCookie(c)) } catch { /* config errors already reported */ }
    }
    return res
  }
}

const id = (hc: Context, name: string) => {
  const v = hc.req.param(name) || ''
  if (!/^\d+$/.test(v)) throw new ApiError('찾을 수 없습니다.', 404)
  return Number(v)
}
const job = (name: string) => api('login', (c, hc) => startJob(c, name, hc.req.header('Idempotency-Key') || ''), 202)

// ---------------------------------------------------------------- 인증
app.post('/api/login', api('public', login))
app.post('/api/signup', api('public', signup))
app.post('/api/logout', api('public', logout))
app.post('/api/password', api('login', changePassword))
app.get('/api/me', api('public', meInfo))
app.get('/api/health', api('public', async (c) => {
  await c.db.prepare('SELECT 1').first()
  return { ok: true }
}))

// ---------------------------------------------------------------- 단원 / 가이드
app.get('/api/units', api('login', study.listUnits))
app.post('/api/units', api('login', study.createUnit))
app.post('/api/ocr', api('login', async (c, hc) => {
  let form: FormData
  try {
    form = await hc.req.raw.formData()
  } catch {
    throw new ApiError('책 페이지 사진을 선택하세요.')
  }
  return study.ocrBookPages(c, form)
}))
app.get('/api/units/:uid', api('login', (c, hc) => study.getUnit(c, id(hc, 'uid'))))
app.put('/api/units/:uid', api('login', (c, hc) => study.updateUnit(c, id(hc, 'uid'))))
app.delete('/api/units/:uid', api('login', (c, hc) => study.deleteUnit(c, id(hc, 'uid'))))
app.post('/api/units/:uid{[0-9]+}/guide', job('guide'))

// ---------------------------------------------------------------- 작업
app.get('/api/jobs', api('login', pendingJobs))
app.get('/api/jobs/:id', api('login', (c, hc) => jobStatus(c, hc.req.param('id') || '')))

// ---------------------------------------------------------------- 퀴즈 / 통계
app.get('/api/stats', api('login', study.stats))
app.post('/api/quiz', job('quiz'))
app.get('/api/quizzes', api('login', study.listQuizzes))
app.get('/api/quiz/:qid', api('login', (c, hc) => study.getQuiz(c, id(hc, 'qid'))))
app.delete('/api/quiz/:qid', api('login', (c, hc) => study.deleteQuiz(c, id(hc, 'qid'))))
app.post('/api/answer', api('login', (c) => study.withAnswerLock(c, () => study.answer(c))))
app.post('/api/questions/:qid/exclude', api('login', (c, hc) => study.excludeQuestion(c, id(hc, 'qid'))))
app.post('/api/mini-guide', job('mini-guide'))
app.get('/api/export', api('login', async (c) => {
  const data = await study.exportData(c)
  return new Response(JSON.stringify(data, null, 1), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="onstudy-${String(data.exported_at).slice(0, 10)}.json"`,
    },
  })
}))

// ---------------------------------------------------------------- 관리자
app.get('/api/admin/users', api('admin', study.adminUsers))
app.get('/api/admin/usage', api('admin', study.adminUsage))

// ---------------------------------------------------------------- 프런트
app.get('/', async (hc) => {
  const url = new URL(hc.req.url)
  const res = await hc.env.ASSETS.fetch(new Request(new URL('/react/index.html', url.origin), hc.req.raw))
  const out = securityHeaders(res, false)
  out.headers.set('Cache-Control', 'no-cache')
  return out
})
app.all('/', () => securityHeaders(errorJson('허용되지 않는 요청입니다.', 405), false))
app.all('*', (hc) => securityHeaders(errorJson('찾을 수 없습니다.', 404), hc.req.path.startsWith('/api')))

export default app
