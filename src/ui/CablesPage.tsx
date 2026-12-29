import { useEffect, useMemo, useRef, useState } from 'react'
import { CABLE_TYPES, WIRELESS_TYPES } from '../model/catalog'
import { layout, unitLabel, type Routing } from '../model/layout'
import { makeWireless, uid } from '../model/make'
import { cableDefaults, checkCable, connectProblem, jacks, linkProblem, list, otherSideText, passes, pluggedInto, viaOf, portIndex, rackOf, typeName, type PortRef } from '../model/rules'
import type { Cable, Project, View, Device, Port, Wireless } from '../model/types'
import { store } from '../store'
import { Color, Seg, Text, VIEWS } from './fields'
import { ZoomButtons } from './RacksPage'
import { Stage } from './Stage'
import { useZoom } from './useZoom'

export function CablesPage({ project: p, routing, setRouting }: { project: Project; routing: Routing; setRouting: (r: Routing) => void }) {
  const [view, setView] = useState<View>(() => (list(p).some((d) => d.ports.some((q) => q.face === 'left' || q.face === 'right')) ? 'all' : 'both'))
  const [pending, setPending] = useState<string | null>(null)
  const [via, setVia] = useState<string[]>([])
  const [mode, setMode] = useState<'cable' | 'air'>('cable')
  const [gear, setGear] = useState<string | null>(null)
  const [sel, setSel] = useState('')
  const [query, setQuery] = useState('')
  const [onlyBad, setOnlyBad] = useState(false)
  const [adding, setAdding] = useState(false)
  const l = useMemo(() => layout(p, view, true), [p, view])
  const z = useZoom(l.w, l.h)
  const idx = useMemo(() => portIndex(p), [p])
  const ends = useRef(new Map<string, HTMLLIElement>())
  useEffect(() => { setPending(null); setGear(null); setSel('') }, [p.id])
  useEffect(() => { ends.current.get(sel)?.scrollIntoView({ block: 'nearest' }) }, [sel])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setPending(null); setGear(null); setSel('') } }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])

  useEffect(() => { if (!pending) setVia([]) }, [pending])
  const brushes = list(p).filter(passes)

  const connect = (a: string, b: string, through: string[] = []): string => {
    const why = connectProblem(p, a, b)
    if (why) return why
    const c: Cable = { id: uid(), a, b, length: '', label: '', notes: '', via: through, ...cableDefaults(idx.get(a)!.port, idx.get(b)!.port) }
    store.update((q) => { q.cables.push(c) })
    setPending(null); setSel(c.id); setQuery(''); setOnlyBad(false); setAdding(false)
    return ''
  }
  const onPort = (id: string) => {
    if (pending === id) return setPending(null)
    if (pending) { const why = connect(pending, id, via); if (why) store.toast(why); return }
    const used = p.cables.find((c) => c.a === id || c.b === id)
    if (used && !idx.get(id)!.port.multi) return setSel(used.id)
    setSel(''); setPending(id)
  }
  const link = (a: string, b: string): string => {
    const why = linkProblem(p, a, b)
    if (why) return why
    const c = makeWireless(a, b)
    store.update((q) => { q.wireless.push(c) })
    setGear(null); setSel(c.id); setQuery(''); setOnlyBad(false); setAdding(false)
    return ''
  }
  const onGear = (id: string) => {
    if (gear === id) return setGear(null)
    if (gear && p.devices[gear]) { const why = link(gear, id); if (why) store.toast(why); return }
    setSel(''); setGear(id)
  }
  const switchMode = (m: 'cable' | 'air') => { setMode(m); setPending(null); setGear(null); setAdding(false) }
  const first = gear ? p.devices[gear] : undefined
  const from = pending ? idx.get(pending) : undefined
  const poor = useMemo(() => new Set(from ? [...idx.values()].filter((r) => checkCable(from.port, r.port).some((f) => f.level === 'warn')).map((r) => r.port.id) : []), [from, idx])

  const rows = p.cables.map((c) => {
    const a = idx.get(c.a)!, b = idx.get(c.b)!
    return { c, a, b, found: checkCable(a.port, b.port) }
  })
  const bad = rows.filter((r) => r.found.some((f) => f.level === 'warn')).length
  const q = query.trim().toLowerCase()
  const shown = rows.filter((r) => (!onlyBad || r.found.some((f) => f.level === 'warn')) && (!q || [r.c.label, r.c.type, r.c.length, r.c.notes, ...viaOf(p, r.c).map((id) => p.devices[id].name), r.a.device.name, r.a.port.name, r.b.device.name, r.b.port.name].join(' ').toLowerCase().includes(q)))
  const airs = p.wireless.filter((c) => !onlyBad && (!q || [c.type, c.network, c.speed, c.notes, p.devices[c.a].name, p.devices[c.b].name, 'wireless'].join(' ').toLowerCase().includes(q)))
  const panels = list(p).filter((d) => jacks(d).length).sort((x, y) => Number(y.id === from?.device.id) - Number(x.id === from?.device.id))
  const say = (r: PortRef) => `${r.device.name}: ${r.port.name}`

  return (
    <div className="page cabling">
      <section className="work">
        <div className="toolbar">
          <Seg label="Side shown" value={view} onChange={setView} options={VIEWS} />
          <Seg label="Connect with" value={mode} onChange={switchMode} options={[['cable', 'Cable'], ['air', 'Wireless']]} />
          <Seg label="Cable style" value={routing} onChange={setRouting} options={[['tidy', 'Tidy'], ['loose', 'Loose']]} />
          <ZoomButtons z={z} />
        </div>
        <p className="guide" role="status">{mode === 'air' ? (first ? <>From <strong>{first.name}</strong>. Now click the gear it connects to. <button type="button" className="quiet" onClick={() => setGear(null)}>Cancel</button></> : 'Click a piece of gear, then the gear it connects to wirelessly.') : from ? <>From <strong>{say(from)}</strong>{via.map((id) => <span key={id}>, through <strong>{p.devices[id]?.name}</strong></span>)}. Now click the port at the other end{brushes.length > via.length ? ', or a brush panel to go through' : ''}.{panels.length > 0 && ' Point at a patch panel port to see its other side; a dot means that side is in use.'} {pending && otherSideText(p, idx, pending) && <strong className="other-side">{otherSideText(p, idx, pending)}.</strong>} <button type="button" className="quiet" onClick={() => setPending(null)}>Cancel</button></> : 'Click a port, then the port it goes to.'}</p>
        <div className="canvas" ref={z.box}>
          <Stage project={p} layout={l} zoom={z.zoom} cables routing={routing} onPort={mode === 'cable' ? onPort : undefined} onGear={mode === 'air' ? onGear : undefined} pendingGear={first ? gear : null} pending={pending} via={via} onPass={pending ? (id) => setVia((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id])) : undefined} poor={poor} selectedCable={sel} onCable={(id) => { if (!pending && !gear) setSel(id === sel ? '' : id) }} onEmpty={() => setSel('')} />
        </div>
      </section>
      <aside className="drawer cable-list" aria-label="Connections">
        <header><h2>{p.cables.length} cable{p.cables.length === 1 ? '' : 's'}{p.wireless.length > 0 && `, ${p.wireless.length} wireless`}</h2><button type="button" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add from a list'}</button></header>
        {adding && (mode === 'air' ? <NewLink p={p} link={link} /> : <NewCable p={p} connect={connect} />)}
        {from && panels.length > 0 && (
          <details className="jacks">
            <summary>List both sides of your patch panels</summary>
            <p className="muted">Click a free jack to plug in there.</p>
            {panels.map((d) => <JackList key={d.id} p={p} d={d} idx={idx} pending={pending!} onPort={onPort} />)}
          </details>
        )}
        <div className="filters">
          <input type="search" aria-label="Search connections" placeholder="Search gear, port, label or type" value={query} onChange={(e) => setQuery(e.target.value)} />
          {bad > 0 && <label className="check"><input type="checkbox" checked={onlyBad} onChange={(e) => setOnlyBad(e.target.checked)} /><span>Only the {bad} with warnings</span></label>}
        </div>
        <ul>
          {shown.map(({ c, a, b, found }) => {
            const warn = found.some((f) => f.level === 'warn')
            return (
              <li key={c.id} ref={(el) => { if (el) ends.current.set(c.id, el); else ends.current.delete(c.id) }} className={sel === c.id ? 'open' : ''}>
                <button type="button" className="cable-row" aria-expanded={sel === c.id} onClick={() => setSel(sel === c.id ? '' : c.id)}>
                  <i style={{ background: c.color }} />
                  <span><strong>{say(a)}</strong><br /><strong>{say(b)}</strong><br /><span className="muted">{[c.label, c.type, c.length, ...viaOf(p, c).map((id) => `through ${p.devices[id].name}`)].filter(Boolean).join(', ')}{warn && <em> Warning</em>}</span></span>
                </button>
                {sel === c.id && <CableForm p={p} c={c} found={[...found, ...[a, b].flatMap((r) => { const t = otherSideText(p, idx, r.port.id); return t ? [{ level: 'info', text: `${say(r)}. ${t}.` }] : [] })]} />}
              </li>
            )
          })}
          {airs.map((c) => (
            <li key={c.id} ref={(el) => { if (el) ends.current.set(c.id, el); else ends.current.delete(c.id) }} className={sel === c.id ? 'open' : ''}>
              <button type="button" className="cable-row" aria-expanded={sel === c.id} onClick={() => setSel(sel === c.id ? '' : c.id)}>
                <i className="air" style={{ color: c.color }} />
                <span><strong>{p.devices[c.a].name}</strong><br /><strong>{p.devices[c.b].name}</strong><br /><span className="muted">{['Wireless', c.type, c.network, c.speed].filter(Boolean).join(', ')}</span></span>
              </button>
              {sel === c.id && <LinkForm p={p} c={c} />}
            </li>
          ))}
        </ul>
        {!p.cables.length && !p.wireless.length && <p className="muted pad">No cables yet. {idx.size ? 'Click two ports on the drawing to join them.' : 'Add gear with ports on the Racks page first.'}</p>}
        {p.cables.length + p.wireless.length > 0 && !shown.length && !airs.length && <p className="muted pad">Nothing matches that search.</p>}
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
      <Through p={p} c={c} edit={edit} />
      {problem && <p className="problem" role="alert">{problem}</p>}
      <button type="button" className="danger" onClick={() => { store.update((q) => { q.cables = q.cables.filter((x) => x.id !== c.id) }); store.toast('Unplugged the cable.', { undo: true }) }}>Unplug cable</button>
    </div>
  )
}

function LinkForm({ p, c }: { p: Project; c: Wireless }) {
  const [problem, setProblem] = useState('')
  const edit = (fn: (c: Wireless) => void, key = '') => store.update((q) => { const t = q.wireless.find((x) => x.id === c.id); if (t) fn(t) }, key && c.id + key)
  const move = (end: 'a' | 'b') => (id: string) => {
    const why = linkProblem(p, end === 'a' ? id : c.a, end === 'b' ? id : c.b)
    setProblem(why)
    if (!why) edit((t) => { t[end] = id })
  }
  return (
    <div className="cable-form">
      <div className="grid">
        <Text label="Type" value={c.type} options={WIRELESS_TYPES} onChange={(v) => edit((t) => { t.type = v }, 't')} />
        <Text label="Network name" value={c.network} onChange={(v) => edit((t) => { t.network = v }, 'n')} />
        <Text label="Band or speed" value={c.speed} placeholder="5 GHz" onChange={(v) => edit((t) => { t.speed = v }, 's')} />
        <Text label="Notes" value={c.notes} onChange={(v) => edit((t) => { t.notes = v }, 'o')} />
        <Color label="Color" value={c.color} onChange={(v) => edit((t) => { t.color = v }, 'c')} />
      </div>
      <GearPicker p={p} label="One end" value={c.a} onChange={move('a')} />
      <GearPicker p={p} label="Other end" value={c.b} onChange={move('b')} />
      {problem && <p className="problem" role="alert">{problem}</p>}
      <button type="button" className="danger" onClick={() => { store.update((q) => { q.wireless = q.wireless.filter((x) => x.id !== c.id) }); store.toast('Removed the wireless connection.', { undo: true }) }}>Remove connection</button>
    </div>
  )
}

function NewLink({ p, link }: { p: Project; link: (a: string, b: string) => string }) {
  const [a, setA] = useState(''), [b, setB] = useState(''), [problem, setProblem] = useState('')
  return (
    <form className="cable-form" onSubmit={(e) => { e.preventDefault(); setProblem(link(a, b)) }}>
      <GearPicker p={p} label="From" value={a} onChange={setA} />
      <GearPicker p={p} label="To" value={b} onChange={setB} />
      {problem && <p className="problem" role="alert">{problem}</p>}
      <button type="submit" className="primary">Connect wirelessly</button>
    </form>
  )
}

function GearOptions({ p, gear }: { p: Project; gear: Device[] }) {
  const places = [...p.racks.map((r) => ({ name: r.name, items: gear.filter((d) => rackOf(p, d) === r.id) })), { name: 'Off the rack', items: gear.filter((d) => rackOf(p, d) === null) }]
  return <>
    <option value="">Choose gear</option>
    {places.map((g, i) => g.items.length > 0 && <optgroup key={i} label={g.name}>{g.items.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}
  </>
}

function GearPicker({ p, label, value, onChange }: { p: Project; label: string; value: string; onChange: (id: string) => void }) {
  return <label className="field"><span>{label}</span><select value={value} onChange={(e) => onChange(e.target.value)}><GearOptions p={p} gear={list(p)} /></select></label>
}

/** One patch panel as a table: each jack with what is plugged into its front and its rear. */
function JackList({ p, d, idx, pending, onPort }: { p: Project; d: Device; idx: Map<string, PortRef>; pending: string; onPort: (id: string) => void }) {
  const cell = (q: Port | undefined) => {
    if (!q) return <td className="muted">None</td>
    const into = pluggedInto(p, idx, q.id).map((r) => `${r.device.name}: ${r.port.name}`).join(', ')
    if (q.id === pending) return <td className="from"><strong>{q.name}</strong><span>This end</span></td>
    return <td><button type="button" disabled={!!into && !q.multi} onClick={() => onPort(q.id)}><strong>{q.name}</strong><span className={into ? 'into' : 'muted'}>{into || 'Free'}</span></button></td>
  }
  return (
    <table>
      <caption>{d.name}</caption>
      <thead><tr><th scope="col">Front</th><th scope="col">Rear</th></tr></thead>
      <tbody>{jacks(d).map((j) => <tr key={j.n}>{cell(j.front)}{cell(j.rear)}</tr>)}</tbody>
    </table>
  )
}

/** The brush panels a cable goes through, in order. */
function Through({ p, c, edit }: { p: Project; c: Cable; edit: (fn: (c: Cable) => void) => void }) {
  const via = viaOf(p, c)
  const rest = list(p).filter((d) => passes(d) && !via.includes(d.id))
  if (!via.length && !rest.length) return null
  return (
    <div className="field"><span>Goes through</span>
      {via.map((id) => <div key={id} className="row through"><strong>{p.devices[id].name}</strong><button type="button" className="quiet" aria-label={`Stop going through ${p.devices[id].name}`} onClick={() => edit((t) => { t.via = t.via.filter((x) => x !== id) })}>Remove</button></div>)}
      {rest.length > 0 && <select aria-label="Add a brush panel to go through" value="" onChange={(e) => { const id = e.target.value; if (id) edit((t) => { t.via = [...viaOf(p, t), id] }) }}><option value="">{via.length ? 'Add another brush panel' : 'Choose a brush panel'}</option>{rest.map((d) => { const rack = p.racks.find((r) => r.id === rackOf(p, d)); return <option key={d.id} value={d.id}>{d.name}{rack ? ` (${rack.name}${d.place.at === 'rack' ? `, unit ${unitLabel(rack, Math.floor(d.place.u))}` : ''})` : ''}</option> })}</select>}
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
  const d = p.devices[dev]
  const idx = useMemo(() => portIndex(p), [p])
  const beyond = (id: string) => { const t = otherSideText(p, idx, id); return t && `. ${t}` }
  return (
    <fieldset className="ends">
      <legend>{label}</legend>
      <select aria-label={`${label}: gear`} value={dev} onChange={(e) => setDev(e.target.value)}>
        <GearOptions p={p} gear={gear} />
      </select>
      <select aria-label={`${label}: port`} value={d?.ports.some((q) => q.id === value) ? value : ''} disabled={!d} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose a port</option>
        {d?.ports.map((q) => <option key={q.id} value={q.id} disabled={used.has(q.id) && !q.multi}>{q.name} ({typeName(q)}, {q.face}){used.has(q.id) ? ' in use' : ''}{beyond(q.id)}</option>)}
      </select>
    </fieldset>
  )
}
