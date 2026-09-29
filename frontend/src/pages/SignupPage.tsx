import { GlassMaterial } from '../components/GlassMaterial'
import { FormEvent, useState } from 'react'
import { Navigate, Link } from 'react-router-dom'
import { useAuth } from '../app/AuthContext'
import { api } from '../api/client'

export function SignupPage() {
  const { me, refresh } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (me?.authenticated) return <Navigate to="/" replace />
  if (me && !me.signup_open) return <Navigate to="/login" replace />
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try { await api('/api/signup', { method: 'POST', body: { username, password, code } }); await refresh() }
    catch (reason) { setError(reason instanceof Error ? reason.message : '가입하지 못했습니다.') }
    finally { setBusy(false) }
  }
  return <main className="login-shell signup-shell"><section className="login-value"><span className="eyebrow">WELCOME</span><h1>배움을<br />시작해 볼까요?</h1><p>본문은 학습 가이드와 문제 생성을 위해 AI 제공자에게 전송됩니다. 개인정보는 입력하지 마세요.</p></section><form className="login-card login glass-host" onSubmit={submit}><GlassMaterial radius={30} /><h2>회원가입</h2><label htmlFor="signup-name">아이디</label><input required pattern="[가-힣a-zA-Z0-9_-]{2,20}" id="signup-name" minLength={2} maxLength={20} autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} /><small>한글·영문·숫자·_·- 조합 2~20자</small><label htmlFor="signup-password">비밀번호</label><input required id="signup-password" type="password" minLength={10} maxLength={128} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /><small>10~128자로 입력하세요.</small>{me?.signup_needs_code && <><label htmlFor="signup-code">초대코드</label><input required id="signup-code" value={code} onChange={(event) => setCode(event.target.value)} /></>}<button className="button primary full" disabled={busy}>{busy ? '가입하는 중…' : '가입하기'}</button><p className="field-error" role="alert">{error}</p><p className="muted small">이미 계정이 있나요? <Link to="/login">로그인</Link></p></form></main>
}
