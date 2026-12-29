import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { portType } from '../model/catalog'
import { faceSize } from '../model/layout'
import type { Device, Project, Region, Side } from '../model/types'
import { store } from '../store'
import { Face } from './Face'

type Item = { key: string; name: string; x: number; y: number; w: number; h: number; region?: boolean }

/** The device's face with every element draggable and keyboard-movable. */
export function Preview({ project, device: d, side, picked, onPick, wholeGroup }: { project: Project; device: Device; side: Side; picked: string; onPick: (key: string) => void; wholeGroup: boolean }) {
  const { w, h } = faceSize(project, d, side)
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ key: string; x: number; y: number; id: string } | null>(null)

  const items: Item[] = []
  // The holder is stored as seen from the front.
  if (d.holder && side === 'front') items.push({ key: 'holder', name: 'Slot area', ...px(d.holder.region), region: true })
  if (d.drives?.face === side) items.push({ key: 'drives', name: 'Drive bays', ...px(d.drives.region), region: true })
  for (const x of d.decor) if (x.face === side) items.push({ key: 'decor:' + x.id, name: x.type, ...px(x), region: true })
  if (d.label.show) items.push({ key: 'label', name: 'Label', x: d.label.x * w, y: d.label.y * h - d.label.size, w: Math.min(w * 0.4, Math.max(20, d.name.length * d.label.size * 0.5)), h: d.label.size * 2 })
  for (const p of d.ports) if (p.face === side) { const t = portType(p.type); items.push({ key: 'port:' + p.id, name: p.name, x: p.x * w - t.w / 2, y: p.y * h - t.h / 2, w: t.w, h: t.h }) }
  function px(r: Region) { return { x: r.x * w, y: r.y * h, w: r.w * w, h: r.h * h } }

  const move = (key: string, dx: number, dy: number, resize: boolean, undoKey: string) =>
    store.update((p) => {
      const t = p.devices[d.id]
      if (!t) return
      const [kind, id] = key.split(':')
      if (kind === 'port') {
        const port = t.ports.find((q) => q.id === id)
        if (!port) return
        const set = wholeGroup ? t.ports.filter((q) => q.group === port.group && q.face === side) : [port]
        // Stop the whole set at the edge so its spacing survives.
        const lim = (v: number, vals: number[]) => Math.min(1 - Math.max(...vals), Math.max(-Math.min(...vals), v))
        const mx = lim(dx, set.map((q) => q.x)), my = lim(dy, set.map((q) => q.y))
        set.forEach((q) => { q.x += mx; q.y += my })
        return
      }
      if (kind === 'label') { t.label.x = cl(t.label.x + dx); t.label.y = cl(t.label.y + dy); return }
      const r = kind === 'holder' ? t.holder?.region : kind === 'drives' ? t.drives?.region : t.decor.find((x) => x.id === id)
      if (!r) return
      if (resize) { r.w = Math.min(1 - r.x, Math.max(0.008, r.w + dx)); r.h = Math.min(1 - r.y, Math.max(0.03, r.h + dy)) }
      else { r.x = Math.min(1 - r.w, Math.max(0, r.x + dx)); r.y = Math.min(1 - r.h, Math.max(0, r.y + dy)) }
    }, undoKey)

  const point = (e: PointerEvent) => {
    const m = svg.current!.getScreenCTM()!
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return { x: q.x / w, y: q.y / h }
  }
  const down = (e: PointerEvent, key: string) => {
    e.stopPropagation()
    onPick(key.replace('!', ''))
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { key, ...point(e), id: 'drag' + Date.now() }
  }
  const onMove = (e: PointerEvent) => {
    const g = drag.current
    if (!g) return
    const q = point(e)
    move(g.key.replace('!', ''), q.x - g.x, q.y - g.y, g.key.endsWith('!'), g.id)
    g.x = q.x; g.y = q.y
  }
  const up = () => { drag.current = null }
  const keyMove = (e: KeyboardEvent, key: string) => {
    const s = e.shiftKey ? 10 : 1
    const by = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key]
    if (!by) return
    e.preventDefault(); e.stopPropagation()
    move(key, by[0] / w, by[1] / h, e.altKey, 'nudge' + key)
  }

  return (
    <svg ref={svg} className="preview" viewBox={`-4 -4 ${w + 8} ${h + 8}`} style={{ aspectRatio: `${w + 8} / ${h + 8}` }} onPointerDown={() => onPick('')}>
      <Face device={d} side={side} w={w} h={h} ears={d.place.at === 'rack'} />
      {items.map((it) => {
        const on = picked === it.key
        return (
          <g key={it.key}>
            <rect className={on ? 'grab on' : 'grab'} x={it.x - 0.8} y={it.y - 0.8} width={it.w + 1.6} height={it.h + 1.6} rx={1} tabIndex={0} role="button" aria-label={`${it.name}. Arrow keys move it.`}
              onFocus={() => onPick(it.key)} onKeyDown={(e) => keyMove(e, it.key)} onPointerDown={(e) => down(e, it.key)} onPointerMove={onMove} onPointerUp={up} onPointerCancel={up}><title>{it.name}</title></rect>
            {on && it.region && <rect className="resize" x={it.x + it.w - 4} y={it.y + it.h - 4} width={8} height={8} rx={1.5} onPointerDown={(e) => down(e, it.key + '!')} onPointerMove={onMove} onPointerUp={up} onPointerCancel={up}><title>Drag to resize</title></rect>}
          </g>
        )
      })}
    </svg>
  )
}
const cl = (v: number) => Math.min(0.99, Math.max(0, v))
