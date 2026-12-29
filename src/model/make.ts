import { kindOf, portSize, portType, RACK_19, RACK_DEPTH, U } from './catalog'
import type { Wireless, Bundle, Decor, DecorType, Device, Drive, Port, PowerRole, Project, Rack, Side } from './types'

export const uid = () => crypto.randomUUID().slice(0, 13).replace('-', '')

export const makeRack = (over: Partial<Rack> = {}): Rack =>
  ({ id: uid(), name: 'New rack', units: 12, width: RACK_19, depth: RACK_DEPTH, color: '#23282c', numberFrom: 'bottom', location: '', notes: '', ...over })

export const makeProject = (name = 'My homelab'): Project => ({
  version: 1, id: uid(), name, racks: [makeRack({ name: 'Rack 1' })], devices: {}, cables: [], wireless: [],
  settings: { currency: '$', rate: 0.15, load: 30 },
})

export const makeWireless = (a: string, b: string, over: Partial<Wireless> = {}): Wireless =>
  ({ id: uid(), a, b, type: 'Wi-Fi', network: '', speed: '', color: '#8b5cf6', notes: '', ...over })

export const makeDrive = (over: Partial<Drive> = {}): Drive =>
  ({ filled: false, label: '', model: '', tb: 0, media: 'HDD', iface: 'SATA', serial: '', pool: '', color: '', watts: 0, ...over })

export const makeDecor = (type: DecorType, face: Side): Decor => {
  const size: Record<DecorType, [number, number]> = { led: [0.01, 0.1], button: [0.02, 0.22], screen: [0.12, 0.5], vent: [0.2, 0.5], fan: [0.085, 0.85], text: [0.1, 0.25], handle: [0.02, 0.8], brush: [0.5, 0.5], block: [0.1, 0.5] }
  const color: Record<DecorType, string> = { led: '#4ade80', button: '#9aa3ad', screen: '#7dd3fc', vent: '#000000', fan: '#000000', text: '#ffffff', handle: '#9aa3ad', brush: '#59636a', block: '#4b5563' }
  const [w, h] = size[type]
  return { id: uid(), type, face, x: 0.45, y: 0.5 - h / 2, w, h, color: color[type], text: type === 'text' ? 'Text' : '' }
}

export interface PortSpec { pins?: Port['pins']; n: number; type: string; speed?: string; face?: Side; power?: PowerRole; name?: string }
export function makePorts({ n, type, speed = '', face = 'front', power, name, pins = { rows: 2, cols: 20 } }: PortSpec, start = 1): Port[] {
  const group = uid()
  const base = name ?? portType(type).name
  return Array.from({ length: n }, (_, i) => ({
    id: uid(), group, name: n === 1 && start === 1 ? base : `${base} ${start + i}`, type, customType: '', speed,
    power: power ?? portType(type).power ?? '', multi: type === 'gpio', ...(type === 'gpio' ? { pins: { ...pins } } : {}), face, x: 0.5, y: 0.5,
  }))
}

/**
 * Give every port of a patch panel its jack number. Numbers already set stay, so renaming or removing
 * ports never re-pairs the rest; new ports fill the lowest free jack. Mutates.
 */
export function numberJacks(d: Device) {
  if (d.kind !== 'patch') return
  for (const face of ['front', 'rear'] as const) {
    const ports = d.ports.filter((q) => q.face === face)
    const used = new Set<number>()
    const loose = ports.filter((q) => { if (!q.jack || used.has(q.jack)) return true; used.add(q.jack); return false })
    // First time round, untouched names such as "Front 3" say which jack they are.
    const named = loose.length === ports.length ? ports.map((q) => Number(/^(?:Front|Rear) (\d+)$/.exec(q.name)?.[1] ?? 0)) : []
    if (named.length && named.every((n) => n > 0) && new Set(named).size === named.length) { ports.forEach((q, i) => { q.jack = named[i] }); continue }
    let n = 1
    for (const q of loose) { while (used.has(n)) n++; q.jack = n; used.add(n) }
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Whether ports on a face overlap or hang over its edge, as they can after it gets shorter. */
export function crowded(d: Device, face: Side, w: number, h: number): boolean {
  const at = d.ports.filter((q) => q.face === face).map((q) => ({ x: q.x * w, y: q.y * h, ...portSize(q) }))
  return at.some((a, i) => a.y - a.h / 2 < -0.5 || a.y + a.h / 2 > h + 0.5 ||
    at.slice(i + 1).some((b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.5 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 - 0.5))
}

/** Lay out every port of one face in tidy blocks. Mutates positions. `w`,`h` are the face size in mm. */
export function tidyPorts(d: Device, face: Side, w: number, h: number) {
  const ports = d.ports.filter((p) => p.face === face)
  if (!ports.length) return
  const groups = [...new Set(ports.map((p) => p.group))].map((g) => ports.filter((p) => p.group === g))
  const wide = w > 250
  // Wide faces keep the label on the left; narrow ones keep it on top.
  let x0 = wide ? Math.max(w * 0.27, 60) : w * 0.05
  const x1 = w * (wide ? 0.955 : 0.95)
  if (wide && face === 'front' && d.drives) x0 = w * 0.05
  const y0 = wide ? h * 0.06 : h * 0.36
  const y1 = h * 0.94
  const gap = 7
  const cell = (g: Port[]) => ({ cw: portSize(g[0]).w + 2, ch: portSize(g[0]).h + 3 })
  const maxRows = (g: Port[]) => Math.max(1, Math.floor((y1 - y0) / cell(g).ch))
  const plan = (extra: number) => groups.map((g) => Math.min(maxRows(g), g.length, (g.length >= 16 ? 2 : 1) + extra))
  const width = (rows: number[]) => groups.reduce((sum, g, i) => sum + Math.ceil(g.length / rows[i]) * cell(g).cw, gap * (groups.length - 1))
  let rows = plan(0)
  for (let e = 1; e < 12 && width(rows) > x1 - x0; e++) rows = plan(e)
  const squeeze = Math.min(1, (x1 - x0) / width(rows))
  let x = wide ? x1 - width(rows) * squeeze : x0
  groups.forEach((g, i) => {
    const { cw, ch } = cell(g)
    const cols = Math.ceil(g.length / rows[i])
    const top = (y0 + y1) / 2 - (rows[i] * ch) / 2
    g.forEach((p, n) => {
      p.x = clamp((x + (Math.floor(n / rows[i]) + 0.5) * cw * squeeze) / w, 0.01, 0.99)
      p.y = clamp((top + ((n % rows[i]) + 0.5) * ch) / h, 0.02, 0.98)
    })
    x += (cols * cw + gap) * squeeze
  })
}

/** Starting points only: every value here is editable. */
export function makeDevice(kind: string, over: Partial<Device> = {}): Device {
  const k = kindOf(kind)
  const d: Device = {
    id: uid(), kind: k.key, name: k.name, model: '', u: 1, fullDepth: true, depth: k.depth, offWidth: 220,
    color: '#2b3136', textColor: '#f4f5f3', finish: 'plain',
    label: { show: true, model: true, x: 0.045, y: 0.5, size: 12 },
    place: { at: 'off', face: 'front' }, specs: {}, fields: [], power: { idle: 0, max: 0, capacity: 0 },
    ports: [], drives: null, holder: null, decor: [], notes: '',
  }
  const add = (...specs: PortSpec[]) => d.ports.push(...specs.flatMap((x) => makePorts(x)))
  const whole = { x: 0.045, y: 0.05, w: 0.91, h: 0.9 }
  switch (k.key) {
    case 'computer':
      d.u = 2
      add({ n: 2, type: 'usba', speed: 'USB 3.0 (5 Gb)' }, { n: 2, type: 'rj45', speed: '1 Gb', face: 'rear', name: 'LAN' }, { n: 4, type: 'usba', speed: 'USB 3.0 (5 Gb)', face: 'rear', name: 'Rear USB' }, { n: 1, type: 'hdmi', face: 'rear' }, { n: 1, type: 'c14', face: 'rear', name: 'Power in' })
      break
    case 'sbc':
      d.color = '#3b4a43'; d.offWidth = 120; d.label = { show: true, model: true, x: 0.05, y: 0.25, size: 8 }
      add({ n: 1, type: 'rj45', speed: '1 Gb', name: 'LAN' }, { n: 2, type: 'usba', speed: 'USB 3.0 (5 Gb)' }, { n: 1, type: 'usbc', power: 'in', name: 'Power in', face: 'rear' })
      break
    case 'switch':
      d.fullDepth = false; d.specs = { managed: 'Unmanaged', cooling: 'Fanless' }
      add({ n: 24, type: 'rj45', speed: '10/100/1000 Mb', name: 'Port' }, { n: 1, type: 'c14', face: 'rear', name: 'Power in' })
      break
    case 'router':
      d.fullDepth = false; d.color = '#39424a'
      add({ n: 1, type: 'rj45', speed: '1 Gb', name: 'WAN' }, { n: 4, type: 'rj45', speed: '1 Gb', name: 'LAN' }, { n: 1, type: 'dcin', face: 'rear', name: 'Power in' })
      break
    case 'patch':
      d.fullDepth = false; d.color = '#1d2124'
      add({ n: 24, type: 'rj45', name: 'Front' }, { n: 24, type: 'rj45', face: 'rear', name: 'Rear' })
      break
    case 'drives':
      d.u = 2
      d.drives = { region: { x: 0.24, y: 0.05, w: 0.715, h: 0.9 }, face: 'front', rows: 2, cols: 4, upright: false, bays: Array.from({ length: 8 }, () => makeDrive()) }
      add({ n: 2, type: 'sasext', speed: '12 Gb SAS', face: 'rear', name: 'SAS' }, { n: 1, type: 'c14', face: 'rear', name: 'Power in' })
      break
    case 'mount':
      d.color = '#c2571a'; d.label.show = false
      d.holder = { region: whole, rows: 1, cols: [1, 1, 1], frame: '#7d3710' }
      break
    case 'shelf':
      d.u = 2; d.label.show = false; d.color = '#454d54'
      d.holder = { region: { ...whole, y: 0.03, h: 0.87 }, rows: 1, cols: [1, 1], frame: '#2b3136' }
      break
    case 'psu':
      d.offWidth = 150; d.power.capacity = 550
      add({ n: 4, type: 'atx', face: 'rear', name: 'Lead' }, { n: 1, type: 'c14', face: 'rear', name: 'Power in' })
      break
    case 'ups':
      d.u = 2; d.power.capacity = 900; d.power.idle = 15; d.power.max = 25
      d.decor.push({ ...makeDecor('screen', 'front'), x: 0.42, text: '100%' })
      add({ n: 6, type: 'c13', face: 'rear', name: 'Outlet' }, { n: 1, type: 'c14', face: 'rear', name: 'Mains in' }, { n: 1, type: 'usbb', name: 'USB', face: 'rear' })
      break
    case 'pdu':
      d.fullDepth = false; d.power.capacity = 1800
      add({ n: 8, type: 'c13', name: 'Outlet' }, { n: 1, type: 'c14', name: 'Mains in', face: 'rear' })
      break
    case 'outlet':
      d.u = 2; d.color = '#e6e8e4'; d.textColor = '#22262b'; d.offWidth = 130; d.label = { show: true, model: true, x: 0.06, y: 0.18, size: 11 }
      add({ n: 2, type: 'mainsout', name: 'Outlet' })
      break
    case 'brush':
      d.fullDepth = false; d.label.show = false; d.color = '#1d2124'
      d.decor = (['front', 'rear'] as const).map((face) => ({ ...makeDecor('brush', face), x: 0.07, y: 0.25, w: 0.86, h: 0.5 }))
      break
    case 'blank':
      d.fullDepth = false; d.label.show = false; d.color = '#1d2124'
      break
  }
  const small = k.key === 'sbc'
  Object.assign(d, over)
  const w = small || k.key === 'outlet' ? d.offWidth : RACK_19
  tidyPorts(d, 'front', w, d.u * U)
  tidyPorts(d, 'rear', w, d.u * U)
  numberJacks(d)
  return d
}

/** Deep copy with fresh ids, so a copy never shares ports with the original. */
export function copyBundle(b: Bundle): Bundle {
  const fresh = (d: Device): Device => {
    const c = structuredClone(d)
    const groups = new Map<string, string>()
    c.id = uid()
    for (const p of c.ports) {
      p.id = uid()
      if (!groups.has(p.group)) groups.set(p.group, uid())
      p.group = groups.get(p.group)!
    }
    c.decor.forEach((x) => (x.id = uid()))
    c.fields.forEach((x) => (x.id = uid()))
    return c
  }
  const root = fresh(b.root)
  const children = b.children.map((c) => {
    const n = fresh(c)
    n.place = { at: 'slot', parentId: root.id, slot: c.place.at === 'slot' ? c.place.slot : 0, face: c.place.face }
    return n
  })
  return { root, children }
}
