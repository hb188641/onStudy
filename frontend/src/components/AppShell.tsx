import { FormEvent, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../app/AuthContext'
import { GlassMaterial } from './GlassMaterial'
import { WorkspacePages } from '../app/WorkspacePages'
import { PartLink, useWorkspaces } from '../app/Workspaces'
import { api } from '../api/client'

export function AppShell() {
  const { me, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { active, direction } = useWorkspaces()
  const passwordDialog = useRef<HTMLDialogElement>(null)
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [accountError, setAccountError] = useState('')
  const [accountOpen, setAccountOpen] = useState(false)
  const accountMenu = useRef<HTMLDetailsElement>(null)
  const desktopNav = useRef<HTMLElement>(null)
  const mobileNav = useRef<HTMLElement>(null)
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('onstudy-theme') || 'auto' } catch { return 'auto' } })
  const [glass, setGlass] = useState(() => { try { return localStorage.getItem('onstudy-glass') !== 'off' } catch { return true } })
  const [systemReducesTransparency, setSystemReducesTransparency] = useState(() => window.matchMedia?.('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)').matches || false)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [passwordMessage, setPasswordMessage] = useState('')
  const pageLayout = location.pathname === '/' ? 'layout-home'
    : location.pathname.startsWith('/edit/') || location.pathname === '/setup' ? 'layout-form'
      : location.pathname.startsWith('/unit/') ? 'layout-guide'
        : location.pathname === '/stats' || location.pathname === '/admin' ? 'layout-data'
          : 'layout-reading'

  useEffect(() => {
    if (theme === 'auto') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.dataset.theme = theme
    try { localStorage.setItem('onstudy-theme', theme) } catch { /* storage may be unavailable */ }
  }, [theme])

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-transparency', !glass || systemReducesTransparency)
    document.documentElement.dataset.glass = glass && !systemReducesTransparency ? 'on' : 'off'
    try { localStorage.setItem('onstudy-glass', glass ? 'on' : 'off') } catch { /* storage may be unavailable */ }
  }, [glass, systemReducesTransparency])

  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)')
    if (!query) return
    const update = () => setSystemReducesTransparency(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    const updateKeyboard = () => {
      const viewport = window.visualViewport
      const offset = viewport ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0
      const editing = document.activeElement?.matches('input, textarea, select')
      document.body.classList.toggle('keyboard-open', Boolean(editing && offset > 120))
    }
    window.visualViewport?.addEventListener('resize', updateKeyboard)
    window.visualViewport?.addEventListener('scroll', updateKeyboard)
    document.addEventListener('focusin', updateKeyboard)
    const finishEditing = () => requestAnimationFrame(updateKeyboard)
    document.addEventListener('focusout', finishEditing)
    return () => {
      window.visualViewport?.removeEventListener('resize', updateKeyboard)
      window.visualViewport?.removeEventListener('scroll', updateKeyboard)
      document.removeEventListener('focusin', updateKeyboard)
      document.removeEventListener('focusout', finishEditing)
      document.body.classList.remove('keyboard-open')
    }
  }, [])

  useEffect(() => {
    if (accountMenu.current) accountMenu.current.open = false
  }, [location.pathname, active])

  useLayoutEffect(() => {
    const groups = [desktopNav.current, mobileNav.current].filter((group): group is HTMLElement => Boolean(group))
    const moveSelection = (group: HTMLElement) => {
      const active = group.querySelector<HTMLElement>('[aria-current="page"]')
      if (!active) { group.classList.remove('selection-ready'); return }
      group.style.setProperty('--select-x', `${active.offsetLeft}px`)
      group.style.setProperty('--select-y', `${active.offsetTop}px`)
      group.style.setProperty('--select-w', `${active.offsetWidth}px`)
      group.style.setProperty('--select-h', `${active.offsetHeight}px`)
      group.classList.add('selection-ready')
    }
    const sync = () => groups.forEach(moveSelection)
    const frame = requestAnimationFrame(sync)
    const resizeObserver = new ResizeObserver(sync)
    groups.forEach((group) => {
      resizeObserver.observe(group)
      group.querySelectorAll('a').forEach((item) => resizeObserver.observe(item))
    })
    window.addEventListener('resize', sync)
    return () => { cancelAnimationFrame(frame); resizeObserver.disconnect(); window.removeEventListener('resize', sync) }
  }, [location.pathname, active])

  useEffect(() => {
    const closeOutside = (event: MouseEvent) => {
      if (accountMenu.current?.open && !accountMenu.current.contains(event.target as Node)) accountMenu.current.open = false
    }
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && accountMenu.current?.open) {
        accountMenu.current.open = false
        accountMenu.current.querySelector('summary')?.focus()
      }
    }
    document.addEventListener('mousedown', closeOutside)
    document.addEventListener('keydown', closeWithEscape)
    return () => { document.removeEventListener('mousedown', closeOutside); document.removeEventListener('keydown', closeWithEscape) }
  }, [])

  useEffect(() => {
    if (!passwordOpen) return
    setPasswordMessage(''); setOldPassword(''); setNewPassword('')
    passwordDialog.current?.showModal()
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previous }
  }, [passwordOpen])

  function cycleTheme() {
    setTheme((current) => current === 'auto' ? 'light' : current === 'light' ? 'dark' : 'auto')
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault(); if (passwordBusy) return; setPasswordBusy(true); setPasswordMessage('')
    try { await api('/api/password', { method: 'POST', body: { old_password: oldPassword, new_password: newPassword } }); setOldPassword(''); setNewPassword(''); setPasswordMessage('변경했습니다.') }
    catch (reason) { setPasswordMessage(reason instanceof Error ? reason.message : '변경하지 못했습니다.') }
    finally { setPasswordBusy(false) }
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <button className="brand" onClick={() => navigate('/')} aria-label="학습 홈으로">
            <img src="/assets/brand/onstudy-wordmark-v2.webp" alt="OnStudy" width="2172" height="724" />
          </button>
          <nav className="desktop-nav nav-sections moving-selection" aria-label="주 메뉴" ref={desktopNav}><GlassMaterial radius={999} />
            <PartLink part="units">단원</PartLink>
            <PartLink part="review">복습 분석</PartLink>
            {me?.admin && <PartLink part="admin">관리</PartLink>}
          </nav>
          <details className="account-menu" ref={accountMenu} onToggle={(event) => setAccountOpen(event.currentTarget.open)}>
            <summary className="account-toggle"><GlassMaterial radius={999} />{me?.user || '계정'}</summary>
            <div className="glass-menu">{accountOpen && <GlassMaterial />}
              <button onClick={cycleTheme}>화면 모드: {theme === 'auto' ? '자동' : theme === 'light' ? '밝게' : '어둡게'}</button>
              <button aria-pressed={glass && !systemReducesTransparency} disabled={systemReducesTransparency} onClick={() => setGlass((current) => !current)}>투명 효과: {systemReducesTransparency ? '시스템에서 줄임' : glass ? '켜짐' : '꺼짐'}</button>
              <a href="/api/export" download>내 기록 내려받기</a>
              <button onClick={() => { if (accountMenu.current) accountMenu.current.open = false; setPasswordOpen(true) }}>비밀번호 변경</button>
              <button onClick={() => { setAccountError(''); void logout().catch(() => setAccountError('로그아웃하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.')) }}>로그아웃</button>
            </div>
          </details>
        </div>
      </header>
      <a className="skip-link" href="#main-content" onClick={(event) => { event.preventDefault(); document.getElementById('main-content')?.focus() }}>본문으로 건너뛰기</a>
      <main data-transition-direction={direction} data-active-part={active} id="main-content" tabIndex={-1} className={`page-shell ${pageLayout}`}>
        {accountError && <p className="field-error" role="alert">{accountError}</p>}
        <WorkspacePages />
      </main>
      <nav className="mobile-nav mobile-tabs moving-selection" aria-label="모바일 주 메뉴" ref={mobileNav}><GlassMaterial radius={999} />
        <PartLink part="units"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="4"/><path d="M8 3v18M12 8h4M12 12h4"/></svg>단원</PartLink>
        <PartLink part="review"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11a8 8 0 1 1 2 6M4 5v6h6M12 7v5l3 2"/></svg>복습</PartLink>
      {me?.admin && <PartLink part="admin"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 3 7v5c0 5 9 9 9 9s9-4 9-9V7Z"/></svg>관리</PartLink>}
      </nav>
      {passwordOpen && <dialog ref={passwordDialog} className="password-dialog" aria-labelledby="password-title" onCancel={() => setPasswordOpen(false)} onClick={(event) => { if (event.target === event.currentTarget) setPasswordOpen(false) }}><form className="modal-card" aria-labelledby="password-title" onSubmit={(event) => void changePassword(event)} onMouseDown={(event) => event.stopPropagation()}><h2 id="password-title">비밀번호 변경</h2><label>현재 비밀번호<input required autoFocus type="password" autoComplete="current-password" value={oldPassword} onChange={(event) => setOldPassword(event.target.value)} /></label><label>새 비밀번호<input required type="password" minLength={10} maxLength={128} autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label><p className="field-error" role="status">{passwordMessage}</p><div className="card-actions"><button className="button primary" disabled={passwordBusy}>{passwordBusy ? '변경하는 중…' : '변경'}</button><button type="button" className="button ghost" onClick={() => setPasswordOpen(false)}>닫기</button></div></form></dialog>}
    </>
  )
}
