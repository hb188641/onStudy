import { FormEvent, useEffect, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../app/AuthContext'
import { api } from '../api/client'

export function AppShell() {
  const { me, logout } = useAuth()
  const navigate = useNavigate()
  const [theme, setTheme] = useState(() => localStorage.getItem('onstudy-theme') || 'auto')
  const [glass, setGlass] = useState(() => localStorage.getItem('onstudy-glass') !== 'off')
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [passwordMessage, setPasswordMessage] = useState('')

  useEffect(() => {
    if (theme === 'auto') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.dataset.theme = theme
    localStorage.setItem('onstudy-theme', theme)
  }, [theme])

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-transparency', !glass)
    localStorage.setItem('onstudy-glass', glass ? 'on' : 'off')
  }, [glass])

  function cycleTheme() {
    setTheme((current) => current === 'auto' ? 'light' : current === 'light' ? 'dark' : 'auto')
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault(); setPasswordMessage('')
    try { await api('/api/password', { method: 'POST', body: { old_password: oldPassword, new_password: newPassword } }); setOldPassword(''); setNewPassword(''); setPasswordMessage('변경했습니다.') }
    catch (reason) { setPasswordMessage(reason instanceof Error ? reason.message : '변경하지 못했습니다.') }
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <button className="brand" onClick={() => navigate('/')} aria-label="학습 홈으로">
            <img src="/assets/brand/onstudy-wordmark-v2.webp" alt="OnStudy" width="2172" height="724" />
          </button>
          <nav className="desktop-nav" aria-label="주 메뉴">
            <NavLink to="/" end>학습 홈</NavLink>
            <NavLink to="/stats">복습 분석</NavLink>
            {me?.admin && <NavLink to="/admin">관리</NavLink>}
          </nav>
          <details className="account-menu">
            <summary>{me?.user || '계정'}</summary>
            <div>
              <button onClick={cycleTheme}>화면 모드: {theme === 'auto' ? '자동' : theme === 'light' ? '밝게' : '어둡게'}</button>
              <button aria-pressed={glass} onClick={() => setGlass((current) => !current)}>투명 효과: {glass ? '켜짐' : '꺼짐'}</button>
              <a href="/api/export" download>내 기록 내려받기</a>
              <button onClick={() => setPasswordOpen(true)}>비밀번호 변경</button>
              <button onClick={() => void logout()}>로그아웃</button>
            </div>
          </details>
        </div>
      </header>
      <main className="page-shell">
        <Outlet />
      </main>
      <nav className="mobile-nav" aria-label="모바일 주 메뉴">
        <NavLink to="/" end>단원</NavLink>
        <NavLink to="/stats">복습</NavLink>
      </nav>
      {passwordOpen && <div className="modal-backdrop" role="presentation" onMouseDown={() => setPasswordOpen(false)}><form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="password-title" onSubmit={(event) => void changePassword(event)} onMouseDown={(event) => event.stopPropagation()}><h2 id="password-title">비밀번호 변경</h2><label>현재 비밀번호<input type="password" autoComplete="current-password" value={oldPassword} onChange={(event) => setOldPassword(event.target.value)} /></label><label>새 비밀번호<input type="password" minLength={10} maxLength={128} autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label><p className="field-error" role="status">{passwordMessage}</p><div className="card-actions"><button className="button primary">변경</button><button type="button" className="button ghost" onClick={() => setPasswordOpen(false)}>닫기</button></div></form></div>}
    </>
  )
}
