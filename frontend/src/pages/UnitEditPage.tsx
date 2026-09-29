import { usePartNavigate } from '../app/Workspaces'
import { GlassMaterial } from '../components/GlassMaterial'
import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useAuth } from '../app/AuthContext'
import { api } from '../api/client'
import { ErrorView, LoadingView, PageHeader } from '../components/AsyncView'
import type { UnitDetail } from '../types'

const SUBJECTS = ['국어', '영어', '수학', '사회', '과학', '역사', '기타']

async function compressImage(file: File) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('사진을 처리하지 못했습니다.')
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', .82))
  if (!blob) throw new Error('사진을 압축하지 못했습니다.')
  return blob
}

export function UnitEditPage() {
  const { id = 'new' } = useParams()
  const { me } = useAuth()
  const navigate = usePartNavigate()
  const isNew = id === 'new'
  const draftKey = `onstudy-draft:${me?.user || ''}:${id}`
  const [unit, setUnit] = useState<UnitDetail | null>(isNew ? { id: 0, title: '', subject: '역사', chars: 0, has_guide: false, total: 0, correct: 0, content: '', guide: null, topics: [] } : null)
  const [subjectChoice, setSubjectChoice] = useState('역사')
  const [customSubject, setCustomSubject] = useState('')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [images, setImages] = useState<File[]>([])
  const [loading, setLoading] = useState(!isNew)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [ocrBusy, setOcrBusy] = useState(false)
  const [error, setError] = useState('')
  const [draftReady, setDraftReady] = useState(false)

  useEffect(() => {
    const restoreDraft = (value: UnitDetail) => {
      setUnit(value)
      const standard = SUBJECTS.slice(0, 6).includes(value.subject || '')
      setSubjectChoice(standard ? value.subject! : '기타')
      setCustomSubject(standard ? '' : value.subject || '')
      setTitle(value.title)
      setContent(value.content)
      try {
        const draft = JSON.parse(sessionStorage.getItem(draftKey) || 'null') as { title: string; content: string; subject: string } | null
        if (draft && typeof draft.title === 'string' && typeof draft.content === 'string' && typeof draft.subject === 'string') {
          setTitle(draft.title); setContent(draft.content)
          const known = SUBJECTS.slice(0, 6).includes(draft.subject)
          setSubjectChoice(known ? draft.subject : '기타'); setCustomSubject(known ? '' : draft.subject)
        }
      } catch { /* ignore a malformed local draft */ }
      setDraftReady(true)
    }
    if (isNew) {
      restoreDraft({ id: 0, title: '', subject: '역사', chars: 0, has_guide: false, total: 0, correct: 0, content: '', guide: null, topics: [] })
      return
    }
    api<{ unit: UnitDetail }>(`/api/units/${id}`).then(({ unit: value }) => {
      restoreDraft(value)
    }).catch((reason) => setError(reason instanceof Error ? reason.message : '단원을 불러오지 못했습니다.')).finally(() => setLoading(false))
  }, [draftKey, id, isNew])

  const subject = subjectChoice === '기타' ? customSubject.trim() : subjectChoice
  useEffect(() => {
    if (!unit || !draftReady) return
    try { sessionStorage.setItem(draftKey, JSON.stringify({ title, content, subject })) } catch { /* storage may be unavailable */ }
  }, [content, draftKey, draftReady, subject, title, unit])

  const previews = useMemo(() => images.map((file) => ({ file, url: URL.createObjectURL(file) })), [images])
  useEffect(() => () => previews.forEach(({ url }) => URL.revokeObjectURL(url)), [previews])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!subject || !title.trim() || content.trim().length < 50 || content.length > 300000) {
      setError(content.length > 300000 ? '본문은 최대 300,000자까지 저장할 수 있습니다.' : content.trim().length < 50 ? '본문은 최소 50자 이상 입력하세요.' : '과목과 단원 이름을 입력하세요.')
      return
    }
    setSaving(true); setError('')
    try {
      const result = await api<{ unit: UnitDetail }>(isNew ? '/api/units' : `/api/units/${id}`, { method: isNew ? 'POST' : 'PUT', body: { subject, title, content } })
      try { sessionStorage.removeItem(draftKey) } catch { /* saving works without storage */ }
      navigate(`/unit/${result.unit.id}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '저장하지 못했습니다.')
    } finally { setSaving(false) }
  }

  function chooseImages(event: ChangeEvent<HTMLInputElement>) {
    const incoming = [...(event.target.files || [])]
    if (incoming.some((file) => !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type))) { setError('JPG, PNG, WebP, GIF 사진만 선택할 수 있습니다.'); return }
    if (images.length + incoming.length > 20) setError('사진은 한 번에 최대 20장까지 선택할 수 있습니다.')
    else setImages((current) => [...current, ...incoming])
    event.target.value = ''
  }

  async function runOcr() {
    if (!images.length) return
    setOcrBusy(true); setError('')
    try {
      const form = new FormData()
      for (let index = 0; index < images.length; index += 1) form.append('images', await compressImage(images[index]), `page-${index + 1}.jpg`)
      const response = await fetch('/api/ocr', { method: 'POST', credentials: 'same-origin', body: form })
      if (response.status === 401) window.dispatchEvent(new Event('onstudy:unauthorized'))
      const result = await response.json().catch(() => ({ error: '서버 응답을 읽지 못했습니다. 잠시 후 다시 시도해 주세요.' })) as { text?: string; error?: string }
      if (!response.ok) throw new Error(result.error || '사진을 읽지 못했습니다.')
      setContent((current) => current.trim() ? `${current.trim()}\n\n${result.text || ''}` : result.text || '')
    } catch (reason) { setError(reason instanceof Error ? reason.message : '사진을 읽지 못했습니다.') }
    finally { setOcrBusy(false) }
  }

  function moveImage(index: number, offset: number) {
    setImages((current) => {
      const next = [...current]
      const target = index + offset
      if (target < 0 || target >= next.length) return current
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  async function removeUnit() {
    if (!window.confirm(`'${title}' 단원과 연결된 퀴즈·풀이 기록을 모두 삭제할까요?`)) return
    setDeleting(true); setError('')
    try {
      await api(`/api/units/${id}`, { method: 'DELETE' })
      try { sessionStorage.removeItem(draftKey) } catch { /* storage may be unavailable */ }
      navigate('/')
    } catch (reason) { setError(reason instanceof Error ? reason.message : '단원을 삭제하지 못했습니다.') }
    finally { setDeleting(false) }
  }

  if (loading) return <LoadingView label="단원을 불러오는 중…" />
  if (!unit) return <ErrorView message={error || '단원을 찾을 수 없습니다.'} />

  return (
    <>
      <PageHeader eyebrow="단원 관리" title={isNew ? '새 단원 만들기' : '단원 편집'} intro="교재의 한 단원이나 학습 범위를 그대로 저장하세요." />
      <form className="editor-card" onSubmit={save}>
        <div className="form-grid">
          <label>과목<select value={subjectChoice} onChange={(event) => setSubjectChoice(event.target.value)}>{SUBJECTS.map((item) => <option key={item}>{item}</option>)}</select></label>
          {subjectChoice === '기타' && <label>직접 입력<input maxLength={30} value={customSubject} onChange={(event) => setCustomSubject(event.target.value)} /></label>}
        </div>
        <label>단원 이름<input maxLength={100} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <section className="ocr-panel">
          <img className="ocr-visual" src="/assets/illustrations/web/ocr-pages.webp" alt="" width="960" height="480" loading="lazy" decoding="async" />
          <h2>책 사진에서 본문 가져오기</h2>
          <p>여러 장을 고르면 압축한 뒤 선택 순서대로 읽습니다. 최대 20장입니다.</p>
          <div className="card-actions"><label className="button">사진 선택·촬영<input className="visually-hidden" disabled={ocrBusy} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={chooseImages} /></label><button type="button" className="button primary" disabled={!images.length || ocrBusy} onClick={() => void runOcr()}>{ocrBusy ? '본문을 읽는 중…' : '사진을 본문으로 변환'}</button></div>
          <div className="ocr-grid">{previews.map(({ file, url }, index) => <figure key={`${file.name}-${index}`}><img src={url} alt={`${index + 1}번 페이지`} /><figcaption><span>{index + 1}페이지</span><span><button type="button" disabled={ocrBusy || index === 0} aria-label={`${index + 1}페이지 앞으로`} onClick={() => moveImage(index, -1)}>←</button><button type="button" disabled={ocrBusy} onClick={() => setImages((current) => current.filter((_, i) => i !== index))}>삭제</button><button type="button" disabled={ocrBusy || index === images.length - 1} aria-label={`${index + 1}페이지 뒤로`} onClick={() => moveImage(index, 1)}>→</button></span></figcaption></figure>)}</div>
        </section>
        <label>본문<textarea maxLength={300000} value={content} onChange={(event) => setContent(event.target.value)} placeholder="교재 본문을 붙여 넣으세요." /></label>
        <p className="counter">{content.length.toLocaleString('ko-KR')}자</p>
        <p className="field-error" role="alert">{error}</p>
        <div className="sticky-actions liquid-glass" data-liquid-glass><GlassMaterial /><button className="button primary" disabled={saving || ocrBusy || deleting}>{saving ? '저장하는 중…' : '저장'}</button><button type="button" className="button ghost" onClick={() => navigate(isNew ? '/' : `/unit/${id}`)}>취소</button></div>
      </form>
      {!isNew && <section className="danger-zone"><h2>단원 삭제</h2><p>연결된 퀴즈와 풀이도 함께 삭제되며 되돌릴 수 없습니다.</p><button className="button danger" disabled={deleting || saving || ocrBusy} onClick={() => void removeUnit()}>단원 삭제</button></section>}
    </>
  )
}
