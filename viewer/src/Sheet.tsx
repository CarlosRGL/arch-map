import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { useSize } from './camera'
import { T } from './i18n'

interface SheetProps {
  open: boolean
  onOpen: (open: boolean) => void
  max: number                          // tallest the whole sheet may get, in px
  contentKey: string                   // a new key scrolls the body back to the top
  header: ReactNode; footer?: ReactNode; children: ReactNode
  reserve: boolean                     // the map makes room for the open body; false = the body slides over it
  onHeight: (h: number) => void        // height at rest, for the camera
}

/** Bottom sheet for narrow screens: the header and footer stay, the body opens by tap or by drag. */
export default function Sheet({ open, onOpen, max, contentKey, header, footer, children, reserve, onHeight }: SheetProps) {
  const [headRef, head] = useSize()
  const [footRef, foot] = useSize()
  const [bodyRef, body] = useSize()
  const scroller = useRef<HTMLDivElement>(null)
  const full = Math.max(0, Math.min(body.h, max - head.h - foot.h))
  const rest = open ? full : 0

  const used = head.h + foot.h + (reserve ? rest : 0)
  useEffect(() => { onHeight(used) }, [used, onHeight])
  useLayoutEffect(() => { scroller.current?.scrollTo(0, 0) }, [contentKey])

  // Drag: the body follows the finger, then settles on the side the last movement points to.
  const [drag, setDrag] = useState<number | null>(null)
  const swallowClick = useRef(false)
  const startDrag = (e: ReactPointerEvent) => {
    if (!e.isPrimary || e.button) return
    const y = e.clientY
    let last = y, dir = 0, on = false
    // On window: a quick mouse leaves the header before the first move event.
    const stop = new AbortController(), { signal } = stop
    window.addEventListener('pointermove', (m) => {
      if (m.pointerId !== e.pointerId || (!on && Math.abs(m.clientY - y) < 6)) return
      on = true
      if (m.clientY !== last) dir = Math.sign(m.clientY - last)
      last = m.clientY
      setDrag(Math.min(full, Math.max(0, rest - (m.clientY - y))))
    }, { signal })
    const end = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return
      stop.abort()
      if (!on) return
      swallowClick.current = true
      setTimeout(() => { swallowClick.current = false })
      setDrag(null)
      if (m.type === 'pointerup' && dir) onOpen(dir < 0)
    }
    window.addEventListener('pointerup', end, { signal })
    window.addEventListener('pointercancel', end, { signal })
  }

  return (
    <section
      className="absolute inset-x-0 bottom-0 z-20 mx-auto flex max-w-[640px] flex-col rounded-t-2xl bg-sidebar shadow-pop [overflow-wrap:anywhere]"
    >
      <div
        ref={headRef} className="touch-none select-none px-4 pb-3"
        onPointerDown={startDrag}
        onClick={(e) => {
          if (!swallowClick.current && !(e.target as Element).closest('button')) onOpen(!open)
        }}
      >
        <button type="button" onClick={() => { if (!swallowClick.current) onOpen(!open) }} aria-expanded={open} aria-label={open ? T.collapse : T.expand}
          className="grid h-7 w-full place-items-center rounded-t-2xl outline-offset-[-4px]">
          <span className="h-1 w-9 rounded-full bg-fg-4" />
        </button>
        {header}
      </div>
      <div
        ref={scroller} inert={!open && drag === null}
        className={`overflow-y-auto overscroll-contain ${drag === null ? 'transition-[height] duration-250 ease-(--ease) motion-reduce:transition-none' : ''}`}
        style={{ height: drag ?? rest }}
      >
        <div ref={bodyRef} className="px-4 pb-4">{children}</div>
      </div>
      <div ref={footRef} className="pb-[env(safe-area-inset-bottom)]">
        {footer && <div className="border-t border-sidebar-border px-4 py-2.5">{footer}</div>}
      </div>
    </section>
  )
}
