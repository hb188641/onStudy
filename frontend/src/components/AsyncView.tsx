import type { ReactNode } from 'react'

export function LoadingView({ label = '불러오는 중…' }: { label?: string }) {
  return (
    <div className="loading-card" aria-busy="true" aria-label={label}>
      <span className="skeleton short" />
      <span className="skeleton" />
      <span className="skeleton medium" />
    </div>
  )
}

export function ErrorView({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <section className="empty-state" role="alert">
      <h1>화면을 불러오지 못했습니다</h1>
      <p>{message}</p>
      {retry && <button className="button" onClick={retry}>다시 시도</button>}
    </section>
  )
}

export function PageHeader({ eyebrow, title, intro, action }: {
  eyebrow?: string
  title: string
  intro?: string
  action?: ReactNode
}) {
  return (
    <header className="page-header">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {intro && <p>{intro}</p>}
      </div>
      {action}
    </header>
  )
}
