import { useMemo, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { portSize, U } from '../model/catalog'
import { airPath, airSpots, brushSpots, cableRun, FRAME, unitLabel, type Column, type FaceBox, type Layout, type Routing } from '../model/layout'
import { otherSide, passes, portIndex, typeName, watts, ownPower } from '../model/rules'
import type { Device, Project } from '../model/types'
import { Face } from './Face'

export interface Ghost { x: number; y: number; w: number; h: number; ok: boolean; text: string }
export interface StageProps {
  project: Project
  layout: Layout
  zoom: number
  svgRef?: RefObject<SVGSVGElement | null>
  selectedDevice?: string
  selectedRack?: string
  onDeviceDown?: (e: PointerEvent, face: FaceBox) => void
  onDeviceKey?: (e: KeyboardEvent, d: Device) => void
  onRack?: (id: string) => void
  onEmpty?: () => void
  ghost?: Ghost | null
  dragging?: string
  cables?: boolean
  routing: Routing
  /** Port mode: ports are clickable. */
  onPort?: (id: string) => void
  pending?: string | null
  /** Ports that would raise a warning with the pending one. */
  poor?: Set<string>
  /** While a cable is being run: brush panels are clickable, and `via` holds those chosen. */
  onPass?: (id: string) => void
  via?: string[]
  /** Wireless mode: gear is clickable. */
  onGear?: (id: string) => void
  pendingGear?: string | null
  selectedCable?: string
  onCable?: (id: string) => void
}

export function Stage(s: StageProps) {
  const { project: p, layout: l, zoom } = s
  const [tip, setTip] = useState<{ x: number; y: number; title: string; lines: string[]; far?: { port: string; to: string } } | null>(null)
  /** The patch panel port under the pointer: whatever is behind it lights up. */
  const [over, setOver] = useState('')
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const index = useMemo(() => portIndex(p), [p])
  const cableAt = useMemo(() => new Map(p.cables.flatMap((c) => [[c.a, c], [c.b, c]] as const)), [p.cables])
  const plugs = useMemo(() => new Map(p.cables.flatMap((c) => [[c.a, c.color], [c.b, c.color]] as const)), [p.cables])
  /** Patch panel ports whose other side is plugged in, with that cable's color. */
  const behind = useMemo(() => {
    const m = new Map<string, string>()
    if (s.onPort) for (const d of Object.values(p.devices)) if (d.kind === 'patch') for (const q of d.ports) { const o = otherSide(p, index, q.id); if (o?.to) m.set(q.id, plugs.get(o.port.id) ?? '#9aa3ad') }
    return m
  }, [p, index, plugs, !!s.onPort])
  const both = new Set(l.columns.map((c) => c.side)).size > 1
  const active = p.cables.find((c) => c.id === s.selectedCable)
  const activeAir = p.wireless.find((c) => c.id === s.selectedCable)
  const behindPorts = useMemo(() => (over ? otherSide(p, index, over)?.ports : undefined), [p, index, over])
  const lit = (c: { a: string; b: string }) => !!behindPorts && behindPorts.has(c.a) && behindPorts.has(c.b)
  const tone = (c: object) => (active || activeAir ? (c === active || c === activeAir ? 'cable on' : 'cable dim') : 'cable')

  const portTip = (e: PointerEvent, id: string) => {
    const r = index.get(id)
    if (!r) return
    const c = cableAt.get(id)
    const other = c && index.get(c.a === id ? c.b : c.a)
    const o = otherSide(p, index, id)
    setOver(o ? id : '')
    setTip({ x: e.clientX, y: e.clientY, far: o ? { port: o.port.name, to: o.to } : undefined, title: `${r.device.name}: ${r.port.name}`, lines: [[typeName(r.port), r.port.speed].filter(Boolean).join(', '), other ? `Plugged into ${other.device.name}: ${other.port.name}` : 'Free'].filter(Boolean) })
  }
  const deviceTip = (e: PointerEvent, d: Device) => {
    const w = ownPower(p, d)
    setTip({ x: e.clientX, y: e.clientY, title: d.name, lines: [d.model, ...['cpu', 'ram', 'storage', 'managed', 'cooling'].map((k) => d.specs[k]), w.max ? `${watts(w.idle)} idle, ${watts(w.max)} max` : ''].filter(Boolean) })
  }
  const lastPass = s.via?.length ? s.via[s.via.length - 1] : ''
  const spotP = lastPass ? brushSpots(p, l, lastPass, 0)[0] : s.pending ? l.spots.get(s.pending) : s.pendingGear ? airSpots(p, l, s.pendingGear)[0] : null

  return (
    <>
      <svg
        ref={s.svgRef} className={s.onPort ? 'stage wiring' : s.onGear ? 'stage linking' : 'stage'} width={l.w * zoom} height={l.h * zoom} viewBox={`0 0 ${l.w} ${l.h}`}
        onPointerDown={(e) => { if (e.target === e.currentTarget) s.onEmpty?.() }}
        onPointerLeave={() => { setTip(null); setCursor(null) }}
        onPointerMove={(e) => {
          if (!s.pending && !s.pendingGear) return
          const m = e.currentTarget.getScreenCTM()
          if (m) { const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); setCursor({ x: q.x, y: q.y }) }
        }}
      >
        <path d={`M0 ${l.floor + FRAME}H${l.w}`} className="floor" />
        {l.columns.map((c) => <Frame key={c.key} c={c} both={both} selected={!!c.rack && c.rack.id === s.selectedRack} onRack={s.onRack} empty={!l.faces.some((f) => l.columns[f.column] === c)} />)}

        {l.faces.map((f) => {
          const d = f.device
          const picked = d.id === s.selectedDevice
          return (
            <g
              key={f.key} transform={`translate(${f.x} ${f.y}) scale(${f.scale})`} className={`gear${picked ? ' picked' : ''}`} opacity={s.dragging === d.id ? 0.35 : 1}
              tabIndex={s.onDeviceDown || s.onGear ? 0 : undefined} role={s.onDeviceDown || s.onGear ? 'button' : undefined} aria-label={s.onDeviceDown || s.onGear ? `${d.name}, ${f.side}` : undefined} data-device={d.name}
              onPointerDown={(e) => { if (s.onDeviceDown) { e.stopPropagation(); setTip(null); s.onDeviceDown(e, f) } }}
              onClick={() => s.onGear?.(d.id)}
              onKeyDown={(e) => { if (s.onGear && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); s.onGear(d.id) } else s.onDeviceKey?.(e, d) }}
              onPointerMove={(e) => { if (e.pointerType === 'mouse' && !s.onPort && !e.buttons) { e.stopPropagation(); deviceTip(e, d) } }}
              onPointerOut={() => setTip(null)}
            >
              <Face device={d} side={f.side} w={f.w / f.scale} h={f.h / f.scale} plugs={plugs} ears={!f.parentId && !!l.columns[f.column].rack} />
            </g>
          )
        })}

        {l.pullouts.map((o) => (
          <g key={o.key} className="pullout">
            <path d={`M${o.from} ${o.label.y}H${o.x - 22}V${o.y + o.h / 2}H${o.x - 7}M${o.x - 2} ${o.y - 3}h-5v${o.h + 6}h5`} />
            <text x={o.label.x} y={o.label.y} fontSize={11} textAnchor="middle" dominantBaseline="central">{o.label.w > 90 ? `${o.count} inside, shown at right` : o.count}</text>
          </g>
        ))}

        {s.cables && (
          <g className={`cables${s.onCable && !s.onGear ? '' : ' passive'}${s.onGear ? ' faint' : ''}`}>
            {p.cables.map((c, i) => {
              const run = cableRun(p, l, c, s.routing, i)
              if (!run) return null
              const { d } = run
              const cls = lit(c) ? 'cable on' : tone(c)
              return (
                <g key={c.id} className={cls} data-cable={c.id} onClick={() => s.onCable?.(c.id)}>
                  <path d={d} className="casing" /><path d={d} stroke={c.color} className="wire" /><path d={d} className="hit" />
                  {run.holes.map((q, n) => <ellipse key={`h${n}`} cx={q.x} cy={q.y} rx={4.5} ry={3.5} fill="#060708" stroke={c.color} strokeWidth={1.6} />)}
                  {run.ends.map((q, n) => q.hidden && <circle key={n} cx={q.x} cy={q.y} r={3.5} fill="var(--panel)" stroke={c.color} strokeWidth={2} />)}
                </g>
              )
            })}
          </g>
        )}

        {s.cables && (
          <g className={s.onCable && !s.pending && !s.pendingGear ? 'cables' : 'cables passive'}>
            {p.wireless.map((c, i) => {
              const air = airPath(p, l, c.a, c.b, i)
              if (!air) return null
              return (
                <g key={c.id} className={`${tone(c)} air`} data-link={`${p.devices[c.a].name}/${p.devices[c.b].name}`} onClick={() => s.onCable?.(c.id)}>
                  <path d={air.d} className="casing" /><path d={air.d} stroke={c.color} className="wire" /><path d={air.d} className="hit" />
                  {[air.a, air.b].map((q, n) => <g key={n} transform={`translate(${q.x} ${q.y})`} className="radio"><circle r={8} fill={c.color} /><path d="M-4.6 -1.2a6.5 6.5 0 0 1 9.2 0M-2.5 1.2a3.5 3.5 0 0 1 5 0" /><circle cy={3.6} r={1.1} className="dot" /></g>)}
                </g>
              )
            })}
          </g>
        )}

        {s.onPass && l.faces.map((f) => passes(f.device) && <rect key={f.key} className={`pass-hit${s.via?.includes(f.device.id) ? ' on' : ''}`} data-pass={f.device.name} x={f.x + 1} y={f.y + 1} width={f.w - 2} height={f.h - 2} rx={2} onClick={() => s.onPass!(f.device.id)} />)}

        {l.faces.flatMap((f) => f.device.ports.map((q) => {
          const color = q.face === f.side && behind.get(q.id), spot = l.spots.get(q.id)
          return color && spot ? <circle key={'b' + q.id} className="behind" data-behind={`${f.device.name}/${q.name}`} cx={spot.x + (portSize(q).w / 2 - 1) * f.scale} cy={spot.y - (portSize(q).h / 2 - 1) * f.scale} r={2.6} fill={color} /> : null
        }))}

        {s.onPort && l.faces.flatMap((f) => f.device.ports.map((q) => {
          if (q.face !== f.side) return null
          const t = portSize(q)
          const spot = l.spots.get(q.id)
          if (!spot || spot.hidden) return null
          const cls = ['port-hit', q.id === s.pending && 'pending', s.pending && s.poor?.has(q.id) && 'poor', active && (active.a === q.id || active.b === q.id) && 'end', behindPorts?.has(q.id) && q.id !== over && 'end'].filter(Boolean).join(' ')
          return <rect key={q.id} className={cls} data-port={`${f.device.name}/${q.name}`} x={spot.x - (t.w / 2 + 1) * f.scale} y={spot.y - (t.h / 2 + 1) * f.scale} width={(t.w + 2) * f.scale} height={(t.h + 2) * f.scale} rx={2} onClick={() => s.onPort!(q.id)} onPointerMove={(e) => { if (e.pointerType === 'mouse') portTip(e, q.id) }} onPointerOut={() => { setTip(null); setOver('') }} />
        }))}

        {l.faces.map((f) => (f.device.id === s.selectedDevice || f.device.id === s.pendingGear || (activeAir && (f.device.id === activeAir.a || f.device.id === activeAir.b))) && <g key={f.key} className="outline"><rect x={f.x - 1.5} y={f.y - 1.5} width={f.w + 3} height={f.h + 3} rx={3} /><rect x={f.x - 1.5} y={f.y - 1.5} width={f.w + 3} height={f.h + 3} rx={3} /></g>)}
        {spotP && cursor && <path className="rubber" d={`M${spotP.x} ${spotP.y}L${cursor.x} ${cursor.y}`} />}
        {s.ghost && <g className={s.ghost.ok ? 'ghost' : 'ghost bad'}><rect x={s.ghost.x} y={s.ghost.y} width={s.ghost.w} height={s.ghost.h} rx={2} /><text x={s.ghost.x + s.ghost.w / 2} y={s.ghost.y + s.ghost.h / 2} textAnchor="middle" dominantBaseline="central">{s.ghost.text}</text></g>}
      </svg>
      {tip && <div className="tip" role="presentation" style={{ left: Math.min(tip.x + 14, window.innerWidth - 270), top: Math.min(tip.y + 16, window.innerHeight - 130) }}><strong>{tip.title}</strong>{tip.far && <span className="far">Other side ({tip.far.port})<b>{tip.far.to || 'Nothing plugged in'}</b></span>}{tip.lines.map((t, i) => <span key={i}>{t}</span>)}</div>}
    </>
  )
}

function Frame({ c, both, selected, onRack, empty }: { c: Column; both: boolean; selected: boolean; onRack?: (id: string) => void; empty: boolean }) {
  const rack = c.rack
  const title = rack ? rack.name : 'Off the rack'
  const size = 21
  const sideOn = c.side === 'left' || c.side === 'right'
  const face = sideOn ? `${c.side} side` : both || c.side === 'rear' ? c.side : ''
  const open = () => rack && onRack?.(rack.id)
  const ty = c.y - FRAME - 36
  const max = Math.floor(c.w / (size * 0.72))
  const shown = title.length > max ? title.slice(0, max - 1) + '…' : title
  const tag = (
    <g className={`tag${selected ? ' picked' : ''}`} transform={`translate(${c.x - FRAME} ${ty})`} onClick={open} {...(rack && onRack ? { tabIndex: 0, role: 'button', 'aria-label': `Edit rack ${title}`, onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } } } : {})}>
      <rect width={c.w + FRAME * 2} height={32} rx={2} className="tag-bg" />
      <text x={9} y={17} fontSize={size} dominantBaseline="central" className="tag-name">{shown}</text>
      <text x={c.w + FRAME * 2 - 9} y={17} fontSize={16} textAnchor="end" dominantBaseline="central" className="tag-side">{[rack ? `${rack.units}U` : '', face].filter(Boolean).join(' ')}</text>
    </g>
  )
  if (!rack) return (
    <g className="offrack">
      {tag}
      <rect x={c.x - FRAME} y={c.y - 4} width={c.w + FRAME * 2} height={c.h + 4 + FRAME} rx={4} />
      {empty && <text x={c.x + c.w / 2} y={c.y + c.h / 2} textAnchor="middle" fontSize={14}>Modems, towers, wall outlets</text>}
    </g>
  )
  const ink = 'rgba(255,255,255,.62)'
  return (
    <g className="rack" onClick={open}>
      {tag}
      <rect x={c.x - FRAME} y={c.y - FRAME} width={c.w + FRAME * 2} height={c.h + FRAME * 2} rx={4} fill={rack.color} />
      <rect x={c.x} y={c.y} width={c.w} height={c.h} fill="#0b0d0e" fillOpacity={sideOn ? 0.62 : 0.82} />
      {sideOn && [[c.x, c.side === 'left' ? 'Rear' : 'Front', 'start'], [c.x + c.w, c.side === 'left' ? 'Front' : 'Rear', 'end']].map(([x, t, anchor]) => <text key={t} x={x} y={c.y - FRAME / 2} fontSize={13} fill="#f4f5f3" textAnchor={anchor as 'start' | 'end'} dominantBaseline="central">{t}</text>)}
      {Array.from({ length: rack.units }, (_, i) => {
        const y = c.y + c.h - (i + 1) * U
        return (
          <g key={i}>
            <path d={`M${c.x} ${y}H${c.x + c.w}`} stroke="#fff" strokeOpacity={0.09} />
            {[c.x + 6, c.x + c.w - 6].flatMap((x) => [6.5, U / 2, U - 6.5].map((dy) => <rect key={`${x}-${dy}`} x={x - 2.5} y={y + dy - 2.5} width={5} height={5} fill="#000" stroke="#fff" strokeOpacity={0.2} strokeWidth={0.5} />))}
            <text x={c.x - FRAME / 2} y={y + U / 2} fontSize={12} fill={ink} textAnchor="middle" dominantBaseline="central">{unitLabel(rack, i + 1)}</text>
          </g>
        )
      })}
      {empty && <text x={c.x + c.w / 2} y={c.y + c.h / 2} fontSize={16} fill={ink} textAnchor="middle">Drag gear here</text>}
    </g>
  )
}
