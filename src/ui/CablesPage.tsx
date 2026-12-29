import { useEffect, useMemo, useRef, useState } from 'react'
import { CABLE_TYPES } from '../model/catalog'
import { layout, type Routing } from '../model/layout'
import { uid } from '../model/make'
import { cableDefaults, checkCable, connectProblem, list, portIndex, rackOf, typeName, type PortRef } from '../model/rules'
import type { Cable, Project, View } from '../model/types'
import { store } from '../store'
import { Color, Seg, Text, VIEWS } from './fields'
import { ZoomButtons } from './RacksPage'
import { Stage } from './Stage'
import { useZoom } from './useZoom'

export function CablesPage({ project: p, routing, setRouting }: { project: Project; routing: Routing; setRouting: (r: Routing) => void }) {
  const [view, setView] = useState<View>(() => (list(p).some((d) => d.ports.some((q) => q.face === 'left' || q.face === 'right')) ? 'all' : 'both'))
  const [pending, setPending] = useState<string | null>(null)
  const [sel, setSel] = useState('')
  const [query, setQuery] = useState('')
  const [onlyBad, setOnlyBad] = useState(false)
  const [adding, setAdding] = useState(false)
  const l = useMemo(() => layout(p, view, true), [p, view])
  const z = useZoom(l.w, l.h)
  const idx = useMemo(() => portIndex(p), [p])
  const ends = useRef(new Map<string, HTMLLIElement>())
  useEffect(() => { setPending(null); setSel('') }, [p.id])
  useEffect(() => { ends.current.get(sel)?.scrollIntoView({ block: 'nearest' }) }, [sel])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setPending(null); setSel('') } }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])

  const connect = (a: string, b: string): string => {
    const why = connectProblem(p, a, b)
    if (why) return why
    const c: Cable = { id: uid(), a, b, length: '', label: '', notes: '', ...cableDefaults(idx.get(a)!.port, idx.get(b)!.port) }
    store.update((q) => { q.cables.push(c) })
    setPending(null); setSel(c.id); setQuery(''); setOnlyBad(false); setAdding(false)
    return ''
  }
  const onPort = (id: string) => {
    if (pending === id) return setPending(null)
    if (pending) { const why = connect(pending, id); if (why) store.toast(why); return }
    const used = p.cables.find((c) => c.a === id || c.b === id)
    if (used && !idx.get(id)!.port.multi) return setSel(used.id)
    setSel(''); setPending(id)
  }
  const from = pending ? idx.get(pending) : undefined
  const poor = useMemo(() => new Set(from ? [...idx.values()].filter((r) => checkCable(from.port, r.port).some((f) => f.level === 'warn')).map((r) => r.port.id) : []), [from, idx])

  const rows = p.cables.map((c) => {
    const a = idx.get(c.a)!, b = idx.get(c.b)!
    return { c, a, b, found: checkCable(a.port, b.port) }
  })
  const bad = rows.filter((r) => r.found.some((f) => f.level === 'warn')).length
  const q = query.trim().toLowerCase()
  const shown = rows.filter((r) => (!onlyBad || r.found.some((f) => f.level === 'warn')) && (!q || [r.c.label, r.c.type, r.c.length, r.c.notes, r.a.device.name, r.a.port.name, r.b.device.name, r.b.port.name].join(' ').toLowerCase().includes(q)))
  const say = (r: PortRef) => `${r.device.name}: ${r.port.name}`

  return (
    <div className="page cabling">
      <section className="work">
        <div className="toolbar">
          <Seg label="Side shown" value={view} onChange={setView} options={VIEWS} />
          <Seg label="Cable style" value={routing} onChange={setRouting} options={[['tidy', 'Tidy'], ['loose', 'Loose']]} />
          <ZoomButtons z={z} />
        </div>
        <p className="guide" role="status">{from ? <>From <strong>{say(from)}</strong>. Now click the port at the other end. <button type="button" className="quiet" onClick={() => setPending(null)}>Cancel</button></> : 'Click a port, then the port it goes to.'}</p>
        <div className="canvas" ref={z.box}>
          <Stage project={p} layout={l} zoom={z.zoom} cables routing={routing} onPort={onPort} pending={pending} poor={poor} selectedCable={sel} onCable={(id) => { if (!pending) setSel(id === sel ? '' : id) }} onEmpty={() => setSel('')} />
        </div>
      </section>
      <aside className="drawer cable-list" aria-label="Cables">
        <header><h2>{p.cables.length} cable{p.cables.length === 1 ? '' : 's'}</h2><button type="button" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add from a list'}</button></header>
        {adding && <NewCable p={p} connect={connect} />}
        <div className="filters">
          <input type="search" aria-label="Search cables" placeholder="Search gear, port, label or type" value={query} onChange={(e) => setQuery(e.target.value)} />
          {bad > 0 && <label className="check"><input type="checkbox" checked={onlyBad} onChange={(e) => setOnlyBad(e.target.checked)} /><span>Only the {bad} with warnings</span></label>}
        </div>
        <ul>
          {shown.map(({ c, a, b, found }) => {
            const warn = found.some((f) => f.level === 'warn')
            return (
              <li key={c.id} ref={(el) => { if (el) ends.current.set(c.id, el); else ends.current.delete(c.id) }} className={sel === c.id ? 'open' : ''}>
                <button type="button" className="cable-row" aria-expanded={sel === c.id} onClick={() => setSel(sel === c.id ? '' : c.id)}>
                  <i style={{ background: c.color }} />
                  <span><strong>{say(a)}</strong><br /><strong>{say(b)}</strong><br /><span className="muted">{[c.label, c.type, c.length].filter(Boolean).join(', ')}{warn && <em> Warning</em>}</span></span>
                </button>
                {sel === c.id && <CableForm p={p} c={c} found={found.map((f) => f)} />}
              </li>
            )
          })}
        </ul>
        {!p.cables.length && <p className="muted pad">No cables yet. {idx.size ? 'Click two ports on the drawing to join them.' : 'Add gear with ports on the Racks page first.'}</p>}
        {p.cables.length > 0 && !shown.length && <p className="muted pad">Nothing matches that search.</p>}
      </aside>
    </div>
  )
}

function CableForm({ p, c, found }: { p: Project; c: Cable; found: { level: string; text: string }[] }) {
  const [problem, setProblem] = useState('')
  const edit = (fn: (c: Cable) => void, key = '') => store.update((q) => { const t = q.cables.find((x) => x.id === c.id); if (t) fn(t) }, key && c.id + key)
  const move = (end: 'a' | 'b') => (id: string) => {
    const why = connectProblem(p, end === 'a' ? id : c.a, end === 'b' ? id : c.b, c.id)
    setProblem(why)
    if (!why) edit((t) => { t[end] = id })
  }
  return (
    <div className="cable-form">
      {found.map((f) => <p key={f.text} className={f.level === 'warn' ? 'problem' : 'muted'}>{f.text}</p>)}
      <div className="grid">
        <Text label="Type" value={c.type} options={CABLE_TYPES} onChange={(v) => edit((t) => { t.type = v }, 't')} />
        <Text label="Length" value={c.length} placeholder="2 m" onChange={(v) => edit((t) => { t.length = v }, 'l')} />
        <Text label="Label" value={c.label} onChange={(v) => edit((t) => { t.label = v }, 'n')} />
        <Text label="Notes" value={c.notes} onChange={(v) => edit((t) => { t.notes = v }, 'o')} />
        <Color label="Color" value={c.color} onChange={(v) => edit((t) => { t.color = v }, 'c')} />
      </div>
      <PortPicker p={p} label="One end" value={c.a} onChange={move('a')} ignore={c.id} />
      <PortPicker p={p} label="Other end" value={c.b} onChange={move('b')} ignore={c.id} />
      {problem && <p className="problem" role="alert">{problem}</p>}
      <button type="button" className="danger" onClick={() => { store.update((q) => { q.cables = q.cables.filter((x) => x.id !== c.id) }); store.toast('Unplugged the cable.', { undo: true }) }}>Unplug cable</button>
    </div>
  )
}

function NewCable({ p, connect }: { p: Project; connect: (a: string, b: string) => string }) {
  const [a, setA] = useState(''), [b, setB] = useState(''), [problem, setProblem] = useState('')
  return (
    <form className="cable-form" onSubmit={(e) => { e.preventDefault(); setProblem(connect(a, b)) }}>
      <PortPicker p={p} label="From" value={a} onChange={setA} />
      <PortPicker p={p} label="To" value={b} onChange={setB} />
      {problem && <p className="problem" role="alert">{problem}</p>}
      <button type="submit" className="primary">Connect</button>
    </form>
  )
}

function PortPicker({ p, label, value, onChange, ignore }: { p: Project; label: string; value: string; onChange: (id: string) => void; ignore?: string }) {
  const owner = list(p).find((d) => d.ports.some((q) => q.id === value))
  const [dev, setDev] = useState(owner?.id ?? '')
  useEffect(() => { if (owner) setDev(owner.id) }, [owner?.id])
  const used = new Set(p.cables.filter((c) => c.id !== ignore).flatMap((c) => [c.a, c.b]))
  const gear = list(p).filter((d) => d.ports.length)
  const places = [...p.racks.map((r) => ({ name: r.name, items: gear.filter((d) => rackOf(p, d) === r.id) })), { name: 'Off the rack', items: gear.filter((d) => rackOf(p, d) === null) }]
  const d = p.devices[dev]
  return (
    <fieldset className="ends">
      <legend>{label}</legend>
      <select aria-label={`${label}: gear`} value={dev} onChange={(e) => setDev(e.target.value)}>
        <option value="">Choose gear</option>
        {places.map((g, i) => g.items.length > 0 && <optgroup key={i} label={g.name}>{g.items.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}
      </select>
      <select aria-label={`${label}: port`} value={d?.ports.some((q) => q.id === value) ? value : ''} disabled={!d} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose a port</option>
        {d?.ports.map((q) => <option key={q.id} value={q.id} disabled={used.has(q.id) && !q.multi}>{q.name} ({typeName(q)}, {q.face}){used.has(q.id) ? ' in use' : ''}</option>)}
      </select>
    </fieldset>
  )
}
