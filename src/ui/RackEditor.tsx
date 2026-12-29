import { useState } from 'react'
import { RACK_10, RACK_19 } from '../model/catalog'
import { list, rackOf, rawTb, removeDevice, tallest, totalPower, watts } from '../model/rules'
import type { Project, Rack } from '../model/types'
import { store } from '../store'
import { Color, Num, Pick, Text } from './fields'

export function RackEditor({ project: p, rack: r, onClose }: { project: Project; rack: Rack; onClose: () => void }) {
  const [problem, setProblem] = useState('')
  const edit = (fn: (r: Rack) => void, key = '') => store.update((q) => { const t = q.racks.find((x) => x.id === r.id); if (t) fn(t) }, key && r.id + key)
  const inside = list(p).filter((d) => rackOf(p, d) === r.id)
  const mounted = inside.filter((d) => d.place.at === 'rack')
  const used = new Set(mounted.flatMap((d) => (d.place.at === 'rack' ? Array.from({ length: d.u }, (_, i) => (d.place as { u: number }).u + i) : []))).size
  const i = p.racks.findIndex((x) => x.id === r.id)
  const shift = (by: number) => store.update((q) => { const [x] = q.racks.splice(i, 1); q.racks.splice(i + by, 0, x) })
  const power = totalPower(p, inside)
  const tb = rawTb(inside)
  const preset = r.width === RACK_19 ? '19' : r.width === RACK_10 ? '10' : 'own'
  return (
    <aside className="drawer" aria-label={`Edit ${r.name}`}>
      <header><h2>{r.name}</h2><button type="button" className="quiet" onClick={onClose}>Close</button></header>
      <div className="drawer-body">
        <dl className="facts">
          <div><dt>Free</dt><dd>{r.units - used} of {r.units}U</dd></div>
          <div><dt>Idle</dt><dd>{watts(power.idle)}</dd></div>
          <div><dt>Full load</dt><dd>{watts(power.max)}</dd></div>
          {tb > 0 && <div><dt>Raw storage</dt><dd>{tb.toLocaleString()} TB</dd></div>}
        </dl>
        <div className="grid">
          <Text label="Name" value={r.name} onChange={(v) => edit((t) => { t.name = v }, 'n')} />
          <Num label="Height" unit="U" min={1} max={60} value={r.units} onChange={(v) => { const low = tallest(p, r.id); if (mounted.length && v < low) setProblem(`Gear reaches unit ${low}. Move it down first.`); else { setProblem(''); edit((t) => { t.units = v }) } }} />
          <Pick label="Width" value={preset} options={[['19', '19 inch'], ['10', '10 inch'], ['own', 'Custom']]} onChange={(v) => edit((t) => { t.width = v === '19' ? RACK_19 : v === '10' ? RACK_10 : 400 })} />
          {preset === 'own' && <Num label="Width" unit="mm" min={80} max={1200} step={0.1} value={r.width} onChange={(v) => edit((t) => { t.width = v }, 'w')} />}
          <Num label="Depth" unit="mm" min={80} max={1500} value={Math.round(r.depth)} onChange={(v) => edit((t) => { t.depth = v }, 'd')} />
          <Pick label="Unit 1 is at the" value={r.numberFrom} options={[['bottom', 'Bottom'], ['top', 'Top']]} onChange={(v) => edit((t) => { t.numberFrom = v })} />
          <Text label="Location" value={r.location} onChange={(v) => edit((t) => { t.location = v }, 'l')} />
        </div>
        {problem && <p className="problem" role="alert">{problem}</p>}
        <Color label="Frame color" value={r.color} onChange={(v) => edit((t) => { t.color = v }, 'c')} />
        <label className="field wide notes"><span>Notes</span><textarea rows={4} value={r.notes} onChange={(e) => edit((t) => { t.notes = e.target.value }, 'notes')} /></label>
        <div className="row">
          <button type="button" disabled={i === 0} onClick={() => shift(-1)}>Move left</button>
          <button type="button" disabled={i === p.racks.length - 1} onClick={() => shift(1)}>Move right</button>
        </div>
      </div>
      <footer><button type="button" className="danger" onClick={() => {
        store.update((q) => { for (const d of mounted) removeDevice(q, d.id); q.racks = q.racks.filter((x) => x.id !== r.id) })
        store.toast(`Deleted ${r.name}${inside.length ? ` and ${inside.length} item${inside.length > 1 ? 's' : ''} in it` : ''}.`, { undo: true })
        onClose()
      }}>Delete rack</button></footer>
    </aside>
  )
}
