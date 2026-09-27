import katex from 'katex'
import type { ReactNode } from 'react'
import 'katex/dist/katex.min.css'

export function MathText({ children }: { children: string | undefined }) {
  const text = children || ''
  const pieces: ReactNode[] = []
  const pattern = /(\$\$[\s\S]+?\$\$|\$[^\n$]+?\$)/g
  let cursor = 0
  for (const match of text.matchAll(pattern)) {
    const index = match.index || 0
    if (index > cursor) pieces.push(text.slice(cursor, index))
    const displayMode = match[0].startsWith('$$')
    const source = match[0].slice(displayMode ? 2 : 1, displayMode ? -2 : -1)
    try {
      pieces.push(<span key={`${index}-${source}`} className={displayMode ? 'math-display' : 'math-inline'} dangerouslySetInnerHTML={{ __html: katex.renderToString(source, { displayMode, throwOnError: false, output: 'html' }) }} />)
    } catch { pieces.push(match[0]) }
    cursor = index + match[0].length
  }
  if (cursor < text.length) pieces.push(text.slice(cursor))
  return <>{pieces}</>
}
