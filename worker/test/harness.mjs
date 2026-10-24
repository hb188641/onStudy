// Runs the Worker under `wrangler dev` with a local D1 and a fake OpenAI endpoint.
import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { build } from 'esbuild'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const wrangler = join(root, 'node_modules', '.bin', 'wrangler')

export const STUDENT_HASH =
  'scrypt:32768:8:1$abcdEFGH12345678$835fabc23f3fd056cc7a728fd1a99d008e4bc2d548be947e2b5a351f1c10c6a67fd6f537e27e0aae8dcd086d8fd6b35d26153061a6f54cebed912c007629b384'
export const STUDENT_PASSWORD = 'student-password-1'

const freePort = () => new Promise((resolve) => {
  const s = createServer().listen(0, '127.0.0.1', () => {
    const { port } = s.address()
    s.close(() => resolve(port))
  })
})

/** Fake chat completions: tests push handlers; each request consumes one. */
export class FakeOpenAI {
  constructor() {
    this.queue = []
    this.requests = []
    this.server = createServer(async (req, res) => {
      let raw = ''
      for await (const chunk of req) raw += chunk
      const body = JSON.parse(raw || '{}')
      this.requests.push(body)
      const next = this.queue.shift()
      if (!next) {
        res.writeHead(500).end('no fake response queued')
        return
      }
      const out = await next(body)
      if (out && out.status) {
        res.writeHead(out.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(out.body ?? {}))
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(out), refusal: null } }],
        usage: { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 },
      }))
    })
  }
  async start() {
    await new Promise((r) => this.server.listen(0, '127.0.0.1', r))
    return `http://127.0.0.1:${this.server.address().port}/v1`
  }
  reply(fn) { this.queue.push(typeof fn === 'function' ? fn : () => fn) }
  reset() { this.queue = []; this.requests = [] }
  stop() { this.server.close() }
}

export async function startWorker(vars) {
  const persist = mkdtempSync(join(tmpdir(), 'onstudy-test-'))
  execFileSync(wrangler, ['d1', 'migrations', 'apply', 'onstudy', '--local', '--persist-to', persist], { cwd: root, stdio: 'pipe', env: { ...process.env, CI: '1' } })
  const port = await freePort()
  const inspector = await freePort()
  const args = ['dev', '--local', '--port', String(port), '--inspector-port', String(inspector), '--persist-to', persist, '--show-interactive-dev-session=false']
  for (const [k, v] of Object.entries(vars)) args.push('--var', `${k}:${v}`)
  const proc = spawn(wrangler, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CI: '1' } })
  let log = ''
  proc.stdout.on('data', (d) => { log += d })
  proc.stderr.on('data', (d) => { log += d })
  const base = `http://127.0.0.1:${port}`
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(base + '/api/health')
      if (r.ok) break
    } catch { /* not up yet */ }
    if (i > 120 || proc.exitCode !== null) throw new Error('wrangler dev did not start:\n' + log)
    await new Promise((r) => setTimeout(r, 500))
  }
  const dir = join(persist, 'v3', 'd1', 'miniflare-D1DatabaseObject')
  const file = readdirSync(dir).find((f) => f.endsWith('.sqlite') && f !== 'metadata.sqlite')
  const db = new DatabaseSync(join(dir, file))
  db.exec('PRAGMA busy_timeout=5000')
  return { base, db, log: () => log, stop: () => { db.close(); proc.kill() } }
}

/** Bundle a source module so pure functions can be tested directly. */
export async function importSource(entry) {
  const out = join(mkdtempSync(join(tmpdir(), 'onstudy-src-')), 'mod.mjs')
  await build({ entryPoints: [join(root, 'src', entry)], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'silent', external: ['cloudflare:workers'] })
  return import(out)
}

/** Minimal browser-like client: keeps the session cookie, fixed client IP. */
export class Client {
  constructor(base, ip = `10.1.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`) {
    this.base = base
    this.ip = ip
    this.cookie = ''
  }
  async req(method, path, { json, headers = {}, body } = {}) {
    const h = { 'CF-Connecting-IP': this.ip, ...headers }
    if (this.cookie) h.Cookie = this.cookie
    if (json !== undefined) {
      h['Content-Type'] = 'application/json'
      body = JSON.stringify(json)
    }
    const r = await fetch(this.base + path, { method, headers: h, body, redirect: 'manual' })
    const set = r.headers.get('set-cookie')
    if (set) {
      const v = set.split(';')[0]
      this.cookie = v.endsWith('=') ? '' : v
    }
    const text = await r.text()
    let data = null
    try { data = JSON.parse(text) } catch { /* not JSON */ }
    return { status: r.status, json: data, text, headers: r.headers }
  }
  get(p, o) { return this.req('GET', p, o) }
  post(p, json, o = {}) { return this.req('POST', p, { json, ...o }) }
  put(p, json) { return this.req('PUT', p, { json }) }
  delete(p) { return this.req('DELETE', p) }
  async login(username, password) {
    const r = await this.post('/api/login', { username, password })
    if (r.status !== 200) throw new Error(`login ${username}: ${r.status} ${r.text}`)
    return this
  }
  async waitJob(r) {
    if (r.status !== 202) throw new Error(`expected 202, got ${r.status} ${r.text}`)
    for (let i = 0; i < 300; i++) {
      const out = await this.get('/api/jobs/' + r.json.job_id)
      if (out.json.status === 'done') return out.json
      await new Promise((res) => setTimeout(res, 50))
    }
    throw new Error('job timed out')
  }
}
