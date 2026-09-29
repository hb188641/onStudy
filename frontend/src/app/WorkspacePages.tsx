import { lazy, Suspense, ViewTransition } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './AuthContext'
import { useWorkspaces, PartContext, parts } from './Workspaces'
import { LoadingView } from '../components/AsyncView'
import { HomePage } from '../pages/HomePage'

const UnitEditPage = lazy(() => import('../pages/UnitEditPage').then((module) => ({ default: module.UnitEditPage })))
const GuidePage = lazy(() => import('../pages/GuidePage').then((module) => ({ default: module.GuidePage })))
const QuizSetupPage = lazy(() => import('../pages/QuizSetupPage').then((module) => ({ default: module.QuizSetupPage })))
const QuizPage = lazy(() => import('../pages/QuizPage').then((module) => ({ default: module.QuizPage })))
const StatsPage = lazy(() => import('../pages/StatsPage').then((module) => ({ default: module.StatsPage })))
const AdminPage = lazy(() => import('../pages/AdminPage').then((module) => ({ default: module.AdminPage })))

export function WorkspacePages() {
  const { active, locations, direction } = useWorkspaces()
  const { me } = useAuth()
  return <>{parts.map(part => {
    const location = locations[part]
    if (!location || (part === 'admin' && !me?.admin)) return null
    return <div key={part} hidden={active !== part} className="workspace" data-part={part}>
      <PartContext.Provider value={part}>
        <ViewTransition name={active === part ? 'page-content' : `parked-${part}`} share={direction} update={direction}>
          <div key={location.pathname} className="workspace-page">
            <Suspense fallback={<LoadingView label="화면을 준비하는 중…" />}>
              <Routes location={location}>
                <Route path="/" element={<HomePage />} />
                <Route path="/edit/:id" element={<UnitEditPage />} />
                <Route path="/unit/:id" element={<GuidePage />} />
                <Route path="/setup" element={<QuizSetupPage />} />
                <Route path="/quiz/:id" element={<QuizPage />} />
                <Route path="/stats" element={<StatsPage />} />
                <Route path="/admin" element={<AdminPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </div>
        </ViewTransition>
      </PartContext.Provider>
    </div>
  })}</>
}
