import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../app/AuthContext'
import { api } from '../api/client'
import { ErrorView, LoadingView, PageHeader } from '../components/AsyncView'

interface AdminUser { username: string; source: string; admin: boolean; created_at: string | null; calls_total: number; tokens_total: number; calls_today: number; tokens_today: number; units: number; quizzes: number }
interface UsageRow { day?: string; kind?: string; username?: string; calls: number; prompt?: number; completion?: number; total: number }
interface OutcomeRow { status: string; calls: number }

export function AdminPage() {
  const { me } = useAuth()
  const [users, setUsers] = useState<AdminUser[] | null>(null)
  const [usage, setUsage] = useState<{ days: number; daily: UsageRow[]; by_kind: UsageRow[]; by_user: UsageRow[]; outcomes: OutcomeRow[] } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!me?.admin) return
    Promise.all([api<{ users: AdminUser[] }>('/api/admin/users'), api<{ days: number; daily: UsageRow[]; by_kind: UsageRow[]; by_user: UsageRow[]; outcomes: OutcomeRow[] }>('/api/admin/usage?days=14')]).then(([userData, usageData]) => { setUsers(userData.users); setUsage(usageData) }).catch((reason) => setError(reason instanceof Error ? reason.message : '관리 데이터를 불러오지 못했습니다.'))
  }, [me?.admin])
  if (!me?.admin) return <Navigate to="/" replace />
  if (error) return <ErrorView message={error} />
  if (!users || !usage) return <LoadingView label="관리 데이터를 불러오는 중…" />
  const format = (value: number) => value.toLocaleString('ko-KR')
  return (
    <>
      <PageHeader eyebrow="ADMIN" title="관리" intro="계정과 AI 사용량을 확인합니다." />
      <div className="metric-grid"><div><span>사용자</span><strong>{users.length}</strong></div><div><span>오늘 호출</span><strong>{format(users.reduce((sum, user) => sum + user.calls_today, 0))}</strong></div><div><span>오늘 토큰</span><strong>{format(users.reduce((sum, user) => sum + user.tokens_today, 0))}</strong></div><div><span>누적 토큰</span><strong>{format(users.reduce((sum, user) => sum + user.tokens_total, 0))}</strong></div></div>
      <section className="section"><h2>사용자</h2><div className="table-wrap"><table><thead><tr><th>아이디</th><th>구분</th><th>단원</th><th>퀴즈</th><th>오늘 호출</th><th>오늘 토큰</th><th>누적 토큰</th></tr></thead><tbody>{users.map((user) => <tr key={user.username}><td>{user.username}{user.admin ? ' · 관리자' : ''}</td><td>{user.source === 'env' ? '환경 설정' : '가입'}</td><td>{user.units}</td><td>{user.quizzes}</td><td>{format(user.calls_today)}</td><td>{format(user.tokens_today)}</td><td>{format(user.tokens_total)}</td></tr>)}</tbody></table></div></section>
      <section className="section"><h2>최근 {usage.days}일 사용량</h2><div className="table-wrap"><table><thead><tr><th>날짜</th><th>호출</th><th>입력 토큰</th><th>출력 토큰</th><th>합계</th></tr></thead><tbody>{usage.daily.map((row) => <tr key={row.day}><td>{row.day}</td><td>{format(row.calls)}</td><td>{format(row.prompt || 0)}</td><td>{format(row.completion || 0)}</td><td>{format(row.total)}</td></tr>)}</tbody></table></div>{usage.outcomes.length > 0 && <p className="small muted usage-outcomes">{usage.outcomes.map((row) => `${row.status}: ${format(row.calls)}회`).join(' · ')}</p>}</section>
      <div className="admin-grid"><section><h2>종류별</h2>{usage.by_kind.map((row) => <p key={row.kind}><span>{row.kind}</span><strong>{format(row.calls)}회 · {format(row.total)} tokens</strong></p>)}</section><section><h2>사용자별</h2>{usage.by_user.map((row) => <p key={row.username}><span>{row.username}</span><strong>{format(row.calls)}회 · {format(row.total)} tokens</strong></p>)}</section></div>
    </>
  )
}
