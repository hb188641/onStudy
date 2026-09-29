import { usePartNavigate } from '../app/Workspaces'
import { GlassMaterial } from '../components/GlassMaterial'
import { ViewTransition, startTransition, FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { useParams } from 'react-router-dom'
import { useAuth } from '../app/AuthContext'
import { api } from '../api/client'
import { ErrorView, LoadingView, PageHeader } from '../components/AsyncView'
import { MathText } from '../components/MathText'
import type { Question, QuestionType, QuizDetail } from '../types'

const labels: Record<QuestionType, string> = { mcq: '객관식', ox: 'O/X', sequence: '순서 배열', matching: '짝 연결', short: '단답형' }
type UserAnswer = number | number[] | string | null

function answerText(question: Question, answer: Question['answer'] | Question['user_answer']) {
  if (answer == null) return ''
  if (question.type === 'mcq') return question.choices[answer as number] || ''
  if (question.type === 'ox') return answer === 0 ? 'O' : 'X'
  if (question.type === 'sequence') return (answer as number[]).map((index) => question.choices[index]).join(' → ')
  if (question.type === 'matching') return (answer as number[]).map((index, prompt) => `${question.prompts[prompt]} → ${question.choices[index]}`).join(' / ')
  if (typeof answer === 'object') return (answer as { text: string }).text
  return String(answer)
}

function Feedback({ question, onExclude }: { question: Question; onExclude?: () => void }) {
  return (
    <div className="feedback-wrap">
      <section className="feedback">
        <strong className={question.is_correct ? 'verdict correct' : 'verdict wrong'}>{question.is_correct ? '정답입니다' : '오답입니다'}</strong>
        {!question.is_correct && <p><b>내 답</b><span><MathText>{answerText(question, question.user_answer)}</MathText></span></p>}
        <p><b>정답</b><span><MathText>{answerText(question, question.answer)}</MathText></span></p>
        {question.feedback && <p><b>채점</b><span><MathText>{question.feedback}</MathText></span></p>}
        <p><b>해설</b><span><MathText>{question.explanation}</MathText></span></p>
        <blockquote><small>본문 근거</small><MathText>{question.evidence}</MathText></blockquote>
      </section>
      {onExclude && <div className="feedback-report"><button type="button" className="button ghost report-button" disabled={question.excluded} onClick={onExclude}>{question.excluded ? '복습 통계에서 제외됨' : '문제 오류: 복습 통계에서 제외'}</button></div>}
    </div>
  )
}

function QuestionCard({ question, number, total, onAnswered, onNext }: { question: Question; number: number; total: number; onAnswered: (question: Question) => void; onNext: () => void }) {
  const [answer, setAnswer] = useState<UserAnswer>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { setAnswer(question.user_answer ?? null); setError('') }, [question.id, question.user_answer])
  const complete = question.type === 'short'
    ? Boolean(String(answer || '').trim())
    : question.type === 'sequence'
      ? Array.isArray(answer) && answer.length === question.choices.length
      : question.type === 'matching'
        ? Array.isArray(answer) && answer.length === question.prompts.length && answer.every((value) => value >= 0)
        : typeof answer === 'number'

  function toggleSequence(index: number) {
    const current = Array.isArray(answer) ? [...answer] : []
    const found = current.indexOf(index)
    if (found >= 0) current.splice(found, 1); else current.push(index)
    setAnswer(current)
  }

  function setMatch(promptIndex: number, value: string) {
    const next = Array.isArray(answer) ? [...answer] : Array(question.prompts.length).fill(-1)
    next[promptIndex] = Number(value)
    setAnswer(next)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!complete || question.answered || submitting) return
    setSubmitting(true); setError('')
    try {
      const result = await api<{ result: Question }>('/api/answer', { method: 'POST', body: { question_id: question.id, answer } })
      startTransition(() => onAnswered(result.result))
    } catch (reason) { setError(reason instanceof Error ? reason.message : '채점하지 못했습니다.') }
    finally { setSubmitting(false) }
  }

  async function exclude() {
    try { await api(`/api/questions/${question.id}/exclude`, { method: 'POST', body: {} }); onAnswered({ ...question, excluded: true }) }
    catch (reason) { setError(reason instanceof Error ? reason.message : '문제를 제외하지 못했습니다.') }
  }

  return (
    <form className="question-card" onSubmit={submit}>
      <div className="question-context"><span>{labels[question.type]}</span>{question.topic && <span>{question.topic}</span>}</div>
      <h2><MathText>{question.question}</MathText></h2>
      {question.type === 'mcq' && <div className="choice-list">{question.choices.map((choice, index) => <button type="button" key={choice} className={`choice ${answer === index ? 'selected' : ''} ${question.answered && question.answer === index ? 'right' : ''} ${question.answered && question.user_answer === index && question.answer !== index ? 'wrong' : ''}`} disabled={question.answered || submitting} onClick={() => setAnswer(index)}><b>{index + 1}</b><span><MathText>{choice}</MathText></span></button>)}</div>}
      {question.type === 'ox' && <div className="ox-list">{['O', 'X'].map((choice, index) => <button type="button" key={choice} className={`choice ${answer === index ? 'selected' : ''} ${question.answered && question.answer === index ? 'right' : ''} ${question.answered && question.user_answer === index && question.answer !== index ? 'wrong' : ''}`} disabled={question.answered || submitting} onClick={() => setAnswer(index)}>{choice}</button>)}</div>}
      {question.type === 'sequence' && <><p className="hint">올바른 순서대로 하나씩 눌러 주세요. 다시 누르면 취소됩니다.</p><div className="choice-list">{question.choices.map((choice, index) => { const position = Array.isArray(answer) ? answer.indexOf(index) : -1; return <button type="button" key={choice} className={`choice ${position >= 0 ? 'selected' : ''}`} disabled={question.answered || submitting} onClick={() => toggleSequence(index)}><b>{position >= 0 ? position + 1 : '○'}</b><span><MathText>{choice}</MathText></span></button> })}</div></>}
      {question.type === 'matching' && <div className="matching-list">{question.prompts.map((prompt, index) => <label key={prompt}><strong><MathText>{prompt}</MathText></strong><select disabled={question.answered || submitting} value={Array.isArray(answer) ? answer[index] ?? -1 : -1} onChange={(event) => setMatch(index, event.target.value)}><option value={-1}>짝을 고르세요</option>{question.choices.map((choice, choiceIndex) => <option key={choice} value={choiceIndex}>{choice}</option>)}</select></label>)}</div>}
      {question.type === 'short' && <input aria-label="단답형 정답" maxLength={1000} className="short-answer" disabled={question.answered || submitting} autoComplete="off" placeholder="정답을 입력하세요" value={typeof answer === 'string' ? answer : ''} onChange={(event) => setAnswer(event.target.value)} />}
      {question.answered && <Feedback question={question} onExclude={() => void exclude()} />}
      <p className="field-error" role="alert">{error}</p>
      <div className="quiz-actions">{question.answered ? <button type="button" className="button primary" onClick={onNext}>{number === total ? '결과 보기' : '다음 문제'}</button> : <button className="button primary" disabled={!complete || submitting}>{submitting ? '채점하는 중…' : '제출'}</button>}<span>{number} / {total}</span></div>
    </form>
  )
}

function ResultView({ quiz }: { quiz: QuizDetail }) {
  const navigate = usePartNavigate()
  const { me } = useAuth()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const correct = quiz.questions.filter((question) => question.is_correct).length
  const percent = quiz.questions.length ? Math.round(correct / quiz.questions.length * 100) : 0
  const wrong = quiz.questions.filter((question) => !question.is_correct)
  const topics = Object.values(quiz.questions.reduce<Record<string, { topic: string; total: number; correct: number }>>((all, question) => {
    const topic = question.topic || '기타'
    all[topic] ||= { topic, total: 0, correct: 0 }
    all[topic].total += 1; all[topic].correct += question.is_correct ? 1 : 0
    return all
  }, {}))
  async function makeQuiz(mode: 'weak' | 'retry') {
    setBusy(mode); setError('')
    try {
      const result = await api<{ quiz_id: number; count: number; missing?: Partial<Record<QuestionType, number>> }>('/api/quiz', { method: 'POST', body: { unit_ids: quiz.unit_ids, mode, counts: mode === 'weak' ? { mcq: 4, ox: 2, sequence: 1, matching: 1, short: 2 } : {} } }, me?.user)
      const missing = Object.entries(result.missing || {})
      if (missing.length) window.alert(`본문 근거가 부족해 ${missing.map(([type, count]) => `${labels[type as QuestionType]} ${count}문제`).join(', ')}를 생략했습니다.`)
      navigate(`/quiz/${result.quiz_id}`)
    } catch (reason) { setError(reason instanceof Error ? reason.message : '복습 퀴즈를 만들지 못했습니다.') }
    finally { setBusy('') }
  }
  return (
    <>
      <PageHeader eyebrow="학습 결과" title="퀴즈를 마쳤습니다" intro={quiz.title} />
      <section className="result-hero glass-host"><GlassMaterial subtle /><img className="result-visual" src="/assets/illustrations/web/quiz-complete.webp" alt="" width="512" height="512" loading="eager" decoding="async" /><div className="score-ring" style={{ '--score': `${percent}%` } as CSSProperties}><strong>{percent}%</strong></div><div><h2>{quiz.questions.length}문제 중 {correct}개 정답</h2><p>{wrong.length ? `틀린 ${wrong.length}문제를 먼저 다시 풀어 기억을 굳혀 보세요.` : '모두 맞혔습니다. 다음 단원으로 학습 범위를 넓혀 보세요.'}</p></div></section>
      <section className="section"><h2>주제별 정답률</h2>{topics.map((topic) => { const value = Math.round(topic.correct / topic.total * 100); return <div className="topic-row" key={topic.topic}><strong><MathText>{topic.topic}</MathText></strong><div><i style={{ width: `${value}%` }} /></div><span>{topic.correct}/{topic.total} · {value}%</span></div> })}</section>
      {wrong.length > 0 && <section className="section"><h2>틀린 문제 {wrong.length}개</h2>{wrong.map((question) => <details className="wrong-item" key={question.id}><summary><MathText>{question.question}</MathText></summary><Feedback question={question} /></details>)}</section>}
      <p className="field-error" role="alert">{error}</p>
      <div className="sticky-actions liquid-glass" data-liquid-glass><GlassMaterial /><button className="button primary" disabled={!wrong.length || Boolean(busy)} onClick={() => void makeQuiz('retry')}>{busy === 'retry' ? '오답을 모으는 중…' : wrong.length ? '오답 다시 풀기' : '오답 없음'}</button><button className="button" disabled={Boolean(busy)} onClick={() => void makeQuiz('weak')}>{busy === 'weak' ? '문제를 만드는 중…' : '복습 권장 퀴즈'}</button><button className="button" onClick={() => navigate('/stats', { state: { unitIds: quiz.unit_ids } })}>복습 분석 보기</button><button className="button ghost" onClick={() => navigate('/')}>단원 목록</button></div>
    </>
  )
}

export function QuizPage() {
  const { id } = useParams()
  const [quiz, setQuiz] = useState<QuizDetail | null>(null)
  const [index, setIndex] = useState(0)
  const [showResult, setShowResult] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const value = (await api<{ quiz: QuizDetail }>(`/api/quiz/${id}`)).quiz
      setQuiz(value)
      const first = value.questions.findIndex((question) => !question.answered)
      setShowResult(first < 0); setIndex(Math.max(0, first))
    } catch (reason) { setError(reason instanceof Error ? reason.message : '퀴즈를 불러오지 못했습니다.') }
    finally { setLoading(false) }
  }, [id])
  useEffect(() => { void load() }, [load])

  const answered = useMemo(() => quiz?.questions.filter((question) => question.answered).length || 0, [quiz])
  if (loading) return <LoadingView label="퀴즈를 불러오는 중…" />
  if (!quiz) return <ErrorView message={error || '퀴즈를 찾을 수 없습니다.'} retry={() => void load()} />
  if (!quiz.questions.length) return <ErrorView message="이 퀴즈에는 문제가 없습니다. 단원에서 새 퀴즈를 만들어 주세요." />
  if (showResult) return <ResultView quiz={quiz} />
  const current = quiz.questions[index]

  return (
    <>
      <PageHeader eyebrow="QUIZ" title={quiz.title} intro={`${quiz.questions.length}문제 중 ${answered}개 풀이`} />
      <div className="progress" role="progressbar" aria-label="퀴즈 풀이 진행률" aria-valuemin={0} aria-valuenow={answered} aria-valuemax={quiz.questions.length}><i style={{ width: `${answered / quiz.questions.length * 100}%` }} /></div>
      <ViewTransition name="quiz-question" default="question-flow"><QuestionCard key={current.id} question={current} number={index + 1} total={quiz.questions.length} onAnswered={(updated) => setQuiz((value) => value ? { ...value, questions: value.questions.map((question) => question.id === updated.id ? updated : question) } : value)} onNext={() => startTransition(() => { if (index + 1 >= quiz.questions.length) setShowResult(true); else setIndex(index + 1); window.scrollTo({ top: 0, behavior: 'instant' }) })} /></ViewTransition>
    </>
  )
}
