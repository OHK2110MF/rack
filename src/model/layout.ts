import { RACK_19, U } from './catalog'
import { childrenOf, list } from './rules'
import type { Device, Holder, Project, Rack, Side, View } from './types'

/** All stage geometry, in millimetres. Racks stand on a shared floor. */
export const FRAME = 18
const CAP = 12
const HEAD = 66
const GAP = 96
const MARGIN = 62
const OFF_W = 330

export interface Box { x: number; y: number; w: number; h: number }
export interface Column extends Box { key: string; rack: Rack | null; side: Side }
export interface FaceBox extends Box { key: string; device: Device; side: Side; column: number; parentId?: string }
export interface SlotBox extends Box { parentId: string; slot: number; side: Side }
export interface Spot { x: number; y: number; column: number; top: number; bottom: number; hidden: boolean }
export interface Layout { w: number; h: number; floor: number; columns: Column[]; faces: FaceBox[]; slots: SlotBox[]; spots: Map<string, Spot> }

const flip = (s: Side): Side => (s === 'front' ? 'rear' : 'front')
/** The face of a device you see from one side of the rack. */
export const seen = (device: Device, from: Side): Side => (device.place.face === 'front' ? from : flip(from))

/** Slot rectangles inside a w by h face. From behind, left and right swap. */
export function slotRects(holder: Holder, w: number, h: number, side: Side): Box[] {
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

/** Size in mm of a device's face where it currently sits. */
export function faceSize(p: Project, d: Device): { w: number; h: number } {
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

export function layout(p: Project, view: View, hideEmptyOff = false): Layout {
  const sides: Side[] = view === 'both' ? ['front', 'rear'] : [view]
  const devices = list(p)
  const off = devices.filter((d) => d.place.at === 'off')

  // Gear off the rack stands on the floor in rows.
  const rows: { items: { d: Device; x: number; w: number; h: number }[]; h: number }[] = []
  let x = 0
  for (const d of off) {
    const { w, h } = faceSize(p, d)
    if (!rows.length || (x > 0 && x + w > OFF_W)) { rows.push({ items: [], h: 0 }); x = 0 }
    const row = rows[rows.length - 1]
    row.items.push({ d, x, w, h })
    row.h = Math.max(row.h, h)
    x += w + 14
  }
  const offH = Math.max(150, rows.reduce((s, r) => s + r.h + 14, 0))
  const tall = Math.max(offH, ...p.racks.map((r) => r.units * U))
  const floor = HEAD + CAP + tall

  const columns: Column[] = []
  let cx = MARGIN + FRAME
  for (const rack of p.racks)
    for (const side of sides) {
      const h = rack.units * U
      columns.push({ key: rack.id + side, rack, side, x: cx, y: floor - h, w: rack.width, h })
      cx += rack.width + FRAME * 2 + GAP
    }
  if (off.length || !hideEmptyOff || !p.racks.length) for (const side of sides) {
    const w = Math.max(OFF_W, ...off.map((d) => d.offWidth))
    columns.push({ key: 'off' + side, rack: null, side, x: cx, y: floor - offH, w, h: offH })
    cx += w + FRAME * 2 + GAP
  }

  const faces: FaceBox[] = []
  const slots: SlotBox[] = []
  const spots = new Map<string, Spot>()
  const put = (d: Device, side: Side, box: Box, column: number, parentId?: string) => {
    faces.push({ ...box, key: d.id + column, device: d, side, column, parentId })
    for (const port of d.ports)
      if (port.face === side)
        spots.set(port.id, { x: box.x + port.x * box.w, y: box.y + port.y * box.h, column, top: box.y, bottom: box.y + box.h, hidden: false })
    if (!d.holder) return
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
        // The back of shallow gear shows through unless something is mounted there.
        const blocked = d.place.face !== c.side && here.some((o) => o !== d && o.place.at === 'rack' && o.place.face === c.side && u < o.place.u + o.u && o.place.u < u + d.u)
        if (!blocked) put(d, seen(d, c.side), { x: c.x, y: floor - (u + d.u - 1) * U, w: c.w, h: d.u * U }, i)
      }
    } else {
      let y = floor
      for (const row of rows) {
        for (const it of row.items) {
          const px = c.side === 'front' ? it.x : c.w - it.x - it.w
          put(it.d, seen(it.d, c.side), { x: c.x + px, y: y - it.h, w: it.w, h: it.h }, i)
        }
        y -= row.h + 14
      }
    }
  })

  // Ports on a face you cannot see: anchor the cable at the edge of the gear.
  const faceOf = new Map<string, FaceBox>()
  for (const f of faces) if (!faceOf.has(f.device.id)) faceOf.set(f.device.id, f)
  for (const d of devices)
    for (const port of d.ports) {
      if (spots.has(port.id)) continue
      const f = faceOf.get(d.id)
      if (f) spots.set(port.id, { x: f.x + f.w - 3, y: f.y + f.h / 2, column: f.column, top: f.y, bottom: f.y + f.h, hidden: true })
      else {
        const pl = d.place
        const ci = pl.at === 'rack' ? columns.findIndex((c) => c.rack?.id === pl.rackId) : -1
        if (ci < 0 || pl.at !== 'rack') continue
        const top = floor - (pl.u + d.u - 1) * U
        spots.set(port.id, { x: columns[ci].x + columns[ci].w, y: top + (d.u * U) / 2, column: ci, top, bottom: top + d.u * U, hidden: true })
      }
    }
  return { w: cx - GAP + MARGIN - FRAME, h: floor + 90, floor, columns, faces, slots, spots }
}

export type Routing = 'tidy' | 'loose'

/** SVG path between two ports. "tidy" runs down the side channels; "loose" hangs. */
export function cablePath(l: Layout, a: Spot, b: Spot, style: Routing, n: number): string {
  if (style === 'loose') {
    const dist = Math.hypot(a.x - b.x, a.y - b.y)
    const sag = 25 + dist * 0.22
    return `M${r(a.x)} ${r(a.y)}C${r(a.x)} ${r(a.y + sag)} ${r(b.x)} ${r(b.y + sag)} ${r(b.x)} ${r(b.y)}`
  }
  if (a.column > b.column) [a, b] = [b, a]
  const lane = FRAME + 8 + (n % 12) * 6
  const nudge = ((n % 5) - 2) * 1.6
  const ca = l.columns[a.column], cb = l.columns[b.column]
  const ay = a.bottom + nudge, by = b.bottom + nudge
  const pts: [number, number][] = [[a.x, a.y], [a.x, ay]]
  if (a.column === b.column) {
    const left = a.x + b.x < 2 * ca.x + ca.w
    const lx = left ? ca.x - Math.min(lane, 48 + FRAME) : ca.x + ca.w + Math.min(lane, 48 + FRAME)
    // Same piece of gear or neighbours: a short hop needs no trip to the side.
    if (Math.abs(ay - by) < 6) pts.push([b.x, ay])
    else pts.push([lx, ay], [lx, by], [b.x, by])
  } else {
    const xa = ca.x + ca.w + lane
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
