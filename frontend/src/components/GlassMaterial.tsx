import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react'
import LiquidGlass from 'liquid-glass-react'

const GlassEnabled = createContext(true)

export function GlassProvider({ children }: PropsWithChildren) {
  const [enabled, setEnabled] = useState(false)
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)')
    const sync = () => setEnabled(!query.matches && document.documentElement.dataset.glass !== 'off' && !document.documentElement.classList.contains('reduce-transparency'))
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-glass', 'class'] })
    query.addEventListener('change', sync)
    sync()
    return () => { observer.disconnect(); query.removeEventListener('change', sync) }
  }, [])
  return <GlassEnabled.Provider value={enabled}>{children}</GlassEnabled.Provider>
}

const still = { x: 0, y: 0 }

/** Decorative backdrop only: semantic controls and their focus remain in the host. */
export function GlassMaterial({ radius = 24, subtle = false }: { radius?: number; subtle?: boolean }) {
  const enabled = useContext(GlassEnabled)
  return <div className={`glass-material${subtle ? ' glass-material-subtle' : ''}${enabled ? '' : ' glass-material-solid'}`} aria-hidden="true">
    {enabled && <LiquidGlass
      className="react-liquid-material"
      mode="standard"
      displacementScale={subtle ? 32 : 64}
      blurAmount={0.02}
      saturation={115}
      aberrationIntensity={0}
      elasticity={0}
      cornerRadius={radius}
      padding="0"
      globalMousePos={still}
      mouseOffset={still}
      style={{ position: 'absolute', top: '50%', left: '50%', width: '100%', height: '100%' }}
    ><span /></LiquidGlass>}
  </div>
}
