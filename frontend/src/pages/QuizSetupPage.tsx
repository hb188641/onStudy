import { usePartNavigate } from '../app/Workspaces'
import { GlassMaterial } from '../components/GlassMaterial'
import { useEffect, useMemo, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../app/AuthContext'
import { api } from '../api/client'
import { ErrorView, LoadingView, PageHeader } from '../components/AsyncView'
import type { QuestionType, UnitSummary } from '../types'

const labels: Record<QuestionType, string> = { mcq: '객관식', ox: 'O/X', sequence: '순서 배열', matching: '짝 연결', short: '단답형' }
const descriptions: Record<QuestionType, string> = { mcq: '핵심 개념을 보기에서 고릅니다.', ox: '문장의 참·거짓을 판단합니다.', sequence: '사건이나 과정의 순서를 맞춥니다.', matching: '관련된 항목을 연결합니다.', short: '짧은 답을 직접 입력합니다.' }
const presets: Record<number, Record<QuestionType, number>> = {
  5: { mcq: 2, ox: 1, sequence: 0, matching: 1, short: 1 },
  10: { mcq: 4, ox: 2, sequence: 1, matching: 1, short: 2 },
  15: { mcq: 6, ox: 3, sequence: 2, matching: 2, short: 2 },
}

export function QuizSetupPage() {
  const location = useLocation()
  const navigate = usePartNavigate()
  const { me } = useAuth()
  const unitIds = useMemo(() => ((location.state as { unitIds?: number[] } | null)?.unitIds || []), [location.state])
  const [units, setUnits] = useState<UnitSummary[] | null>(null)
  const [counts, setCounts] = useState({ ...presets[10] })
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!unitIds.length) return
    api<{ units: UnitSummary[] }>('/api/units').then((data) => setUnits(data.units.filter((unit) => unitIds.includes(unit.id)))).catch((reason) => setError(reason instanceof Error ? reason.message : '단원을 불러오지 못했습니다.'))
  }, [unitIds])

  const total = Object.values(counts).reduce((sum, count) => sum + count, 0)
  async function start() {
    if (total < 1 || total > 30) return
    setCreating(true); setError('')
    try {
      const result = await api<{ quiz_id: number; count: number; missing: Partial<Record<QuestionType, number>> }>('/api/quiz', { method: 'POST', body: { unit_ids: unitIds, mode: 'initial', counts } }, me?.user)
      const missing = Object.entries(result.missing || {})
      if (missing.length) window.alert(`본문 근거가 부족해 ${missing.map(([type, count]) => `${labels[type as QuestionType]} ${count}문제`).join(', ')}를 생략했습니다.`)
      navigate(`/quiz/${result.quiz_id}`, { replace: true })
    } catch (reason) { setError(reason instanceof Error ? reason.message : '퀴즈를 만들지 못했습니다.') }
    finally { setCreating(false) }
  }

  if (!unitIds.length) return <Navigate to="/" replace />
  if (!units && error) return <ErrorView message={error} />
  if (!units) return <LoadingView label="퀴즈 설정을 준비하는 중…" />
  return (
    <div className="quiz-setup-view">
      <PageHeader eyebrow="퀴즈 만들기" title="학습 범위와 문제 수를 확인하세요" intro="본문 근거가 충분한 문제만 생성합니다." />
      <section className="setup-scope study-glass glass-host"><GlassMaterial subtle /><span className="eyebrow">선택한 단원 {units.length}개</span><h2>출제 범위</h2><div className="chips">{units.map((unit) => <span key={unit.id}>[{unit.subject}] {unit.title}</span>)}</div></section>
      <section className="section"><h2>빠른 설정</h2><div className="preset-grid">{Object.keys(presets).map(Number).map((size) => <button key={size} disabled={creating} aria-pressed={(Object.keys(counts) as QuestionType[]).every((type) => counts[type] === presets[size][type])} onClick={() => setCounts({ ...presets[size] })}><strong>{size}문제</strong><span>{size === 5 ? '빠른 점검' : size === 10 ? '균형 복습' : '꼼꼼한 복습'}</span></button>)}</div></section>
      <section className="section"><h2>유형별 문제 수</h2><div className="type-settings">{(Object.keys(labels) as QuestionType[]).map((type) => <label key={type}><span><strong>{labels[type]}</strong><small>{descriptions[type]}</small></span><input type="number" disabled={creating} min={0} max={15} value={counts[type]} onChange={(event) => setCounts((current) => ({ ...current, [type]: Math.max(0, Math.min(15, Math.trunc(Number(event.target.value) || 0))) }))} /></label>)}</div><div className="total-summary"><span>생성할 문제</span><strong aria-live="polite" aria-atomic="true"><span key={total} className="count-change">{total}</span>문제</strong></div></section>
      <p className="field-error" role="alert">{error || (total > 30 ? '한 번에 최대 30문제까지 만들 수 있습니다.' : '')}</p>
      <div className="sticky-actions liquid-glass setup-actions" data-liquid-glass><GlassMaterial /><button className="button primary" disabled={creating || total < 1 || total > 30} onClick={() => void start()}>{creating ? '문제를 만드는 중…' : '퀴즈 시작'}</button><button className="button ghost" onClick={() => navigate('/')}>취소</button></div>
    </div>
  )
}
