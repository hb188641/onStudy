// Port of tests/test_app.py against the Worker.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { Client, FakeOpenAI, importSource, startWorker, STUDENT_HASH, STUDENT_PASSWORD } from './harness.mjs'

const ai = new FakeOpenAI()
let w
let study, aiMod

const EVIDENCE = '수학에서 함수는 입력값마다 하나의 출력값을 대응시킨다.'
const NOW = '2026-01-01T00:00:00+09:00'

before(async () => {
  const baseUrl = await ai.start()
  w = await startWorker({
    APP_USERS: 'admin:test-admin-password,bob:test-bob-password',
    SECRET_KEY: 'isolated-test-session-key',
    OPENAI_API_KEY: 'test-key',
    OPENAI_BASE_URL: baseUrl,
    SIGNUP_ENABLED: '0',
    COOKIE_SECURE: '0',
    USER_DAILY_AI_CALL_LIMIT: '3',
  })
  study = await importSource('study.ts')
  aiMod = await importSource('ai.ts')
})
after(() => { w?.stop(); ai.stop() })
beforeEach(() => {
  ai.reset()
  w.db.exec("DELETE FROM ai_calls; DELETE FROM jobs WHERE status='running'; DELETE FROM operation_locks")
})

const admin = () => new Client(w.base).login('admin', 'test-admin-password')
const bob = () => new Client(w.base).login('bob', 'test-bob-password')

function addStudent() {
  w.db.prepare('INSERT OR REPLACE INTO users(username,pw_hash,is_admin,created_at) VALUES(?,?,0,?)').run('student', STUDENT_HASH, NOW)
}

async function unit(c, content = EVIDENCE, subject = '수학') {
  const r = await c.post('/api/units', { title: '테스트 단원', content: content.repeat(3), subject })
  assert.equal(r.status, 200, r.text)
  return r.json.unit.id
}

async function quiz({ owner = 'admin', kind = 'short', answer, uid } = {}) {
  if (uid === undefined) uid = await unit(await new Client(w.base).login(owner, `test-${owner}-password`))
  const qs = w.db.prepare('INSERT INTO quiz_sets(owner,mode,unit_ids,title,created_at) VALUES(?,?,?,?,?)').run(owner, 'initial', JSON.stringify([uid]), 'test', NOW)
  const qsid = Number(qs.lastInsertRowid)
  const q = w.db.prepare(`INSERT INTO questions(quiz_set_id,unit_id,position,type,topic,question,choices_json,prompts_json,answer_json,explanation,evidence,difficulty,unit_revision)
    VALUES(?,?,0,?,?,?,?,?,?,?,?,2,(SELECT revision FROM units WHERE id=?))`).run(
    qsid, uid, kind, '함수', '답은 무엇입니까?', JSON.stringify(kind === 'mcq' ? ['a', 'b', 'c'] : []), '[]',
    JSON.stringify(answer ?? { text: 'x+1', accepted: [] }), '본문을 확인하세요.', EVIDENCE, uid)
  return { uid, qid: qsid, question: Number(q.lastInsertRowid) }
}

const key = () => 'test-key-' + crypto.randomUUID().replace(/-/g, '')

for (const [truth, wrong] of [['x+1', 'x-1'], ['-3', '3'], ['1.5', '15'], ['a/b', 'ab'], ['A', 'a']]) {
  test(`math is not auto accepted: ${truth} vs ${wrong}`, async () => {
    const { question } = await quiz({ answer: { text: truth, accepted: [] } })
    ai.reply({ correct: false, feedback: '오답' })
    const r = await (await admin()).post('/api/answer', { question_id: question, answer: wrong })
    assert.equal(r.status, 200, r.text)
    assert.equal(r.json.result.is_correct, false)
    assert.equal(ai.requests.length, 1)
  })
}

test('evidence preserves sign and short fragments', () => {
  assert.ok(!study.evidenceOk('함수의 정의는 y=x-12345678', study.norm?.('함수의 정의는 y=x+12345678') ?? '함수의정의는y=x+12345678'))
  assert.ok(!study.evidenceOk('수학에서 함수는 대응이다…거짓', '수학에서함수는대응이다'))
  assert.ok(study.evidenceOk('수학에서 함수는 대응이다', '수학에서함수는대응이다'))
})

test('evidence rejects a copied line instead of a focused excerpt', () => {
  const sentences = [0, 1, 2].map((i) => `이것은 ${i}번째 설명 문장입니다.`)
  const line = sentences.join(' ')
  const n = line.replace(/\s+/g, '')
  assert.ok(!study.evidenceOk(line, n))
  assert.ok(study.evidenceOk(sentences[1], n))
})

test('OCR upload validates images and sends them in order', async () => {
  const c = await admin()
  ai.reply({ pages: [{ page: 2, text: '둘째 본문' }, { page: 1, text: '첫 번째 본문' }] })
  const form = new FormData()
  form.append('images', new Blob([new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3])]), 'page-1.jpg')
  form.append('images', new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1])]), 'page-2.png')
  const r = await c.req('POST', '/api/ocr', { body: form })
  assert.equal(r.status, 200, r.text)
  assert.deepEqual(r.json, { text: '첫 번째 본문\n\n둘째 본문', pages: 2 })
  const content = ai.requests[0].messages[0].content
  assert.deepEqual(content.slice(1).map((p) => p.image_url.url.split(';')[0]), ['data:image/jpeg', 'data:image/png'])
})

test('OCR upload rejects non-image content', async () => {
  const form = new FormData()
  form.append('images', new Blob(['not-an-image']), 'page.txt')
  const r = await (await admin()).req('POST', '/api/ocr', { body: form })
  assert.equal(r.status, 400)
})

test('quiz prompt treats content as scope, not visible passage', () => {
  const prompt = aiMod.quizSystem('역사')
  assert.ok(prompt.includes('출제 범위'))
  assert.ok(prompt.includes('학습자가 본문을 보고 풀고 있다고 가정하지 마십시오'))
  assert.ok(prompt.includes('줄바꿈 단위 한 줄이나 문단 전체를 복사하지 말고'))
})

test('isolation on every access path', async () => {
  const { uid, qid, question } = await quiz()
  const b = await bob()
  for (const path of ['/api/units', '/api/quizzes']) {
    const r = await b.get(path)
    assert.equal(r.status, 200)
    assert.deepEqual(Object.values(r.json)[0], [])
  }
  assert.deepEqual((await b.get('/api/stats')).json, { units: [], topics: [], wrong: [] })
  assert.deepEqual((await b.get('/api/export')).json.units, [])
  for (const path of [`/api/units/${uid}`, `/api/quiz/${qid}`]) {
    assert.equal((await b.get(path)).status, 404)
    assert.equal((await b.delete(path)).status, 404)
  }
  assert.equal((await b.post('/api/answer', { question_id: question, answer: 'x+1' })).status, 404)
  const r = await b.post('/api/quiz', { unit_ids: [uid], mode: 'retry' }, { headers: { 'Idempotency-Key': key() } })
  assert.equal((await b.waitJob(r)).http_status, 404)
})

test('brand assets and manifest are served', async () => {
  const asset = await fetch(w.base + '/assets/brand/onstudy-wordmark.webp')
  const manifest = await fetch(w.base + '/manifest.webmanifest')
  assert.equal(asset.status, 200)
  assert.equal(asset.headers.get('content-type'), 'image/webp')
  assert.equal(manifest.status, 200)
  assert.ok(manifest.headers.get('content-type').startsWith('application/manifest+json'))
})

test('react frontend and hashed assets are served', async () => {
  const index = await fetch(w.base + '/')
  assert.equal(index.status, 200)
  const html = await index.text()
  assert.ok(html.includes('<div id="root"></div>'))
  const m = html.match(/src="(\/react\/assets\/[^"]+\.js)"/)
  assert.ok(m)
  const asset = await fetch(w.base + m[1])
  assert.equal(asset.status, 200)
  assert.ok(asset.headers.get('content-type').includes('javascript'))
  assert.equal((await fetch(w.base + '/index.html')).status, 404)
})

test('login limits are per account+IP and persistent', async () => {
  const a = new Client(w.base, '10.0.0.1')
  for (let i = 0; i < 5; i++) assert.equal((await a.post('/api/login', { username: 'nobody', password: 'wrong' })).status, 401)
  assert.equal((await a.post('/api/login', { username: 'nobody', password: 'wrong' })).status, 429)
  const other = new Client(w.base, '10.0.0.2')
  assert.equal((await other.post('/api/login', { username: 'admin', password: 'test-admin-password' })).status, 200)
  assert.equal((await new Client(w.base, '10.0.0.1').post('/api/login', { username: 'nobody', password: 'wrong' })).status, 429)
})

test('signup closed and origin check', async () => {
  const c = new Client(w.base)
  assert.equal((await c.get('/api/me')).json.signup_open, false)
  assert.equal((await c.post('/api/signup', { username: 'test', password: '1234567890' })).status, 403)
  assert.equal((await c.post('/api/login', {}, { headers: { Origin: 'https://evil.example' } })).status, 403)
  assert.equal((await c.post('/', {})).status, 405)
})

test('werkzeug scrypt hashes from the Flask DB still log in', async () => {
  addStudent()
  const c = new Client(w.base)
  assert.equal((await c.post('/api/login', { username: 'student', password: 'wrong-password' })).status, 401)
  await c.login('student', STUDENT_PASSWORD)
  const me = (await c.get('/api/me')).json
  assert.equal(me.user, 'student')
  assert.equal(me.admin, false)
})

test('password change invalidates other session', async () => {
  addStudent()
  const c = await new Client(w.base).login('student', STUDENT_PASSWORD)
  const b = await new Client(w.base).login('student', STUDENT_PASSWORD)
  assert.equal((await c.post('/api/password', { old_password: STUDENT_PASSWORD, new_password: 'changed-password' })).status, 200)
  assert.equal((await b.get('/api/units')).status, 401)
  assert.equal((await c.get('/api/units')).status, 200)
  await new Client(w.base).login('student', 'changed-password')
})

test('session revocation when the stored hash changes', async () => {
  addStudent()
  const c = await new Client(w.base).login('student', STUDENT_PASSWORD)
  w.db.prepare("UPDATE users SET pw_hash=pw_hash||'0' WHERE username='student'").run()
  assert.equal((await c.get('/api/units')).status, 401)
})

test('only two AI calls run at once (atomic reservation)', async () => {
  const c = await admin()
  const ids = []
  for (let i = 0; i < 6; i++) ids.push((await quiz({ answer: { text: 'x+1', accepted: [] } })).question)
  for (let i = 0; i < 6; i++) ai.reply(async () => { await new Promise((r) => setTimeout(r, 800)); return { correct: false, feedback: '오답' } })
  const results = await Promise.all(ids.map((q) => c.post('/api/answer', { question_id: q, answer: 'y' })))
  const codes = results.map((r) => r.status).sort()
  assert.deepEqual(codes, [200, 200, 429, 429, 429, 429])
  assert.equal(w.db.prepare('SELECT COUNT(*) n FROM ai_calls').get().n, 2)
})

test('per-user daily call limit for non-admin accounts', async () => {
  addStudent()
  const c = await new Client(w.base).login('student', STUDENT_PASSWORD)
  const uid = await unit(c)
  w.db.prepare('UPDATE quiz_sets SET owner=owner').run()
  const statuses = []
  for (let i = 0; i < 4; i++) {
    const { question } = await quiz({ owner: 'student', uid })
    ai.reply({ correct: true, feedback: '' })
    statuses.push((await c.post('/api/answer', { question_id: question, answer: 'y' })).status)
  }
  assert.deepEqual(statuses, [200, 200, 200, 429])
})

test('token budget keeps the reservation when the provider fails', async () => {
  const { question } = await quiz()
  ai.reply({ status: 500, body: { error: 'boom' } })
  const r = await (await admin()).post('/api/answer', { question_id: question, answer: 'y' })
  assert.equal(r.status, 502)
  const row = w.db.prepare('SELECT * FROM ai_calls').get()
  assert.equal(row.status, 'failed')
  assert.ok(row.reserved_tokens > 0)
})

test('duplicate answer calls AI once', async () => {
  const { question } = await quiz()
  ai.reply(async () => { await new Promise((r) => setTimeout(r, 1000)); return { correct: false, feedback: '오답' } })
  const c = await admin()
  const first = c.post('/api/answer', { question_id: question, answer: 'x-1' })
  await new Promise((r) => setTimeout(r, 400))
  const second = await c.post('/api/answer', { question_id: question, answer: 'x-1' })
  assert.equal(second.status, 409)
  assert.equal((await first).status, 200)
  assert.equal(ai.requests.length, 1)
  assert.equal(w.db.prepare('SELECT COUNT(*) n FROM attempts WHERE question_id=?').get(question).n, 1)
})

test('revision invalidates old questions', async () => {
  const c = await admin()
  const { uid, qid, question } = await quiz()
  assert.equal((await c.put(`/api/units/${uid}`, { subject: '수학', title: '변경', content: '변경된 본문은 원래 본문과 다른 내용입니다.'.repeat(3) })).status, 200)
  assert.equal((await c.get(`/api/quiz/${qid}`)).status, 200)
  assert.equal((await c.post('/api/answer', { question_id: question, answer: 'x+1' })).status, 409)
  const topics = (await c.get('/api/stats')).json.topics
  assert.ok(!topics.some((t) => t.unit_id === uid))
})

test('deleting a unit updates mixed quiz unit ids', async () => {
  const c = await admin()
  const { uid, qid } = await quiz()
  const uid2 = await unit(c)
  w.db.prepare('UPDATE quiz_sets SET unit_ids=? WHERE id=?').run(JSON.stringify([uid, uid2]), qid)
  w.db.prepare(`INSERT INTO questions(quiz_set_id,unit_id,position,type,topic,question,choices_json,prompts_json,answer_json,explanation,evidence)
    SELECT quiz_set_id,?,1,type,topic,question,choices_json,prompts_json,answer_json,explanation,evidence FROM questions WHERE quiz_set_id=?`).run(uid2, qid)
  assert.equal((await c.delete(`/api/units/${uid}`)).status, 200)
  assert.deepEqual((await c.get(`/api/quiz/${qid}`)).json.quiz.unit_ids, [uid2])
})

const GUIDE = { one_line: '함수 요약', topics: ['함수', '함수', '대응'], terms: [], sequence: [], examples: [], connections: [], pitfalls: [] }

test('jobs are idempotent and owner scoped', async () => {
  const c = await admin()
  const uid = await unit(c)
  ai.reply(GUIDE)
  const headers = { 'Idempotency-Key': key() }
  const r = await c.post(`/api/units/${uid}/guide`, { force: true }, { headers })
  const done = await c.waitJob(r)
  assert.equal(done.http_status, 200)
  assert.deepEqual(done.result.unit.topics, ['함수', '대응'])
  const again = await c.post(`/api/units/${uid}/guide`, { force: true }, { headers })
  assert.deepEqual(again.json, r.json)
  assert.equal((await c.post(`/api/units/${uid}/guide`, { force: false }, { headers })).status, 409)
  assert.equal((await (await bob()).get('/api/jobs/' + r.json.job_id)).status, 404)
  assert.equal(ai.requests.length, 1)
  assert.equal((await c.post(`/api/units/${uid}/guide`, {})).status, 400)
})

test('AI output cap and accounting', async () => {
  const c = await admin()
  const uid = await unit(c)
  ai.reply(GUIDE)
  await c.waitJob(await c.post(`/api/units/${uid}/guide`, {}, { headers: { 'Idempotency-Key': key() } }))
  assert.equal(ai.requests[0].max_completion_tokens, 6000)
  assert.equal(ai.requests[0].reasoning_effort, 'low')
  assert.equal(ai.requests[0].response_format.json_schema.strict, true)
  const row = w.db.prepare('SELECT * FROM ai_calls').get()
  assert.equal(row.total_tokens, 16)
  assert.equal(row.reserved_tokens, 0)
  assert.equal(row.status, 'succeeded')
})

test('generated quiz checks revision and reports shortfall', async () => {
  const c = await admin()
  const uid = await unit(c)
  w.db.prepare('UPDATE units SET topics_json=? WHERE id=?').run(JSON.stringify(['함수']), uid)
  const question = {
    type: 'mcq', unit_id: uid, topic: '함수', question: '함수의 특징은 무엇인가?', choices: ['대응', '색상', '위치', '온도'],
    prompts: [], answer_index: 0, answer_seq: [], answer_text: '', accepted: [], explanation: '함수는 대응이다.', evidence: EVIDENCE, difficulty: 2,
  }
  ai.reply({ questions: [question] })
  ai.reply({ questions: [question] })
  const out = await c.waitJob(await c.post('/api/quiz', { unit_ids: [uid], mode: 'initial', counts: { mcq: 2 } }, { headers: { 'Idempotency-Key': key() } }))
  assert.equal(out.http_status, 200, JSON.stringify(out))
  assert.deepEqual(out.result.missing, { mcq: 1 })
  const q = (await c.get(`/api/quiz/${out.result.quiz_id}`)).json.quiz.questions[0]
  assert.ok(!('answer' in q))
  assert.equal((await c.post('/api/answer', { question_id: q.id, answer: 0 })).json.result.is_correct, true)
  assert.match(ai.requests[1].messages[1].content, /이미 출제된 문제/)
})

for (const [legacy, react] of [['order', 'sequence'], ['cause_effect', 'matching']]) {
  test(`legacy type ${legacy} is normalized for react`, async () => {
    const c = await admin()
    const { qid, question } = await quiz()
    w.db.prepare('UPDATE questions SET type=? WHERE id=?').run(legacy, question)
    assert.equal((await c.get(`/api/quiz/${qid}`)).json.quiz.questions[0].type, react)
  })
}

test('exclusion removes question from stats and retry', async () => {
  const c = await admin()
  const { uid, question } = await quiz({ kind: 'mcq', answer: 0 })
  assert.equal((await c.post('/api/answer', { question_id: question, answer: 1 })).status, 200)
  const wrongFor = async () => (await c.get('/api/stats')).json.wrong.filter((x) => x.unit_id === uid)
  assert.equal((await wrongFor()).length, 1)
  // Retry builds a new quiz from that wrong answer, with choices reshuffled and the answer remapped.
  const retry = await c.waitJob(await c.post('/api/quiz', { unit_ids: [uid], mode: 'retry' }, { headers: { 'Idempotency-Key': key() } }))
  assert.equal(retry.http_status, 200, JSON.stringify(retry))
  const rq = (await c.get(`/api/quiz/${retry.result.quiz_id}`)).json.quiz.questions[0]
  const correct = rq.choices.indexOf('a')
  assert.equal((await c.post('/api/answer', { question_id: rq.id, answer: correct })).json.result.is_correct, true)
  assert.equal((await (await bob()).post(`/api/questions/${question}/exclude`, {})).status, 404)
  assert.equal((await c.post(`/api/questions/${question}/exclude`, {})).status, 200)
  assert.equal((await wrongFor()).length, 0)
  assert.ok(!(await c.get('/api/stats')).json.topics.some((t) => t.unit_id === uid && t.total > 1))
})

test('guide compare-and-swap rejects a concurrent edit', async () => {
  const c = await admin()
  const uid = await unit(c)
  ai.reply(() => {
    w.db.prepare('UPDATE units SET revision=revision+1 WHERE id=?').run(uid)
    return { ...GUIDE, topics: ['함수'] }
  })
  const out = await c.waitJob(await c.post(`/api/units/${uid}/guide`, {}, { headers: { 'Idempotency-Key': key() } }))
  assert.equal(out.http_status, 409)
})

test('admin pages are admin only; export downloads', async () => {
  const c = await admin()
  assert.equal((await c.get('/api/admin/users')).status, 200)
  const usage = await c.get('/api/admin/usage?days=7')
  assert.equal(usage.status, 200)
  assert.equal(usage.json.days, 7)
  addStudent()
  const s = await new Client(w.base).login('student', STUDENT_PASSWORD)
  assert.equal((await s.get('/api/admin/users')).status, 403)
  const ex = await c.get('/api/export')
  assert.match(ex.headers.get('content-disposition'), /attachment; filename="onstudy-\d{4}-\d{2}-\d{2}\.json"/)
  assert.equal(ex.headers.get('cache-control'), 'no-store')
  assert.equal((await new Client(w.base).get('/api/units')).status, 401)
})
