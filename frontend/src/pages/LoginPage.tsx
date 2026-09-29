import { GlassMaterial } from '../components/GlassMaterial'
import { FormEvent, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../app/AuthContext'

export function LoginPage() {
  const { me, login, error: connectionError, refresh } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (me?.authenticated) return <Navigate to="/" replace />

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!username || !password) return
    setSubmitting(true)
    setError('')
    try {
      await login(username, password)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '로그인하지 못했습니다.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="login-shell">
      <section className="login-value">
        <img src="/assets/illustrations/web/login-hero-cutout.webp" alt="" width="1672" height="941" />
        <span className="eyebrow">나만의 학습 공간</span>
        <h1>읽은 내용을,<br />내 지식으로.</h1>
        <p>교재 본문으로 가이드를 만들고, 문제를 풀고, 틀린 부분을 다시 학습하세요.</p>
        <ol>
          <li><span>01</span> 교재 본문으로 나만의 단원 만들기</li>
          <li><span>02</span> 핵심 가이드로 개념 정리하기</li>
          <li><span>03</span> 퀴즈를 풀고 부족한 부분 복습하기</li>
        </ol>
      </section>
      <form className="login-card login glass-host" onSubmit={submit}><GlassMaterial radius={30} />
        <h2>로그인</h2>
        {connectionError && <div role="alert"><p>{connectionError}</p><button type="button" className="button" onClick={() => { void refresh().catch(() => {}) }}>연결 다시 확인</button></div>}
        <p className="muted">계속하려면 계정 정보를 입력하세요.</p>
        <label htmlFor="username">아이디</label>
        <input required id="username" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} autoFocus />
        <label htmlFor="password">비밀번호</label>
        <input required id="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
        <button className="button primary full" disabled={submitting}>{submitting ? '확인하는 중…' : '들어가기'}</button>
        <p className="field-error" role="alert">{error}</p>
        {me?.signup_open ? <p className="muted small">처음이신가요? <Link to="/signup">회원가입</Link></p> : <p className="muted small">현재 신규 가입을 받지 않습니다.</p>}
      </form>
    </main>
  )
}
