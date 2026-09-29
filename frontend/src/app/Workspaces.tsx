import { createContext, useContext, useLayoutEffect, useRef, useState, type PropsWithChildren, type MouseEvent } from 'react'
import { Link, useLocation, useNavigate, useNavigationType, type Location, type NavigateOptions, type To } from 'react-router-dom'

export type Part = 'units' | 'review' | 'admin'
export const parts: Part[] = ['units', 'review', 'admin']
const roots = { units: '/', review: '/stats', admin: '/admin' }
function partFor(path: string, hint: Part): Part {
  if (path === '/stats') return 'review'
  if (path === '/admin') return 'admin'
  if (path.startsWith('/quiz/')) return hint === 'admin' ? 'units' : hint
  return 'units'
}
interface State { active: Part; seen: string; locations: Partial<Record<Part, Location>>; direction: 'page-flow' | 'page-back' }
interface WorkspaceValue extends State { rememberScroll: () => void; go: (part: Part, to: To | number, options?: NavigateOptions) => void }
const Context = createContext<WorkspaceValue | null>(null)
export const PartContext = createContext<Part>('units')

export function Workspaces({ children }: PropsWithChildren) {
  const location = useLocation()
  const navigate = useNavigate()
  const navigationType = useNavigationType()
  const routeKey = `${location.key}:${location.pathname}${location.search}`
  const historyParts = useRef(new Map<string, Part>())
  const positions = useRef(new Map<Part, number>())
  const active = partFor(location.pathname, location.state?.__part || historyParts.current.get(location.key) || 'units')
  const [stored, setStored] = useState<State>(() => ({ active, seen: routeKey, locations: { [active]: location }, direction: 'page-flow' }))
  let state = stored
  if (stored.seen !== routeKey) {
    const nextPart = partFor(location.pathname, location.state?.__part || historyParts.current.get(location.key) || stored.active)
    state = { active: nextPart, seen: routeKey, locations: { ...stored.locations, [nextPart]: location }, direction: nextPart === stored.active ? (navigationType === 'POP' ? 'page-back' : 'page-flow') : parts.indexOf(nextPart) > parts.indexOf(stored.active) ? 'page-flow' : 'page-back' }
    setStored(state)
  }
  const current = useRef(state)
  useLayoutEffect(() => { current.current = state; historyParts.current.set(location.key, state.active) }, [state, location.key])
  const previous = useRef({ part: state.active, path: location.pathname })
  useLayoutEffect(() => {
    const switched = previous.current.part !== state.active
    const samePage = previous.current.path === location.pathname
    window.scrollTo({ top: switched || samePage ? positions.current.get(state.active) || 0 : 0, behavior: 'instant' })
    previous.current = { part: state.active, path: location.pathname }

  }, [location.key, state.active, location.pathname])

  function rememberScroll() { positions.current.set(current.current.active, window.scrollY) }
  useLayoutEffect(() => {
    window.addEventListener('scroll', rememberScroll, { passive: true })
    window.addEventListener('popstate', rememberScroll)
    return () => { window.removeEventListener('scroll', rememberScroll); window.removeEventListener('popstate', rememberScroll) }
  }, [])

  function go(part: Part, to: To | number, options?: NavigateOptions) {
    if (typeof to === 'number') { if (current.current.active === part) void navigate(to); return }
    if (current.current.active === part) { void navigate(to, { ...options, state: { ...options?.state, __part: part } }); return }
    // A job finishing in a hidden workspace updates that workspace, never steals focus.
    const path = typeof to === 'string' ? to : to.pathname || roots[part]
    const target = partFor(path, part)
    setStored(value => ({ ...value, locations: { ...value.locations, [target]: { pathname: path, search: '', hash: '', key: crypto.randomUUID(), state: { ...options?.state, __part: target } } } }))
  }
  return <Context.Provider value={{ ...state, go, rememberScroll }}>{children}</Context.Provider>
}
export function useWorkspaces() {
  const value = useContext(Context)
  if (!value) throw new Error('Workspace provider missing')
  return value
}
export function usePartNavigate() {
  const part = useContext(PartContext)
  const { go } = useWorkspaces()
  return (to: To | number, options?: NavigateOptions) => go(part, to, options)
}
export function PartLink({ part, children }: PropsWithChildren<{ part: Part }>) {
  const { active, locations, rememberScroll } = useWorkspaces()
  const saved = locations[part]
  return <Link to={saved ? `${saved.pathname}${saved.search}${saved.hash}` : roots[part]} state={{ ...saved?.state, __part: part }} aria-current={active === part ? 'page' : undefined} className={active === part ? 'active' : undefined} onClick={(event: MouseEvent) => { rememberScroll(); if (active === part && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) event.preventDefault() }}>{children}</Link>
}
