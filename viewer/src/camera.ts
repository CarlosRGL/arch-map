import { useCallback, useState, useSyncExternalStore } from 'react'

export interface Size { w: number; h: number }
export interface Rect { x: number; y: number; w: number; h: number }
/** Pixels of the canvas covered by panels, plus the margin to keep around the map. */
export interface Inset { top: number; right: number; bottom: number; left: number }
/** What the zoom buttons drive; each view fills it in. */
export interface CameraApi { zoomBy: (k: number) => void }

// Keep STACKED in step with the `stacked` variant in index.css.
export const STACKED = '(max-width: 899px) and (orientation: portrait), (max-width: 559px)'
export const COMPACT = '(max-width: 899px), (max-height: 619px)'

/** Zoom and offset that centre `r` in the part of the canvas the panels leave free. */
export function fitRect(r: Rect, size: Size, inset: Inset, min: number, max: number) {
  const fw = Math.max(40, size.w - inset.left - inset.right)
  const fh = Math.max(40, size.h - inset.top - inset.bottom)
  const zoom = Math.min(max, Math.max(min, Math.min(fw / r.w, fh / r.h)))
  return {
    zoom,
    x: inset.left + (fw - r.w * zoom) / 2 - r.x * zoom,
    y: inset.top + (fh - r.h * zoom) / 2 - r.y * zoom,
  }
}

export function useMedia(query: string) {
  const subscribe = useCallback((cb: () => void) => {
    const m = window.matchMedia(query)
    m.addEventListener('change', cb)
    return () => m.removeEventListener('change', cb)
  }, [query])
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}

/** Live size of an element that may come and go; 0 × 0 while it is not on screen. */
export function useSize() {
  const [size, setSize] = useState<Size>({ w: 0, h: 0 })
  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return
    const read = () => setSize((p) => (p.w === el.offsetWidth && p.h === el.offsetHeight ? p : { w: el.offsetWidth, h: el.offsetHeight }))
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => { ro.disconnect(); setSize({ w: 0, h: 0 }) }
  }, [])
  return [ref, size] as const
}
