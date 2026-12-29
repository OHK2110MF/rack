import { useEffect, useState } from 'react'
import { KINDS, kindOf, PINS_MAX, PORT_TYPES, portType, SPEEDS, startSpeed, USB_GENS } from '../model/catalog'
import { faceSize, resize, tidyAll } from '../model/layout'
import { copyBundle, makeDecor, makeDevice, makeDrive, makePorts, numberJacks, tidyPorts, uid } from '../model/make'
import { bundleOf, childrenOf, firstFree, ownPower, placeProblem, pruneCables, rawTb, removeDevice, resizeHolder, slotCount, supplyLoads, typeName, watts } from '../model/rules'
import type { DecorType, Device, End, Place, Port, PowerRole, Project, Side } from '../model/types'
import { store } from '../store'
import { Check, Color, Num, Pick, Seg, Text } from './fields'
import { Preview } from './Preview'

type Tab = 'details' | 'ports' | 'drives' | 'slots' | 'power' | 'look'
const ENDS = [['front', 'Front'], ['rear', 'Rear']] as const
const SIDES = [...ENDS, ['left', 'Left'], ['right', 'Right']] as const
const TYPE_OPTIONS = PORT_TYPES.map((t) => [t.key, t.name] as const)
const DECOR: [DecorType, string][] = [['led', 'LED'], ['button', 'Button'], ['screen', 'Screen'], ['vent', 'Vent'], ['fan', 'Fan'], ['handle', 'Handle'], ['brush', 'Cable brush'], ['text', 'Text'], ['block', 'Block']]

export function duplicateDevice(p: Project, id: string): string {
  const b = copyBundle(bundleOf(p, id))
  b.root.name = `${b.root.name} copy`
  const rack = b.root.place.at === 'rack' ? b.root.place.rackId : undefined
  if (b.root.place.at === 'slot') {
    const parent = p.devices[b.root.place.parentId]
    const place = freeSlot(p, parent, b.root)
    b.root.place = place ?? { at: 'off', face: 'front' }
  } else if (rack) b.root.place = firstFree(p, b.root, rack) ?? { at: 'off', face: b.root.place.face }
  store.update((q) => { for (const d of [b.root, ...b.children]) q.devices[d.id] = d })
  if (rack && b.root.place.at === 'off') store.toast('No free space in your racks, so the copy is off the rack.')
  return b.root.id
}
export function freeSlot(p: Project, parent: Device | undefined, d: Device): Place | null {
  if (!parent?.holder || d.holder) return null
  for (let slot = 0; slot < slotCount(parent); slot++) {
    const place: Place = { at: 'slot', parentId: parent.id, slot, face: 'front' }
    if (!placeProblem(p, d, place)) return place
  }
  return null
}
export function deleteDevice(p: Project, id: string) {
  const d = p.devices[id]
  if (!d) return
  const kids = childrenOf(p, id).length
  store.update((q) => removeDevice(q, id))
  store.toast(`Deleted ${d.name}${kids ? ` and ${kids} item${kids > 1 ? 's' : ''} in it` : ''}.`, { undo: true })
}

export function DeviceEditor({ project: p, device: d, onClose, onSelect }: { project: Project; device: Device; onClose: () => void; onSelect: (id: string | null) => void }) {
  const [tab, setTab] = useState<Tab>('details')
  const [side, setSide] = useState<Side>('front')
  const [picked, setPicked] = useState('')
  const [group, setGroup] = useState(true)
  const [big, setBig] = useState(false)
  useEffect(() => { setPicked('') }, [d.id])
  const kind = kindOf(d.kind)
  const edit = (fn: (d: Device) => void, key = '') => store.update((q) => { const t = q.devices[d.id]; if (t) { fn(t); numberJacks(t) } }, key && d.id + key)
  const tabs: [Tab, string][] = [['details', 'Details'], ['ports', 'Ports'], ['drives', 'Drives'], ['slots', 'Slots'], ['power', 'Power'], ['look', 'Look']]
  const lookAt = (s: Side) => { setSide(s); setPicked('') }

  return (
    <aside className={big ? 'drawer big' : 'drawer'} aria-label={`Edit ${d.name}`}>
      <header>
        <h2>{d.name || kind.name}</h2>
        <button type="button" className="quiet" onClick={() => setBig(!big)}>{big ? 'Smaller' : 'Larger'}</button>
        <button type="button" className="quiet" onClick={onClose}>Close</button>
      </header>
      <div className="preview-box">
        <Preview project={p} device={d} side={side} picked={picked} onPick={setPicked} wholeGroup={group} />
        <div className="row">
          <Seg label="Side to edit" value={side} onChange={lookAt} options={SIDES} />
          {side === 'left' || side === 'right' ? <span className="muted">As seen from the {side}, {side === 'left' ? 'front is at the right' : 'front is at the left'}</span> : null}
          <Check label="Move port groups together" value={group} onChange={setGroup} />
        </div>
      </div>
      <nav className="tabs" aria-label="Sections">
        {tabs.map(([k, n]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{n}</button>)}
      </nav>
      <div className="drawer-body">
        {tab === 'details' && <Details p={p} d={d} edit={edit} />}
        {tab === 'ports' && <Ports p={p} d={d} edit={edit} side={side} setSide={lookAt} />}
        {tab === 'drives' && <DrivesTab d={d} edit={edit} setSide={lookAt} />}
        {tab === 'slots' && <Slots p={p} d={d} edit={edit} onSelect={onSelect} />}
        {tab === 'power' && <PowerTab p={p} d={d} edit={edit} />}
        {tab === 'look' && <Look d={d} edit={edit} side={side} picked={picked} setPicked={setPicked} />}
      </div>
      <footer>
        <button type="button" onClick={() => onSelect(duplicateDevice(p, d.id))}>Duplicate</button>
        <button type="button" onClick={() => {
          const bundle = structuredClone(bundleOf(p, d.id))
          bundle.root.place = { at: 'off', face: 'front' }
          store.setTemplates([...store.get().templates, { id: uid(), name: d.name || kind.name, bundle }])
          store.toast(`Saved ${d.name} to My gear.`)
        }}>Save to My gear</button>
        <button type="button" className="danger" onClick={() => { deleteDevice(p, d.id); onSelect(null) }}>Delete</button>
      </footer>
    </aside>
  )
}

type Edit = (fn: (d: Device) => void, key?: string) => void

function Details({ p, d, edit }: { p: Project; d: Device; edit: Edit }) {
  const kind = kindOf(d.kind)
  const [problem, setProblem] = useState('')
  useEffect(() => setProblem(''), [d.id])
  /** Apply a change that affects fit, or explain why not. */
  const tryFit = (change: Partial<Device>) => {
    const next = { ...d, ...change }
    const why = placeProblem(p, next, next.place)
    setProblem(why)
    if (!why) edit((t) => Object.assign(t, change))
  }
  /** Keep it where it is if possible, else start at the whole unit or slide down from the top. */
  const setHeight = (u: number) => {
    const at = d.place
    const spots: Place[] = [at]
    if (at.at === 'rack') {
      const units = p.racks.find((r) => r.id === at.rackId)?.units ?? 0
      if (Number.isInteger(u)) spots.unshift({ ...at, u: Math.floor(at.u) })
      if (u <= units && at.u + u - 1 > units) spots.push({ ...at, u: units - u + 1 })
    }
    const next = { ...d, u }
    const place = spots.find((s) => !placeProblem(p, next, s))
    setProblem(place ? '' : placeProblem(p, next, spots[spots.length - 1]))
    if (place) store.update((q) => resize(q, d.id, { u, place }))
  }
  const pl = d.place
  const where = pl.at === 'rack' ? 'rack:' + pl.rackId : pl.at === 'slot' ? 'slot:' + pl.parentId : 'off'
  const holders = Object.values(p.devices).filter((h) => h.holder && h.id !== d.id && !d.holder)
  const goTo = (v: string) => {
    const [at, id] = v.split(':')
    if (at === 'off') return tryFit({ place: { at: 'off', face: pl.face } })
    const place = at === 'slot' ? freeSlot(p, p.devices[id], d) : firstFree({ ...p, racks: p.racks.filter((r) => r.id === id) }, d)
    if (place) tryFit({ place }); else setProblem('There is no free space there.')
  }
  const rack = pl.at === 'rack' ? p.racks.find((r) => r.id === pl.rackId) : undefined
  const fromTop = rack?.numberFrom === 'top'
  return (
    <>
      <div className="grid">
        <Text label="Name" value={d.name} onChange={(v) => edit((t) => { t.name = v }, 'name')} />
        <Text label="Model" value={d.model} placeholder="Make and model, or your own build" onChange={(v) => edit((t) => { t.model = v }, 'model')} />
        <Pick label="Type" value={d.kind} options={KINDS.map((k) => [k.key, k.name] as const)} onChange={(v) => edit((t) => { t.kind = v })} />
        <Num label="Height" unit="U" min={0.5} max={60} step={0.5} exact value={d.u} onChange={setHeight} />
      </div>
      <h3>Position</h3>
      <div className="grid">
        <Pick label="Where" value={where} onChange={goTo} options={[['off', 'Off the rack'], ...p.racks.map((r) => ['rack:' + r.id, r.name] as const), ...holders.map((h) => ['slot:' + h.id, `In ${h.name}`] as const)]} />
        {pl.at === 'rack' && rack && <Num label="Lowest unit" min={1} max={rack.units} value={fromTop ? rack.units - Math.floor(pl.u) + 1 : Math.floor(pl.u)} onChange={(v) => tryFit({ place: { ...pl, u: (fromTop ? rack.units - v + 1 : v) + (pl.u % 1) } })} />}
        {pl.at === 'rack' && <Pick label="Starts" value={pl.u % 1 ? 'half' : 'whole'} options={[['whole', 'At the bottom of that unit'], ['half', 'Halfway up that unit']]} onChange={(v) => tryFit({ place: { ...pl, u: Math.floor(pl.u) + (v === 'half' ? 0.5 : 0) } })} />}
        {pl.at === 'slot' && <Num label="Slot" min={1} max={slotCount(p.devices[pl.parentId])} value={pl.slot + 1} onChange={(v) => tryFit({ place: { ...pl, slot: v - 1 } })} />}
        <Pick label="Its front faces" value={pl.face} options={ENDS} onChange={(face) => tryFit({ place: { ...pl, face } })} />
        <Num label="Depth" unit="mm" min={5} max={1500} value={Math.round(d.depth)} onChange={(v) => edit((t) => { t.depth = v }, 'depth')} />
        {pl.at === 'off' && <Num label="Width" unit="mm" min={30} max={1200} value={Math.round(d.offWidth)} onChange={(v) => edit((t) => { t.offWidth = v }, 'offw')} />}
      </div>
      {pl.at !== 'slot' && <Check label="Full depth (nothing else fits behind it)" value={d.fullDepth} onChange={(v) => tryFit({ fullDepth: v })} />}
      {problem && <p className="problem" role="alert">{problem}</p>}
      {kind.specs.length > 0 && <h3>Specs</h3>}
      <div className="grid">
        {kind.specs.map((s) => <Text key={s.key} label={s.label} options={s.options} value={d.specs[s.key] ?? ''} onChange={(v) => edit((t) => { t.specs[s.key] = v }, 'spec' + s.key)} />)}
      </div>
      <h3>Your own fields</h3>
      {d.fields.map((f) => (
        <div className="own" key={f.id}>
          <input aria-label="Field name" placeholder="Name" value={f.label} onChange={(e) => edit((t) => { t.fields.find((x) => x.id === f.id)!.label = e.target.value }, f.id)} />
          <input aria-label={`${f.label || 'Field'} value`} placeholder="Value" value={f.value} onChange={(e) => edit((t) => { t.fields.find((x) => x.id === f.id)!.value = e.target.value }, f.id + 'v')} />
          <button type="button" className="quiet" aria-label={`Remove field ${f.label}`} onClick={() => edit((t) => { t.fields = t.fields.filter((x) => x.id !== f.id) })}>Remove</button>
        </div>
      ))}
      <button type="button" onClick={() => edit((t) => { t.fields.push({ id: uid(), label: '', value: '' }) })}>Add a field</button>
      <label className="field wide notes"><span>Notes</span><textarea rows={4} value={d.notes} onChange={(e) => edit((t) => { t.notes = e.target.value }, 'notes')} /></label>
    </>
  )
}

function Ports({ p, d, edit, side, setSide }: { p: Project; d: Device; edit: Edit; side: Side; setSide: (s: Side) => void }) {
  const [n, setN] = useState(1)
  const [type, setType] = useState('rj45')
  const [speed, setSpeed] = useState('1 Gb')
  const [name, setName] = useState('')
  const [pins, setPins] = useState({ rows: 2, cols: 20 })
  const tidy = (t: Device, s: Side) => { const { w, h } = faceSize(p, d, s); tidyPorts(t, s, w, h) }
  const groups = [...new Set(d.ports.map((q) => q.group))].map((g) => d.ports.filter((q) => q.group === g))
  /** Change ports, then drop cables that lost an end and say so. */
  const cut = (fn: (t: Device) => void) => {
    const before = p.cables.length
    store.update((q) => { fn(q.devices[d.id]); numberJacks(q.devices[d.id]); pruneCables(q) })
    const gone = before - store.get().project.cables.length
    if (gone) store.toast(`Removed ${gone} cable${gone > 1 ? 's' : ''} that used those ports.`, { undo: true })
  }
  return (
    <>
      <form className="adder" onSubmit={(e) => { e.preventDefault(); edit((t) => { t.ports.push(...makePorts({ n, type, speed, pins, face: side, name: name.trim() || undefined })); tidy(t, side) }); setName('') }}>
        <div className="grid">
          <Num label="How many" min={1} max={96} value={n} onChange={setN} />
          <Pick label="Connector" value={type} options={TYPE_OPTIONS} onChange={(v) => { setType(v); setSpeed(startSpeed(v)) }} />
          <Speed type={type} value={speed} onChange={setSpeed} />
          {type === 'gpio' && <Pins value={pins} onChange={setPins} />}
          <Text label="Name" placeholder={portType(type).name} value={name} onChange={setName} />
          <Pick label="Side" value={side} options={SIDES} onChange={setSide} />
        </div>
        <button type="submit" className="primary">Add {n === 1 ? 'port' : `${n} ports`}</button>
      </form>
      <div className="row"><h3>Ports on this gear</h3><button type="button" onClick={() => edit((t) => { for (const [s] of SIDES) tidy(t, s) })}>Tidy up positions</button></div>
      {!groups.length && <p className="muted">No ports yet. Add some above, then drag them into place on the drawing.</p>}
      {groups.map((g) => <Group key={g[0].group} g={g} edit={edit} cut={cut} tidy={tidy} />)}
    </>
  )
}

function Pins({ value, onChange }: { value: { rows: number; cols: number }; onChange: (v: { rows: number; cols: number }) => void }) {
  return (
    <>
      <Num label="Pin rows" min={1} max={PINS_MAX.rows} value={value.rows} onChange={(rows) => onChange({ ...value, rows })} />
      <Num label="Pins per row" min={1} max={PINS_MAX.cols} value={value.cols} onChange={(cols) => onChange({ ...value, cols })} />
    </>
  )
}

/** USB ports choose a generation, which also sets their color; everything else takes any text. */
function Speed({ type, value, onChange }: { type: string; value: string; onChange: (v: string) => void }) {
  const family = portType(type).family
  if (family === 'card' || family === 'gpio') return null
  if (family !== 'usb') return <Text label="Speed" value={value} options={SPEEDS} onChange={onChange} />
  const known = USB_GENS.some(([k]) => k === value)
  return (
    <>
      <Pick<string> label="USB generation" value={known ? value : 'own'} options={[...USB_GENS, ['own', 'Something else']]} onChange={(v) => onChange(v === 'own' ? '' : v)} />
      {!known && <Text label="Speed" value={value} placeholder="Such as 3.2 Gen 2" onChange={onChange} />}
    </>
  )
}

function Group({ g, edit, cut, tidy }: { g: Port[]; edit: Edit; cut: (fn: (t: Device) => void) => void; tidy: (t: Device, s: Side) => void }) {
  const a = g[0]
  const each = (fn: (q: Port) => void, key = '') => edit((t) => t.ports.forEach((q) => { if (q.group === a.group) fn(q) }), key && a.group + key)
  const setCount = (n: number) => cut((t) => {
    if (n < g.length) { const drop = new Set(g.slice(n).map((q) => q.id)); t.ports = t.ports.filter((q) => !drop.has(q.id)) }
    else {
      const base = a.name.replace(/ \d+$/, '')
      const at = t.ports.findLastIndex((q) => q.group === a.group) + 1
      t.ports.splice(at, 0, ...makePorts({ n: n - g.length, type: a.type, speed: a.speed, face: a.face, power: a.power, pins: a.pins, name: base }, g.length + 1).map((q) => ({ ...q, group: a.group, multi: a.multi, customType: a.customType })))
    }
    tidy(t, a.face)
  })
  return (
    <details className="card">
      <summary><strong>{g.length} x {typeName(a)}</strong> <span className="muted">{[a.speed, a.face, g.length === 1 ? a.name : `${a.name} to ${g[g.length - 1].name}`].filter(Boolean).join(', ')}</span></summary>
      <div className="grid">
        <Num label="How many" min={1} max={96} value={g.length} onChange={setCount} />
        <Pick label="Connector" value={a.type} options={TYPE_OPTIONS} onChange={(v) => each((q) => { if (portType(q.type).family !== portType(v).family) q.speed = startSpeed(v); q.type = v; q.power = portType(v).power ?? ''; if (v === 'gpio') { q.pins ??= { rows: 2, cols: 20 }; q.multi = true } else delete q.pins })} />
        {a.type === 'custom' && <Text label="Connector name" value={a.customType} onChange={(v) => each((q) => { q.customType = v }, 'ct')} />}
        <Speed type={a.type} value={a.speed} onChange={(v) => each((q) => { q.speed = v }, 'sp')} />
        {a.type === 'gpio' && a.pins && <Pins value={a.pins} onChange={(v) => each((q) => { q.pins = { ...v } }, 'pins')} />}
        <Pick label="Side" value={a.face} options={SIDES} onChange={(v) => edit((t) => { t.ports.forEach((q) => { if (q.group === a.group) q.face = v }); tidy(t, v) })} />
        <Pick<PowerRole> label="Power" value={a.power} options={[['', 'Does not carry power'], ['in', 'Takes power'], ['out', 'Supplies power']]} onChange={(v) => each((q) => { q.power = v })} />
      </div>
      <Check label="Allow several cables per port" value={a.multi} onChange={(v) => each((q) => { q.multi = v })} />
      <h4>Port names</h4>
      <div className="names">
        {g.map((q) => (
          <span key={q.id}>
            <input aria-label={`Name of ${q.name}`} value={q.name} onChange={(e) => edit((t) => { t.ports.find((x) => x.id === q.id)!.name = e.target.value }, q.id)} />
            <button type="button" className="quiet" aria-label={`Remove ${q.name}`} onClick={() => cut((t) => { t.ports = t.ports.filter((x) => x.id !== q.id) })}>×</button>
          </span>
        ))}
      </div>
      <button type="button" className="danger" onClick={() => cut((t) => { t.ports = t.ports.filter((x) => x.group !== a.group) })}>Remove {g.length === 1 ? 'this port' : `these ${g.length} ports`}</button>
    </details>
  )
}

function DrivesTab({ d, edit, setSide }: { d: Device; edit: Edit; setSide: (s: End) => void }) {
  const [at, setAt] = useState(0)
  const v = d.drives
  if (!v) return (
    <>
      <p className="muted">Give this gear a grid of drive bays, then describe each drive.</p>
      <button type="button" className="primary" onClick={() => { setSide('front'); edit((t) => { t.drives = { region: { x: 0.4, y: 0.08, w: 0.55, h: 0.84 }, face: 'front', rows: 1, cols: 4, upright: false, bays: Array.from({ length: 4 }, () => makeDrive()) } }) }}>Add drive bays</button>
    </>
  )
  const i = Math.min(at, v.bays.length - 1), b = v.bays[i]
  const resize = (rows: number, cols: number) => {
    const lost = v.bays.some((x, n) => x.filled && (Math.floor(n / v.cols) >= rows || n % v.cols >= cols))
    edit((t) => { const o = t.drives!; t.drives = { ...o, rows, cols, bays: Array.from({ length: rows * cols }, (_, n) => { const r = Math.floor(n / cols), c = n % cols; return r < o.rows && c < o.cols ? o.bays[r * o.cols + c] : makeDrive() }) } })
    if (lost) store.toast('Some filled bays were removed.', { undo: true })
  }
  const bay = (fn: (x: typeof b) => void, key = '') => edit((t) => fn(t.drives!.bays[i]), key && `bay${i}${key}`)
  const copyTo = (all: boolean) => edit((t) => { t.drives!.bays = t.drives!.bays.map((x) => (all || !x.filled ? { ...b, filled: true, serial: x === t.drives!.bays[i] ? b.serial : '' } : x)) })
  const filled = v.bays.filter((x) => x.filled).length
  return (
    <>
      <div className="grid">
        <Num label="Rows" min={1} max={24} value={v.rows} onChange={(n) => resize(n, v.cols)} />
        <Num label="Columns" min={1} max={24} value={v.cols} onChange={(n) => resize(v.rows, n)} />
        <Pick label="Side" value={v.face} options={ENDS} onChange={(f) => { edit((t) => { t.drives!.face = f }); setSide(f) }} />
        <Pick label="Drives sit" value={v.upright ? 'up' : 'flat'} options={[['flat', 'Flat'], ['up', 'Upright']]} onChange={(x) => edit((t) => { t.drives!.upright = x === 'up' })} />
      </div>
      <p className="muted">{filled} of {v.bays.length} bays filled, {rawTb([d]).toLocaleString()} TB raw. Drag or resize the bays on the drawing.</p>
      <div className="bays" style={{ gridTemplateColumns: `repeat(${v.cols}, minmax(22px, 1fr))` }}>
        {v.bays.map((x, n) => <button key={n} type="button" aria-pressed={n === i} className={x.filled ? 'full' : ''} style={x.color && x.filled ? { borderLeftColor: x.color } : undefined} aria-label={`Bay ${n + 1}, ${x.filled ? x.label || `${x.tb} TB` : 'empty'}`} onClick={() => setAt(n)}>{x.filled ? x.label || x.tb || '•' : n + 1}</button>)}
      </div>
      <h3>Bay {i + 1}</h3>
      <Check label="Drive installed" value={b.filled} onChange={(x) => bay((t) => { t.filled = x })} />
      <div className="grid">
        <Num label="Capacity" unit="TB" min={0} max={100000} step={0.01} value={b.tb} onChange={(x) => bay((t) => { t.tb = x; t.filled = true }, 'tb')} />
        <Text label="Model" value={b.model} onChange={(x) => bay((t) => { t.model = x; t.filled = true }, 'm')} />
        <Text label="Kind" value={b.media} options={['HDD', 'SSD', 'NVMe', 'Tape']} onChange={(x) => bay((t) => { t.media = x }, 'k')} />
        <Text label="Interface" value={b.iface} options={['SATA', 'SAS', 'NVMe', 'U.2', 'IDE']} onChange={(x) => bay((t) => { t.iface = x }, 'i')} />
        <Text label="Pool or array" value={b.pool} onChange={(x) => bay((t) => { t.pool = x }, 'p')} />
        <Text label="Serial number" value={b.serial} onChange={(x) => bay((t) => { t.serial = x }, 's')} />
        <Text label="Label on the drawing" placeholder="Shows capacity if empty" value={b.label} onChange={(x) => bay((t) => { t.label = x }, 'l')} />
        <Num label="Power, added to the gear" unit="W" min={0} max={1000} step={0.1} value={b.watts} onChange={(x) => bay((t) => { t.watts = x }, 'w')} />
        <Color label="Color" value={b.color} onChange={(x) => bay((t) => { t.color = x }, 'c')} />
      </div>
      <div className="row">
        <button type="button" onClick={() => copyTo(false)}>Copy to empty bays</button>
        <button type="button" onClick={() => copyTo(true)}>Copy to all bays</button>
        <button type="button" className="danger" onClick={() => { edit((t) => { t.drives = null }); store.toast('Removed the drive bays.', { undo: true }) }}>Remove bays</button>
      </div>
    </>
  )
}

function Slots({ p, d, edit, onSelect }: { p: Project; d: Device; edit: Edit; onSelect: (id: string) => void }) {
  const [problem, setProblem] = useState('')
  const h = d.holder
  if (d.place.at === 'slot') return <p className="muted">This gear already sits in a slot, so it cannot hold other gear.</p>
  if (!h) return (
    <>
      <p className="muted">Turn this into a mount or shelf. Each slot holds a complete device with its own specs, ports and power.</p>
      <button type="button" className="primary" onClick={() => edit((t) => { t.holder = { region: { x: 0.045, y: 0.05, w: 0.91, h: 0.9 }, rows: 1, cols: [1, 1, 1], frame: '#23282c' } })}>Add slots</button>
    </>
  )
  const kids = childrenOf(p, d.id)
  const resize = (rows: number, cols: number) => {
    const why = resizeHolder(structuredClone(p), d.id, rows, cols)
    setProblem(why)
    if (!why) store.update((q) => { resizeHolder(q, d.id, rows, cols) })
  }
  const addHere = (slot: number) => {
    const c = makeDevice('sbc', { place: { at: 'slot', parentId: d.id, slot, face: 'front' } })
    tidyAll(p, c)
    store.update((q) => { q.devices[c.id] = c })
    onSelect(c.id)
  }
  return (
    <>
      <div className="grid">
        <Num label="Slots across" min={1} max={24} value={h.cols.length} onChange={(n) => resize(h.rows, n)} />
        <Num label="Rows" min={1} max={12} value={h.rows} onChange={(n) => resize(n, h.cols.length)} />
      </div>
      {problem && <p className="problem" role="alert">{problem}</p>}
      {h.cols.length > 1 && <><h3>Relative widths</h3><div className="grid tight">{h.cols.map((c, i) => <Num key={i} label={`Column ${i + 1}`} min={0.1} max={20} step={0.1} value={c} onChange={(n) => edit((t) => { t.holder!.cols[i] = n }, 'col' + i)} />)}</div></>}
      <h3>What is in each slot</h3>
      <ul className="slots">
        {Array.from({ length: slotCount(d) }, (_, s) => {
          const k = kids.find((c) => c.place.at === 'slot' && c.place.slot === s)
          return <li key={s}><span className="muted">Slot {s + 1}</span>{k ? <button type="button" onClick={() => onSelect(k.id)}>{k.name}</button> : <button type="button" className="quiet" onClick={() => addHere(s)}>Add gear</button>}</li>
        })}
      </ul>
      <p className="muted">You can also drag gear straight into a slot.</p>
      <Color label="Frame color" value={h.frame} onChange={(v) => edit((t) => { t.holder!.frame = v }, 'frame')} />
      <button type="button" className="danger" onClick={() => { if (kids.length) setProblem('Move or delete the gear in the slots first.'); else edit((t) => { t.holder = null }) }}>Remove slots</button>
    </>
  )
}

function PowerTab({ p, d, edit }: { p: Project; d: Device; edit: Edit }) {
  const own = ownPower(p, d), load = supplyLoads(p).get(d.id)
  const cap = d.power.capacity
  const set = (k: keyof Device['power']) => (v: number) => edit((t) => { t.power[k] = v }, 'pw' + k)
  return (
    <>
      <div className="grid">
        <Num label="Draw when idle" unit="W" step={0.1} value={d.power.idle} onChange={set('idle')} />
        <Num label="Draw at full load" unit="W" step={0.1} value={d.power.max} onChange={set('max')} />
        <Num label={kindOf(d.kind).supply ? 'Can supply' : 'Power supply rating'} unit="W" value={cap} onChange={set('capacity')} />
      </div>
      <p>{d.name} draws {watts(own.idle)} idle and {watts(own.max)} at full load{d.drives ? ', drives included' : ''}.</p>
      {load && <p>{load.fed ? `It feeds ${load.fed} connected device${load.fed > 1 ? 's' : ''}. ` : kindOf(d.kind).supply ? 'Nothing is plugged into it yet. Connect power cables on the Cables page to see its load. ' : ''}{load.load.max > 0 && `Highest load ${watts(load.load.max)}${cap ? ` of ${watts(cap)}` : ''}.`}</p>}
      {!!load && cap > 0 && load.load.max > cap && <p className="problem" role="alert">Overloaded at full load by {watts(load.load.max - cap)}.</p>}
      {d.power.max > 0 && d.power.max < d.power.idle && <p className="problem">Full load is lower than idle, so idle is used for both.</p>}
    </>
  )
}

function Look({ d, edit, side, picked, setPicked }: { d: Device; edit: Edit; side: Side; picked: string; setPicked: (k: string) => void }) {
  return (
    <>
      <Color label="Panel color" value={d.color} onChange={(v) => edit((t) => { t.color = v }, 'color')} />
      <Color label="Label color" value={d.textColor} onChange={(v) => edit((t) => { t.textColor = v }, 'tc')} />
      <div className="grid">
        <Pick label="Finish" value={d.finish} options={[['plain', 'Plain'], ['brushed', 'Brushed metal'], ['mesh', 'Perforated']]} onChange={(v) => edit((t) => { t.finish = v })} />
        <Num label="Label size" unit="mm" min={3} max={60} step={0.5} value={d.label.size} onChange={(v) => edit((t) => { t.label.size = v }, 'ls')} />
      </div>
      <Check label="Show the name" value={d.label.show} onChange={(v) => edit((t) => { t.label.show = v })} />
      <Check label="Show the model under it" value={d.label.model} onChange={(v) => edit((t) => { t.label.model = v })} />
      <h3>Add to the {side}{side === 'left' || side === 'right' ? ' side' : ''}</h3>
      <div className="chips">{DECOR.map(([k, n]) => <button key={k} type="button" onClick={() => { const x = makeDecor(k, side); edit((t) => { t.decor.push(x) }); setPicked('decor:' + x.id) }}>{n}</button>)}</div>
      <p className="muted">Drag parts on the drawing to place them. Pull the corner to resize.</p>
      {d.decor.filter((x) => x.face === side).map((x) => {
        const change = (fn: (y: typeof x) => void, key: string) => edit((t) => fn(t.decor.find((y) => y.id === x.id)!), x.id + key)
        return (
          <details className="card" key={x.id} open={picked === 'decor:' + x.id}>
            <summary onClick={(e) => { e.preventDefault(); setPicked(picked === 'decor:' + x.id ? '' : 'decor:' + x.id) }}><strong>{DECOR.find(([k]) => k === x.type)![1]}</strong> <span className="muted">{x.text}</span></summary>
            {['text', 'screen', 'block'].includes(x.type) && <div className="grid"><Text label="Text" value={x.text} onChange={(v) => change((y) => { y.text = v }, 't')} /></div>}
            <Color label="Color" value={x.color} onChange={(v) => change((y) => { y.color = v }, 'c')} />
            <button type="button" className="danger" onClick={() => edit((t) => { t.decor = t.decor.filter((y) => y.id !== x.id) })}>Remove</button>
          </details>
        )
      })}
    </>
  )
}
