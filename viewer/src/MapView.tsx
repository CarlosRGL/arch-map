import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, type Ref } from 'react'
import {
  ReactFlow, Background, BackgroundVariant, MiniMap, ConnectionMode,
  Handle, Position, MarkerType, BaseEdge, EdgeLabelRenderer, getSmoothStepPath, useReactFlow, useStore,
  type Node, type Edge, type NodeProps, type EdgeProps,
} from '@xyflow/react'
import type { Architecture, Component } from './types'
import { KIND_ICON, KIND_COLOR, TINT, soft } from './theme'
import { NODE_H, NODE_W, type Layout } from './layout'
import { fitRect, type CameraApi, type Inset, type Rect, type Size } from './camera'
import { T, kindLabel } from './i18n'

type CompData = { comp: Component; dim: boolean; active: boolean }
type GroupData = { label: string; color: string; count?: number; dim: boolean; w: number }
type HopData = { label?: string; n?: number; lit: boolean; slot?: number } // slot: set on lines between stacked rows
export interface Highlight { comps: Set<string>; conns: Map<string, number | undefined>; on: boolean }

const SIDES = { l: Position.Left, r: Position.Right, t: Position.Top, b: Position.Bottom }
const MIN_ZOOM = 0.15

function CompNode({ data, selected }: NodeProps<Node<CompData>>) {
  const { comp, dim, active } = data
  const lit = active || selected
  const Icon = KIND_ICON[comp.kind]
  return (
    <div
      className={`node relative flex items-center gap-2.5 rounded-lg px-3 pr-2.5 ${dim ? 'node-dim' : ''}`}
      style={{
        width: NODE_W, height: NODE_H,
        // neutral card, no outline: only the icon carries the kind colour
        background: 'var(--card)',
        boxShadow: lit
          ? '0 0 0 1.5px var(--primary), 0 8px 24px -8px var(--primary-line)'
          : '0 1px 2px rgb(20 22 40 / 0.08), 0 6px 14px -8px rgb(20 22 40 / 0.22)',
      }}
    >
      {Object.entries(SIDES).map(([id, position]) => (
        <Handle key={id} id={id} type="source" position={position} className="!h-1.5 !w-1.5 !border-0 !bg-transparent" />
      ))}
      <Icon size={17} strokeWidth={2} style={{ color: KIND_COLOR[comp.kind] }} className="node-icon shrink-0" />
      <div className="min-w-0">
        <div className="node-label truncate text-[13px] font-semibold leading-tight text-foreground">{comp.label}</div>
        <div className="node-tech truncate text-[11px] leading-tight text-fg-3">{comp.tech ?? kindLabel(comp.kind)}</div>
      </div>
    </div>
  )
}

function GroupNode({ data }: NodeProps<Node<GroupData>>) {
  const room = data.w - 24
  const fit = Math.max(1, room / (data.label.length * 6.6 + 46)) // 46: dot, count and padding
  const scale = `min(var(--inv, 1), ${fit.toFixed(2)})`
  return (
    <div
      className={`node relative h-full w-full rounded-2xl ${data.dim ? 'node-dim' : ''}`}
      style={{ background: soft(data.color, 7) }}
    >
      {/* grows into the group's header strip when the map is zoomed out, so it stays readable */}
      <div
        className="absolute -top-3 left-3 flex origin-top-left items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold"
        style={{
          color: data.color, background: `color-mix(in srgb, ${data.color} 14%, var(--background))`,
          transform: `scale(${scale})`, maxWidth: `calc(${room}px / ${scale})`,
        }}
      >
        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: data.color }} />
        <span className="truncate">{data.label}</span>
        {data.count !== undefined && <span className="text-fg-3">{data.count}</span>}
      </div>
    </div>
  )
}

function HopEdge(p: EdgeProps<Edge<HopData>>) {
  const d = p.data!
  const rows = d.slot !== undefined
  const down = p.targetY > p.sourceY ? 1 : -1
  let [path, lx, ly] = getSmoothStepPath({
    sourceX: p.sourceX, sourceY: p.sourceY, sourcePosition: p.sourcePosition,
    targetX: p.targetX, targetY: p.targetY, targetPosition: p.targetPosition, borderRadius: 14,
    // Between rows, turn right before the target: half-way down, the bend would hide behind another card.
    centerY: rows ? p.targetY - 13 * down : undefined,
  })
  // ... and number the hop where it leaves its card, clear of the group labels. Two hops from one card sit side by side.
  if (rows) { lx = p.sourceX; ly = p.sourceY + 13 * down }
  return (
    <>
      <BaseEdge id={p.id} path={path} markerEnd={p.markerEnd} style={p.style} className={d.lit ? 'edge-flow' : ''} />
      {d.lit && (d.label || d.n) && (
        <EdgeLabelRenderer>
          <div
            className={`hop-label nodrag nopan pointer-events-none absolute flex items-center gap-1 whitespace-nowrap rounded-full bg-card py-0.5 text-[11px] font-medium text-fg-2 shadow-pop ${d.n ? 'pl-0.5' : 'hop-bare pl-2'} ${d.label ? 'pr-2' : 'pr-0.5'}`}
            style={{ transform: `translate(${lx}px, ${ly}px) translate(-50%, -50%) scale(var(--inv, 1)) translateX(${(d.slot ?? 0) * 24}px)` }}
          >
            {d.n && <span className="grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">{d.n}</span>}
            {d.label && <span className="hop-text">{d.label}</span>}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

const nodeTypes = { comp: CompNode, cluster: GroupNode }
const edgeTypes = { hop: HopEdge }

/** Publishes the zoom to CSS: group labels and hop numbers shrink less than the map, small cards drop their second line. */
function ZoomVars() {
  const zoom = useStore((s) => s.transform[2])
  const el = useStore((s) => s.domNode)
  useLayoutEffect(() => {
    el?.style.setProperty('--inv', Math.min(2.2, Math.max(1, 0.9 / zoom)).toFixed(2))
    el?.toggleAttribute('data-far', zoom < 0.62)
  }, [el, zoom])
  return null
}

export interface MapViewProps {
  arch: Architecture; lay: Layout; hl: Highlight; selected: string | null
  partial: boolean               // `arch` holds only the components of the current step
  focus: string[]                // components to frame; empty = whole map
  size: Size; inset: Inset
  dark: boolean; minimap: boolean; reduce: boolean
  camera: Ref<CameraApi>
  onSelect: (id: string | null) => void
}

export default function MapView({ arch, partial, lay, hl, selected, focus, size, inset, dark, minimap, reduce, camera, onSelect }: MapViewProps) {
  const rf = useReactFlow()
  const byId = useMemo(() => new Map(arch.components.map((c) => [c.id, c])), [arch])
  const groupById = useMemo(() => new Map(arch.groups.map((g) => [g.id, g])), [arch])
  // Absolute position of every card, for framing and for picking the side an arrow leaves from.
  const at = useMemo(() => {
    const box = new Map(lay.boxes.map((b) => [b.id, b]))
    return new Map(lay.nodePos.map((p) => { const b = box.get(byId.get(p.id)!.group)!; return [p.id, { x: b.x + p.x, y: b.y + p.y }] }))
  }, [lay, byId])

  const nodes = useMemo<Node[]>(() => {
    const out: Node[] = lay.boxes.map((b) => {
      const g = groupById.get(b.id)!
      const count = partial ? undefined : arch.components.filter((c) => c.group === b.id).length
      const dim = hl.on && !arch.components.some((c) => c.group === b.id && hl.comps.has(c.id))
      return {
        id: `g:${b.id}`, type: 'cluster', position: { x: b.x, y: b.y },
        width: b.w, height: b.h, style: { width: b.w, height: b.h }, zIndex: 1, selectable: false, focusable: false,
        data: { label: g.label, color: TINT[g.color] ?? TINT.slate, count, dim, w: b.w } satisfies GroupData,
      }
    })
    for (const p of lay.nodePos) {
      const comp = byId.get(p.id)!
      out.push({
        id: comp.id, type: 'comp', parentId: `g:${comp.group}`, extent: 'parent',
        position: { x: p.x, y: p.y }, width: NODE_W, height: NODE_H, zIndex: 2,
        selected: selected === comp.id,
        ariaRole: 'button', ariaLabel: `${comp.label}, ${kindLabel(comp.kind)}`,
        domAttributes: { 'aria-roledescription': undefined },
        data: { comp, dim: hl.on && !hl.comps.has(comp.id), active: hl.comps.has(comp.id) } satisfies CompData,
      })
    }
    return out
  }, [lay, hl, selected, arch, partial, byId, groupById])

  const edges = useMemo<Edge[]>(() => {
    const slots = new Map<string, number>()
    // Lit ones last, in hop order: drawn over the others, and numbered left to right.
    const order = (id: string) => (hl.conns.has(id) ? hl.conns.get(id) ?? 0 : -1)
    const list = arch.connections.filter((c) => byId.has(c.source) && byId.has(c.target)).sort((a, b) => order(a.id) - order(b.id))
    return list.map((c) => {
      const a = at.get(c.source)!, b = at.get(c.target)!
      const dx = b.x - a.x, dy = b.y - a.y
      const sameGroup = byId.get(c.source)!.group === byId.get(c.target)!.group
      // Leave from the side that faces the target. Two groups in the same column are joined around their right side.
      const sides = (): [string, string] => {
        if (lay.stacked || sameGroup) {
          if (Math.abs(dy) >= NODE_H) return dy > 0 ? ['b', 't'] : ['t', 'b']
        } else if (Math.abs(dx) < NODE_W) return ['r', 'r']
        return dx > 0 ? ['r', 'l'] : ['l', 'r']
      }
      const [sourceHandle, targetHandle] = sides()
      const lit = hl.conns.has(c.id)
      const rows = lay.stacked && 'tb'.includes(sourceHandle)
      const from = c.source + sourceHandle
      const slot = rows ? slots.get(from) ?? 0 : undefined
      if (rows && lit) slots.set(from, slot! + 1)
      // The words only fit between two columns; elsewhere they would cover a card, and the panel lists them.
      const label = lay.stacked || partial || sameGroup ? undefined : c.label
      const color = lit ? 'var(--primary)' : 'var(--border-strong)'
      return {
        id: c.id, source: c.source, target: c.target, type: 'hop', zIndex: 0, sourceHandle, targetHandle, // under the groups: their tint lets lines through, their labels stay clean
        domAttributes: { 'aria-hidden': true }, // the panel lists them in words
        data: { label, n: hl.conns.get(c.id), lit, slot } satisfies HopData,
        markerEnd: { type: MarkerType.ArrowClosed, color, width: 14, height: 14 },
        style: { stroke: color, strokeWidth: lit ? 2 : 1.3, opacity: hl.on && !lit ? 0.2 : 0.85 },
      }
    })
  }, [arch, partial, byId, at, hl, lay])

  const target = useMemo(() => {
    const cards: Rect[] = focus.flatMap((id) => { const p = at.get(id); return p ? [{ x: p.x, y: p.y - 50, w: NODE_W, h: NODE_H + 50 }] : [] }) // 50: room for the group label
    const rects: Rect[] = cards.length ? cards : lay.boxes.map((b) => ({ ...b, y: b.y - 12, h: b.h + 12 })) // 12: the label above the box
    const x = Math.min(...rects.map((r) => r.x)), y = Math.min(...rects.map((r) => r.y))
    const box = { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y }
    return fitRect(box, size, inset, MIN_ZOOM, 1.1)
  }, [focus, at, lay, size, inset])

  // Follow `focus`; a panel or window that changes size re-frames only while the reader has not moved the map.
  const moved = useRef(false)
  const framed = useRef<unknown[]>([])
  useEffect(() => {
    const newLay = framed.current[1] !== lay // cards jump to new places: a camera move would only blur that
    if (framed.current[0] !== focus || newLay) moved.current = false
    framed.current = [focus, lay]
    if (!moved.current) rf.setViewport(target, { duration: newLay || reduce ? 0 : 550 })
  }, [rf, target, focus, lay, reduce])

  useImperativeHandle(camera, () => ({
    zoomBy: (k) => {
      moved.current = true
      const { x, y, zoom } = rf.getViewport()
      const z = Math.min(1.6, Math.max(MIN_ZOOM, zoom * k))
      const cx = (inset.left + size.w - inset.right) / 2, cy = (inset.top + size.h - inset.bottom) / 2
      rf.setViewport({ zoom: z, x: cx - ((cx - x) / zoom) * z, y: cy - ((cy - y) / zoom) * z }, { duration: reduce ? 0 : 200 })
    },
  }), [rf, size, inset, reduce])

  return (
    <ReactFlow
      nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} connectionMode={ConnectionMode.Loose}
      defaultViewport={target} minZoom={MIN_ZOOM} maxZoom={1.6}
      nodesConnectable={false} nodesDraggable={false} edgesFocusable={false} zIndexMode="manual" // dragging from a card pans the map, which matters on a phone
      colorMode={dark ? 'dark' : 'light'} proOptions={{ hideAttribution: true }}
      ariaLabelConfig={{ 'node.a11yDescription.default': T.nodeHint, 'minimap.ariaLabel': T.minimap }}
      onMoveStart={(e) => { if (e) moved.current = true }}
      onNodeClick={(_, n) => onSelect(n.type === 'comp' ? n.id : null)}
      onPaneClick={() => onSelect(null)}
      onKeyDown={(e) => {
        const id = (e.target as HTMLElement).closest<HTMLElement>('.react-flow__node-comp')?.dataset.id
        if (id && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSelect(id) }
      }}
    >
      <ZoomVars />
      <Background variant={BackgroundVariant.Dots} gap={22} size={1.4} />
      {minimap && (
        <MiniMap pannable zoomable position="bottom-right" maskStrokeColor="var(--border-strong)" maskStrokeWidth={2}
          nodeColor={(n) => (n.type === 'cluster' ? 'var(--surface-3)' : KIND_COLOR[(n.data as CompData).comp.kind])} />
      )}
    </ReactFlow>
  )
}
