import { usePartNavigate } from '../app/Workspaces'
import { GlassMaterial } from '../components/GlassMaterial'
import { ViewTransition, startTransition, useDeferredValue, useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../app/AuthContext'
import { api, pendingJobs } from '../api/client'
import { ErrorView, LoadingView, PageHeader } from '../components/AsyncView'
import type { QuizSummary, UnitSummary } from '../types'

const subjectOf = (unit: UnitSummary) => unit.subject?.trim() || '역사'
const percent = (correct: number, total: number) => total ? Math.round(correct / total * 100) : 0

export function HomePage() {
  const { me } = useAuth()
  const navigate = usePartNavigate()
  const [units, setUnits] = useState<UnitSummary[]>([])
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([])
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [subject, setSubject] = useState('전체')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [resumingJob, setResumingJob] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [unitData, quizData] = await Promise.all([
        api<{ units: UnitSummary[] }>('/api/units'),
        api<{ quizzes: QuizSummary[] }>('/api/quizzes'),
      ])
      setUnits(unitData.units)
      setQuizzes(quizData.quizzes)
      setSelected((current) => new Set([...current].filter((id) => unitData.units.some((unit) => unit.id === id))))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '학습 목록을 불러오지 못했습니다.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const subjects = useMemo(() => [...new Set(units.map(subjectOf))].sort(), [units])
  const visibleUnits = useMemo(() => {
    const needle = deferredQuery.trim().toLocaleLowerCase('ko')
    return units.filter((unit) => (subject === '전체' || subjectOf(unit) === subject) && (!needle || unit.title.toLocaleLowerCase('ko').includes(needle)))
  }, [deferredQuery, subject, units])
  const unfinished = quizzes.find((quiz) => quiz.answered < quiz.total)
  const jobs = pendingJobs(me?.user || '')

  function toggle(id: number) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function resumeJob(job: ReturnType<typeof pendingJobs>[number]) {
    setResumingJob(job.key); setError('')
    try {
      const result = await api<{ quiz_id?: number; sections?: unknown[] }>(job.path, { method: 'POST', body: job.body }, me?.user)
      if (result.quiz_id) navigate(`/quiz/${result.quiz_id}`)
      else if (result.sections) navigate('/stats', { state: { unitIds: (job.body as { unit_ids?: number[] })?.unit_ids, miniGuide: result.sections } })
      else await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : '작업 상태를 확인하지 못했습니다.') }
    finally { setResumingJob('') }
  }

  if (loading) return <LoadingView label="학습 홈을 불러오는 중…" />
  if (error) return <ErrorView message={error} retry={() => void load()} />

  return (
    <>
      <PageHeader
        eyebrow="YOUR LEARNING SPACE"
        title="오늘도, 한 걸음 더."
        intro="어제의 배움을 이어 오늘의 이해로."
        action={<button className="button primary" onClick={() => navigate('/edit/new')}>새 단원 추가</button>}
      />

      {units.length > 0 && (
        <div className="dashboard-grid">
          <section className="continue-card">
            <div>
              <span className="eyebrow">{unfinished ? '이어서 학습하기' : '오늘의 배움'}</span>
              <h2>{unfinished?.title || units[0].title}</h2>
              <p>{unfinished ? `${unfinished.total}문제 중 ${unfinished.answered}개를 풀었어요.` : '핵심 개념을 읽고 퀴즈로 이해를 확인해 보세요.'}</p>
              <button className="button primary" onClick={() => navigate(unfinished ? `/quiz/${unfinished.id}` : `/unit/${units[0].id}`)}>학습 이어가기 →</button>
            </div>
            <img src="/assets/illustrations/web/test-study-hero.webp" alt="" width="1536" height="1024" />
          </section>
          <section className="summary-card glass-host"><GlassMaterial subtle />
            <h2>차곡차곡 쌓인 배움</h2>
            <div className="summary-metrics">
              <div><strong>{units.length}</strong><span>저장한 단원</span></div>
              <div><strong>{units.filter((unit) => unit.has_guide).length}</strong><span>준비된 가이드</span></div>
              <div><strong>{quizzes.filter((quiz) => quiz.answered < quiz.total).length}</strong><span>미완료 퀴즈</span></div>
            </div>
            <div className="summary-footer"><p>헷갈렸던 개념을 한 번 더 살펴보세요.</p><button className="text-link" onClick={() => navigate('/stats')}>복습하러 가기 →</button></div>
          </section>
        </div>
      )}

      {jobs.length > 0 && (
        <section className="section">
          <h2>진행 중인 작업</h2>
          {jobs.map((job) => <div className="job-card" key={job.key}><span className="badge active">진행 중</span><strong>{job.path.includes('quiz') ? '퀴즈 생성' : '학습 자료 생성'}</strong><button className="button" disabled={Boolean(resumingJob)} onClick={() => void resumeJob(job)}>{resumingJob === job.key ? '확인하는 중…' : '상태 확인'}</button></div>)}
        </section>
      )}

      <section className="section">
        {units.length > 0 && (
          <>
            <div className="section-heading"><div><h2>단원 보관함</h2><p>여러 단원을 골라 하나의 퀴즈를 만들 수 있어요.</p></div></div>
            <div className="toolbar glass-host"><GlassMaterial />
              <div className="subject-filters" aria-label="과목 필터">
                {['전체', ...subjects].map((item) => <button key={item} aria-pressed={subject === item} onClick={() => startTransition(() => setSubject(item))}>{item}</button>)}
              </div>
              <input type="search" placeholder="단원 이름 검색" aria-label="단원 이름 검색" value={query} onChange={(event) => setQuery(event.target.value)} />
            </div>
          </>
        )}

        {visibleUnits.length > 0 ? (
          <ul className="unit-grid">
            {visibleUnits.map((unit) => (
              <ViewTransition key={unit.id} name={`unit-card-${unit.id}`} default="card-flow"><li className={selected.has(unit.id) ? 'unit-card selected' : 'unit-card'} key={unit.id}>
                <div className="unit-title-row">
                  <input type="checkbox" checked={selected.has(unit.id)} onChange={() => toggle(unit.id)} aria-label={`${unit.title} 선택`} />
                  <div><span className="subject-chip">{subjectOf(unit)}</span><h3>{unit.title}</h3></div>
                </div>
                <span className={unit.has_guide ? 'badge ready' : 'badge'}>{unit.has_guide ? '✓ 가이드 준비됨' : '가이드 만들기 전'}</span>
                <p className="unit-meta">{unit.chars.toLocaleString('ko-KR')}자 · {unit.total ? `최근 정답률 ${percent(unit.correct, unit.total)}%` : '아직 푼 문제가 없어요'}</p>
                <div className="card-actions">
                  <button className="button primary" onClick={() => navigate(`/unit/${unit.id}`)}>{unit.has_guide ? '학습 계속하기' : '가이드 만들기'}</button>
                  <button className="button ghost" onClick={() => navigate(`/edit/${unit.id}`)}>편집</button>
                </div>
              </li></ViewTransition>
            ))}
          </ul>
        ) : (
          <div className="empty-state">
            {!units.length && <img src="/assets/illustrations/web/empty-library.webp" alt="" width="512" height="512" />}
            <h2>{units.length ? '조건에 맞는 단원이 없어요' : '첫 단원을 만들어 보세요'}</h2>
            <p>{units.length ? '검색어나 과목 필터를 바꿔 보세요.' : '교재 본문을 붙여 넣으면 가이드와 퀴즈를 만들 수 있습니다.'}</p>
            {!units.length && <div className="onboarding-steps"><div><strong>1. 본문 저장</strong><span>배울 범위를 그대로 붙여 넣어요.</span></div><div><strong>2. 가이드 확인</strong><span>핵심 개념과 연결을 정리해요.</span></div><div><strong>3. 퀴즈와 복습</strong><span>문제를 풀고 틀린 부분을 다시 봐요.</span></div></div>}
            {!units.length && <button className="button primary" onClick={() => navigate('/edit/new')}>첫 단원 추가</button>}
          </div>
        )}
      </section>

      {quizzes.length > 0 && (
        <section className="section">
          <h2>최근 학습</h2>
          <div className="activity-list">
            {quizzes.map((quiz) => <article className="activity-card" key={quiz.id}><div><span className={quiz.answered >= quiz.total ? 'badge ready' : 'badge active'}>{quiz.answered >= quiz.total ? '완료' : '진행 중'}</span><h3>{quiz.title}</h3><p>{quiz.total}문제 중 {quiz.answered}개 풀이</p></div><div className="card-actions"><button className="button" onClick={() => navigate(`/quiz/${quiz.id}`)}>{quiz.answered >= quiz.total ? '결과 보기' : '이어서 풀기'}</button><button className="button ghost" aria-label={`${quiz.title} 삭제`} onClick={async () => { if (!window.confirm('퀴즈와 풀이 기록을 삭제할까요?')) return; try { await api(`/api/quiz/${quiz.id}`, { method: 'DELETE' }); await load() } catch (reason) { setError(reason instanceof Error ? reason.message : '퀴즈를 삭제하지 못했습니다.') } }}>삭제</button></div></article>)}
          </div>
        </section>
      )}

      {selected.size > 0 && (
        <aside className="selection-bar liquid-glass" data-liquid-glass><GlassMaterial radius={30} /><strong>{selected.size}개 단원 선택</strong><button className="button primary" onClick={() => navigate('/setup', { state: { unitIds: [...selected] } })}>퀴즈 만들기</button><button className="button ghost" onClick={() => setSelected(new Set())}>선택 해제</button></aside>
      )}
    </>
  )
}
