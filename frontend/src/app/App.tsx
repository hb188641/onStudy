import { Suspense, ViewTransition } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './AuthContext'
import { AppShell } from '../components/AppShell'
import { ErrorView, LoadingView } from '../components/AsyncView'
import { LoginPage } from '../pages/LoginPage'
import { SignupPage } from '../pages/SignupPage'
import { Workspaces } from './Workspaces'

function ProtectedApp() {
  const { me, loading, error, refresh } = useAuth()
  if (loading) return <main className="standalone-loading"><LoadingView label="계정 정보를 확인하는 중…" /></main>
  if (error) return <main className="standalone-loading"><ErrorView message={error} retry={() => { void refresh().catch(() => {}) }} /></main>
  if (!me?.authenticated) return <Navigate to="/login" replace />
  return <Workspaces><AppShell /></Workspaces>
}

export function App() {
  return (
    <><Suspense fallback={<LoadingView label="화면을 준비하는 중…" />}><Routes>
      <Route path="/login" element={<ViewTransition name="auth-screen" share="page-flow"><LoginPage /></ViewTransition>} />
      <Route path="/signup" element={<ViewTransition name="auth-screen" share="page-flow"><SignupPage /></ViewTransition>} />
      <Route path="*" element={<ProtectedApp />} />
    </Routes></Suspense></>
  )
}
