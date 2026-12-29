import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as RPointer } from 'react'
import { KINDS, U } from '../model/catalog'
import { faceSize, FRAME, layout, seen, tidyAll, type FaceBox, type Layout, type Routing } from '../model/layout'
import { copyBundle, makeDevice, makeRack } from '../model/make'
import { firstFree, fits, list, placeProblem, settles } from '../model/rules'
import { exampleProject } from '../model/example'
import type { Bundle, End, Place, Project, Side, View } from '../model/types'
import { store, useStore } from '../store'
import { deleteDevice, DeviceEditor, duplicateDevice, freeSlot } from './DeviceEditor'
import { Check, Seg, VIEWS } from './fields'
import { Face } from './Face'
import { RackEditor } from './RackEditor'
import { Stage, type Ghost } from './Stage'
import { useZoom } from './useZoom'

type Sel = { type: 'device' | 'rack'; id: string } | null
interface Drag { bundle: Bundle; fresh: boolean; side: Side; grabX: number; grabY: number; x0: number; y0: number; active: boolean; px: number; py: number; place: Place | null; ghost: Ghost | null }

const other = (s: End): End => (s === 'front' ? 'rear' : 'front')
const isEnd = (s: Side): s is End => s === 'front' || s === 'rear'

/** What would happen if the drag ended at stage point (x, y). */
function aim(p: Project, l: Layout, g: Drag, x: number, y: number): { place: Place | null; ghost: Ghost | null } {
  const d = g.bundle.root
  const text = (why: string) => why || d.name
  if (!d.holder) {
    const s = l.slots.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)
    if (s) {
      const face: End = !isEnd(g.side) ? d.place.face : s.side === g.side ? 'front' : 'rear'
      const place: Place = { at: 'slot', parentId: s.parentId, slot: s.slot, face }
      const why = placeProblem(p, d, place)
      return { place: why ? null : place, ghost: { x: s.x, y: s.y, w: s.w, h: s.h, ok: !why, text: text(why) } }
    }
  }
  const c = l.columns.find((k) => x >= k.x - FRAME - 45 && x <= k.right + FRAME + 45)
  if (!c) return { place: null, ghost: null }
  // From the side, gear keeps facing the way it did.
  const face: End = !isEnd(c.side) || !isEnd(g.side) ? d.place.face : g.side === 'front' ? c.side : other(c.side)
  if (!isEnd(c.side)) {
    const mount = l.faces.find((f) => l.columns[f.column] === c && f.device.holder && f.device.id !== d.id && x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h)
    const slot = mount && freeSlot(p, mount.device, d)
    if (mount && slot) return { place: slot, ghost: { x: mount.x, y: mount.y, w: mount.w, h: mount.h, ok: true, text: `Slot ${slot.at === 'slot' ? slot.slot + 1 : ''}` } }
  }
  if (!c.rack) return { place: { at: 'off', face }, ghost: { x: c.x - FRAME, y: c.y - 4, w: c.w + FRAME * 2, h: c.h + 4 + FRAME, ok: true, text: 'Keep off the rack' } }
  const rack = c.rack
  const low = (l.floor - (y - g.grabY)) / U - d.u + 1
  const near = (step: number): Place & { at: 'rack' } => ({ at: 'rack', rackId: rack.id, u: Math.min(Math.max(1, Math.round(low / step) * step), Math.max(1, rack.units - d.u + 1)), face })
  // Whole-unit gear snaps to whole units, or into a gap that half-unit gear has left.
  const whole = near(Number.isInteger(d.u) ? 1 : 0.5), gap = near(0.5)
  const place = !fits(p, d, whole) && settles(p, d, gap) ? gap : whole
  const u = place.u
  const why = placeProblem(p, d, place)
  return { place: why ? null : place, ghost: { x: c.x, y: l.floor - (u + d.u - 1) * U, w: c.w, h: d.u * U, ok: !why, text: text(why) } }
}

export function RacksPage({ project: p, routing }: { project: Project; routing: Routing }) {
  const templates = useStore((s) => s.templates)
  const [view, setView] = useState<View>('front')
  const [wires, setWires] = useState(false)
  const [sel, setSel] = useState<Sel>(null)
  const [palette, setPalette] = useState(false)
  const [drag, setDrag] = useState<Drag | null>(null)
  const l = useMemo(() => layout(p, view), [p, view])
  const z = useZoom(l.w, l.h)
  const svg = useRef<SVGSVGElement>(null)
  const live = useRef({ p, l }); live.current = { p, l }

  useEffect(() => setSel(null), [p.id])
  const device = sel?.type === 'device' ? p.devices[sel.id] : undefined
  const rack = sel?.type === 'rack' ? p.racks.find((r) => r.id === sel.id) : undefined
  const pick = (id: string | null) => setSel(id ? { type: 'device', id } : null)

  const commit = (b: Bundle, place: Place, fresh: boolean) => {
    if (fresh) {
      b.root.place = place
      if (place.at === 'slot') {
        // Refit a new device's face to the slot it lands in.
        const s = faceSize({ ...live.current.p, devices: { ...live.current.p.devices, [b.root.id]: b.root } }, b.root)
        b.root.label = { ...b.root.label, x: 0.05, y: Math.min(0.5, 10 / s.h), size: Math.min(b.root.label.size, 8) }
        tidyAll(live.current.p, b.root)
      }
      store.update((q) => { for (const d of [b.root, ...b.children]) q.devices[d.id] = d })
    } else store.update((q) => { q.devices[b.root.id].place = place })
    pick(b.root.id)
  }

  /** Click or keyboard: put new gear in the first sensible spot. */
  const addNow = (b: Bundle) => {
    const cur = live.current.p
    const target = device?.holder ? device : device?.place.at === 'slot' ? cur.devices[device.place.parentId] : undefined
    const near = rack?.id ?? (device?.place.at === 'rack' ? device.place.rackId : undefined)
    const loose = b.root.kind === 'outlet'
    const place = freeSlot(cur, target, b.root) ?? (loose ? null : firstFree(cur, b.root, near))
    if (!place && !loose) store.toast('No free space in your racks, so it is off the rack for now.')
    commit(b, place ?? { at: 'off', face: 'front' }, true)
    setPalette(false)
  }

  const start = (e: RPointer, bundle: Bundle, fresh: boolean, face?: FaceBox) => {
    if (e.button !== 0) return
    let grabX = 0, grabY = (bundle.root.u * U) / 2
    const toStage = (x: number, y: number) => {
      const m = svg.current?.getScreenCTM()
      return m ? new DOMPoint(x, y).matrixTransform(m.inverse()) : null
    }
    if (face && !face.parentId) { const q = toStage(e.clientX, e.clientY); if (q && l.columns[face.column].rack) { grabX = q.x - face.x; grabY = q.y - face.y } }
    let g: Drag = { bundle, fresh, side: face?.side ?? 'front', grabX, grabY, x0: e.clientX, y0: e.clientY, active: false, px: 0, py: 0, place: null, ghost: null }
    const pointer = e.pointerId
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return
      if (!g.active && Math.hypot(ev.clientX - g.x0, ev.clientY - g.y0) < 5) return
      ev.preventDefault()
      const el = z.box.current
      let hit: Pick<Drag, 'place' | 'ghost'> = { place: null, ghost: null }
      if (el) {
        const r = el.getBoundingClientRect()
        const inside = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom
        if (inside) {
          if (ev.clientX > r.right - 30) el.scrollLeft += 14; else if (ev.clientX < r.left + 30) el.scrollLeft -= 14
          if (ev.clientY > r.bottom - 30) el.scrollTop += 14; else if (ev.clientY < r.top + 30) el.scrollTop -= 14
          const q = toStage(ev.clientX, ev.clientY)
          if (q) hit = aim(live.current.p, live.current.l, g, q.x, q.y)
        }
      }
      g = { ...g, active: true, px: ev.clientX, py: ev.clientY, ...hit }
      setDrag(g)
    }
    const stop = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', stop); window.removeEventListener('keydown', esc); setDrag(null) }
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return
      stop()
      if (!g.active) { if (!fresh) pick(bundle.root.id); return }
      if (g.place) commit(g.bundle, g.place, fresh)
      else if (g.ghost && !g.ghost.ok) store.toast(g.ghost.text)
    }
    const esc = (ev: globalThis.KeyboardEvent) => { if (ev.key === 'Escape') stop() }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', stop); window.addEventListener('keydown', esc)
  }

  const onKey = (e: KeyboardEvent, d: { id: string }) => {
    const t = p.devices[d.id]
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(d.id) }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteDevice(p, d.id); setSel(null) }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); pick(duplicateDevice(p, d.id)) }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      if (t.place.at !== 'rack') return
      // Jump over anything in the way.
      const by = e.key === 'ArrowUp' ? 0.5 : -0.5
      const r = p.racks.find((x) => x.id === (t.place as { rackId: string }).rackId)!
      for (let u = t.place.u + by; u >= 1 && u + t.u - 1 <= r.units; u += by) {
        const place = { ...t.place, u }
        if (settles(p, t, place)) { store.update((q) => { q.devices[t.id].place = place }, 'nudge' + t.id); pick(t.id); return }
      }
    }
  }

  const bundles = (k: string): Bundle => ({ root: makeDevice(k), children: [] })
  const empty = !list(p).length

  return (
    <div className="page racks">
      <aside className={palette ? 'palette open' : 'palette'} aria-label="Add gear">
        <div className="row"><h2>Add gear</h2><button type="button" className="quiet only-small" onClick={() => setPalette(false)}>Close</button></div>
        <p className="muted">Drag into a rack or slot, or click to add. Everything can be changed after.</p>
        {templates.length > 0 && <>
          <h3>My gear</h3>
          <ul className="gear-list">
            {templates.map((t) => (
              <li key={t.id}>
                <PaletteItem name={t.name} hint={t.bundle.root.model || `${t.bundle.root.u}U`} make={() => copyBundle(t.bundle)} onDrag={start} onAdd={addNow} />
                <button type="button" className="quiet" aria-label={`Remove ${t.name} from My gear`} onClick={() => store.setTemplates(templates.filter((x) => x.id !== t.id))}>×</button>
              </li>
            ))}
          </ul>
          <h3>Start from</h3>
        </>}
        <ul className="gear-list">{KINDS.map((k) => <li key={k.key}><PaletteItem name={k.name} hint={k.hint} make={() => bundles(k.key)} onDrag={start} onAdd={addNow} /></li>)}</ul>
      </aside>

      <section className="work">
        <div className="toolbar">
          <button type="button" className="primary only-small" onClick={() => setPalette(true)}>Add gear</button>
          <button type="button" onClick={() => { const r = makeRack({ name: `Rack ${p.racks.length + 1}` }); store.update((q) => { q.racks.push(r) }); setSel({ type: 'rack', id: r.id }) }}>Add rack</button>
          <Seg label="Side shown" value={view} onChange={setView} options={VIEWS} />
          <Check label="Show cables and wireless" value={wires} onChange={setWires} />
          <ZoomButtons z={z} />
        </div>
        <div className="canvas" ref={z.box} onPointerDown={(e) => { if (e.target === e.currentTarget) setSel(null) }}>
          <Stage
            project={p} layout={l} zoom={z.zoom} svgRef={svg} routing={routing} cables={wires} selectedDevice={device?.id} selectedRack={rack?.id}
            onDeviceDown={(e, f) => start(e, { root: f.device, children: [] }, false, f)} onDeviceKey={onKey}
            onRack={(id) => setSel({ type: 'rack', id })} onEmpty={() => setSel(null)} ghost={drag?.ghost} dragging={drag && !drag.fresh ? drag.bundle.root.id : undefined}
          />
          {empty && <div className="welcome"><p><strong>Start with your own gear.</strong> Drag something from the list into the rack, or look at a finished setup first.</p><button type="button" onClick={() => store.create(exampleProject())}>Open the example</button></div>}
        </div>
      </section>

      {device && <DeviceEditor key={device.id} project={p} device={device} onClose={() => setSel(null)} onSelect={pick} />}
      {rack && <RackEditor key={rack.id} project={p} rack={rack} onClose={() => setSel(null)} />}
      {drag?.active && <DragImage g={drag} zoom={z.zoom} />}
    </div>
  )
}

function DragImage({ g, zoom }: { g: Drag; zoom: number }) {
  const d = g.bundle.root
  const w = d.place.at === 'rack' || d.offWidth === 220 ? 482 : d.offWidth, h = d.u * U
  const k = Math.min(zoom, 260 / w)
  return <svg className="drag-image" width={w * k} height={h * k} viewBox={`0 0 ${w} ${h}`} style={{ left: g.px + 12, top: g.py + 12 }}><Face device={{ ...d, id: 'drag' }} side={g.fresh || !isEnd(g.side) ? 'front' : seen(d, g.side === 'front' ? d.place.face : other(d.place.face))} w={w} h={h} /></svg>
}

function PaletteItem({ name, hint, make, onDrag, onAdd }: { name: string; hint: string; make: () => Bundle; onDrag: (e: RPointer, b: Bundle, fresh: boolean) => void; onAdd: (b: Bundle) => void }) {
  const at = useRef<[number, number]>([0, 0])
  return (
    <button type="button" className="gear-item"
      onPointerDown={(e) => { at.current = [e.clientX, e.clientY]; if (e.pointerType === 'mouse') onDrag(e, make(), true) }}
      onClick={(e) => { if (e.detail === 0 || Math.hypot(e.clientX - at.current[0], e.clientY - at.current[1]) < 5) onAdd(make()) }}>
      <strong>{name}</strong><span>{hint}</span>
    </button>
  )
}

export function ZoomButtons({ z }: { z: { zoom: number; zoomIn: () => void; zoomOut: () => void; fit: () => void } }) {
  return (
    <div className="zoom">
      <button type="button" aria-label="Zoom out" onClick={z.zoomOut}>−</button>
      <span>{Math.round(z.zoom * 100)}%</span>
      <button type="button" aria-label="Zoom in" onClick={z.zoomIn}>+</button>
      <button type="button" onClick={z.fit}>Fit</button>
    </div>
  )
}
