import {
  callAi, callOcr, GRADE_SCHEMA, GUIDE_SCHEMA, gradeSystem, guideSystem, imageType, MINI_SCHEMA, miniSystem,
  QUIZ_SCHEMA, quizSystem, TYPES,
} from './ai'
import { MAX_CONTENT_CHARS } from './config'
import { jsonBody, me, type Ctx } from './context'
import { ApiError, clen, deepEqual, epoch, isInt, norm, now, sha256hex, shuffle, today, utf8len } from './util'

type Row = Record<string, any>

export const all = async (c: Ctx, sql: string, ...p: unknown[]) => (await c.db.prepare(sql).bind(...p).all<Row>()).results
export const first = (c: Ctx, sql: string, ...p: unknown[]) => c.db.prepare(sql).bind(...p).first<Row>()
export const run = (c: Ctx, sql: string, ...p: unknown[]) => c.db.prepare(sql).bind(...p).run()
const marks = (n: number) => Array(n).fill('?').join(',')

// 구버전(역사 전용 시절) DB에 저장된 유형과의 하위 호환용
const LEGACY_TYPE_MAP: Record<string, string> = { order: 'sequence', cause_effect: 'matching' }
const TYPE_LABEL: Record<string, string> = {
  mcq: '객관식', ox: 'O/X', sequence: '순서 배열', matching: '짝 연결', short: '단답형',
  order: '순서 배열', cause_effect: '짝 연결',
}
const MAX_SUBJECT_CHARS = 30
const MODE_LABEL: Record<string, string> = { initial: '일반 퀴즈', weak: '약점 집중', retry: '오답 다시 풀기' }

// ---------------------------------------------------------------- 레이트 리밋 (원자적)
export async function rateLimit(c: Ctx, scope: string, limit: number, windowSec = 600, identity = '') {
  // Persist attempts (including successful signup); one INSERT ... WHERE is atomic in D1.
  const key = await sha256hex(`${scope}:${identity}`)
  const t = epoch()
  const [, ins] = await c.db.batch([
    c.db.prepare('DELETE FROM rate_events WHERE occurred < ?').bind(t - 86400),
    c.db.prepare('INSERT INTO rate_events(bucket,occurred) SELECT ?1,?2 WHERE (SELECT COUNT(*) FROM rate_events WHERE bucket=?1 AND occurred>?3) < ?4')
      .bind(key, t, t - windowSec, limit),
  ])
  if (ins.meta.changes !== 1) throw new ApiError('시도가 너무 많습니다. 잠시 후 다시 시도하세요.', 429)
}

// ---------------------------------------------------------------- 텍스트 정규화 / 근거 검증
/** 정답 근거가 본문의 하나의 연속된 부분인지 검사한다 (최대 길이·문장 수 제한, 중략 금지). */
export function evidenceOk(evidence: string, normContent: string): boolean {
  const raw = (evidence || '').trim()
  if (!raw || clen(raw) > 400 || /\.{3}|…|\[…\]|\(중략\)/.test(raw)) return false
  if ((raw.match(/[.!?。！？](?=["'’”》』」】)]?(?:\s|$))/gu) || []).length > 2) return false
  const ne = norm(raw)
  return clen(ne) >= 8 && normContent.includes(ne)
}

function mapTopic(topic: string, topics: string[]): string | null {
  if (topics.includes(topic)) return topic
  const nt = norm(topic)
  return topics.find((t) => norm(t) === nt) ?? null
}

// ---------------------------------------------------------------- 단원 헬퍼
export function unitSubject(u: Row): string {
  return String(u?.subject ?? '').trim() || '역사'
}

function subjectLabel(units: Row[]): string {
  const subs = [...new Set(units.map((u) => unitSubject(u)))].sort().filter(Boolean)
  if (!subs.length) return '학습'
  return subs.join(', ')
}

async function unitOr404(c: Ctx, uid: number, owner: string | null = null): Promise<Row> {
  const row = await first(c, 'SELECT * FROM units WHERE id=?', uid)
  if (!row || (owner !== null && (row.owner ?? '') !== owner)) throw new ApiError('단원을 찾을 수 없습니다.', 404)
  return row
}
export const myUnitOr404 = (c: Ctx, uid: number) => unitOr404(c, uid, me(c))

async function myQuizOr404(c: Ctx, qid: number): Promise<Row> {
  const row = await first(c, 'SELECT * FROM quiz_sets WHERE id=?', qid)
  if (!row || (row.owner ?? '') !== me(c)) throw new ApiError('퀴즈를 찾을 수 없습니다.', 404)
  return row
}

function parseUnitIds(raw: unknown): number[] {
  if (!Array.isArray(raw) || !raw.length) throw new ApiError('단원을 하나 이상 선택하세요.')
  const ids: number[] = []
  for (const x of raw) {
    if (!isInt(x)) throw new ApiError('잘못된 단원 번호입니다.')
    if (!ids.includes(x)) ids.push(x)
  }
  if (ids.length > 10) throw new ApiError('한 번에 최대 10개 단원까지 선택할 수 있습니다.')
  return ids
}

/** 단원 번호 파싱 + 본인 소유 확인. 남의 단원이면 404. */
async function ownedUnitIds(c: Ctx, raw: unknown): Promise<number[]> {
  const ids = parseUnitIds(raw)
  const rows = await all(c, `SELECT id FROM units WHERE id IN (${marks(ids.length)}) AND owner=?`, ...ids, me(c))
  const found = new Set(rows.map((r) => r.id))
  if (found.size !== ids.length || !ids.every((i) => found.has(i))) throw new ApiError('단원을 찾을 수 없습니다.', 404)
  return ids
}

/** 구버전 가이드(timeline/people/causal) → 신버전(sequence/examples/connections) 변환. */
function guideCompat(g: any) {
  if (!g || typeof g !== 'object' || Array.isArray(g)) return g
  if (!('sequence' in g) && 'timeline' in g) g.sequence = g.timeline || []
  if (!('examples' in g) && 'people' in g) g.examples = g.people || []
  if (!('connections' in g) && 'causal' in g) g.connections = g.causal || []
  for (const k of ['timeline', 'people', 'causal']) delete g[k]
  return g
}

function unitToDict(u: Row, full = false) {
  const d: Row = {
    id: u.id, subject: unitSubject(u), title: u.title, chars: clen(u.content),
    has_guide: !!u.guide_json, updated_at: u.updated_at,
  }
  if (full) {
    d.content = u.content
    d.guide = null
    if (u.guide_json) {
      try { d.guide = guideCompat(JSON.parse(u.guide_json)) } catch { d.guide = null }
    }
    d.topics = u.topics_json ? JSON.parse(u.topics_json) : []
  }
  return d
}

function cleanSubject(body: Row): string {
  // 구버전 클라이언트 호환: subject가 없으면 "역사"로 간주
  const subject = String(body.subject || '역사').trim()
  if (!subject) throw new ApiError('과목을 입력하세요.')
  if (clen(subject) > MAX_SUBJECT_CHARS) throw new ApiError(`과목명은 ${MAX_SUBJECT_CHARS}자 이내로 입력하세요.`)
  return subject
}

function cleanTitleContent(body: Row): [string, string, string] {
  const subject = cleanSubject(body)
  const title = String(body.title ?? '').trim()
  const content = String(body.content ?? '').replace(/\r\n/g, '\n').trim()
  if (!title) throw new ApiError('단원 이름을 입력하세요.')
  if (clen(title) > 100) throw new ApiError('단원 이름은 100자 이내로 입력하세요.')
  if (clen(content) < 50) throw new ApiError('본문이 너무 짧습니다. 최소 50자 이상 입력하세요.')
  if (clen(content) > MAX_CONTENT_CHARS) throw new ApiError(`본문이 너무 깁니다. ${MAX_CONTENT_CHARS.toLocaleString('en-US')}자 이내로 나눠서 저장하세요.`)
  return [subject, title, content]
}

// ---------------------------------------------------------------- 단원 API
export async function listUnits(c: Ctx) {
  const user = me(c)
  const units = await all(c, 'SELECT * FROM units WHERE owner=? ORDER BY id', user)
  const stat = new Map<number, [number, number]>()
  for (const r of await all(c,
    `SELECT q.unit_id, COUNT(*) total, COALESCE(SUM(a.is_correct),0) correct
       FROM attempts a JOIN questions q ON q.id=a.question_id
       JOIN quiz_sets s ON s.id=q.quiz_set_id
       JOIN units u ON u.id=q.unit_id AND u.revision=q.unit_revision
     WHERE q.unit_id IS NOT NULL AND q.excluded=0 AND s.owner=? GROUP BY q.unit_id`, user)) {
    stat.set(r.unit_id, [r.total, r.correct])
  }
  return {
    units: units.map((u) => {
      const d = unitToDict(u)
      ;[d.total, d.correct] = stat.get(u.id) ?? [0, 0]
      return d
    }),
  }
}

export async function createUnit(c: Ctx) {
  await rateLimit(c, 'unit-create', 60, 3600, me(c))
  const n = await c.db.prepare('SELECT COUNT(*) n FROM units WHERE owner=?').bind(me(c)).first<number>('n')
  if ((n ?? 0) >= 500) throw new ApiError('단원은 최대 500개까지 저장할 수 있습니다.', 429)
  const [subject, title, content] = cleanTitleContent(jsonBody(c))
  const t = now(c.cfg.timezone)
  const res = await run(c, 'INSERT INTO units(owner,subject,title,content,created_at,updated_at) VALUES(?,?,?,?,?,?)', me(c), subject, title, content, t, t)
  return { unit: unitToDict(await myUnitOr404(c, res.meta.last_row_id), true) }
}

export async function ocrBookPages(c: Ctx, form: FormData) {
  await rateLimit(c, 'ocr', 10, 3600, me(c))
  const uploads = form.getAll('images').filter((f): f is File => typeof f !== 'string')
  if (!uploads.length) throw new ApiError('책 페이지 사진을 선택하세요.')
  if (uploads.length > c.cfg.ocrMaxImages) throw new ApiError(`사진은 한 번에 최대 ${c.cfg.ocrMaxImages}장까지 변환할 수 있습니다.`)
  const images: [Uint8Array, string][] = []
  let total = 0
  for (const upload of uploads) {
    const data = new Uint8Array(await upload.arrayBuffer())
    total += data.length
    if (!data.length) throw new ApiError('비어 있는 이미지가 있습니다.')
    if (total > c.cfg.maxUploadBytes) throw new ApiError('압축한 사진의 총용량이 너무 큽니다.', 413)
    const mime = imageType(data)
    if (!mime) throw new ApiError('JPG, PNG, WEBP, GIF 이미지만 사용할 수 있습니다.')
    images.push([data, mime])
  }
  const text = await callOcr(c, images)
  return { text, pages: images.length }
}

export async function getUnit(c: Ctx, uid: number) {
  return { unit: unitToDict(await myUnitOr404(c, uid), true) }
}

export async function updateUnit(c: Ctx, uid: number) {
  const old = await myUnitOr404(c, uid)
  const [subject, title, content] = cleanTitleContent(jsonBody(c))
  const t = now(c.cfg.timezone)
  if (content !== old.content || subject !== unitSubject(old)) {
    await run(c, 'UPDATE units SET subject=?,title=?,content=?,guide_json=NULL,topics_json=NULL,revision=revision+1,updated_at=? WHERE id=?',
      subject, title, content, t, uid)
  } else {
    await run(c, 'UPDATE units SET title=?,updated_at=? WHERE id=?', title, t, uid)
  }
  return { unit: unitToDict(await myUnitOr404(c, uid), true) }
}

export async function deleteUnit(c: Ctx, uid: number) {
  await myUnitOr404(c, uid)
  const user = me(c)
  const sets = await all(c, 'SELECT id,unit_ids FROM quiz_sets WHERE owner=?', user)
  await c.db.batch([
    c.db.prepare('DELETE FROM questions WHERE unit_id=? AND quiz_set_id IN (SELECT id FROM quiz_sets WHERE owner=?)').bind(uid, user),
    c.db.prepare('DELETE FROM units WHERE id=?').bind(uid),
    ...sets.map((qs) => c.db.prepare('UPDATE quiz_sets SET unit_ids=? WHERE id=?')
      .bind(JSON.stringify((JSON.parse(qs.unit_ids) as number[]).filter((x) => x !== uid)), qs.id)),
    c.db.prepare('DELETE FROM quiz_sets WHERE owner=? AND id NOT IN (SELECT DISTINCT quiz_set_id FROM questions)').bind(user),
  ])
  return { ok: true }
}

async function generateGuide(c: Ctx, unit: Row): Promise<Row> {
  const subject = unitSubject(unit)
  const user = `[과목] ${subject}\n[단원 제목] ${unit.title}\n\n[본문 시작]\n${unit.content}\n[본문 끝]`
  const g = guideCompat(await callAi(c, 'guide', guideSystem(subject), user, 'study_guide', GUIDE_SCHEMA))
  const topics: string[] = []
  for (const raw of Array.isArray(g?.topics) ? g.topics : []) {
    const t = String(raw).trim()
    if (t && !topics.includes(t)) topics.push(t)
  }
  if (!topics.length) throw new ApiError('AI가 주제 목록을 만들지 못했습니다. 다시 시도하세요.', 502)
  g.topics = topics.slice(0, 10)
  const res = await run(c, 'UPDATE units SET guide_json=?, topics_json=?, updated_at=? WHERE id=? AND revision=?',
    JSON.stringify(g), JSON.stringify(g.topics), now(c.cfg.timezone), unit.id, unit.revision)
  if (res.meta.changes !== 1) throw new ApiError('생성 중 본문이 변경되었습니다. 다시 생성하세요.', 409)
  return myUnitOr404(c, unit.id)
}

export async function makeGuide(c: Ctx, uid: number) {
  let unit = await myUnitOr404(c, uid)
  const body = c.body as Row | undefined
  const force = !!body && typeof body === 'object' && !Array.isArray(body) && !!body.force
  if (!unit.guide_json || force) unit = await generateGuide(c, unit)
  return { unit: unitToDict(unit, true) }
}

// ---------------------------------------------------------------- 문제 생성
function unitsBlock(units: Row[]): string {
  return units.map((u) => {
    const topics = (JSON.parse(u.topics_json) as string[]).join(', ')
    return `=== 단원 unit_id=${u.id} / 과목: ${unitSubject(u)} / 제목: ${u.title} ===\n` +
      `허용 주제 태그: ${topics}\n[본문 시작]\n${u.content}\n[본문 끝]`
  }).join('\n\n')
}

const need = (r: Row, k: string) => {
  if (!(k in r)) throw new TypeError(k)
  return r[k]
}
const isPerm = (seq: unknown, n: number) =>
  Array.isArray(seq) && seq.length === n && seq.every(isInt) && [...seq].sort((a, b) => a - b).every((v, i) => v === i)

/** AI가 만든 문제를 검증·정규화. 통과하지 못하면 null. */
export function normalizeQuestion(r: Row, unitMap: Map<number, Row>, ncontent: Map<number, string>): Row | null {
  try {
    const t = LEGACY_TYPE_MAP[r.type] ?? r.type
    let uid = r.unit_id
    if (!unitMap.has(uid)) {
      if (unitMap.size === 1) uid = [...unitMap.keys()][0]
      else return null
    }
    const question = String(need(r, 'question')).trim()
    const explanation = String(need(r, 'explanation')).trim()
    const evidence = String(need(r, 'evidence')).trim()
    let choices = (need(r, 'choices') as unknown[]).map((x) => String(x).trim())
    let prompts = (need(r, 'prompts') as unknown[]).map((x) => String(x).trim())
    const ai = need(r, 'answer_index')
    const seq = need(r, 'answer_seq')
    if (!question || !explanation) return null
    let answer: unknown
    if (t === 'mcq') {
      if (!(choices.length >= 3 && choices.length <= 5) || new Set(choices).size !== choices.length) return null
      if (!isInt(ai) || !(ai >= 0 && ai < choices.length)) return null
      prompts = []
      answer = ai
    } else if (t === 'ox') {
      if (ai !== 0 && ai !== 1) return null
      choices = ['O', 'X']
      prompts = []
      answer = ai
    } else if (t === 'sequence') {
      const n = choices.length
      if (!(n >= 3 && n <= 6) || !isPerm(seq, n)) return null
      prompts = []
      answer = [...seq]
    } else if (t === 'matching') {
      const n = prompts.length
      if (!(n >= 2 && n <= 5) || choices.length !== n || !isPerm(seq, n)) return null
      answer = [...seq]
    } else if (t === 'short') {
      const text = String(need(r, 'answer_text')).trim()
      if (!text) return null
      const acc = (need(r, 'accepted') as unknown[]).map((a) => String(a).trim()).filter(Boolean)
      choices = []
      prompts = []
      answer = { text, accepted: acc }
    } else {
      return null
    }
    if (!evidenceOk(evidence, ncontent.get(uid)!)) return null
    const topic = mapTopic(String(need(r, 'topic')).trim(), JSON.parse(unitMap.get(uid)!.topics_json))
    if (topic === null) return null
    const diff = [1, 2, 3].includes(r.difficulty) ? r.difficulty : 2
    return { unit_id: uid, type: t, topic, question, choices, prompts, answer, explanation, evidence, difficulty: diff }
  } catch {
    return null
  }
}

/** 검증을 통과한 문제만 모아 반환. 부족하면 한 번 더 요청. */
async function generateQuestions(c: Ctx, units: Row[], counts: Record<string, number>, focus: Map<number, string[]> | null,
  avoid: string[] | null, kind: string): Promise<Row[]> {
  const unitMap = new Map(units.map((u) => [u.id as number, u]))
  const ncontent = new Map(units.map((u) => [u.id as number, norm(u.content)]))
  const accepted: Row[] = []
  const seen = new Set((avoid || []).map(norm))
  const block = unitsBlock(units)
  for (let round = 0; round < 2; round++) {
    const ask: [string, number][] = []
    for (const t of TYPES) {
      const n = Math.max(0, (counts[t] || 0) - accepted.filter((q) => q.type === t).length)
      if (n) ask.push([t, Math.ceil(n * 1.4)])
    }
    if (!ask.length) break
    const lines = [block, '', '[출제 요청]']
    lines.push('유형별 문제 수: ' + ask.map(([t, n]) => `${TYPE_LABEL[t]}(${t}) ${n}문제`).join(', '))
    if (focus) {
      const fl = [...focus].map(([uid, ts]) => `- unit_id=${uid}: ${ts.join(', ')}`).join('\n')
      lines.push('약점 주제(전체 문제의 약 80%를 여기서 출제하고, 나머지는 다른 주제를 복습용으로 출제):\n' + fl)
    }
    const prior = [...(avoid || []), ...accepted.map((q) => q.question as string)]
    if (prior.length) {
      const pl = prior.slice(-80).map((p) => `- ${[...p].slice(0, 90).join('')}`).join('\n')
      lines.push('이미 출제된 문제(같은 질문, 같은 정답 반복 금지. 같은 개념이라도 다른 용어·사례·순서·연결 등 다른 각도에서 물을 것):\n' + pl)
    }
    const raw = await callAi(c, kind, quizSystem(subjectLabel(units)), lines.join('\n'), 'quiz', QUIZ_SCHEMA)
    let dropped = 0
    for (const r of Array.isArray(raw?.questions) ? raw.questions : []) {
      const q = r && typeof r === 'object' ? normalizeQuestion(r, unitMap, ncontent) : null
      if (!q) { dropped++; continue }
      const key = norm(q.question)
      if (seen.has(key)) continue
      if (accepted.filter((a) => a.type === q.type).length >= (counts[q.type] || 0)) continue
      seen.add(key)
      accepted.push(q)
    }
    console.log(`generate_questions: accepted=${accepted.length} dropped=${dropped}`)
  }
  if (!accepted.length) throw new ApiError('검증을 통과한 문제를 만들지 못했습니다. 본문 분량을 늘리거나 다시 시도하세요.', 502)
  return shuffle(accepted)
}

async function ensureGuides(c: Ctx, unitIds: number[]): Promise<Row[]> {
  const units: Row[] = []
  for (const uid of unitIds) {
    let u = await myUnitOr404(c, uid)
    if (!u.topics_json) u = await generateGuide(c, u)
    units.push(u)
  }
  return units
}

function parseCounts(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ApiError('문제 수 설정이 올바르지 않습니다.')
  const r = raw as Row
  const counts: Record<string, number> = {}
  for (const t of TYPES) {
    // 구버전 키(order/cause_effect)로 와도 신버전으로 합산 (하위 호환)
    const legacyKey = Object.keys(LEGACY_TYPE_MAP).find((k) => LEGACY_TYPE_MAP[k] === t)
    let v = r[t] ?? 0
    if (legacyKey && legacyKey in r) {
      const lv = r[legacyKey]
      if (isInt(lv)) v = (isInt(v) ? v : 0) + lv
    }
    if (!isInt(v) || v < 0 || v > 15) throw new ApiError('유형별 문제 수는 0~15 사이여야 합니다.')
    counts[t] = v
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  if (total < 1) throw new ApiError('문제를 하나 이상 선택하세요.')
  if (total > 30) throw new ApiError('한 번에 최대 30문제까지 출제할 수 있습니다.')
  return counts
}

// ---------------------------------------------------------------- 통계 / 약점
/** 본인 퀴즈셋의 풀이만 조회 (남의 기록 섞임 방지). */
async function attemptRows(c: Ctx, unitIds: number[] | null): Promise<Row[]> {
  let sql = `SELECT q.*, a.id AS aid, a.user_answer_json, a.is_correct, a.feedback, a.answered_at
             FROM attempts a JOIN questions q ON q.id=a.question_id
             JOIN quiz_sets s ON s.id=q.quiz_set_id
             JOIN units u ON u.id=q.unit_id AND u.revision=q.unit_revision
             WHERE q.unit_id IS NOT NULL AND q.excluded=0 AND s.owner=?`
  const params: unknown[] = [me(c)]
  if (unitIds && unitIds.length) {
    sql += ` AND q.unit_id IN (${marks(unitIds.length)})`
    params.push(...unitIds)
  }
  return all(c, sql + ' ORDER BY a.id', ...params)
}

interface TopicStat { unit_id: number; unit_title: string; topic: string; total: number; correct: number; rate: number; last_correct: boolean; weak: boolean; provisional: boolean }

async function computeStats(c: Ctx, unitIds: number[] | null): Promise<TopicStat[]> {
  const titles = new Map((await all(c, 'SELECT id,title FROM units WHERE owner=?', me(c))).map((r) => [r.id, r.title]))
  // Map keeps first-insertion order with updated values, exactly like the Python dict.
  const latest = new Map<string, Row>()
  for (const r of await attemptRows(c, unitIds)) latest.set(JSON.stringify([r.unit_id, r.topic, norm(r.question)]), r)
  const recent = new Map<string, number>()
  const acc = new Map<string, { unit_id: number; topic: string; total: number; correct: number; last: number }>()
  for (const r of [...latest.values()].reverse()) {
    const key = JSON.stringify([r.unit_id, r.topic])
    if ((recent.get(key) || 0) >= 20) continue
    recent.set(key, (recent.get(key) || 0) + 1)
    let s = acc.get(key)
    if (!s) acc.set(key, (s = { unit_id: r.unit_id, topic: r.topic, total: 0, correct: 0, last: 1 }))
    s.total += 1
    s.correct += r.is_correct
    if (s.total === 1) s.last = r.is_correct
  }
  const out: TopicStat[] = [...acc.values()].map((s) => {
    const rate = s.correct / s.total
    return {
      unit_id: s.unit_id, unit_title: titles.get(s.unit_id) ?? '', topic: s.topic, total: s.total, correct: s.correct,
      rate: Math.round(rate * 1000) / 1000, last_correct: !!s.last, weak: s.total >= 3 && rate < 0.6, provisional: s.total < 3,
    }
  })
  out.sort((a, b) => (Number(!a.weak) - Number(!b.weak)) || (a.rate - b.rate) || (b.total - a.total))
  return out
}

/** 같은 문제(단원+문장 기준)의 가장 최근 풀이가 오답인 것들. 최신순. */
async function outstandingWrong(c: Ctx, unitIds: number[] | null): Promise<Row[]> {
  const latest = new Map<string, Row>()
  for (const r of await attemptRows(c, unitIds)) latest.set(JSON.stringify([r.unit_id, norm(r.question)]), r)
  return [...latest.values()].filter((r) => !r.is_correct).sort((a, b) => b.aid - a.aid)
}

export async function stats(c: Ctx) {
  const user = me(c)
  const units = (await all(c,
    `SELECT u.id, u.title, COUNT(a.id) total, COALESCE(SUM(a.is_correct),0) correct
       FROM units u
       LEFT JOIN questions q ON q.unit_id=u.id AND q.unit_revision=u.revision AND q.excluded=0
         AND q.quiz_set_id IN (SELECT id FROM quiz_sets WHERE owner=?)
       LEFT JOIN attempts a ON a.question_id=q.id
       WHERE u.owner=? GROUP BY u.id ORDER BY u.id`, user, user))
    .map((r) => ({ id: r.id, title: r.title, total: r.total, correct: r.correct }))
  const myIds = units.map((u) => u.id)
  const titles = new Map(units.map((u) => [u.id, u.title]))
  const wrong = (await outstandingWrong(c, myIds)).slice(0, 60).map((r) => ({
    unit_id: r.unit_id, unit_title: titles.get(r.unit_id) ?? '', topic: r.topic, type: r.type, question: r.question,
    choices: JSON.parse(r.choices_json), prompts: JSON.parse(r.prompts_json), answer: JSON.parse(r.answer_json),
    user_answer: JSON.parse(r.user_answer_json), explanation: r.explanation, evidence: r.evidence,
  }))
  return { units, topics: await computeStats(c, myIds), wrong }
}

// ---------------------------------------------------------------- 퀴즈
function qPublic(row: Row, attempt?: Row | null) {
  const d: Row = {
    id: row.id, position: row.position, unit_id: row.unit_id, type: LEGACY_TYPE_MAP[row.type] ?? row.type,
    question: row.question, choices: JSON.parse(row.choices_json), prompts: JSON.parse(row.prompts_json),
    answered: !!attempt, excluded: !!row.excluded,
  }
  if (attempt) {
    Object.assign(d, {
      topic: row.topic, answer: JSON.parse(row.answer_json), explanation: row.explanation, evidence: row.evidence,
      user_answer: JSON.parse(attempt.user_answer_json), is_correct: !!attempt.is_correct, feedback: attempt.feedback || '',
    })
  }
  return d
}

export async function createQuiz(c: Ctx) {
  const body = jsonBody(c)
  const unitIds = await ownedUnitIds(c, body.unit_ids)
  const mode = body.mode ?? 'initial'
  if (!(mode in MODE_LABEL)) throw new ApiError('알 수 없는 퀴즈 유형입니다.')
  const user = me(c)
  const unitsAll: Row[] = []
  for (const uid of unitIds) unitsAll.push(await myUnitOr404(c, uid))
  if (mode !== 'retry' && unitsAll.reduce((n, u) => n + utf8len(u.content), 0) > c.cfg.maxAiInputBytes - 20000)
    throw new ApiError('선택한 본문이 너무 깁니다. 출제 범위를 줄여 주세요.')
  let title = `${MODE_LABEL[mode]}: ` + unitsAll.map((u) => u.title).join(', ')
  if (clen(title) > 120) title = [...title].slice(0, 117).join('') + '...'

  let questions: Row[]
  let counts: Record<string, number> = {}
  if (mode === 'retry') {
    const wrong = (await outstandingWrong(c, unitIds)).slice(0, 30)
    if (!wrong.length) throw new ApiError('다시 풀 오답이 없습니다.')
    questions = wrong.map((r) => ({
      unit_id: r.unit_id, type: r.type, topic: r.topic, question: r.question,
      choices: JSON.parse(r.choices_json), prompts: JSON.parse(r.prompts_json), answer: JSON.parse(r.answer_json),
      explanation: r.explanation, evidence: r.evidence, difficulty: r.difficulty,
    }))
    for (const q of questions) {
      if (['mcq', 'sequence', 'matching', 'order', 'cause_effect'].includes(q.type)) {
        const order = shuffle([...q.choices.keys()])
        q.choices = order.map((i: number) => q.choices[i])
        q.answer = q.type === 'mcq' ? order.indexOf(q.answer) : (q.answer as number[]).map((i) => order.indexOf(i))
      }
    }
    shuffle(questions)
  } else {
    counts = parseCounts(body.counts)
    const units = await ensureGuides(c, unitIds)
    let focus: Map<number, string[]> | null = null
    let avoid: string[]
    if (mode === 'weak') {
      const weak = (await computeStats(c, unitIds)).filter((s) => s.weak)
      if (!weak.length) throw new ApiError('약점으로 분류된 주제가 아직 없습니다. 먼저 일반 퀴즈를 풀어 보세요.')
      focus = new Map()
      for (const s of weak) {
        if (!focus.has(s.unit_id)) focus.set(s.unit_id, [])
        focus.get(s.unit_id)!.push(s.topic)
      }
      avoid = (await all(c, `SELECT DISTINCT q.question FROM questions q JOIN quiz_sets s ON s.id=q.quiz_set_id WHERE s.owner=? AND q.unit_id IN (${marks(unitIds.length)})`,
        user, ...unitIds)).map((r) => r.question).slice(-120)
    } else {
      avoid = (await all(c, `SELECT DISTINCT q.question FROM questions q JOIN quiz_sets s ON s.id=q.quiz_set_id WHERE s.owner=? AND q.unit_id IN (${marks(unitIds.length)}) ORDER BY q.id DESC LIMIT 60`,
        user, ...unitIds)).map((r) => r.question)
    }
    questions = await generateQuestions(c, units, counts, focus, avoid, mode)
  }

  // Revision check and insert happen in one statement (D1 has no BEGIN IMMEDIATE).
  const guard = unitsAll.map(() => '(SELECT revision FROM units WHERE id=?)=?').join(' AND ')
  const ins = await c.db.prepare(`INSERT INTO quiz_sets(owner,mode,unit_ids,title,created_at) SELECT ?,?,?,?,? WHERE ${guard}`)
    .bind(user, mode, JSON.stringify(unitIds), title, now(c.cfg.timezone), ...unitsAll.flatMap((u) => [u.id, u.revision])).run()
  if (ins.meta.changes !== 1) throw new ApiError('생성 중 본문이 변경되었습니다. 다시 생성하세요.', 409)
  const setId = ins.meta.last_row_id
  try {
    await c.db.batch(questions.map((q, i) => c.db.prepare(
      `INSERT INTO questions(quiz_set_id,unit_id,position,type,topic,question,choices_json,prompts_json,answer_json,explanation,evidence,difficulty,unit_revision)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,COALESCE((SELECT revision FROM units WHERE id=?),1))`,
    ).bind(setId, q.unit_id, i, q.type, q.topic, q.question, JSON.stringify(q.choices), JSON.stringify(q.prompts),
      JSON.stringify(q.answer), q.explanation, q.evidence, q.difficulty ?? 2, q.unit_id)))
  } catch (e) {
    await run(c, 'DELETE FROM quiz_sets WHERE id=?', setId)
    throw e
  }
  const missing: Record<string, number> = {}
  if (mode !== 'retry') {
    for (const [t, n] of Object.entries(counts)) {
      const have = questions.filter((q) => q.type === t).length
      if (n > have) missing[t] = n - have
    }
  }
  return { quiz_id: setId, count: questions.length, missing }
}

export async function listQuizzes(c: Ctx) {
  const rows = await all(c,
    `SELECT s.id, s.mode, s.title, s.created_at,
       (SELECT COUNT(*) FROM questions q WHERE q.quiz_set_id=s.id) AS total,
       (SELECT COUNT(*) FROM attempts a JOIN questions q ON q.id=a.question_id WHERE q.quiz_set_id=s.id) AS answered,
       (SELECT COALESCE(SUM(a.is_correct),0) FROM attempts a JOIN questions q ON q.id=a.question_id WHERE q.quiz_set_id=s.id) AS correct
     FROM quiz_sets s WHERE s.owner=? ORDER BY s.id DESC LIMIT 12`, me(c))
  return { quizzes: rows }
}

export async function getQuiz(c: Ctx, qid: number) {
  const s = await myQuizOr404(c, qid)
  const rows = await all(c, 'SELECT * FROM questions WHERE quiz_set_id=? ORDER BY position', qid)
  const atts = new Map<number, Row>()
  for (const r of await all(c, 'SELECT * FROM attempts WHERE question_id IN (SELECT id FROM questions WHERE quiz_set_id=?) ORDER BY id', qid)) atts.set(r.question_id, r)
  return {
    quiz: { id: s.id, mode: s.mode, title: s.title, unit_ids: JSON.parse(s.unit_ids), questions: rows.map((r) => qPublic(r, atts.get(r.id))) },
  }
}

export async function deleteQuiz(c: Ctx, qid: number) {
  await myQuizOr404(c, qid)
  await run(c, 'DELETE FROM quiz_sets WHERE id=?', qid)
  return { ok: true }
}

function intList(v: unknown, n: number): number[] | null {
  if (!Array.isArray(v) || v.length !== n || !v.every(isInt)) return null
  return v
}

/** 같은 문제를 동시에 두 번 채점하지 않도록 잠금 (Flask single_answer). */
export async function withAnswerLock<T>(c: Ctx, fn: () => Promise<T>): Promise<T> {
  const qid = jsonBody(c).question_id
  if (!isInt(qid)) throw new ApiError('잘못된 문제 번호입니다.')
  const key = `answer:${me(c)}:${qid}`
  const token = crypto.randomUUID()
  await run(c, 'DELETE FROM operation_locks WHERE expires<?', epoch())
  const got = await run(c, 'INSERT OR IGNORE INTO operation_locks VALUES(?,?,?)', key, token, epoch() + 120)
  if (got.meta.changes !== 1) throw new ApiError('이미 채점 중입니다. 잠시 후 다시 확인하세요.', 409)
  try {
    return await fn()
  } finally {
    await run(c, 'DELETE FROM operation_locks WHERE key=? AND token=?', key, token)
  }
}

export async function answer(c: Ctx) {
  const body = jsonBody(c)
  const qid = body.question_id
  let ua = body.answer
  const row = await first(c, 'SELECT q.* FROM questions q JOIN quiz_sets s ON s.id=q.quiz_set_id WHERE q.id=? AND s.owner=?', qid, me(c))
  if (!row) throw new ApiError('문제를 찾을 수 없습니다.', 404)
  const prev = await first(c, 'SELECT * FROM attempts WHERE question_id=? ORDER BY id DESC LIMIT 1', qid)
  if (prev) return { result: qPublic(row, prev) }
  const unit = await myUnitOr404(c, row.unit_id)
  if (unit.revision !== row.unit_revision) throw new ApiError('본문이 변경된 이전 문제입니다. 새 퀴즈를 만들어 주세요.', 409)

  const t = LEGACY_TYPE_MAP[row.type] ?? row.type
  const truth = JSON.parse(row.answer_json)
  const choices = JSON.parse(row.choices_json) as unknown[]
  let feedback = ''
  let ok: boolean
  if (t === 'mcq' || t === 'ox') {
    if (!isInt(ua) || !(ua >= 0 && ua < choices.length)) throw new ApiError('답을 선택하세요.')
    ok = ua === truth
  } else if (t === 'sequence' || t === 'matching') {
    ua = intList(ua, truth.length)
    if (ua === null || ua.some((x: number) => !(x >= 0 && x < choices.length))) throw new ApiError('모든 항목을 채워 주세요.')
    ok = deepEqual(ua, truth)
  } else if (t === 'short') {
    ua = String(ua || '').trim()
    if (!ua) throw new ApiError('답을 입력하세요.')
    if (clen(ua) > 300) throw new ApiError('답이 너무 깁니다.')
    const cands = new Set([norm(truth.text), ...(truth.accepted as string[]).map(norm)])
    if (cands.has(norm(ua))) {
      ok = true
    } else {
      // 단원이 있으면 과목 맞춤 채점 프롬프트 사용
      const subj = unitSubject(unit)
      const user = `[과목] ${subj}\n[문제] ${row.question}\n[공식 정답] ${truth.text}\n` +
        `[인정 표기] ${(truth.accepted as string[]).join(', ') || '없음'}\n` +
        `[본문 근거] ${row.evidence}\n[학생 답] ${ua}`
      const res = await callAi(c, 'grade', gradeSystem(subj), user, 'grade', GRADE_SCHEMA)
      ok = !!res?.correct
      feedback = String(res?.feedback ?? '').trim()
    }
  } else {
    throw new ApiError('지원하지 않는 문제 유형입니다.')
  }

  const ins = await run(c,
    `INSERT OR IGNORE INTO attempts(question_id,user_answer_json,is_correct,feedback,answered_at)
     SELECT ?,?,?,?,? WHERE (SELECT revision FROM units WHERE id=?)=?`,
    qid, JSON.stringify(ua), ok ? 1 : 0, feedback, now(c.cfg.timezone), row.unit_id, row.unit_revision)
  const att = await first(c, 'SELECT * FROM attempts WHERE question_id=? ORDER BY id DESC LIMIT 1', qid)
  if (ins.meta.changes !== 1 && !att) throw new ApiError('채점 중 본문이 변경되었습니다. 새 퀴즈를 만들어 주세요.', 409)
  return { result: qPublic(row, att) }
}

export async function excludeQuestion(c: Ctx, qid: number) {
  const row = await first(c, 'SELECT q.id FROM questions q JOIN quiz_sets s ON s.id=q.quiz_set_id WHERE q.id=? AND s.owner=?', qid, me(c))
  if (!row) throw new ApiError('문제를 찾을 수 없습니다.', 404)
  await run(c, 'UPDATE questions SET excluded=1 WHERE id=?', qid)
  return { ok: true }
}

// ---------------------------------------------------------------- 관리자
export async function adminUsers(c: Ctx) {
  const day = today(c.cfg.timezone)
  const agg = new Map((await all(c,
    `SELECT username, COUNT(*) calls, COALESCE(SUM(total_tokens),0) tokens,
       COALESCE(SUM(prompt_tokens),0) prompt, COALESCE(SUM(completion_tokens),0) completion
     FROM ai_calls GROUP BY username`)).map((r) => [r.username, r]))
  const todayAgg = new Map((await all(c,
    'SELECT username, COUNT(*) calls, COALESCE(SUM(total_tokens),0) tokens FROM ai_calls WHERE day=? GROUP BY username', day)).map((r) => [r.username, r]))
  const unitsBy = new Map((await all(c, 'SELECT owner, COUNT(*) units FROM units GROUP BY owner')).map((r) => [r.owner, r.units]))
  const quizzesBy = new Map((await all(c, 'SELECT owner, COUNT(*) quizzes FROM quiz_sets GROUP BY owner')).map((r) => [r.owner, r.quizzes]))
  const dbUsers = await all(c, 'SELECT username, is_admin, created_at FROM users ORDER BY id')
  const names = [...new Set([...c.cfg.users.keys(), ...dbUsers.map((r) => r.username)])].filter(Boolean).sort()
  const users = names.map((uid) => ({
    username: uid,
    source: c.cfg.users.has(uid) ? 'env' : 'signup',
    admin: c.cfg.users.has(uid),
    created_at: null as string | null,
    calls_total: agg.get(uid)?.calls ?? 0,
    tokens_total: agg.get(uid)?.tokens ?? 0,
    calls_today: todayAgg.get(uid)?.calls ?? 0,
    tokens_today: todayAgg.get(uid)?.tokens ?? 0,
    units: unitsBy.get(uid) ?? 0,
    quizzes: quizzesBy.get(uid) ?? 0,
  }))
  for (const r of dbUsers) {
    const u = users.find((x) => x.username === r.username)
    if (!u) continue
    u.source = 'signup'
    u.admin = !!r.is_admin
    u.created_at = r.created_at
  }
  return { users, today: day, daily_limit: c.cfg.dailyLimit, user_daily_limit: c.cfg.userDailyLimit }
}

export async function adminUsage(c: Ctx) {
  let days = parseInt(c.query.days ?? '14', 10)
  days = Number.isNaN(days) ? 14 : Math.max(1, Math.min(90, days))
  const start = today(c.cfg.timezone, days - 1)
  const daily = await all(c,
    `SELECT day, COUNT(*) calls, COALESCE(SUM(prompt_tokens),0) prompt,
       COALESCE(SUM(completion_tokens),0) completion, COALESCE(SUM(total_tokens),0) total
     FROM ai_calls WHERE day>=? GROUP BY day ORDER BY day`, start)
  const by_kind = await all(c, 'SELECT kind, COUNT(*) calls, COALESCE(SUM(total_tokens),0) total FROM ai_calls WHERE day>=? GROUP BY kind ORDER BY calls DESC', start)
  const by_user = await all(c, 'SELECT username, COUNT(*) calls, COALESCE(SUM(total_tokens),0) total FROM ai_calls WHERE day>=? GROUP BY username ORDER BY total DESC LIMIT 50', start)
  const outcomes = await all(c, 'SELECT status,COUNT(*) calls FROM ai_calls WHERE day>=? GROUP BY status', start)
  return { days, daily, by_kind, by_user, outcomes }
}

// ---------------------------------------------------------------- 보충 요약 / 내보내기
export async function miniGuide(c: Ctx) {
  const unitIds = await ownedUnitIds(c, jsonBody(c).unit_ids)
  let weak = (await computeStats(c, unitIds)).filter((s) => s.weak)
  if (!weak.length) throw new ApiError('약점으로 분류된 주제가 아직 없습니다.')
  weak = weak.slice(0, 8)
  const units: Row[] = []
  for (const uid of [...new Set(weak.map((s) => s.unit_id))].sort((a, b) => a - b)) units.push(await myUnitOr404(c, uid))
  const lines = [unitsBlock(units.filter((u) => u.topics_json)), '', '[보충할 약점 주제]']
  for (const s of weak) lines.push(`- unit_id=${s.unit_id}: ${s.topic} (정답률 ${Math.round(s.rate * 100)}%)`)
  const res = await callAi(c, 'mini_guide', miniSystem(subjectLabel(units)), lines.join('\n'), 'mini_guide', MINI_SCHEMA)
  return { sections: res?.sections ?? [] }
}

export async function exportData(c: Ctx) {
  const user = me(c)
  return {
    exported_at: now(c.cfg.timezone),
    owner: user,
    units: await all(c, 'SELECT * FROM units WHERE owner=?', user),
    quiz_sets: await all(c, 'SELECT * FROM quiz_sets WHERE owner=?', user),
    questions: await all(c, 'SELECT q.* FROM questions q JOIN quiz_sets s ON s.id=q.quiz_set_id WHERE s.owner=?', user),
    attempts: await all(c, `SELECT a.* FROM attempts a JOIN questions q ON q.id=a.question_id
                             JOIN quiz_sets s ON s.id=q.quiz_set_id WHERE s.owner=?`, user),
  }
}
