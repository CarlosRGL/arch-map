import { useEffect, useMemo, useRef } from 'react'
import { animate, createTimeline, stagger, svg, type Target, type Timeline } from 'animejs'
import type { Architecture, Component, Kind } from './types'
import { KIND_ICON, KIND_COLOR, TINT } from './theme'
import { layout } from './layout'

// Isometric scene: the same model as the map, drawn as blocks standing on group plates on one platform.
// Lit hops carry packets (anime.js motion paths) in tour order; everything else turns to ghosts.

const BW = 104, BD = 68 // block footprint in world units: along x (label axis), along y
const PLATE = 6, BASE = 22, MARGIN = 46
const C = Math.cos(Math.PI / 6), S = 0.5
const HOP = 1050 // ms between two numbered hops

const HEIGHT: Record<Kind, number> = {
  user: 26, ui: 40, api: 44, service: 52, worker: 44, cli: 34, database: 60, storage: 48, external: 38, config: 24,
}

type P = [number, number]
const pr = (x: number, y: number, z = 0): P => [(x - y) * C, (x + y) * S - z]
const pts = (ps: P[]) => ps.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
const mix = (c: string, pct: number, base = 'var(--card)') => `color-mix(in srgb, ${c} ${pct}%, ${base})`
// Affine maps that lay text flat on the top plane (z = const) or on the front face (y = const).
const onTop = (x: number, y: number, z: number) => { const [a, b] = pr(x, y, z); return `matrix(${C},${S},${-C},${S},${a},${b})` }
const onFront = (x: number, y: number, z: number) => { const [a, b] = pr(x, y, z); return `matrix(${C},${S},0,1,${a},${b})` }
const idOf = (el?: Target) => (el as SVGGElement).dataset.id ?? ''
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

interface Box { x0: number; y0: number; x1: number; y1: number; z0: number; z1: number }
function faces(b: Box) {
  return {
    top: [pr(b.x0, b.y0, b.z1), pr(b.x1, b.y0, b.z1), pr(b.x1, b.y1, b.z1), pr(b.x0, b.y1, b.z1)],
    front: [pr(b.x0, b.y1, b.z0), pr(b.x1, b.y1, b.z0), pr(b.x1, b.y1, b.z1), pr(b.x0, b.y1, b.z1)],
    side: [pr(b.x1, b.y0, b.z0), pr(b.x1, b.y1, b.z0), pr(b.x1, b.y1, b.z1), pr(b.x1, b.y0, b.z1)],
  }
}

type Cam = { x: number; y: number; w: number; h: number }
function bounds(points: P[], pad: number): Cam {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1])
  const x = Math.min(...xs) - pad, y = Math.min(...ys) - pad
  return { x, y, w: Math.max(...xs) + pad - x, h: Math.max(...ys) + pad - y }
}

export interface IsoProps {
  arch: Architecture
  lit: Set<string>                       // highlighted components
  hops: Map<string, number | undefined>  // highlighted connections → hop number
  focus: string[]                        // components to frame; empty = whole scene
  selected: string | null
  onSelect: (id: string | null) => void
  title: string
  card: boolean                          // a step card covers the top of the canvas
}

export default function IsoScene({ arch, lit, hops, focus, selected, onSelect, title, card }: IsoProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const cam = useRef<Cam>({ x: 0, y: 0, w: 1, h: 1 })
  const reduce = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])

  const scene = useMemo(() => {
    const lay = layout(arch, { w: BW, h: BD, gap: 34, pad: 30, head: 26, perCol: 3, ranksep: 96, nodesep: 70 })
    const boxOf = new Map(lay.boxes.map((b) => [b.id, b]))
    const blocks = lay.nodePos.map((p) => {
      const comp = arch.components.find((c) => c.id === p.id)!
      const g = boxOf.get(comp.group)!
      const x0 = g.x + p.x, y0 = g.y + p.y
      return { comp, box: { x0, y0, x1: x0 + BW, y1: y0 + BD, z0: PLATE, z1: PLATE + HEIGHT[comp.kind] } satisfies Box }
    }).sort((a, b) => (a.box.x0 + a.box.y0) - (b.box.x0 + b.box.y0)) // painter's order, back to front
    const byId = new Map(blocks.map((b) => [b.comp.id, b]))

    const all = lay.boxes.flatMap((b) => [[b.x, b.y], [b.x + b.w, b.y + b.h]])
    const plat: Box = {
      x0: Math.min(...all.map((p) => p[0])) - MARGIN, y0: Math.min(...all.map((p) => p[1])) - MARGIN,
      x1: Math.max(...all.map((p) => p[0])) + MARGIN, y1: Math.max(...all.map((p) => p[1])) + MARGIN, z0: -BASE, z1: 0,
    }

    // Orthogonal floor route: leave the source on the side facing the target, one bend, enter the target.
    const routes = arch.connections.filter((c) => byId.has(c.source) && byId.has(c.target) && c.source !== c.target).map((c) => {
      const a = byId.get(c.source)!.box, b = byId.get(c.target)!.box
      const sx = (a.x0 + a.x1) / 2, sy = (a.y0 + a.y1) / 2, tx = (b.x0 + b.x1) / 2, ty = (b.y0 + b.y1) / 2
      const dx = tx - sx, dy = ty - sy, z = PLATE + 0.5
      const w: [number, number][] = Math.abs(dx) >= Math.abs(dy)
        ? (Math.abs(dy) < 1 ? [[sx + Math.sign(dx) * BW / 2, sy], [tx - Math.sign(dx) * BW / 2, ty]]
          : [[sx + Math.sign(dx) * BW / 2, sy], [tx, sy], [tx, ty - Math.sign(dy) * BD / 2]])
        : (Math.abs(dx) < 1 ? [[sx, sy + Math.sign(dy) * BD / 2], [tx, ty - Math.sign(dy) * BD / 2]]
          : [[sx, sy + Math.sign(dy) * BD / 2], [sx, ty], [tx - Math.sign(dx) * BW / 2, ty]])
      const p = w.map(([x, y]) => pr(x, y, z))
      const mid = p.length === 3 ? p[1] : ([(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2] as P)
      return { conn: c, d: `M${p.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' L')}`, mid }
    })

    const platFaces = faces(plat)
    const full = bounds([...platFaces.top, ...platFaces.front, ...platFaces.side, ...blocks.map((b) => pr(b.box.x0, b.box.y0, b.box.z1))], 30)
    return { lay, blocks, byId, plat, platFaces, routes, full }
  }, [arch])

  const setView = (c: Cam) => {
    cam.current = c
    svgRef.current?.setAttribute('viewBox', `${c.x} ${c.y} ${c.w} ${c.h}`)
  }

  // Camera: frame the focused blocks (or the whole platform), tweening the viewBox.
  useEffect(() => {
    const ids = focus.filter((id) => scene.byId.has(id))
    const target = ids.length
      ? bounds(ids.flatMap((id) => { const f = faces(scene.byId.get(id)!.box); return [...f.top, ...f.front, ...f.side] }), 70)
      : scene.full
    if (ids.length && card) { target.y -= target.h * 0.55; target.h *= 1.55 } // leave room for the step card above
    if (cam.current.w === 1) { setView(target); return }
    const from = { ...cam.current }
    const anim = animate(from, {
      x: target.x, y: target.y, w: target.w, h: target.h,
      duration: reduce ? 0 : 750, ease: 'inOutQuart', onUpdate: () => setView({ ...from }),
    })
    return () => { anim.pause() }
  }, [focus, scene, reduce, card])

  // Entrance: plates settle, then blocks drop onto them.
  useEffect(() => {
    if (reduce) return
    const root = svgRef.current!
    animate(root.querySelectorAll('.iso-plate'), { opacity: [0, 1], translateY: [18, 0], duration: 500, delay: stagger(60), ease: 'outQuad' })
    animate(root.querySelectorAll('.iso-drop'), {
      translateY: [-70, 0], opacity: [0, 1], duration: 700, ease: 'outBack(1.4)',
      delay: stagger(35, { start: 250 }),
    })
  }, [scene, reduce])

  // Ghost what is not part of the flow, lift what is.
  useEffect(() => {
    const root = svgRef.current!
    const on = lit.size > 0
    const dur = reduce ? 0 : 420
    animate(root.querySelectorAll<SVGGElement>('.iso-lift'), {
      opacity: (el?: Target) => (!on || lit.has(idOf(el)) ? 1 : 0.14),
      translateY: (el?: Target) => (on && lit.has(idOf(el)) ? -8 : 0),
      duration: dur, delay: stagger(18), ease: 'outCubic',
    })
    animate(root.querySelectorAll('.iso-plate'), {
      opacity: (el?: Target) => (!on || (el as SVGGElement).dataset.on === '1' ? 1 : 0.35), duration: dur, ease: 'outCubic',
    })
  }, [lit, reduce])

  // Draw the lit routes in, then loop packets along them, hop after hop.
  useEffect(() => {
    const root = svgRef.current!
    const paths = [...root.querySelectorAll<SVGPathElement>('.iso-hop')]
    if (!paths.length) return
    const ordered = paths.sort((a, b) => Number(a.dataset.n || 0) - Number(b.dataset.n || 0))
    const drawn = animate(svg.createDrawable(ordered), {
      draw: ['0 0', '0 1'], duration: reduce ? 0 : 520, ease: 'inOutSine',
      delay: (_?: Target, i = 0) => (reduce ? 0 : Number(ordered[i].dataset.n || 1) * 120),
    })
    animate(root.querySelectorAll('.iso-badge'), {
      scale: [0, 1], opacity: [0, 1], duration: reduce ? 0 : 380, ease: 'outBack(2)', delay: stagger(reduce ? 0 : 120, { start: 200 }),
    })
    if (reduce) return () => { drawn.revert() }
    const tl: Timeline = createTimeline({ loop: true, loopDelay: 700 })
    for (const p of ordered) {
      const n = Number(p.dataset.n || 0)
      const dots = root.querySelectorAll(`.iso-dot[data-for="${p.dataset.id}"]`)
      tl.add(dots, {
        ...svg.createMotionPath(p),
        opacity: [{ to: 1, duration: 120 }, { to: 1, duration: 700 }, { to: 0, duration: 180 }],
        duration: 1000, delay: stagger(110), ease: 'inOutSine',
      }, n ? (n - 1) * HOP : 0)
    }
    return () => { drawn.revert(); tl.revert() }
  }, [hops, reduce])

  // Pan with drag, zoom with the wheel around the pointer.
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const unit = () => cam.current.w / (svgRef.current?.clientWidth || 1)
  const onWheel = (e: React.WheelEvent) => {
    const el = svgRef.current!, r = el.getBoundingClientRect(), c = cam.current
    const k = Math.min(1.6, Math.max(0.6, Math.exp(e.deltaY * 0.0015)))
    const scale = Math.max(c.w / r.width, c.h / r.height) // preserveAspectRatio "meet"
    const px = c.x + (c.w - r.width * scale) / 2 + (e.clientX - r.left) * scale
    const py = c.y + (c.h - r.height * scale) / 2 + (e.clientY - r.top) * scale
    setView({ x: px - (px - c.x) * k, y: py - (py - c.y) * k, w: c.w * k, h: c.h * k })
  }

  const kindColor = (comp: Component) => KIND_COLOR[comp.kind]
  const { plat, platFaces } = scene

  return (
    <svg
      ref={svgRef} className="iso h-full w-full touch-none select-none bg-sunken" preserveAspectRatio="xMidYMid meet"
      onWheel={onWheel}
      onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, moved: false } }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d || !e.buttons) return
        const dx = e.clientX - d.x, dy = e.clientY - d.y
        if (!d.moved && Math.hypot(dx, dy) < 4) return
        if (!d.moved) (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId)
        d.moved = true; d.x = e.clientX; d.y = e.clientY
        const u = unit(), c = cam.current
        setView({ ...c, x: c.x - dx * u, y: c.y - dy * u })
      }}
      onPointerUp={(e) => {
        const d = drag.current
        drag.current = null
        if (d?.moved) return
        const hit = (e.target as Element).closest<SVGGElement>('[data-block]')
        onSelect(hit ? hit.dataset.block! : null)
      }}
    >
      {/* platform */}
      <g className="iso-base">
        <polygon points={pts(platFaces.front)} style={{ fill: 'var(--surface-3)', stroke: 'var(--border-strong)' }} />
        <polygon points={pts(platFaces.side)} style={{ fill: 'var(--surface-2)', stroke: 'var(--border-strong)' }} />
        <polygon points={pts(platFaces.top)} style={{ fill: 'var(--card)', stroke: 'var(--border-strong)' }} />
        <g transform={onFront(plat.x0 + 18, plat.y1, -BASE / 2 - 3.5)}>
          <text className="font-mono" style={{ fill: 'var(--fg-4)', fontSize: 9, letterSpacing: '0.18em' }}>{title.toUpperCase()}</text>
        </g>
        {/* faint floor grid */}
        {Array.from({ length: Math.floor((plat.x1 - plat.x0) / 40) }, (_, i) => {
          const x = plat.x0 + 40 * (i + 1)
          const [a, b] = [pr(x, plat.y0), pr(x, plat.y1)]
          return <line key={`gx${i}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} style={{ stroke: 'var(--divider)' }} />
        })}
        {Array.from({ length: Math.floor((plat.y1 - plat.y0) / 40) }, (_, i) => {
          const y = plat.y0 + 40 * (i + 1)
          const [a, b] = [pr(plat.x0, y), pr(plat.x1, y)]
          return <line key={`gy${i}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} style={{ stroke: 'var(--divider)' }} />
        })}
      </g>

      {/* group plates */}
      {scene.lay.boxes.map((b) => {
        const g = arch.groups.find((x) => x.id === b.id)!
        const c = TINT[g.color] ?? TINT.slate
        const f = faces({ x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h, z0: 0, z1: PLATE })
        const on = arch.components.some((x) => x.group === b.id && lit.has(x.id)) ? '1' : '0'
        return (
          <g key={b.id} className="iso-plate" data-on={on}>
            <polygon points={pts(f.front)} style={{ fill: mix(c, 30), stroke: mix(c, 50) }} />
            <polygon points={pts(f.side)} style={{ fill: mix(c, 22), stroke: mix(c, 50) }} />
            <polygon points={pts(f.top)} style={{ fill: mix(c, 9), stroke: mix(c, 45), strokeDasharray: '5 4' }} />
            {/* label on the front strip, where no block of the group can hide it */}
            <g transform={onTop(b.x + 14, b.y + b.h - 22, PLATE)}>
              <text dominantBaseline="hanging" style={{ fill: c, fontSize: 11, fontWeight: 700, letterSpacing: '0.12em' }}>{g.label.toUpperCase()}</text>
            </g>
          </g>
        )
      })}

      {/* routes: idle ones faint, lit ones drawn in and numbered */}
      <g>
        {scene.routes.filter((r) => !hops.has(r.conn.id)).map((r) => (
          <path key={r.conn.id} d={r.d} fill="none" style={{ stroke: 'var(--border-strong)', strokeWidth: 1.2, opacity: lit.size ? 0.25 : 0.7 }} />
        ))}
        {scene.routes.filter((r) => hops.has(r.conn.id)).map((r) => (
          <path key={`${r.conn.id}:${hops.get(r.conn.id) ?? ''}`} className="iso-hop" data-id={r.conn.id} data-n={hops.get(r.conn.id) ?? ''}
            d={r.d} fill="none" strokeLinejoin="round" strokeLinecap="round" style={{ stroke: 'var(--primary)', strokeWidth: 2.2 }} />
        ))}
        {scene.routes.filter((r) => hops.has(r.conn.id)).flatMap((r) => [0, 1, 2].map((i) => (
          <circle key={`${r.conn.id}-${i}`} className="iso-dot" data-for={r.conn.id} r={4.6} cx={0} cy={0} opacity={0}
            style={{ fill: 'color-mix(in srgb, var(--primary) 55%, white)', stroke: 'var(--primary)', strokeWidth: 1.5, filter: 'drop-shadow(0 0 5px var(--primary))' }} />
        )))}
      </g>

      {/* blocks, back to front */}
      {scene.blocks.map(({ comp, box }) => {
        const c = kindColor(comp)
        const f = faces(box)
        const Icon = KIND_ICON[comp.kind]
        const isSel = selected === comp.id
        const edge = isSel ? 'var(--primary)' : mix(c, 70)
        return (
          <g key={comp.id} className="iso-drop">
            <g className="iso-lift cursor-pointer" data-id={comp.id} data-block={comp.id}>
              <polygon points={pts(f.front)} style={{ fill: mix(c, 34), stroke: edge, strokeWidth: isSel ? 1.6 : 1 }} />
              <polygon points={pts(f.side)} style={{ fill: mix(c, 22), stroke: edge, strokeWidth: isSel ? 1.6 : 1 }} />
              <polygon points={pts(f.top)} style={{ fill: mix(c, 16), stroke: edge, strokeWidth: isSel ? 1.6 : 1 }} />
              <g transform={onTop(box.x0 + 10, box.y0 + 10, box.z1)}>
                <Icon x={0} y={0} width={16} height={16} strokeWidth={2} style={{ color: c }} />
                <text x={0} y={30} style={{ fill: 'var(--foreground)', fontSize: 11.5, fontWeight: 600 }}>{clip(comp.label, 15)}</text>
              </g>
              <g transform={onFront(box.x0 + 8, box.y1, box.z0 + Math.min(16, (box.z1 - box.z0) / 2 + 4))}>
                <text className="font-mono" style={{ fill: mix(c, 85, 'var(--foreground)'), fontSize: 8, letterSpacing: '0.06em' }}>
                  {clip((comp.tech ?? comp.kind).toUpperCase(), 18)}
                </text>
              </g>
            </g>
          </g>
        )
      })}

      {/* hop numbers, always on top */}
      {scene.routes.filter((r) => hops.get(r.conn.id)).map((r) => (
        <g key={`b-${r.conn.id}`} transform={`translate(${r.mid[0]} ${r.mid[1]})`}>
          <g className="iso-badge" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
            <circle r={9} style={{ fill: 'var(--primary)', stroke: 'var(--card)', strokeWidth: 2 }} />
            <text textAnchor="middle" dominantBaseline="central" style={{ fill: 'var(--primary-foreground)', fontSize: 10, fontWeight: 700 }}>
              {hops.get(r.conn.id)}
            </text>
          </g>
        </g>
      ))}
    </svg>
  )
}
