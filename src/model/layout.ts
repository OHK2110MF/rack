import { RACK_19, U } from './catalog'
import { childrenOf, list, rackOf, viaOf } from './rules'
import { crowded, tidyPorts } from './make'
import type { Cable, Device, End, Holder, Project, Rack, Side, View } from './types'

/** All stage geometry, in millimetres. Racks stand on a shared floor. */
export const FRAME = 18
const CAP = 12
const HEAD = 66
const GAP = 96
const MARGIN = 62
const OFF_W = 330

export interface Box { x: number; y: number; w: number; h: number }
/** `right` is where the drawing for this column ends, pulled-out gear included. */
export interface Column extends Box { key: string; rack: Rack | null; side: Side; right: number }
/** Gear in slots, drawn beside its mount in side views because it would hide behind its neighbours. */
export interface Pullout extends Box { key: string; from: number; count: number; label: { x: number; y: number; w: number } }
export interface FaceBox extends Box { key: string; device: Device; side: Side; column: number; parentId?: string; /** Drawn this many times life size. */ scale: number }
export interface SlotBox extends Box { parentId: string; slot: number; side: End }
export interface Spot { x: number; y: number; column: number; top: number; bottom: number; hidden: boolean }
export interface Layout { w: number; h: number; floor: number; columns: Column[]; faces: FaceBox[]; slots: SlotBox[]; pullouts: Pullout[]; spots: Map<string, Spot> }

const OPPOSITE: Record<Side, Side> = { front: 'rear', rear: 'front', left: 'right', right: 'left' }
const isEnd = (s: Side): s is End => s === 'front' || s === 'rear'
const PULL_GAP = 40
const PULL_BETWEEN = 12
/** Pulled-out gear is small, so it is enlarged where there is room. */
const PULL_SCALE = 2
/** The face of a device you see from one side of the rack. */
export const seen = (device: Device, from: Side): Side => (device.place.face === 'front' ? from : OPPOSITE[from])

/** Slot rectangles inside a w by h face. From behind, left and right swap. */
export function slotRects(holder: Holder, w: number, h: number, side: End): Box[] {
  const r = holder.region
  const total = holder.cols.reduce((s, c) => s + c, 0) || 1
  const gap = 3
  const out: Box[] = []
  for (let row = 0; row < holder.rows; row++) {
    let at = 0
    for (const c of holder.cols) {
      const fx = r.x + (at / total) * r.w
      const fw = (c / total) * r.w
      const x = side === 'front' ? fx : 1 - fx - fw
      out.push({ x: x * w + gap / 2, y: (r.y + (row / holder.rows) * r.h) * h + gap / 2, w: Math.max(4, fw * w - gap), h: Math.max(4, (r.h / holder.rows) * h - gap) })
      at += c
    }
  }
  return out
}

export function unitLabel(rack: Rack, u: number) { return rack.numberFrom === 'bottom' ? u : rack.units - u + 1 }

/** Size in mm of one face of a device where it currently sits. */
export function faceSize(p: Project, d: Device, side: Side = 'front'): { w: number; h: number } {
  if (!isEnd(side)) return { w: d.depth, h: faceSize(p, d).h }
  const pl = d.place
  if (pl.at === 'rack') return { w: p.racks.find((r) => r.id === pl.rackId)?.width ?? RACK_19, h: d.u * U }
  if (pl.at === 'slot') {
    const parent = p.devices[pl.parentId]
    if (parent?.holder) {
      const s = faceSize(p, parent)
      const r = slotRects(parent.holder, s.w, s.h, 'front')[pl.slot]
      if (r) return { w: r.w, h: r.h }
    }
  }
  return { w: d.offWidth, h: d.u * U }
}

/** Tidy the ports on every face, at the size each face has right now. */
export function tidyAll(p: Project, d: Device) {
  const here = p.devices[d.id] === d ? p : { ...p, devices: { ...p.devices, [d.id]: d } }
  for (const s of ['front', 'rear', 'left', 'right'] as const) { const { w, h } = faceSize(here, d, s); tidyPorts(d, s, w, h) }
}

/** Change a device's height or place, re-tidying only the faces whose ports stop fitting. Mutates. */
export function resize(p: Project, id: string, change: Pick<Device, 'u'> & Partial<Pick<Device, 'place'>>) {
  const all = [p.devices[id], ...childrenOf(p, id)]
  const faces = all.flatMap((d) => (['front', 'rear', 'left', 'right'] as const).map((s) => { const f = faceSize(p, d, s); return { d, s, ok: !crowded(d, s, f.w, f.h) } }))
  Object.assign(p.devices[id], change)
  for (const { d, s, ok } of faces) { const f = faceSize(p, d, s); if (ok && crowded(d, s, f.w, f.h)) tidyPorts(d, s, f.w, f.h) }
}

/** Slotted gear grouped by row, nearest first as seen from that side of the mount. */
function pullRows(p: Project, d: Device, side: Side): Device[][] {
  if (!d.holder) return []
  const n = d.holder.cols.length
  const rows: Device[][] = Array.from({ length: d.holder.rows }, () => [])
  const kids = childrenOf(p, d.id).flatMap((k) => (k.place.at === 'slot' ? [{ k, slot: k.place.slot }] : [])).sort((a, b) => a.slot - b.slot)
  for (const { k, slot } of kids) rows[Math.floor(slot / n)]?.push(k)
  if (side === 'right') rows.forEach((r) => r.reverse())
  return rows
}
const pullWidth = (p: Project, d: Device, scale = 1) =>
  Math.max(0, ...pullRows(p, d, 'left').map((r) => (r.length ? PULL_GAP + r.reduce((s, k) => s + k.depth * scale + PULL_BETWEEN, 0) : 0)))

export function layout(p: Project, view: View, compact = false): Layout {
  const sides: Side[] = view === 'all' ? ['front', 'rear', 'left', 'right'] : view === 'both' ? ['front', 'rear'] : [view]
  const devices = list(p)
  const off = devices.filter((d) => d.place.at === 'off')

  // Gear off the rack stands on the floor in rows. From the side each piece is as wide as it is deep.
  const arrange = (ends: boolean) => {
    const rows: { items: { d: Device; x: number; w: number; h: number }[]; h: number }[] = []
    let x = 0
    for (const d of off) {
      const { w, h } = faceSize(p, d, ends ? 'front' : 'left')
      const room = w + (ends ? 0 : pullWidth(p, d))
      if (!rows.length || (x > 0 && x + room > OFF_W)) { rows.push({ items: [], h: 0 }); x = 0 }
      const row = rows[rows.length - 1]
      row.items.push({ d, x, w, h })
      row.h = Math.max(row.h, h)
      x += room + 14
    }
    const wide = Math.max(OFF_W, ...rows.flatMap((r) => r.items.map((it) => it.x + it.w + (ends ? 0 : pullWidth(p, it.d)))))
    return { rows, wide, high: rows.reduce((t, r) => t + r.h + 14, 0) }
  }
  const offEnds = arrange(true), offSides = arrange(false)
  const offH = Math.max(150, offEnds.high, sides.every(isEnd) ? 0 : offSides.high)
  const tall = Math.max(offH, ...p.racks.map((r) => r.units * U))
  const floor = HEAD + CAP + tall

  const columns: Column[] = []
  let cx = MARGIN + FRAME
  /** In the compact layout, a side is worth drawing only when something there has a port on it. */
  const useful = (rackId: string | null, side: Side) => {
    if (!compact || view !== 'all' || (rackId && isEnd(side))) return true
    return devices.some((d) => {
      const parent = d.place.at === 'slot' ? p.devices[d.place.parentId] : undefined
      if (rackOf(p, d) !== rackId) return false
      const facing = seen(d, parent ? seen(parent, side) : side)
      return d.ports.some((q) => q.face === facing)
    })
  }
  for (const rack of p.racks)
    for (const side of sides) {
      if (!useful(rack.id, side)) continue
      const h = rack.units * U
      const w = isEnd(side) ? rack.width : rack.depth
      const pull = isEnd(side) ? 0 : Math.max(0, ...devices.map((d) => (d.place.at === 'rack' && d.place.rackId === rack.id ? pullWidth(p, d, PULL_SCALE) : 0)))
      columns.push({ key: rack.id + side, rack, side, x: cx, y: floor - h, w, h, right: cx + w + pull })
      cx += w + pull + FRAME * 2 + GAP
    }
  if (off.length || !compact || !p.racks.length) for (const side of sides) {
    if (off.length && side !== 'front' && !useful(null, side)) continue
    const w = isEnd(side) ? offEnds.wide : offSides.wide
    columns.push({ key: 'off' + side, rack: null, side, x: cx, y: floor - offH, w, h: offH, right: cx + w })
    cx += w + FRAME * 2 + GAP
  }

  const faces: FaceBox[] = []
  const slots: SlotBox[] = []
  const pullouts: Pullout[] = []
  const spots = new Map<string, Spot>()
  const pulled: { d: Device; row: Device[]; y: number; h: number; mount: Box }[][] = columns.map(() => [])
  const put = (d: Device, side: Side, box: Box, column: number, parentId?: string, scale = 1) => {
    faces.push({ ...box, scale, key: d.id + column, device: d, side, column, parentId })
    for (const port of d.ports)
      if (port.face === side)
        spots.set(port.id, { x: box.x + port.x * box.w, y: box.y + port.y * box.h, column, top: box.y, bottom: box.y + box.h, hidden: false })
    if (!d.holder) return
    if (!isEnd(side)) {
      const region = d.holder.region, rowH = (box.h * region.h) / d.holder.rows
      pullRows(p, d, side).forEach((row, r) => { if (row.length) pulled[column].push({ d, row, y: box.y + box.h * region.y + r * rowH, h: rowH, mount: box }) })
      return
    }
    const kids = childrenOf(p, d.id)
    slotRects(d.holder, box.w, box.h, side).forEach((r, slot) => {
      const abs = { x: box.x + r.x, y: box.y + r.y, w: r.w, h: r.h }
      slots.push({ ...abs, parentId: d.id, slot, side })
      const kid = kids.find((k) => k.place.at === 'slot' && k.place.slot === slot)
      if (kid) put(kid, seen(kid, side), abs, column, d.id)
    })
  }

  columns.forEach((c, i) => {
    if (c.rack) {
      const rack = c.rack
      const here = devices.filter((d) => d.place.at === 'rack' && d.place.rackId === rack.id)
      for (const d of here) {
        if (d.place.at !== 'rack') continue
        const u = d.place.u
        if (!isEnd(c.side)) {
          // Side on, gear reaches in from whichever end it is mounted at.
          const atRight = (d.place.face === 'front') === (c.side === 'left')
          put(d, seen(d, c.side), { x: atRight ? c.x + c.w - d.depth : c.x, y: floor - (u + d.u - 1) * U, w: d.depth, h: d.u * U }, i)
          continue
        }
        // The back of shallow gear shows through unless something is mounted there.
        const blocked = d.place.face !== c.side && here.some((o) => o !== d && o.place.at === 'rack' && o.place.face === c.side && u < o.place.u + o.u && o.place.u < u + d.u)
        if (!blocked) put(d, seen(d, c.side), { x: c.x, y: floor - (u + d.u - 1) * U, w: c.w, h: d.u * U }, i)
      }
    } else {
      let y = floor
      const mirrored = c.side === 'rear'
      for (const row of (isEnd(c.side) ? offEnds : offSides).rows) {
        for (const it of row.items) {
          const px = mirrored ? c.w - it.x - it.w : it.x
          put(it.d, seen(it.d, c.side), { x: c.x + px, y: y - it.h, w: it.w, h: it.h }, i)
        }
        y -= row.h + 14
      }
    }
  })

  // Lay pulled-out gear beside the rack, level with its mount, pushed apart where rows would touch.
  pulled.forEach((rows, i) => {
    const c = columns[i]
    rows.sort((a, b) => a.y - b.y)
    const room = c.h + FRAME
    const need = rows.reduce((t, r) => t + r.h, 0), gaps = rows.length * PULL_BETWEEN
    const scale = c.rack && need ? Math.max(0.5, Math.min(PULL_SCALE, (room - gaps) / need)) : 1
    let top = c.rack ? c.y : -Infinity
    const tops = rows.map((r) => { const y = c.rack ? Math.max(top, r.y + r.h / 2 - (r.h * scale) / 2) : r.y; top = y + r.h * scale + PULL_BETWEEN; return y })
    // Rows that ran past the floor move back up.
    let bottom = floor + FRAME
    if (c.rack) for (let n = rows.length - 1; n >= 0; n--) { tops[n] = Math.min(tops[n], bottom - rows[n].h * scale); bottom = tops[n] - PULL_BETWEEN }
    rows.forEach((r, n) => {
      const start = (c.rack ? c.x + c.w + FRAME : r.mount.x + r.mount.w) + PULL_GAP - PULL_BETWEEN
      const h = r.h * scale
      let x = start
      for (const kid of r.row) { put(kid, seen(kid, seen(r.d, c.side)), { x, y: tops[n], w: kid.depth * scale, h }, i, r.d.id, scale); x += kid.depth * scale + PULL_BETWEEN }
      pullouts.push({ key: r.d.id + i + n, x: start, y: tops[n], w: x - PULL_BETWEEN - start, h, from: r.mount.x + r.mount.w, count: r.row.length, label: { x: r.mount.x + r.mount.w / 2, y: r.y + r.h / 2, w: r.mount.w } })
    })
  })

  // Ports on a face you cannot see: anchor the cable at the edge of the gear.
  const faceOf = new Map<string, FaceBox>()
  for (const f of faces) if (!faceOf.has(f.device.id)) faceOf.set(f.device.id, f)
  for (const d of devices)
    for (const port of d.ports) {
      if (spots.has(port.id)) continue
      const f = faceOf.get(d.id)
      // A port round the left side leaves from the edge it is nearest to.
      const leftEdge = !!f && ((f.side === 'front' && port.face === 'left') || (f.side === 'rear' && port.face === 'right'))
      if (f) spots.set(port.id, { x: leftEdge ? f.x + 3 : f.x + f.w - 3, y: f.y + f.h / 2, column: f.column, top: f.y, bottom: f.y + f.h, hidden: true })
      else {
        const pl = d.place
        const ci = pl.at === 'rack' ? columns.findIndex((c) => c.rack?.id === pl.rackId) : -1
        if (ci < 0 || pl.at !== 'rack') continue
        const top = floor - (pl.u + d.u - 1) * U
        spots.set(port.id, { x: columns[ci].x + columns[ci].w, y: top + (d.u * U) / 2, column: ci, top, bottom: top + d.u * U, hidden: true })
      }
    }
  return { w: cx - GAP + MARGIN - FRAME, h: floor + 90, floor, columns, faces, slots, pullouts, spots }
}

export interface AirSpot { x: number; y: number; column: number }
/** Where wireless links meet a device: on the frame beside racked gear, in the corner of anything else. */
export function airSpots(p: Project, l: Layout, id: string): AirSpot[] {
  const out = l.faces.filter((f) => f.device.id === id).map((f) => {
    const c = l.columns[f.column]
    return c.rack && !f.parentId ? { x: c.x + c.w + FRAME / 2, y: f.y + f.h / 2, column: f.column } : { x: f.x + f.w - 9, y: f.y + 9, column: f.column }
  })
  const d = p.devices[id], pl = d?.place
  if (out.length || pl?.at !== 'rack') return out
  // Hidden behind other gear in this view.
  return l.columns.flatMap((c, column) => (c.rack?.id === pl.rackId ? [{ x: c.x + c.w + FRAME / 2, y: l.floor - (pl.u - 1 + d.u / 2) * U, column }] : []))
}

/** The closest pair of drawings of two devices, and an arc between them. */
export function airPath(p: Project, l: Layout, a: string, b: string, n: number): { a: AirSpot; b: AirSpot; d: string } | null {
  let best: [AirSpot, AirSpot] | null = null, near = Infinity
  for (const x of airSpots(p, l, a)) for (const y of airSpots(p, l, b)) {
    const far = Math.hypot(x.x - y.x, x.y - y.y)
    if (far < near) { near = far; best = [x, y] }
  }
  if (!best) return null
  const [s, e] = best
  const extra = (n % 4) * 10
  // Links within one rack bow out beside it; the rest arch over.
  const [cx, cy] = Math.abs(s.x - e.x) < 30
    ? [Math.max(s.x, e.x) + 45 + near * 0.35 + extra, (s.y + e.y) / 2]
    : [(s.x + e.x) / 2, Math.max(-20, Math.min(s.y, e.y) - 30 - near * 0.2 - extra)]
  return { a: s, b: e, d: `M${r(s.x)} ${r(s.y)}Q${r(cx)} ${r(cy)} ${r(e.x)} ${r(e.y)}` }
}

export type Routing = 'tidy' | 'loose'

/** SVG path between two ports. "tidy" runs down the side channels; "loose" hangs. */
export function cablePath(l: Layout, a: Spot, b: Spot, style: Routing, n: number, direct = false): string {
  if (style === 'loose') {
    const dist = Math.hypot(a.x - b.x, a.y - b.y)
    const sag = 25 + dist * 0.22
    return `M${r(a.x)} ${r(a.y)}C${r(a.x)} ${r(a.y + sag)} ${r(b.x)} ${r(b.y + sag)} ${r(b.x)} ${r(b.y)}`
  }
  if (direct && a.column === b.column) {
    // Into the panel right above or below: no trip to the side.
    const level = Math.abs(a.bottom - b.top) < 8 ? a.bottom : Math.abs(a.top - b.bottom) < 8 ? a.top : null
    if (level !== null) return rounded([[a.x, a.y], [a.x, level], [b.x, level], [b.x, b.y]], 6)
  }
  if (a.column > b.column) [a, b] = [b, a]
  const lane = FRAME + 8 + (n % 12) * 6
  const nudge = ((n % 5) - 2) * 1.6
  const ca = l.columns[a.column], cb = l.columns[b.column]
  const ay = a.bottom + nudge, by = b.bottom + nudge
  const pts: [number, number][] = [[a.x, a.y], [a.x, ay]]
  if (a.column === b.column) {
    const left = a.x + b.x < ca.x + ca.right
    const lx = left ? ca.x - Math.min(lane, 48 + FRAME) : ca.right + Math.min(lane, 48 + FRAME)
    // Same piece of gear or neighbours: a short hop needs no trip to the side.
    if (Math.abs(ay - by) < 6) pts.push([b.x, ay])
    else pts.push([lx, ay], [lx, by], [b.x, by])
  } else {
    const xa = ca.right + lane
    if (b.column === a.column + 1) pts.push([xa, ay], [xa, by], [b.x, by])
    else {
      const under = l.floor + 22 + (n % 10) * 5
      const xb = cb.x - lane
      pts.push([xa, ay], [xa, under], [xb, under], [xb, by], [b.x, by])
    }
  }
  pts.push([b.x, b.y])
  return rounded(pts, 9)
}

/** Where cable n meets a device's brush strip, on each drawing of that device. `to` pulls it toward the next stop. */
export function brushSpots(p: Project, l: Layout, id: string, n: number, to?: Spot): Spot[] {
  return l.faces.filter((f) => f.device.id === id).map((f) => {
    const strip = p.devices[id].decor.find((x) => x.type === 'brush' && x.face === f.side) ?? { x: 0.1, y: 0.25, w: 0.8, h: 0.5 }
    const lo = f.x + strip.x * f.w + 6, hi = Math.max(lo, f.x + (strip.x + strip.w) * f.w - 6)
    const x = to?.column === f.column ? Math.min(hi, Math.max(lo, to.x)) : lo + (hi - lo) * ((n * 0.618 + 0.3) % 1)
    return { x, y: f.y + (strip.y + strip.h * (0.5 + ((n % 3) - 1) * 0.15)) * f.h, column: f.column, top: f.y, bottom: f.y + f.h, hidden: false }
  })
}

export interface Run { d: string; ends: Spot[]; holes: Spot[] }
/** The whole drawn route of a cable, broken where it goes through a brush panel and comes out on the other side. */
export function cableRun(p: Project, l: Layout, c: Cable, style: Routing, n: number): Run | null {
  const a = l.spots.get(c.a), b = l.spots.get(c.b)
  if (!a || !b) return null
  const via = viaOf(p, c).filter((id) => l.faces.some((f) => f.device.id === id))
  const columnsOf = (id: string) => l.faces.filter((f) => f.device.id === id).map((f) => f.column)
  const at = (id: string, column: number, to?: Spot) => brushSpots(p, l, id, n, to).find((s) => s.column === column)!
  const nearest = (cols: number[], cost: (c: number) => number) => cols.reduce((m, x) => (cost(x) < cost(m) ? x : m))
  const legs: { from: Spot; to: Spot; skip: boolean }[] = []
  let cur = a
  via.forEach((id, i) => {
    const cols = columnsOf(id)
    const into = nearest(cols, (x) => Math.abs(x - cur.column))
    const next = i + 1 < via.length ? columnsOf(via[i + 1]) : [b.column]
    // Coming out on the other side is the point of the panel, so prefer that when it costs nothing.
    const out = nearest(cols, (x) => Math.min(...next.map((y) => Math.abs(x - y))) + (x === into ? 0.5 : 0))
    // With only one side in view, an end you cannot see is behind the panel: stop at the brush.
    legs.push({ from: cur, to: at(id, into, cur), skip: i === 0 && a.hidden && into === out })
    cur = at(id, out, i + 1 === via.length ? b : undefined)
    if (i + 1 === via.length) legs.push({ from: cur, to: b, skip: b.hidden && into === out })
  })
  if (!legs.length) return { d: cablePath(l, a, b, style, n), ends: [a, b], holes: [] }
  const drawn = legs.some((g) => !g.skip) ? legs.filter((g) => !g.skip) : legs
  const all = drawn.flatMap((g) => [g.from, g.to])
  return { d: drawn.map((g) => cablePath(l, g.from, g.to, style, n, true)).join(''), ends: all.filter((s) => s === a || s === b), holes: all.filter((s) => s !== a && s !== b) }
}

const r = (n: number) => Math.round(n * 10) / 10
function rounded(pts: [number, number][], radius: number): string {
  let d = `M${r(pts[0][0])} ${r(pts[0][1])}`
  for (let i = 1; i < pts.length - 1; i++) {
    const [p0, p1, p2] = [pts[i - 1], pts[i], pts[i + 1]]
    const l1 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), l2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1])
    const k = Math.min(radius, l1 / 2, l2 / 2)
    if (k < 0.5) { d += `L${r(p1[0])} ${r(p1[1])}`; continue }
    const s = [p1[0] + ((p0[0] - p1[0]) / l1) * k, p1[1] + ((p0[1] - p1[1]) / l1) * k]
    const e = [p1[0] + ((p2[0] - p1[0]) / l2) * k, p1[1] + ((p2[1] - p1[1]) / l2) * k]
    d += `L${r(s[0])} ${r(s[1])}Q${r(p1[0])} ${r(p1[1])} ${r(e[0])} ${r(e[1])}`
  }
  const end = pts[pts.length - 1]
  return d + `L${r(end[0])} ${r(end[1])}`
}
