import dagre from '@dagrejs/dagre'
import type { Architecture } from './types'

export const NODE_W = 212
export const NODE_H = 58
const GAP = 12
const PAD = 16
const HEAD = 38
const PER_COL = 8

export interface GroupBox { id: string; x: number; y: number; w: number; h: number }
export interface NodePos { id: string; x: number; y: number } // relative to its group
export interface Layout { boxes: GroupBox[]; nodePos: NodePos[]; w: number; h: number; stacked: boolean }

export interface LayoutOpts {
  w: number; h: number; gap: number; pad: number; head: number; perCol: number; ranksep: number; nodesep: number
  cols?: number // set: one group per row, up to this many components side by side (portrait canvases)
}
const FLAT: LayoutOpts = { w: NODE_W, h: NODE_H, gap: GAP, pad: PAD, head: HEAD, perCol: PER_COL, ranksep: 80, nodesep: 32 }

/** Place components in columns inside each group, then lay groups out left-to-right with dagre, or stacked in that same order. */
export function layout(arch: Architecture, o: LayoutOpts = FLAT): Layout {
  const { w: NODE_W, h: NODE_H, gap: GAP, pad: PAD, head: HEAD } = o
  const members = new Map<string, string[]>()
  for (const g of arch.groups) members.set(g.id, [])
  for (const c of arch.components) members.get(c.group)?.push(c.id)

  const sizes = new Map<string, { w: number; h: number }>()
  const nodePos: NodePos[] = []
  for (const g of arch.groups) {
    const ids = members.get(g.id) ?? []
    const cols = Math.max(1, o.cols ? Math.min(o.cols, ids.length) : Math.ceil(ids.length / o.perCol))
    const rows = Math.ceil(ids.length / cols)
    const w = cols * NODE_W + (cols - 1) * GAP + PAD * 2
    const h = HEAD + rows * NODE_H + Math.max(0, rows - 1) * GAP + PAD
    sizes.set(g.id, { w, h })
    ids.forEach((id, i) => {
      const col = o.cols ? i % cols : Math.floor(i / rows)
      const row = o.cols ? Math.floor(i / cols) : i % rows
      nodePos.push({ id, x: PAD + col * (NODE_W + GAP), y: HEAD + row * (NODE_H + GAP) })
    })
  }

  const groupOf = new Map(arch.components.map((c) => [c.id, c.group]))
  const g = new dagre.graphlib.Graph()
  g.setGraph({ rankdir: 'LR', ranksep: o.ranksep, nodesep: o.nodesep, marginx: 20, marginy: 20 })
  g.setDefaultEdgeLabel(() => ({}))
  for (const grp of arch.groups) {
    const s = sizes.get(grp.id)!
    g.setNode(grp.id, { width: s.w, height: s.h })
  }
  const weights = new Map<string, number>()
  for (const e of arch.connections) {
    const a = groupOf.get(e.source), b = groupOf.get(e.target)
    if (!a || !b || a === b) continue
    const k = `${a}\u0000${b}`
    weights.set(k, (weights.get(k) ?? 0) + 1)
  }
  for (const [k, weight] of weights) {
    const [a, b] = k.split('\u0000')
    if (!g.hasEdge(b, a)) g.setEdge(a, b, { weight }) // skip back-edges so dagre keeps a clean flow
  }
  dagre.layout(g)

  let boxes: GroupBox[] = arch.groups.map((grp) => {
    const n = g.node(grp.id)
    const s = sizes.get(grp.id)!
    return { id: grp.id, x: n.x - s.w / 2, y: n.y - s.h / 2, w: s.w, h: s.h }
  })
  if (o.cols) {
    const w = Math.max(...boxes.map((b) => b.w))
    let y = 0
    boxes = [...boxes]
      .sort((a, b) => g.node(a.id).x - g.node(b.id).x || a.y - b.y)
      .map((b) => { const box = { ...b, x: 0, y, w }; y += b.h + o.nodesep; return box })
  }
  return {
    boxes, nodePos, stacked: !!o.cols,
    w: Math.max(...boxes.map((b) => b.x + b.w)) - Math.min(...boxes.map((b) => b.x)),
    h: Math.max(...boxes.map((b) => b.y + b.h)) - Math.min(...boxes.map((b) => b.y)),
  }
}

/** The architecture reduced to some components: their groups and the connections between them. */
export function subset(arch: Architecture, ids: Set<string>): Architecture {
  const components = arch.components.filter((c) => ids.has(c.id))
  return {
    ...arch, components,
    groups: arch.groups.filter((g) => components.some((c) => c.group === g.id)),
    connections: arch.connections.filter((c) => ids.has(c.source) && ids.has(c.target)),
  }
}

/** Every way the flat map can be laid out: left to right first, then stacked in 1, 2 or 3 columns. */
export const flatLayouts = (arch: Architecture) => [FLAT, ...[1, 2, 3].map((cols) => ({ ...FLAT, gap: 24, cols }))].map((o) => layout(arch, o))

/** The layout that shows the largest cards in a w × h canvas. `bias` favours left to right, which reads better when there is room. */
export function pickLayout(all: Layout[], w: number, h: number, bias: number) {
  const score = (l: Layout) => Math.min(w / l.w, h / l.h, 1) * (l.stacked ? 1 : bias)
  return all.reduce((best, l) => (score(l) > score(best) ? l : best))
}
