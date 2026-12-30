import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { Box, Maximize, Minus, Moon, Network, Plus, Sun } from 'lucide-react'
import type { Architecture } from './types'
import { flatLayouts, pickLayout, subset } from './layout'
import { COMPACT, STACKED, useMedia, useSize, type CameraApi, type Inset } from './camera'
import { T } from './i18n'
import IsoScene from './IsoScene'
import MapView, { type Highlight } from './MapView'
import Sheet from './Sheet'
import { CompBody, CompHead, Counts, Saved, StartButton, StepBody, StepHead, StepList, StepNav } from './Panel'

const tool = 'grid h-7 w-7 place-items-center text-fg-3 hover:bg-accent hover:text-foreground active:bg-accent coarse:h-11 coarse:w-10'

function Viewer({ arch }: { arch: Architecture }) {
  const [step, setStep] = useState<number | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [view, setView] = useState<'map' | 'iso'>(arch.view === 'iso' ? 'iso' : 'map')
  const [focusIds, setFocusIds] = useState<string[]>([]) // components to frame; empty = everything
  const [sheetOpen, setSheetOpen] = useState(false)
  const [sheetH, setSheetH] = useState(0)
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const toggleTheme = () => {
    const next = !dark
    document.documentElement.classList.toggle('dark', next)
    try { localStorage.setItem('arch-theme', next ? 'dark' : 'light') } catch { /* private mode */ }
    setDark(next)
  }
  // The browser bars follow the theme picked here, not only the system's.
  useEffect(() => {
    const color = getComputedStyle(document.documentElement).getPropertyValue('--sunken').trim()
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => { m.content = color })
  }, [dark])

  // Three shapes: map + sidebar + floating step card; the same without the card when space is short
  // (the step goes in the sidebar); map + bottom sheet on a phone or an upright tablet.
  const stacked = useMedia(STACKED)
  const compact = useMedia(COMPACT) || stacked
  const reduce = useMedia('(prefers-reduced-motion: reduce)')
  const [canvasRef, size] = useSize()
  const [barRef, bar] = useSize()
  const [cardRef, card] = useSize()
  // 64 on the left: the zoom buttons
  const inset = useMemo<Inset>(() => (stacked
    ? { top: bar.h, right: 12, bottom: Math.min(sheetH, size.h * 0.6) + 12, left: 12 }
    : { top: card.h ? card.h + 44 : 32, right: 32, bottom: 32, left: 64 }), [stacked, bar.h, sheetH, size.h, card.h])

  const byId = useMemo(() => new Map(arch.components.map((c) => [c.id, c])), [arch])
  const groupById = useMemo(() => new Map(arch.groups.map((g) => [g.id, g])), [arch])
  const connById = useMemo(() => new Map(arch.connections.map((c) => [c.id, c])), [arch])
  // The hops of the current step, in the order they are listed in the file: the map numbers them 1, 2, 3.
  const hops = useMemo(() => {
    if (step === null) return []
    return (arch.tour[step].connections ?? []).map((id) => connById.get(id)).filter((c) => !!c)
  }, [step, arch, connById])
  const connsOf = useCallback((id: string) => arch.connections.filter((c) => c.source === id || c.target === id), [arch])

  // What is lit right now: a tour step, or a selected component and its neighbours.
  const hl = useMemo<Highlight>(() => {
    const comps = new Set<string>(), conns = new Map<string, number | undefined>()
    if (step !== null) {
      arch.tour[step].components.forEach((c) => comps.add(c))
      hops.forEach((c, i) => { conns.set(c.id, i + 1); comps.add(c.source); comps.add(c.target) })
    } else if (selected) {
      comps.add(selected)
      connsOf(selected).forEach((c) => { conns.set(c.id, undefined); comps.add(c.source); comps.add(c.target) })
    }
    return { comps, conns, on: comps.size > 0 }
  }, [step, selected, arch, hops, connsOf])

  // On a small screen, a flow spread over the whole map would be too small to read: show only what is lit.
  const partial = compact && hl.on
  const shown = useMemo(() => (partial ? subset(arch, hl.comps) : arch), [arch, partial, hl])
  const layouts = useMemo(() => flatLayouts(shown), [shown])
  // Rough heights of the toolbar and the sheet: measured ones would swap the layout under the reader's finger.
  const lay = pickLayout(layouts, size.w - (stacked ? 24 : 96), stacked ? size.h * (partial ? 0.45 : 1) - (partial ? 80 : 170) : size.h - 64, stacked ? 0.8 : 1.25)

  const goStep = useCallback((i: number | null) => {
    if (i !== null && !arch.tour[i]) return
    setSelected(null)
    setStep(i)
    if (i === null) { setSheetOpen(false); setFocusIds([]); return }
    if (step === null) setSheetOpen(true) // between two steps, keep the sheet as the reader left it
    const s = arch.tour[i]
    const ends = (s.connections ?? []).flatMap((id) => { const c = connById.get(id); return c ? [c.source, c.target] : [] })
    setFocusIds(compact ? [] : [...new Set([...s.components, ...ends])])
  }, [arch, step, compact, connById])

  const select = useCallback((id: string | null, frame = false) => {
    if (!id && !selected) return
    if (id) setStep(null)
    setSelected(id)
    setSheetOpen(!!id)
    if (compact) setFocusIds([]) // the map now holds only this component and its neighbours: frame them all
    else if (id && frame) setFocusIds([id])
  }, [selected, compact])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return // Alt+← is the browser's Back
      if (step === null) { if (e.key === 'Escape') select(null); return }
      if (e.key === 'Escape') goStep(null)
      if (e.key === 'ArrowRight') goStep(Math.min(arch.tour.length - 1, step + 1))
      if (e.key === 'ArrowLeft') goStep(Math.max(0, step - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step, arch, goStep, select])

  // When the button that was used leaves with its panel, focus would fall back to the page.
  const heading = useRef<HTMLHeadingElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const mounted = useRef(false)
  useEffect(() => {
    if (mounted.current && document.activeElement === document.body) (heading.current ?? title.current)?.focus({ preventScroll: true })
    mounted.current = true
  }, [step, selected])

  const camera = useRef<CameraApi>(null)
  const sel = selected ? byId.get(selected) : undefined
  const inStep = step !== null
  const canvas = { arch: shown, selected, focus: focusIds, size, inset, reduce, camera, onSelect: select }

  const viewToggle = (
    <div className="flex shrink-0 rounded-md bg-card p-0.5 shadow-card" role="group" aria-label={T.view}>
      {(['map', 'iso'] as const).map((v) => (
        <button key={v} type="button" onClick={() => setView(v)} aria-pressed={view === v}
          className={`flex h-6 items-center gap-1 rounded-[5px] px-2 text-xs font-medium coarse:h-10 coarse:px-2.5 coarse:text-[13px] ${view === v ? 'bg-primary-soft text-primary' : 'text-fg-3 hover:text-foreground'}`}>
          {v === 'map' ? <Network size={13} className="max-[359px]:hidden" /> : <Box size={13} className="max-[359px]:hidden" />}{v === 'map' ? T.viewMap : T.viewIso}
        </button>
      ))}
    </div>
  )
  const themeButton = (
    <button type="button" onClick={toggleTheme} aria-label={T.toggleTheme} className={`${tool} rounded-md bg-card shadow-card coarse:w-11`}>
      {dark ? <Sun size={15} /> : <Moon size={15} />}
    </button>
  )
  const zoomButtons = (className: string) => (
    <div className={`flex overflow-hidden rounded-md bg-card shadow-card ${className}`}>
      <button type="button" aria-label={T.zoomIn} onClick={() => camera.current?.zoomBy(1.4)} className={tool}><Plus size={15} /></button>
      <button type="button" aria-label={T.zoomOut} onClick={() => camera.current?.zoomBy(1 / 1.4)} className={tool}><Minus size={15} /></button>
      <button type="button" aria-label={T.fit} onClick={() => setFocusIds([])} className={tool}><Maximize size={14} /></button>
    </div>
  )

  const stepHead = inStep && <StepHead tour={arch.tour} step={step} onStep={goStep} headingRef={heading} />
  const stepBody = inStep && <StepBody step={arch.tour[step]} hops={hops} byId={byId} onHop={(c) => setFocusIds([c.source, c.target])} />
  const stepNav = inStep && <StepNav step={step} total={arch.tour.length} onStep={goStep} />
  const compHead = sel && <CompHead comp={sel} group={groupById.get(sel.group)?.label} onClose={() => select(null)} headingRef={heading} />
  const compBody = sel && <CompBody comp={sel} conns={connsOf(sel.id)} byId={byId} onPick={(id) => select(id, true)} />
  const start = arch.tour.length > 0 && <StartButton on={inStep} onClick={() => goStep(inStep ? null : 0)} />
  const steps = <StepList arch={arch} byId={byId} step={step} onStep={goStep} />
  const panelKey = compact && inStep ? `step:${step}` : sel ? `comp:${sel.id}` : 'overview'

  return (
    <div className="flex h-full w-full">
      <main ref={canvasRef} className="relative min-w-0 flex-1 overflow-hidden">
        {size.w > 0 && (view === 'iso'
          ? <IsoScene {...canvas} lit={hl.comps} hops={hl.conns} title={arch.title} />
          : <MapView {...canvas} partial={partial} lay={lay} hl={hl} dark={dark} minimap={!inStep && size.w >= 900 && size.h >= 620} />)}

        {stacked ? (
          <div ref={barRef} className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-2 px-3 pb-3 pt-[max(12px,env(safe-area-inset-top))] *:pointer-events-auto">
            {viewToggle}
            <div className="flex items-center gap-2">{zoomButtons('')}{themeButton}</div>
          </div>
        ) : zoomButtons('absolute bottom-4 left-[max(16px,env(safe-area-inset-left))] z-10 flex-col coarse:flex-row')}

        {inStep && !compact && (
          <div ref={cardRef} className="absolute left-1/2 top-4 z-20 flex max-h-[55%] w-[500px] max-w-[calc(100%-32px)] -translate-x-1/2 flex-col rounded-xl bg-card/95 p-4 shadow-pop backdrop-blur">
            {stepHead}
            <div key={step} className="mt-2 min-h-0 overflow-y-auto overscroll-contain">{stepBody}</div>
            <div className="mt-3">{stepNav}</div>
            <p className="mt-2 text-center text-[11px] text-fg-3 coarse:hidden">{T.keys}</p>
          </div>
        )}

        {stacked && (
          <Sheet
            open={sheetOpen} onOpen={setSheetOpen} max={size.h * (panelKey === 'overview' ? 0.85 : 0.55)} contentKey={panelKey}
            reserve={panelKey !== 'overview'} onHeight={setSheetH}
            footer={stepNav || undefined}
            header={stepHead || compHead || (
              <>
                <div className="flex items-center gap-3">
                  <h1 ref={title} tabIndex={-1} className="line-clamp-3 min-w-0 flex-1 text-[17px] font-semibold leading-snug text-foreground">{arch.title}</h1>
                  {start}
                </div>
                <div className="mt-1"><Counts arch={arch} /></div>
              </>
            )}
          >
            {stepBody || compBody || (
              <>
                <p className="text-[15px] leading-relaxed text-fg-2">{arch.description}</p>
                {arch.tour.length > 0 && <h2 className="mb-1 mt-5 text-[15px] font-semibold text-foreground">{T.howItWorks}</h2>}
                {steps}
                <div className="mt-4 space-y-1 text-xs text-fg-3"><p>{T.hint}</p><Saved arch={arch} /></div>
              </>
            )}
          </Sheet>
        )}
      </main>

      {!stacked && (
        <aside className={`flex shrink-0 [overflow-wrap:anywhere] flex-col border-l border-sidebar-border bg-sidebar pr-[env(safe-area-inset-right)] ${compact ? 'w-[calc(clamp(260px,42vw,320px)+env(safe-area-inset-right))]' : 'w-[360px]'}`}>
          <div className={`flex items-center justify-between ${compact ? 'px-4 py-3' : 'px-6 pb-4 pt-5'}`}>{viewToggle}{themeButton}</div>
          <div key={panelKey} className={`flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain ${compact ? 'px-4 pb-4' : 'px-6 pb-5'}`}>
            {(compact && inStep) || sel ? (
              <>{(compact && stepHead) || compHead}<div className="mt-3">{(compact && stepBody) || compBody}</div></>
            ) : (
              <>
                <h1 ref={title} tabIndex={-1} className="text-xl font-semibold tracking-tight text-foreground">{arch.title}</h1>
                {/* on a short screen the list below starts under the fold */}
                {compact && start && <div className="mt-2 flex">{start}</div>}
                <p className="mb-2 mt-2 text-[13px] leading-relaxed text-fg-2">{arch.description}</p>
                <Counts arch={arch} />
                {arch.tour.length > 0 && (
                  <div className="mb-2 mt-6 flex items-center justify-between gap-2">
                    <h2 className="text-[13px] font-semibold text-foreground">{T.howItWorks}</h2>
                    {!compact && start}
                  </div>
                )}
                {steps}
                <p className="mb-5 mt-3 text-xs text-fg-3">{T.hint}</p>
                <div className="mt-auto"><Saved arch={arch} /></div>
              </>
            )}
          </div>
          {compact && stepNav && <div className="border-t border-sidebar-border px-4 py-2.5">{stepNav}</div>}
        </aside>
      )}

      {/* The panel changes without moving focus: say what it now shows. */}
      <p role="status" className="sr-only">
        {inStep ? `${T.step} ${T.stepOf(step + 1, arch.tour.length)} : ${arch.tour[step].title}` : sel?.label}
      </p>
    </div>
  )
}

export default function App({ arch }: { arch: Architecture }) {
  return <ReactFlowProvider><Viewer arch={arch} /></ReactFlowProvider>
}
