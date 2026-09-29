import { Component, type PropsWithChildren } from 'react'

export class ErrorBoundary extends Component<PropsWithChildren, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (this.state.failed) return <main className="standalone-loading"><section className="empty-state" role="alert"><h1>화면을 열지 못했습니다</h1><p>연결을 확인한 뒤 다시 시도해 주세요. 저장된 학습 기록은 유지됩니다.</p><button className="button primary" onClick={() => window.location.reload()}>새로고침</button></section></main>
    return this.props.children
  }
}
