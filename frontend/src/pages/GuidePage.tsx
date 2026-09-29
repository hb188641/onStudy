import { usePartNavigate } from '../app/Workspaces'
import { GlassMaterial } from '../components/GlassMaterial'
import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useAuth } from '../app/AuthContext'
import { api } from '../api/client'
import { ErrorView, LoadingView, PageHeader } from '../components/AsyncView'
import { MathText } from '../components/MathText'
import type { UnitDetail } from '../types'

export function GuidePage() {
  const { id } = useParams()
  const { me } = useAuth()
  const navigate = usePartNavigate()
  const [unit, setUnit] = useState<UnitDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [activeSection, setActiveSection] = useState('overview')

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try { setUnit((await api<{ unit: UnitDetail }>(`/api/units/${id}`)).unit) }
    catch (reason) { setError(reason instanceof Error ? reason.message : '가이드를 불러오지 못했습니다.') }
    finally { setLoading(false) }
  }, [id])
  useEffect(() => { void load() }, [load])

  useEffect(() => {
    if (!unit?.guide) return
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      if (visible[0]?.target.id) setActiveSection(visible[0].target.id)
    }, { rootMargin: '-120px 0px -65% 0px', threshold: 0 })
    document.querySelectorAll('.guide-reading [id]').forEach((section) => observer.observe(section))
    return () => observer.disconnect()
  }, [unit?.guide])

  async function generate(force: boolean) {
    if (force && !window.confirm('현재 가이드를 새 결과로 교체할까요?')) return
    setGenerating(true); setError('')
    try {
      const result = await api<{ unit: UnitDetail }>(`/api/units/${id}/guide`, { method: 'POST', body: { force } }, me?.user)
      setUnit(result.unit)
    } catch (reason) { setError(reason instanceof Error ? reason.message : '가이드를 만들지 못했습니다.') }
    finally { setGenerating(false) }
  }

  if (loading) return <LoadingView label="학습 가이드를 불러오는 중…" />
  if (!unit) return <ErrorView message={error || '단원을 찾을 수 없습니다.'} retry={() => void load()} />
  const guide = unit.guide

  return (
    <>
      <PageHeader eyebrow={`${unit.subject} · STUDY GUIDE`} title={unit.title} intro="흐름을 이해하면, 배움이 더 선명해져요." action={<button className="button ghost" onClick={() => navigate('/')}>← 학습 홈</button>} />
      {error && <p className="field-error" role="alert">{error}</p>}
      {!guide ? (
        <section className="empty-state surface">
          <h2>아직 공부 가이드가 없습니다</h2>
          <p>본문을 바탕으로 핵심 용어, 순서, 예시와 연결 관계를 정리합니다.</p>
          <div className="center-actions"><button className="button primary" disabled={generating} onClick={() => void generate(false)}>{generating ? '가이드를 만드는 중…' : '가이드 만들기'}</button><button className="button" onClick={() => navigate(`/edit/${id}`)}>본문 편집</button></div>
        </section>
      ) : (
        <div className="guide-layout">
          <nav className="guide-toc guide-nav moving-selection" aria-label="가이드 목차" onClick={(event) => {
            const link = (event.target as HTMLElement).closest('a')
            const target = link?.getAttribute('href')?.slice(1)
            if (!target) return
            event.preventDefault()
            document.getElementById(target)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' })
            setActiveSection(target)
          }}>
            <a href="#overview" aria-current={activeSection === 'overview' ? 'location' : undefined}>한눈에 보기</a>
            {guide.topics.length > 0 && <a href="#topics" aria-current={activeSection === 'topics' ? 'location' : undefined}>핵심 주제</a>}
            {guide.terms.length > 0 && <a href="#terms" aria-current={activeSection === 'terms' ? 'location' : undefined}>핵심 용어</a>}
            {guide.sequence.length > 0 && <a href="#sequence" aria-current={activeSection === 'sequence' ? 'location' : undefined}>순서 정리</a>}
            {guide.examples.length > 0 && <a href="#examples" aria-current={activeSection === 'examples' ? 'location' : undefined}>예시</a>}
            {guide.connections.length > 0 && <a href="#connections" aria-current={activeSection === 'connections' ? 'location' : undefined}>연결 관계</a>}
            {guide.pitfalls.length > 0 && <a href="#pitfalls" aria-current={activeSection === 'pitfalls' ? 'location' : undefined}>헷갈리기 쉬운 점</a>}
            <GlassMaterial radius={22} />
          </nav>
          <article className="guide-reading surface">
            <section id="overview" className="guide-hero"><span className="eyebrow">한눈에 보기</span><p><MathText>{guide.one_line}</MathText></p></section>
            {guide.topics.length > 0 && <section id="topics" className="guide-section"><h2>핵심 주제</h2><div className="chips">{guide.topics.map((topic) => <span key={topic}><MathText>{topic}</MathText></span>)}</div></section>}
            {guide.terms.length > 0 && <section id="terms" className="guide-section"><h2>핵심 용어</h2><div className="term-grid">{guide.terms.map((term) => <div key={term.term}><strong><MathText>{term.term}</MathText></strong><p><MathText>{term.desc}</MathText></p></div>)}</div></section>}
            {guide.sequence.length > 0 && <section id="sequence" className="guide-section"><h2>순서 정리</h2><ol className="timeline">{guide.sequence.map((step, index) => <li key={`${step.when}-${index}`}><strong><MathText>{step.when}</MathText></strong><span><MathText>{step.event}</MathText></span></li>)}</ol></section>}
            {guide.examples.length > 0 && <section id="examples" className="guide-section"><h2>예시</h2><dl>{guide.examples.map((example) => <div key={example.name}><dt><MathText>{example.name}</MathText></dt><dd><MathText>{example.desc}</MathText></dd></div>)}</dl></section>}
            {guide.connections.length > 0 && <section id="connections" className="guide-section"><h2>연결 관계</h2><div className="connection-list">{guide.connections.map((connection, index) => <div key={index}><span><MathText>{connection.cause}</MathText></span><b>→</b><span><MathText>{connection.effect}</MathText></span></div>)}</div></section>}
            {guide.pitfalls.length > 0 && <section id="pitfalls" className="guide-section"><h2>헷갈리기 쉬운 점</h2><ul>{guide.pitfalls.map((pitfall) => <li key={pitfall}><MathText>{pitfall}</MathText></li>)}</ul></section>}
            <details className="source-text"><summary>입력한 본문 보기</summary><pre>{unit.content}</pre></details>
          </article>
          <aside className="guide-cta surface glass-host"><GlassMaterial subtle /><span className="eyebrow">다음 학습</span><h2>배운 내용을 떠올려 보세요</h2><p>퀴즈로 점검하고 헷갈린 개념을 다시 확인하세요.</p><button className="button primary" onClick={() => navigate('/setup', { state: { unitIds: [unit.id] } })}>이 단원으로 퀴즈 풀기</button><div className="guide-tools"><button className="button ghost" onClick={() => navigate(`/edit/${id}`)}>본문 편집</button><button className="button ghost" disabled={generating} onClick={() => void generate(true)}>가이드 다시 만들기</button></div></aside>
        </div>
      )}
    </>
  )
}
