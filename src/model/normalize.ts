import { kindOf, PINS_MAX, PORT_TYPES, RACK_19, RACK_DEPTH } from './catalog'
import { makeDrive, numberJacks, uid } from './make'
import { fits, list, pruneCables } from './rules'
import type { Bundle, Decor, DecorType, Device, Place, Port, PowerRole, Project, Rack, Region, End, Side, Template } from './types'

/** Turns anything read from a file or storage into a safe, complete project. Repairs what it can. */
type Raw = Record<string, unknown>
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {})
const arr = (v: unknown, max = 5000): unknown[] => (Array.isArray(v) ? v.slice(0, max) : [])
const str = (v: unknown, d = '', max = 5000) => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' ? String(v) : d)
const num = (v: unknown, d: number, lo: number, hi: number) => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d
}
const int = (v: unknown, d: number, lo: number, hi: number) => Math.round(num(v, d, lo, hi))
const half = (v: unknown, d: number, lo: number, hi: number) => Math.round(num(v, d, lo, hi) * 2) / 2
const bool = (v: unknown, d = false) => (typeof v === 'boolean' ? v : d)
const color = (v: unknown, d: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d)
const end = (v: unknown): End => (v === 'rear' ? 'rear' : 'front')
const side = (v: unknown): Side => (v === 'left' || v === 'right' ? v : end(v))
const okId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,64}$/.test(v) && !(v in {})
const id = (v: unknown) => (okId(v) ? v : uid())
const region = (v: unknown): Region => {
  const o = obj(v)
  const w = num(o.w, 0.9, 0.005, 1), h = num(o.h, 0.9, 0.005, 1)
  return { x: num(o.x, 0.05, 0, 1 - w), y: num(o.y, 0.05, 0, 1 - h), w, h }
}
const strings = (v: unknown) => Object.fromEntries(Object.entries(obj(v)).filter(([k]) => okId(k)).map(([k, x]) => [k, str(x)]))
const DECOR: DecorType[] = ['led', 'button', 'screen', 'vent', 'fan', 'text', 'handle', 'brush', 'block']

function place(v: unknown): Place {
  const o = obj(v)
  if (o.at === 'rack') return { at: 'rack', rackId: str(o.rackId), u: half(o.u, 1, 1, 100), face: end(o.face) }
  if (o.at === 'slot') return { at: 'slot', parentId: str(o.parentId), slot: int(o.slot, 0, 0, 999), face: end(o.face) }
  return { at: 'off', face: end(o.face) }
}

function port(v: unknown): Port {
  const o = obj(v), pins = obj(o.pins)
  return {
    id: id(o.id), group: id(o.group), name: str(o.name, 'Port'), type: PORT_TYPES.some((t) => t.key === o.type) ? str(o.type) : 'custom',
    customType: str(o.customType), speed: str(o.speed).replace(/^(5|10) Gb USB$/, (_, g) => (g === '5' ? 'USB 3.0 (5 Gb)' : 'USB 3.1 (10 Gb)')), power: (['in', 'out'].includes(str(o.power)) ? o.power : '') as PowerRole,
    multi: bool(o.multi), ...(o.jack ? { jack: int(o.jack, 1, 1, 9999) } : {}), ...(o.type === 'gpio' ? { pins: { rows: int(pins.rows, 2, 1, PINS_MAX.rows), cols: int(pins.cols, 20, 1, PINS_MAX.cols) } } : {}), face: side(o.face), x: num(o.x, 0.5, 0, 1), y: num(o.y, 0.5, 0, 1),
  }
}

export function readDevice(v: unknown): Device {
  const o = obj(v), l = obj(o.label), pw = obj(o.power)
  const dr = o.drives ? obj(o.drives) : null, ho = o.holder ? obj(o.holder) : null
  const rows = int(dr?.rows, 1, 1, 24), cols = int(dr?.cols, 1, 1, 24)
  const bays = arr(dr?.bays)
  const hc = arr(ho?.cols, 24).map((c) => num(c, 1, 0.1, 20))
  const kind = kindOf(str(o.kind))
  const d: Device = {
    id: id(o.id), kind: kind.key, name: str(o.name, kind.name), model: str(o.model), u: half(o.u, 1, 0.5, 60),
    fullDepth: bool(o.fullDepth, true), depth: num(o.depth, kind.depth, 5, 1500), offWidth: num(o.offWidth, 220, 30, 1200),
    color: color(o.color, '#2b3136'), textColor: color(o.textColor, '#f4f5f3'),
    finish: o.finish === 'brushed' || o.finish === 'mesh' ? o.finish : 'plain',
    label: { show: bool(l.show, true), model: bool(l.model, true), x: num(l.x, 0.045, 0, 1), y: num(l.y, 0.5, 0, 1), size: num(l.size, 9, 3, 60) },
    place: place(o.place), specs: strings(o.specs),
    fields: arr(o.fields, 200).map((f) => ({ id: id(obj(f).id), label: str(obj(f).label), value: str(obj(f).value) })),
    power: { idle: num(pw.idle, 0, 0, 1e6), max: num(pw.max, 0, 0, 1e6), capacity: num(pw.capacity, 0, 0, 1e6) },
    ports: arr(o.ports, 1000).map(port),
    drives: dr && {
      region: region(dr.region), face: end(dr.face), rows, cols, upright: bool(dr.upright),
      bays: Array.from({ length: rows * cols }, (_, i) => {
        const b = obj(bays[i])
        return makeDrive({ filled: bool(b.filled), label: str(b.label), model: str(b.model), tb: num(b.tb, 0, 0, 1e5), media: str(b.media, 'HDD'), iface: str(b.iface, 'SATA'), serial: str(b.serial), pool: str(b.pool), color: color(b.color, ''), watts: num(b.watts, 0, 0, 1000) })
      }),
    },
    holder: ho && { region: region(ho.region), rows: int(ho.rows, 1, 1, 12), cols: hc.length ? hc : [1], frame: color(ho.frame, '#2b3136') },
    decor: arr(o.decor, 200).map((x): Decor => {
      const e = obj(x)
      return { ...region(e), id: id(e.id), type: DECOR.includes(e.type as DecorType) ? (e.type as DecorType) : 'block', face: side(e.face), color: color(e.color, '#9aa3ad'), text: str(e.text) }
    }),
    notes: str(o.notes, '', 20000),
  }
  numberJacks(d)
  return d
}

export function readProject(v: unknown): Project {
  const o = obj(v)
  if (!Array.isArray(o.racks) || !o.devices || typeof o.devices !== 'object') throw new Error('This file is not a rack project.')
  const racks = arr(o.racks, 50).map((x): Rack => {
    const k = obj(x)
    return { id: id(k.id), name: str(k.name, 'Rack'), units: int(k.units, 12, 1, 60), width: num(k.width, RACK_19, 80, 1200), depth: num(k.depth, RACK_DEPTH, 80, 1500), color: color(k.color, '#23282c'), numberFrom: k.numberFrom === 'top' ? 'top' : 'bottom', location: str(k.location), notes: str(k.notes) }
  })
  const st = obj(o.settings)
  const p: Project = {
    version: 1, id: id(o.id), name: str(o.name, 'Imported project') || 'Imported project', racks, devices: {},
    cables: arr(o.cables).map((x) => { const c = obj(x); return { id: id(c.id), a: str(c.a), b: str(c.b), type: str(c.type), color: color(c.color, '#9aa3ad'), length: str(c.length), label: str(c.label), notes: str(c.notes), via: [...new Set(arr(c.via, 20).map((v) => str(v)))] } }),
    wireless: arr(o.wireless).map((x) => { const c = obj(x); return { id: id(c.id), a: str(c.a), b: str(c.b), type: str(c.type), network: str(c.network), speed: str(c.speed), color: color(c.color, '#8b5cf6'), notes: str(c.notes) } }),
    settings: { currency: str(st.currency, '$', 8), rate: num(st.rate, 0.15, 0, 1e5), load: num(st.load, 30, 0, 100) },
  }
  const seen = new Set<string>()
  const read = Object.values(o.devices as object).slice(0, 2000).map(readDevice)
  for (const d of read) {
    if (p.devices[d.id]) d.id = uid()
    for (const q of d.ports) { if (seen.has(q.id)) q.id = uid(); seen.add(q.id) }
    const wanted = d.place
    d.place = { at: 'off', face: wanted.face }
    p.devices[d.id] = d
    if (wanted.at === 'rack' && fits(p, d, wanted)) d.place = wanted
    else if (wanted.at === 'slot') d.place = wanted // checked below, once every parent is read
  }
  for (const d of list(p)) {
    if (d.place.at !== 'slot') continue
    const wanted = d.place
    d.place = { at: 'off', face: wanted.face }
    if (p.devices[wanted.parentId]?.place.at !== 'slot' && fits(p, d, wanted)) d.place = wanted
  }
  pruneCables(p)
  const cableIds = new Set<string>()
  for (const c of [...p.cables, ...p.wireless]) { if (cableIds.has(c.id)) c.id = uid(); cableIds.add(c.id) }
  return p
}

export function readTemplate(v: unknown): Template {
  const o = obj(v), b = obj(o.bundle)
  const bundle: Bundle = { root: readDevice(b.root), children: arr(b.children, 300).map(readDevice) }
  return { id: id(o.id), name: str(o.name, bundle.root.name), bundle }
}
