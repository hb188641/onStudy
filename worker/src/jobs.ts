// Durable job results + background runs. Flask used a 2-thread executor; here each job runs
// in its own Durable Object alarm (up to 15 minutes of wall time), and results live in D1.
import { DurableObject } from 'cloudflare:workers'
import type { Env } from './config'
import { jsonBody, loginRequired, makeCtx, me, validateSession, type Ctx, type Session } from './context'
import { createQuiz, first, makeGuide, miniGuide, run, all } from './study'
import { ApiError, epoch, sha256hex } from './util'

export const JOB_HANDLERS: Record<string, (c: Ctx) => Promise<unknown>> = {
  guide: (c) => makeGuide(c, Number(c.params.uid)),
  quiz: createQuiz,
  'mini-guide': miniGuide,
}

interface JobSpec {
  jobId: string
  name: string
  path: string
  body: unknown
  params: Record<string, string>
  session: Session
  ip: string
}

const STALE_SECONDS = 20 * 60
const INTERRUPTED = JSON.stringify({ error: '서버가 재시작되어 작업이 중단되었습니다. 저장된 가이드는 유지됩니다. 다시 시도하세요.' })

function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableJson((v as any)[k])}`).join(',')}}`
  }
  return JSON.stringify(v)
}

async function expireStale(c: Ctx) {
  await run(c, "UPDATE jobs SET status='done',http_status=503,result=? WHERE status='running' AND created<?", INTERRUPTED, epoch() - STALE_SECONDS)
}

export async function startJob(c: Ctx, name: string, idempotencyKey: string): Promise<{ job_id: string }> {
  loginRequired(c)
  // Old clients must refresh; no unbounded synchronous AI endpoint.
  if (!/^[a-zA-Z0-9_-]{16,100}$/.test(idempotencyKey)) throw new ApiError('화면을 새로고침한 뒤 다시 시도하세요.', 400)
  const body = jsonBody(c)
  const digest = await sha256hex(c.path + stableJson(body))
  const owner = me(c)
  await expireStale(c)
  const existing = async () => {
    const old = await first(c, 'SELECT * FROM jobs WHERE owner=? AND request_key=?', owner, idempotencyKey)
    if (old && old.payload_hash !== digest) throw new ApiError('같은 요청 번호에 다른 내용이 전달되었습니다.', 409)
    return old
  }
  const old = await existing()
  if (old) return { job_id: old.id }

  const jobId = crypto.randomUUID().replace(/-/g, '')
  let inserted: boolean
  try {
    const res = await run(c,
      `INSERT INTO jobs(id,owner,request_key,payload_hash,status,created)
       SELECT ?1,?2,?3,?4,'running',?5
       WHERE (SELECT COUNT(*) FROM jobs WHERE status='running') < 2
         AND NOT EXISTS (SELECT 1 FROM jobs WHERE status='running' AND owner=?2)`,
      jobId, owner, idempotencyKey, digest, epoch())
    inserted = res.meta.changes === 1
  } catch (e) {
    // Same key raced in from another request: answer with that job.
    const raced = await existing()
    if (raced) return { job_id: raced.id }
    throw e
  }
  if (!inserted) throw new ApiError('진행 중인 작업을 마친 뒤 다시 시도하세요.', 429)

  const spec: JobSpec = { jobId, name, path: c.path, body, params: c.params, session: c.session, ip: c.ip }
  try {
    const stub = c.env.JOBS.get(c.env.JOBS.idFromName(jobId))
    const res = await stub.fetch('https://job/start', { method: 'POST', body: JSON.stringify(spec) })
    if (!res.ok) throw new Error(`job start ${res.status}`)
  } catch (e) {
    console.error('job start failed', e)
    await run(c, "UPDATE jobs SET status='done',http_status=500,result=? WHERE id=?",
      JSON.stringify({ error: '작업을 시작하지 못했습니다. 잠시 후 다시 시도하세요.' }), jobId)
  }
  return { job_id: jobId }
}

export async function jobStatus(c: Ctx, jobId: string) {
  loginRequired(c)
  await expireStale(c)
  const row = await first(c, 'SELECT * FROM jobs WHERE id=? AND owner=?', jobId, me(c))
  if (!row) throw new ApiError('작업을 찾을 수 없습니다.', 404)
  return { status: row.status, result: row.result ? JSON.parse(row.result) : null, http_status: row.http_status }
}

export async function pendingJobs(c: Ctx) {
  loginRequired(c)
  await expireStale(c)
  const rows = await all(c, "SELECT id FROM jobs WHERE owner=? AND status='running'", me(c))
  return { jobs: rows.map((r) => r.id) }
}

export async function runJob(env: Env, spec: JobSpec) {
  const c = makeCtx(env, { path: spec.path, body: spec.body, params: spec.params, session: spec.session, ip: spec.ip })
  let status = 200
  let result: unknown
  try {
    await validateSession(c)
    if (!c.session.auth) throw new ApiError('로그인이 만료되었습니다.', 401)
    result = await JOB_HANDLERS[spec.name](c)
  } catch (e) {
    if (e instanceof ApiError) {
      status = e.status
      result = { error: e.message }
    } else {
      console.error('job failed', spec.name, e)
      status = 500
      result = { error: '서버 오류가 발생했습니다. 서버 로그를 확인하세요.' }
    }
  }
  await run(c, "UPDATE jobs SET status='done',result=?,http_status=? WHERE id=?", JSON.stringify(result), status, spec.jobId)
}

export class JobRunner extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    const spec = (await request.json()) as JobSpec
    await this.ctx.storage.put('spec', spec)
    await this.ctx.storage.setAlarm(Date.now())
    return new Response('started', { status: 202 })
  }

  async alarm() {
    const spec = await this.ctx.storage.get<JobSpec>('spec')
    // Remove before running: if the run is interrupted, never repeat paid AI calls; the job goes stale instead.
    await this.ctx.storage.deleteAll()
    if (spec) await runJob(this.env, spec)
  }
}
