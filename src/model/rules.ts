import { kindOf, portType } from './catalog'
import type { Bundle, Cable, Device, End, Place, Port, Project } from './types'

export const list = (p: Project) => Object.values(p.devices)
export const childrenOf = (p: Project, id: string) =>
  list(p).filter((d) => d.place.at === 'slot' && d.place.parentId === id)
export const slotCount = (d: Device) => (d.holder ? d.holder.rows * d.holder.cols.length : 0)

/** The rack a device ends up in, following its mount. null = off the rack. */
export function rackOf(p: Project, d: Device): string | null {
  if (d.place.at === 'rack') return d.place.rackId
  if (d.place.at === 'slot') {
    const parent = p.devices[d.place.parentId]
    return parent && parent.place.at === 'rack' ? parent.place.rackId : null
  }
  return null
}

/** Why a device cannot go there, or '' when it can. */
export function placeProblem(p: Project, d: Device, place: Place): string {
  if (place.at === 'off') return ''
  if (place.at === 'slot') {
    const parent = p.devices[place.parentId]
    if (!parent?.holder || place.slot < 0 || place.slot >= slotCount(parent)) return 'That slot does not exist.'
    if (parent.id === d.id) return 'Gear cannot sit inside itself.'
    if (d.holder) return 'A mount cannot sit inside another mount.'
    const taken = childrenOf(p, parent.id).find((c) => c.id !== d.id && c.place.at === 'slot' && c.place.slot === place.slot)
    return taken ? `${taken.name} is already in that slot.` : ''
  }
  const rack = p.racks.find((r) => r.id === place.rackId)
  if (!rack) return 'That rack does not exist.'
  if (place.u < 1 || place.u + d.u - 1 > rack.units) return `It does not fit within ${rack.units}U there.`
  const hit = list(p).find((o) => {
    if (o.id === d.id || o.place.at !== 'rack' || o.place.rackId !== rack.id) return false
    const overlap = place.u < o.place.u + o.u && o.place.u < place.u + d.u
    return overlap && (d.fullDepth || o.fullDepth || o.place.face === place.face)
  })
  return hit ? `${hit.name} is in the way.` : ''
}
export const fits = (p: Project, d: Device, place: Place) => placeProblem(p, d, place) === ''

/**
 * Where gear dropped near `low` (its lowest unit, any fraction) lands: the nearest half unit that is free.
 * Whole-unit gear leans a little toward whole units, so lining it up stays easy.
 */
export function snapUnit(p: Project, d: Device, rackId: string, low: number, face: End): Place & { at: 'rack' } {
  const units = p.racks.find((r) => r.id === rackId)?.units ?? 1
  const at = (u: number) => ({ at: 'rack' as const, rackId, u: Math.min(Math.max(1, u), Math.max(1, units - d.u + 1)), face })
  const lean = Number.isInteger(d.u) ? 0.1 : 0
  const cost = (u: number) => Math.abs(u - low) + (Number.isInteger(u) ? 0 : lean)
  const base = Math.floor(low * 2) / 2
  // Up to about half a unit away, so a drop slightly inside a neighbour slides into the gap beside it.
  const near = [base - 0.5, base, base + 0.5, base + 1].filter((u) => cost(u) <= 0.6).sort((a, b) => cost(a) - cost(b)).map(at)
  return near.find((x) => fits(p, d, x)) ?? near[0]
}

/**
 * Whether gear should be put there automatically. Whole-unit gear keeps to whole units,
 * unless half-unit neighbours leave only a gap that starts halfway.
 */
export function settles(p: Project, d: Device, place: Place): boolean {
  if (!fits(p, d, place)) return false
  if (place.at !== 'rack' || Number.isInteger(place.u) || !Number.isInteger(d.u)) return true
  return !fits(p, d, { ...place, u: place.u - 0.5 }) && !fits(p, d, { ...place, u: place.u + 0.5 })
}

/** Highest free spot in the given rack, else in any rack. */
export function firstFree(p: Project, d: Device, preferRack?: string): Place | null {
  const racks = [...p.racks].sort((a, b) => Number(b.id === preferRack) - Number(a.id === preferRack))
  for (const r of racks)
    for (let u = r.units - d.u + 1; u >= 1; u -= 0.5) {
      const place: Place = { at: 'rack', rackId: r.id, u, face: d.place.face }
      if (settles(p, d, place)) return place
    }
  return null
}

export const bundleOf = (p: Project, id: string): Bundle => ({ root: p.devices[id], children: childrenOf(p, id) })

/** Cables can go through anything with a brush strip on it. */
export const passes = (d?: Device) => !!d?.decor.some((x) => x.type === 'brush')
export const viaOf = (p: Project, c: Cable) => c.via.filter((id) => passes(p.devices[id]))

/** Drop cables whose ports are gone, and wireless links whose gear is gone. */
export function pruneCables(p: Project) {
  const ports = new Set(list(p).flatMap((d) => d.ports.map((x) => x.id)))
  p.cables = p.cables.filter((c) => ports.has(c.a) && ports.has(c.b))
  for (const c of p.cables) if (c.via.some((id) => !p.devices[id])) c.via = c.via.filter((id) => p.devices[id])
  p.wireless = p.wireless.filter((w) => p.devices[w.a] && p.devices[w.b] && w.a !== w.b)
}

export function removeDevice(p: Project, id: string) {
  for (const c of childrenOf(p, id)) delete p.devices[c.id]
  delete p.devices[id]
  pruneCables(p)
}

/** Resize a slot grid, keeping gear at its row and column. Returns a problem instead of losing gear. */
export function resizeHolder(p: Project, id: string, rows: number, cols: number): string {
  const d = p.devices[id]
  const h = d.holder
  if (!h) return ''
  const old = h.cols.length
  const kids = childrenOf(p, id)
  const at = (c: Device) => { const s = c.place.at === 'slot' ? c.place.slot : 0; return [Math.floor(s / old), s % old] }
  const lost = kids.find((c) => at(c)[0] >= rows || at(c)[1] >= cols)
  if (lost) return `Move ${lost.name} out of its slot first.`
  for (const c of kids) { const [r, k] = at(c); if (c.place.at === 'slot') c.place.slot = r * cols + k }
  h.rows = rows
  h.cols = Array.from({ length: cols }, (_, i) => h.cols[i] ?? 1)
  return ''
}

/** Height in U that is taken up in a rack, counting front and rear once. */
export function usedUnits(p: Project, rackId: string): number {
  const halves = new Set<number>()
  for (const { place, u } of list(p)) if (place.at === 'rack' && place.rackId === rackId) for (let i = 0; i < u * 2; i++) halves.add(place.u * 2 + i)
  return halves.size / 2
}

/** The highest unit any gear reaches. */
export const tallest = (p: Project, rackId: string) =>
  Math.max(1, ...list(p).map((d) => (d.place.at === 'rack' && d.place.rackId === rackId ? Math.ceil(d.place.u + d.u - 1) : 1)))

/* ---------- ports and cables ---------- */

export interface PortRef { port: Port; device: Device }
export function portIndex(p: Project): Map<string, PortRef> {
  const m = new Map<string, PortRef>()
  for (const device of list(p)) for (const port of device.ports) m.set(port.id, { port, device })
  return m
}
export const typeName = (p: Port) => (p.type === 'gpio' && p.pins ? `GPIO ${p.pins.rows}x${p.pins.cols}` : p.type === 'custom' && p.customType ? p.customType : portType(p.type).name)

/** USB generations by name, in Mb/s, for text that gives no speed. */
function usbSpeed(text: string): number {
  const t = text.toLowerCase()
  if (!/usb|gen/.test(t)) return 0
  if (/usb\s*4/.test(t)) return 40000
  if (/2\s*x\s*2/.test(t)) return 20000
  if (/gen\s*2/.test(t)) return 10000
  if (/gen\s*1/.test(t)) return 5000
  const v = /(\d)(?:\.(\d))?/.exec(t)
  if (!v) return 0
  return v[1] === '3' ? (v[2] === '1' ? 10000 : 5000) : v[1] === '2' ? 480 : v[1] === '1' ? 12 : 0
}

/** The usual color of the plastic inside a USB-A or USB-B port. */
export function usbColor(speed: string): string {
  if (/always|charg/i.test(speed)) return '#f2b705'
  const mb = speedOf(speed)
  if (mb >= 20000) return '#d62f2f'
  if (mb >= 10000) return '#12a79d'
  if (mb >= 5000) return '#2f6fd6'
  return mb > 0 && mb <= 12 ? '#f1f1ec' : '#3a4045'
}

/** Highest speed named in the text, in Mb/s. "10/100/1000 Mb" is 1000. 0 = unknown. */
export function speedOf(text: string): number {
  const m = /((?:\d+(?:\.\d+)?\s*\/\s*)*\d+(?:\.\d+)?)\s*([gmt])(?!en)/i.exec(text)
  if (!m) return usbSpeed(text)
  const scale = { m: 1, g: 1000, t: 1e6 }[m[2].toLowerCase() as 'm' | 'g' | 't']
  return Math.max(...m[1].split('/').map(Number)) * scale
}

const ADAPTS = new Set(['usb|hdmi', 'usb|dp', 'usb|rj45', 'dp|hdmi', 'sas|sata', 'mains|iec-c13', 'mains|iec-c19', 'iec-c13|iec-c19', 'lc|sfp', 'rj45|serial', 'dc|usb', 'dc|mains', 'mains|usb', 'gpio|usb', 'gpio|serial', 'atx|satapower', 'dc|satapower', 'csi|mipi', 'dsi|mipi', 'dp|vga', 'hdmi|vga'].map((x) => x.split('|').sort().join('|')))

export interface Finding { level: 'warn' | 'info'; text: string }
export function checkCable(a: Port, b: Port): Finding[] {
  const out: Finding[] = []
  const ta = portType(a.type), tb = portType(b.type)
  if (a.power && a.power === b.power) out.push({ level: 'warn', text: a.power === 'in' ? 'Both ends take power; neither supplies it.' : 'Both ends supply power.' })
  if (ta.family === 'card' || tb.family === 'card') return [{ level: 'warn', text: 'A card reader takes a memory card, not a cable.' }]
  const custom = ta.family === 'custom' || tb.family === 'custom'
  if (ta.family !== tb.family && !custom && [a, b].some((x) => x.power === 'in') && [a, b].some((x) => !x.power)) out.push({ level: 'warn', text: 'One end takes power, but the other does not supply it.' })
  if (ta.family !== tb.family && !custom) {
    const pair = [ta.family, tb.family].sort().join('|')
    if (ADAPTS.has(pair)) out.push({ level: 'info', text: `${typeName(a)} to ${typeName(b)} needs the right cable or adapter.` })
    else out.push({ level: 'warn', text: `${typeName(a)} does not plug into ${typeName(b)}.` })
  }
  const sa = speedOf(a.speed), sb = speedOf(b.speed)
  if (sa && sb && sa !== sb) out.push({ level: 'info', text: `Limited to ${sa < sb ? a.speed : b.speed} by the slower port.` })
  return out
}

/* ---------- patch panels ---------- */

export interface Jack { n: number; front?: Port; rear?: Port }
/** The jacks of a patch panel, each with its front and rear port. */
export function jacks(d: Device): Jack[] {
  if (d.kind !== 'patch') return []
  const all = new Map<number, Jack>()
  for (const q of d.ports) if ((q.face === 'front' || q.face === 'rear') && q.jack) all.set(q.jack, { ...(all.get(q.jack) ?? { n: q.jack }), [q.face]: q })
  return [...all.values()].sort((a, b) => a.n - b.n)
}

/** Every port at the far end of a port's cables. */
export const pluggedInto = (p: Project, idx: Map<string, PortRef>, id: string): PortRef[] =>
  p.cables.flatMap((c) => { const r = c.a === id ? idx.get(c.b) : c.b === id ? idx.get(c.a) : undefined; return r ? [r] : [] })

export const portName = (r: PortRef) => `${r.device.name}: ${r.port.name}`

/** What the other side of a patch panel port leads to, followed through further panels. null if it has no other side. */
export function otherSide(p: Project, idx: Map<string, PortRef>, id: string): { port: Port; to: string; ports: Set<string> } | null {
  const mate = (r: PortRef) => { const j = jacks(r.device).find((x) => x.front?.id === r.port.id || x.rear?.id === r.port.id); return j && (j.front?.id === r.port.id ? j.rear : j.front) }
  const start = idx.get(id)
  const port = start && mate(start)
  if (!port) return null
  const seen = new Set([id, port.id])
  const follow = (from: string): string => pluggedInto(p, idx, from).map((r) => {
    if (seen.has(r.port.id)) return portName(r)
    seen.add(r.port.id)
    const next = mate(r)
    if (!next || seen.has(next.id)) return portName(r)
    seen.add(next.id)
    const on = follow(next.id)
    return on ? `${portName(r)}, then ${on}` : portName(r)
  }).join(' and ')
  const to = follow(port.id)
  return { port, to, ports: seen }
}
/** The same as a sentence, or '' when the port has no other side. */
export function otherSideText(p: Project, idx: Map<string, PortRef>, id: string): string {
  const o = otherSide(p, idx, id)
  return !o ? '' : o.to ? `Other side (${o.port.name}) goes to ${o.to}` : `Other side (${o.port.name}) has nothing plugged in`
}

/** Why these two ports cannot be joined, or ''. */
export function connectProblem(p: Project, a: string, b: string, ignore?: string): string {
  const idx = portIndex(p)
  const pa = idx.get(a), pb = idx.get(b)
  if (!pa || !pb) return 'Choose a port at both ends.'
  if (a === b) return 'A cable needs two different ports.'
  for (const r of [pa, pb])
    if (!r.port.multi && p.cables.some((c) => c.id !== ignore && (c.a === r.port.id || c.b === r.port.id)))
      return `${r.device.name} ${r.port.name} is already in use. Unplug it first, or allow several cables on that port.`
  return ''
}

/** Why these two pieces of gear cannot be linked wirelessly, or ''. */
export const linkProblem = (p: Project, a: string, b: string) =>
  !p.devices[a] || !p.devices[b] ? 'Choose gear at both ends.' : a === b ? 'Choose two different pieces of gear.' : ''

export const cableDefaults = (a: Port, b: Port): Pick<Cable, 'type' | 'color'> => {
  const t = portType((a.power || portType(a.type).family === 'custom') && !b.power ? b.type : a.type)
  const sata = [a, b].map((x) => portType(x.type)).find((x) => x.family === 'satapower')
  if (sata && a.power && b.power) return { type: sata.cable, color: sata.color }
  return a.power && b.power ? { type: 'Power', color: '#22262b' } : { type: t.cable, color: t.color }
}

/* ---------- power ---------- */

export interface Watts { idle: number; avg: number; max: number }
const add = (a: Watts, b: Watts, k = 1): Watts => ({ idle: a.idle + b.idle * k, avg: a.avg + b.avg * k, max: a.max + b.max * k })
const zero: Watts = { idle: 0, avg: 0, max: 0 }

export function ownPower(p: Project, d: Device): Watts {
  const drives = d.drives ? d.drives.bays.reduce((s, b) => s + (b.filled ? b.watts : 0), 0) : 0
  const idle = d.power.idle + drives
  const max = Math.max(d.power.max + drives, idle)
  return { idle, max, avg: idle + (max - idle) * (p.settings.load / 100) }
}
export const totalPower = (p: Project, devices = list(p)) => devices.reduce((s, d) => add(s, ownPower(p, d)), zero)
export const monthlyCost = (p: Project, watts: number) => (watts / 1000) * 24 * (365 / 12) * p.settings.rate

/**
 * Load on everything with a capacity. Power flows along cables from "supplies power" ports to "takes power" ports;
 * gear with several feeds splits its draw evenly between them.
 */
export function supplyLoads(p: Project): Map<string, { load: Watts; fed: number }> {
  const idx = portIndex(p)
  const feeds = new Map<string, string[]>() // consumer -> supplier per cable
  for (const c of p.cables) {
    const a = idx.get(c.a), b = idx.get(c.b)
    if (!a || !b || a.device.id === b.device.id) continue
    const out = a.port.power === 'out' && b.port.power !== 'out' ? a : b.port.power === 'out' && a.port.power !== 'out' ? b : null
    if (!out) continue
    const into = out === a ? b : a
    feeds.set(into.device.id, [...(feeds.get(into.device.id) ?? []), out.device.id])
  }
  const consumers = new Map<string, { id: string; share: number }[]>()
  for (const [id, from] of feeds)
    for (const s of from) consumers.set(s, [...(consumers.get(s) ?? []), { id, share: 1 / from.length }])
  const below = (id: string, path: Set<string>): Watts => {
    let sum = zero
    for (const c of consumers.get(id) ?? []) {
      if (path.has(c.id)) continue // loop
      const own = ownPower(p, p.devices[c.id])
      sum = add(sum, add(own, below(c.id, new Set([...path, c.id]))), c.share)
    }
    return sum
  }
  const result = new Map<string, { load: Watts; fed: number }>()
  for (const d of list(p)) {
    const supply = kindOf(d.kind).supply || consumers.has(d.id)
    if (!supply && !d.power.capacity) continue
    const down = below(d.id, new Set([d.id]))
    result.set(d.id, { load: kindOf(d.kind).supply ? down : add(ownPower(p, d), down), fed: consumers.get(d.id)?.length ?? 0 })
  }
  return result
}

/* ---------- storage ---------- */
export const rawTb = (devices: Device[]) =>
  devices.reduce((s, d) => s + (d.drives?.bays.reduce((t, b) => t + (b.filled ? b.tb : 0), 0) ?? 0), 0)

export const num = (n: number, digits = 0) => n.toLocaleString(undefined, { maximumFractionDigits: digits })
export const watts = (n: number) => `${num(n, n < 10 ? 1 : 0)} W`
