import { kindOf } from '../model/catalog'
import { list, monthlyCost, num, ownPower, rackOf, supplyLoads, totalPower, watts } from '../model/rules'
import type { Project } from '../model/types'
import { store } from '../store'
import { Num, Text } from './fields'

export function PowerPage({ project: p }: { project: Project }) {
  const gear = list(p)
  const total = totalPower(p)
  const groups = [...p.racks.map((r) => ({ id: r.id, name: r.name, w: totalPower(p, gear.filter((d) => rackOf(p, d) === r.id)) })), { id: '', name: 'Off the rack', w: totalPower(p, gear.filter((d) => rackOf(p, d) === null)) }]
  const top = Math.max(1, ...groups.map((g) => g.w.max))
  const supplies = [...supplyLoads(p)].map(([id, s]) => ({ d: p.devices[id], ...s }))
  const money = (w: number) => `${p.settings.currency}${monthlyCost(p, w).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const users = gear.map((d) => ({ d, w: ownPower(p, d) })).filter((x) => x.w.max > 0).sort((a, b) => b.w.avg - a.w.avg)
  const place = (id: string | null) => p.racks.find((r) => r.id === id)?.name ?? 'Off the rack'
  const set = (fn: (s: Project['settings']) => void, key: string) => store.update((q) => fn(q.settings), 'set' + key)

  return (
    <main className="page power">
      <section className="totals" aria-label="Total power">
        <div className="hero"><span>Average draw</span><strong>{watts(total.avg)}</strong></div>
        <div><span>All idle</span><strong>{watts(total.idle)}</strong></div>
        <div><span>All at full load</span><strong>{watts(total.max)}</strong></div>
        <div><span>Energy a month</span><strong>{num((total.avg * 24 * 365) / 12 / 1000)} kWh</strong></div>
        <div><span>Cost a month</span><strong>{money(total.avg)}</strong></div>
      </section>
      <section className="settings" aria-label="Assumptions">
        <Num label="Typical load, 0 is idle and 100 is full" unit="%" max={100} value={p.settings.load} onChange={(v) => set((s) => { s.load = v }, 'l')} />
        <Num label="Electricity price per kWh" step={0.001} max={100000} value={p.settings.rate} onChange={(v) => set((s) => { s.rate = v }, 'r')} />
        <Text label="Currency" value={p.settings.currency} onChange={(v) => set((s) => { s.currency = v.slice(0, 8) }, 'c')} />
      </section>

      <section>
        <div className="row"><h2>By rack</h2><p className="legend"><i className="avg" /> Average <i className="max" /> Up to full load</p></div>
        <div className="bars">
          {groups.map((g) => (
            <div key={g.id} title={`${g.name}: ${watts(g.w.idle)} idle, ${watts(g.w.avg)} average, ${watts(g.w.max)} full load`}>
              <span>{g.name}</span>
              <div className="bar"><i className="max" style={{ width: `${(g.w.max / top) * 100}%` }} /><i className="avg" style={{ width: `${(g.w.avg / top) * 100}%` }} /></div>
              <strong>{watts(g.w.avg)}</strong>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2>Power supplies, UPSes and PDUs</h2>
        {!supplies.length && <p className="muted">Add a power supply, UPS or PDU, then run power cables from it to see its load here.</p>}
        {supplies.length > 0 && <div className="scroll"><table>
          <thead><tr><th>Gear</th><th className="n">Feeds</th><th className="n">Average</th><th className="n">Full load</th><th className="n">Rating</th><th>Used at full load</th></tr></thead>
          <tbody>{supplies.map(({ d, load, fed }) => {
            const cap = d.power.capacity, k = cap ? load.max / cap : 0
            const state = k > 1 ? 'over' : k > 0.8 ? 'near' : 'fine'
            return <tr key={d.id}><td>{d.name}</td><td className="n">{fed}</td><td className="n">{watts(load.avg)}</td><td className="n">{watts(load.max)}</td><td className="n">{cap ? watts(cap) : 'Not set'}</td>
              <td>{cap > 0 ? <div className={`meter ${state}`}><div><i style={{ width: `${Math.min(100, k * 100)}%` }} /></div><span>{num(k * 100)}%{state === 'over' ? ', overloaded' : state === 'near' ? ', close to the limit' : ''}</span></div> : <span className="muted">Set its rating to check it</span>}</td></tr>
          })}</tbody>
        </table></div>}
      </section>

      <section>
        <h2>By device</h2>
        {!users.length && <p className="muted">No gear has a power draw yet. Enter it under Power when editing gear on the Racks page.</p>}
        {users.length > 0 && <div className="scroll"><table>
          <thead><tr><th>Gear</th><th>Type</th><th>Where</th><th className="n">Idle</th><th className="n">Average</th><th className="n">Full load</th><th className="n">Cost a month</th></tr></thead>
          <tbody>{users.map(({ d, w }) => <tr key={d.id}><td>{d.name}</td><td>{kindOf(d.kind).name}</td><td>{place(rackOf(p, d))}</td><td className="n">{watts(w.idle)}</td><td className="n">{watts(w.avg)}</td><td className="n">{watts(w.max)}</td><td className="n">{money(w.avg)}</td></tr>)}</tbody>
        </table></div>}
      </section>
    </main>
  )
}
