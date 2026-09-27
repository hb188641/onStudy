import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../app/AuthContext'
import { api } from '../api/client'
import { ErrorView, LoadingView, PageHeader } from '../components/AsyncView'
import type { QuestionType } from '../types'

interface StatsUnit { id: number; title: string; total: number; correct: number }
interface TopicStat { unit_id: number; unit_title: string; topic: string; total: number; correct: number; rate: number; weak: boolean; provisional: boolean }
interface WrongQuestion { unit_id: number; unit_title: string; topic: string; type: QuestionType; question: string; explanation: string; evidence: string }
interface StatsData { units: StatsUnit[]; topics: TopicStat[]; wrong: WrongQuestion[] }

const quizCounts = { mcq: 4, ox: 2, sequence: 1, matching: 1, short: 2 }

export function StatsPage() {
  const { me } = useAuth()
  const navigate = useNavigate()
  const [data, setData] = useState<StatsData | null>(null)
  const [active, setActive] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [miniGuide, setMiniGuide] = useState<{ topic: string; explanation: string; key_points: string[]; memory_tip?: string }[]>([])

  const load = useCallback(async () => {
    setError('')
    try {
      const value = await api<StatsData>('/api/stats')
      setData(value)
      setActive(new Set(value.units.filter((unit) => unit.total > 0).map((unit) => unit.id)))
    } catch (reason) { setError(reason instanceof Error ? reason.message : '복습 분석을 불러오지 못했습니다.') }
  }, [])
  useEffect(() => { void load() }, [load])

  const topics = useMemo(() => data?.topics.filter((topic) => active.has(topic.unit_id)) || [], [active, data])
  const wrong = useMemo(() => data?.wrong.filter((question) => active.has(question.unit_id)) || [], [active, data])
  const total = topics.reduce((sum, topic) => sum + topic.total, 0)
  const correct = topics.reduce((sum, topic) => sum + topic.correct, 0)
  const rate = total ? Math.round(correct / total * 100) : 0
  const weak = topics.filter((topic) => topic.weak)

  async function makeQuiz(mode: 'weak' | 'retry') {
    setBusy(mode); setError('')
    try {
      const result = await api<{ quiz_id: number }>('/api/quiz', { method: 'POST', body: { unit_ids: [...active], mode, counts: mode === 'weak' ? quizCounts : {} } }, me?.user)
      navigate(`/quiz/${result.quiz_id}`)
    } catch (reason) { setError(reason instanceof Error ? reason.message : '퀴즈를 만들지 못했습니다.') }
    finally { setBusy('') }
  }

  async function makeMiniGuide() {
    setBusy('guide'); setError('')
    try { setMiniGuide((await api<{ sections: typeof miniGuide }>('/api/mini-guide', { method: 'POST', body: { unit_ids: [...active] } }, me?.user)).sections) }
    catch (reason) { setError(reason instanceof Error ? reason.message : '보충 요약을 만들지 못했습니다.') }
    finally { setBusy('') }
  }

  if (!data && !error) return <LoadingView label="복습 분석을 불러오는 중…" />
  if (!data) return <ErrorView message={error} retry={() => void load()} />
  const available = data.units.filter((unit) => unit.total > 0)
  if (!available.length) return <><PageHeader title="다시 보면, 더 오래 남아요." intro="퀴즈를 풀면 주제별 정답률과 복습할 내용이 여기에 나타납니다." /><section className="empty-state"><img src="/assets/illustrations/web/empty-review.webp" alt="" width="512" height="512" /><h2>아직 푼 문제가 없습니다</h2><button className="button primary" onClick={() => navigate('/')}>단원 목록으로</button></section></>

  return (
    <>
      <PageHeader title="다시 보면, 더 오래 남아요." intro="최근 서로 다른 20문제를 기준으로 복습할 주제를 살펴봅니다." />
      <div className="chips">{available.map((unit) => <button key={unit.id} aria-pressed={active.has(unit.id)} onClick={() => setActive((current) => { const next = new Set(current); if (next.has(unit.id) && next.size > 1) next.delete(unit.id); else next.add(unit.id); return next })}>{unit.title}</button>)}</div>
      <div className="review-grid">
        <section className="review-summary"><div className="score-ring" style={{ '--score': `${rate}%` } as CSSProperties}><strong>{rate}%</strong></div><h2>차근차근 이해하고 있어요</h2><p>{total}문제 중 {correct}개 정답</p><strong>{weak.length ? `복습 권장 주제 ${weak.length}개` : '현재 복습 권장 주제가 없습니다'}</strong></section>
        <section className="topic-list"><h2>주제별 정답률</h2>{topics.map((topic) => { const value = Math.round(topic.rate * 100); return <div className="topic-row" key={`${topic.unit_id}-${topic.topic}`}><strong>{topic.topic}<small>{topic.unit_title}</small></strong><div><i className={topic.weak ? 'weak' : ''} style={{ width: `${value}%` }} /></div><span>{topic.correct}/{topic.total} · {value}%{topic.provisional ? ' · 표본 부족' : ''}</span></div> })}</section>
      </div>
      <div className="action-row"><button className="button primary" disabled={!weak.length || Boolean(busy)} onClick={() => void makeQuiz('weak')}>{busy === 'weak' ? '만드는 중…' : '약점 집중 퀴즈'}</button><button className="button" disabled={!wrong.length || Boolean(busy)} onClick={() => void makeQuiz('retry')}>{busy === 'retry' ? '모으는 중…' : `오답 다시 풀기 (${wrong.length})`}</button><button className="button" disabled={!weak.length || Boolean(busy)} onClick={() => void makeMiniGuide()}>{busy === 'guide' ? '정리하는 중…' : '약점 보충 요약'}</button></div>
      <p className="field-error" role="alert">{error}</p>
      {miniGuide.length > 0 && <section className="section"><h2>약점 보충 요약</h2>{miniGuide.map((section) => <article className="mini-guide" key={section.topic}><h3>{section.topic}</h3><p>{section.explanation}</p><ul>{section.key_points.map((point) => <li key={point}>{point}</li>)}</ul>{section.memory_tip && <p><strong>외우기 팁:</strong> {section.memory_tip}</p>}</article>)}</section>}
      {wrong.length > 0 && <section className="section"><h2>아직 틀린 상태인 문제 {wrong.length}개</h2>{wrong.map((question, index) => <details className="wrong-item" key={`${question.unit_id}-${index}`}><summary>{question.question}</summary><div><span className="badge">{question.topic}</span><p>{question.explanation}</p><blockquote>{question.evidence}</blockquote></div></details>)}</section>}
    </>
  )
}
