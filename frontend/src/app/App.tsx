import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './AuthContext'
import { AppShell } from '../components/AppShell'
import { LoadingView } from '../components/AsyncView'
import { HomePage } from '../pages/HomePage'
import { LoginPage } from '../pages/LoginPage'
import { SignupPage } from '../pages/SignupPage'
import { ScrollToTop } from '../components/ScrollToTop'

const UnitEditPage = lazy(() => import('../pages/UnitEditPage').then((module) => ({ default: module.UnitEditPage })))
const GuidePage = lazy(() => import('../pages/GuidePage').then((module) => ({ default: module.GuidePage })))
const QuizSetupPage = lazy(() => import('../pages/QuizSetupPage').then((module) => ({ default: module.QuizSetupPage })))
const QuizPage = lazy(() => import('../pages/QuizPage').then((module) => ({ default: module.QuizPage })))
const StatsPage = lazy(() => import('../pages/StatsPage').then((module) => ({ default: module.StatsPage })))
const AdminPage = lazy(() => import('../pages/AdminPage').then((module) => ({ default: module.AdminPage })))

function ProtectedApp() {
  const { me, loading } = useAuth()
  if (loading) return <main className="standalone-loading"><LoadingView label="계정 정보를 확인하는 중…" /></main>
  if (!me?.authenticated) return <Navigate to="/login" replace />
  return <AppShell />
}

export function App() {
  return (
    <><ScrollToTop /><Suspense fallback={<LoadingView label="화면을 준비하는 중…" />}><Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route element={<ProtectedApp />}>
        <Route index element={<HomePage />} />
        <Route path="edit/:id" element={<UnitEditPage />} />
        <Route path="unit/:id" element={<GuidePage />} />
        <Route path="setup" element={<QuizSetupPage />} />
        <Route path="quiz/:id" element={<QuizPage />} />
        <Route path="stats" element={<StatsPage />} />
        <Route path="admin" element={<AdminPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes></Suspense></>
  )
}
