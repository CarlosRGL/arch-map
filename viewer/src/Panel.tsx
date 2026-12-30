import { useEffect, useRef, type Ref } from 'react'
import { ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, FileCode2, Play, X } from 'lucide-react'
import type { Architecture, Component, Connection, Kind, TourStep } from './types'
import { KIND_ICON, KIND_COLOR, soft } from './theme'
import { T, kindLabel } from './i18n'

// Pieces of the side panel. App.tsx puts them in the sidebar, the floating step card or the bottom sheet.

const btn = 'flex shrink-0 items-center justify-center gap-1 rounded-md font-medium transition-[background-color,opacity,scale] active:scale-[0.97] coarse:h-11 coarse:px-4 coarse:text-[15px]'
const primary = `${btn} bg-primary text-primary-foreground hover:opacity-90`
const iconBtn = 'grid h-7 w-7 shrink-0 place-items-center rounded-md text-fg-3 hover:bg-accent hover:text-foreground active:bg-accent coarse:h-11 coarse:w-11'
const sectionTitle = 'text-[13px] font-semibold text-foreground stacked:text-[15px]'
const prose = 'text-[13px] leading-relaxed text-fg-2 stacked:text-[15px]'

export function KindTile({ kind, size = 34 }: { kind: Kind; size?: number }) {
  const Icon = KIND_ICON[kind]
  const c = KIND_COLOR[kind]
  return (
    <div
      className="grid shrink-0 place-items-center rounded-md"
      style={{ width: size, height: size, background: soft(c, 14), boxShadow: `inset 0 0 0 1px ${soft(c, 28)}`, color: c }}
    >
      <Icon size={size * 0.52} strokeWidth={2} />
    </div>
  )
}

export function StartButton({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`${primary} h-7 px-2.5 text-xs`}>
      {on ? T.endTour : <><Play size={12} />{T.startTour}</>}
    </button>
  )
}

export const Counts = ({ arch }: { arch: Architecture }) => (
  <p className="text-xs text-fg-3">{T.counts(arch.components.length, arch.connections.length, arch.groups.length)}</p>
)

export function StepList({ arch, byId, step, onStep }: { arch: Architecture; byId: Map<string, Component>; step: number | null; onStep: (i: number) => void }) {
  const active = useRef<HTMLButtonElement>(null)
  useEffect(() => { active.current?.scrollIntoView({ block: 'nearest' }) }, [step])
  return (
    <ol className="-mx-3 space-y-1">
      {arch.tour.map((s, i) => (
        <li key={i}>
          <button type="button" ref={step === i ? active : null} onClick={() => onStep(i)} aria-current={step === i ? 'step' : undefined}
            className={`w-full rounded-xl p-3 text-left transition-colors active:bg-accent ${step === i ? 'bg-primary-soft' : 'hover:bg-accent'}`}>
            <div className="flex gap-2.5">
              <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${step === i ? 'bg-primary text-primary-foreground' : 'bg-surface-3 text-fg-3'}`}>{i + 1}</span>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-foreground stacked:text-[15px]">{s.title}</div>
                <p className="mt-0.5 text-xs leading-relaxed text-fg-3 stacked:text-[14px]">{s.description}</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {s.components.map((id) => byId.get(id) && <KindTile key={id} kind={byId.get(id)!.kind} size={16} />)}
                </div>
              </div>
            </div>
          </button>
        </li>
      ))}
    </ol>
  )
}

export function Saved({ arch }: { arch: Architecture }) {
  if (!arch.generatedAt) return null
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-fg-3">
      <CheckCircle2 size={13} className="text-(--success)" />
      {T.saved} {new Date(arch.generatedAt).toLocaleString(T.locale, { dateStyle: 'medium', timeStyle: 'short' })}
      {arch.commit && <span className="font-mono">· {arch.commit}</span>}
    </p>
  )
}

/** Title row shared by the step and the component panels; the heading takes focus when the button that led here is gone. */
function Head({ title, sub, kind, closeLabel, onClose, headingRef }: {
  title: string; sub: string; kind?: Kind; closeLabel: string; onClose: () => void; headingRef: Ref<HTMLHeadingElement>
}) {
  return (
    <div className="flex items-start gap-3">
      {kind && <KindTile kind={kind} size={40} />}
      <div className="min-w-0 flex-1">
        <h2 ref={headingRef} tabIndex={-1} className="text-base font-semibold text-foreground stacked:text-[17px]">{title}</h2>
        <p className="text-xs text-fg-3 stacked:text-[13px]">{sub}</p>
      </div>
      <button type="button" aria-label={closeLabel} onClick={onClose} className={`${iconBtn} -mr-1.5 coarse:-mr-3 coarse:-mt-1.5`}><X size={16} /></button>
    </div>
  )
}

export function StepHead({ tour, step, onStep, headingRef }: { tour: TourStep[]; step: number; onStep: (i: number | null) => void; headingRef: Ref<HTMLHeadingElement> }) {
  return <Head title={tour[step].title} sub={`${T.howItWorks} · ${T.stepOf(step + 1, tour.length)}`} closeLabel={T.endTour} onClose={() => onStep(null)} headingRef={headingRef} />
}

export function StepBody({ step, hops, byId, onHop }: { step: TourStep; hops: Connection[]; byId: Map<string, Component>; onHop: (c: Connection) => void }) {
  return (
    <>
      <p className={prose}>{step.description}</p>
      {step.code && (
        <pre tabIndex={0} className="mt-3 max-h-40 overflow-auto overscroll-contain rounded-lg bg-sunken p-3 font-mono text-[11px] leading-[1.55] text-fg-2 shadow-card stacked:max-h-none stacked:text-[12px]">{step.code}</pre>
      )}
      {hops.length > 0 ? (
        <ol className="-mx-2 mt-2">
          {hops.map((c, i) => (
            <li key={c.id}>
              <button type="button" onClick={() => onHop(c)}
                className="flex w-full items-start gap-2 rounded-md px-2 py-1 text-left text-xs hover:bg-accent active:bg-accent stacked:text-[14px] stacked:leading-5 coarse:min-h-11 coarse:items-center">
                <span className="grid h-4 min-w-4 shrink-0 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground stacked:mt-0.5 coarse:mt-0">{i + 1}</span>
                <span className="min-w-0 text-foreground">
                  {byId.get(c.source)?.label} <ArrowRight size={11} className="inline text-fg-4" /> {byId.get(c.target)?.label}
                  {c.label && <span className="ml-1.5 text-fg-3">{c.label}</span>}
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {step.components.map((id) => byId.get(id) && (
            <span key={id} className="flex items-center gap-1 rounded-md bg-surface-3 px-1.5 py-0.5 text-[11px] text-fg-2 stacked:text-[13px]">
              <KindTile kind={byId.get(id)!.kind} size={14} />{byId.get(id)!.label}
            </span>
          ))}
        </div>
      )}
    </>
  )
}

export function StepNav({ step, total, onStep }: { step: number; total: number; onStep: (i: number | null) => void }) {
  const last = step === total - 1
  return (
    <div className="@container"><div className="flex items-center justify-between gap-3">
      <button type="button" disabled={step === 0} onClick={() => onStep(step - 1)}
        className={`${btn} h-7 border border-border-strong px-2.5 text-xs text-fg-2 hover:bg-accent disabled:opacity-40`}>
        <ChevronLeft size={14} />{T.back}
      </button>
      {/* on a touch screen the dots only show progress: the steps themselves are in the overview */}
      <div className="hidden min-w-0 items-center overflow-hidden @min-[330px]:flex coarse:pointer-events-none" aria-hidden>
        {Array.from({ length: total }, (_, i) => (
          <span key={i} onClick={() => onStep(i)} className="group grid h-6 shrink cursor-pointer place-items-center px-[3px]">
            <span className={`block h-1.5 rounded-full transition-all ${i === step ? 'w-5 bg-primary' : 'w-1.5 bg-border-strong group-hover:bg-fg-4'}`} />
          </span>
        ))}
      </div>
      {/* one button for both cases, so keyboard focus stays on it at the last step */}
      <button type="button" onClick={() => onStep(last ? null : step + 1)} className={`${primary} h-7 px-2.5 text-xs`}>
        {last ? T.done : <>{T.next}<ChevronRight size={14} /></>}
      </button>
    </div></div>
  )
}

export function CompHead({ comp, group, onClose, headingRef }: { comp: Component; group?: string; onClose: () => void; headingRef: Ref<HTMLHeadingElement> }) {
  return <Head title={comp.label} kind={comp.kind} sub={[kindLabel(comp.kind), comp.tech, group].filter(Boolean).join(' · ')} closeLabel={T.backToOverview} onClose={onClose} headingRef={headingRef} />
}

export function CompBody({ comp, conns, byId, onPick }: { comp: Component; conns: Connection[]; byId: Map<string, Component>; onPick: (id: string) => void }) {
  return (
    <>
      <p className={prose}>{comp.description}</p>
      {conns.length > 0 && (
        <>
          <h3 className={`${sectionTitle} mb-1.5 mt-5`}>{T.connections}</h3>
          <ul className="space-y-1.5">
            {conns.map((c) => {
              const out = c.source === comp.id
              const other = byId.get(out ? c.target : c.source)
              return other && (
                <li key={c.id}>
                  <button type="button" onClick={() => onPick(other.id)}
                    className="flex w-full items-start gap-2 rounded-md bg-card px-2.5 py-1.5 text-left text-xs shadow-card hover:bg-accent active:bg-accent stacked:text-[14px] stacked:leading-5 coarse:min-h-11">
                    <span className="text-fg-3">{out ? '→' : '←'}</span>
                    <span className="min-w-0">
                      <span className="block text-foreground">{other.label}</span>
                      {c.label && <span className="block text-fg-3 stacked:text-[13px]">{c.label}</span>}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {!!comp.files?.length && (
        <>
          <h3 className={`${sectionTitle} mb-1.5 mt-5`}>{T.files}</h3>
          <ul className="space-y-1">
            {comp.files.map((f) => (
              <li key={f} className="flex items-start gap-1.5 break-all font-mono text-[11px] text-fg-3 stacked:text-[12px]">
                <FileCode2 size={12} className="mt-0.5 shrink-0" />{f}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}
