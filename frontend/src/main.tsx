import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { App } from './app/App'
import { AuthProvider } from './app/AuthContext'
import './styles.css'
import './liquid-glass.css'
import './motion.css'
import { GlassProvider } from './components/GlassMaterial'
import { ErrorBoundary } from './components/ErrorBoundary'

// Apply saved appearance before the first React render, including auth screens.
try {
  const theme = localStorage.getItem('onstudy-theme')
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme
  const reduced = localStorage.getItem('onstudy-glass') === 'off' || window.matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)').matches
  document.documentElement.classList.toggle('reduce-transparency', reduced)
  document.documentElement.dataset.glass = reduced ? 'off' : 'on'
} catch { /* use system appearance when storage is unavailable */ }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary><GlassProvider><HashRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </HashRouter></GlassProvider></ErrorBoundary>
  </StrictMode>,
)
