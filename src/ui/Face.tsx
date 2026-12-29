import { memo } from 'react'
import { PIN, portSize, portType } from '../model/catalog'
import { slotRects } from '../model/layout'
import { usbColor } from '../model/rules'
import type { Decor, Device, Port, Side } from '../model/types'

/** Dark or light ink, whichever reads on the given color. */
export function inkOn(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 140 ? '#14181a' : '#f4f5f3'
}

/** HDMI outline: full width on top, sloping in to a narrower bottom. */
const hdmi = (w: number, h: number) => {
  const x = -w / 2, y = -h / 2, s = w * 0.15
  return `M${x} ${y}h${w}v${h * 0.5}l${-s} ${h * 0.5}h${-(w - 2 * s)}l${-s} ${-h * 0.5}z`
}

export function PortGlyph({ port, plug }: { port: Port; plug?: string }) {
  const t = portType(port.type)
  const { w, h } = portSize(port)
  const x = -w / 2, y = -h / 2
  const hole = '#0c0e10', rim = '#b9c0c2'
  let art
  switch (t.family) {
    case 'rj45': case 'rj11':
      art = <><rect x={x} y={y} width={w} height={h} rx={1} fill={rim} /><path d={`M${x + 1.5} ${y + 1.5}h${w - 3}v${h - 5}h-2.200v2h-${w - 7.4}v-2h-2.200z`} fill={hole} /></>
      break
    case 'sfp': case 'qsfp': case 'sas': case 'atx':
      art = <><rect x={x} y={y} width={w} height={h} rx={0.8} fill={rim} /><rect x={x + 1.2} y={y + 1.2} width={w - 2.4} height={h - 2.4} fill={hole} /><rect x={x + 2.5} y={h / 2 - 2.6} width={w - 5} height={0.9} fill="#c9a227" /></>
      break
    case 'coax': case 'audio': case 'dc':
      art = <><circle r={w / 2} fill={rim} /><circle r={w / 2 - 1.5} fill={hole} /><circle r={1.1} fill={rim} /></>
      break
    case 'iec-c13': case 'iec-c19': {
      const pin = t.power === 'in' ? rim : '#3b4247'
      const flat = t.family === 'iec-c19'
      art = <><path d={`M${x + 3} ${y}h${w - 6}l3 4v${h - 4}h${-w}v${-(h - 4)}z`} fill="#3b4247" stroke={rim} strokeWidth={0.7} /><path d={`M${x + 4} ${y + 2}h${w - 8}l2 3v${h - 7}h${-(w - 4)}v${-(h - 7)}z`} fill={hole} />
        {[[-6, 2.5], [0, -2], [6, 2.5]].map(([px, py]) => <rect key={px} x={px - (flat ? 2 : 0.8)} y={py - (flat ? 0.8 : 2)} width={flat ? 4 : 1.6} height={flat ? 1.6 : 4} fill={pin} />)}</>
      break
    }
    case 'mains':
      art = <><rect x={x} y={y} width={w} height={h} rx={3} fill="#eef0ec" stroke="#8f989c" strokeWidth={0.7} /><rect x={-5} y={-5} width={1.8} height={6} fill={hole} /><rect x={3.2} y={-5} width={1.8} height={6} fill={hole} /><circle cy={5} r={1.6} fill={hole} /></>
      break
    case 'vga': case 'serial':
      art = <><path d={`M${x + 1} ${y}h${w - 2}l1 2l-2 ${h - 2}h${-(w - 4)}l-2 ${-(h - 2)}z`} fill={rim} /><rect x={x + 3.5} y={y + 2} width={w - 7} height={h - 4} rx={2} fill="#2c4f8f" /></>
      break
    case 'hdmi':
      art = <><path d={hdmi(w, h)} fill={rim} stroke={rim} strokeWidth={0.6} strokeLinejoin="round" /><path d={hdmi(w - 1.8, h - 1.6)} fill={hole} /><rect x={-w * 0.3} y={-0.5} width={w * 0.6} height={1} fill="#59636a" /></>
      break
    case 'card':
      art = <><rect x={x} y={y} width={w} height={h} rx={0.8} fill={rim} /><rect x={x + 0.8} y={y + 0.8} width={w - 1.6} height={h - 1.6} rx={0.3} fill={hole} /><path d={`M${-w * 0.14} ${y + 0.8}h${w * 0.28}`} stroke="#c9a227" strokeWidth={0.7} /></>
      break
    case 'gpio': {
      const { rows, cols } = port.pins ?? { rows: 2, cols: 20 }
      // One path for all pins keeps large headers quick to draw.
      let pins = ''
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) pins += `M${(x + (c + 0.5) * PIN - 0.5).toFixed(2)} ${(y + (r + 0.5) * PIN - 0.5).toFixed(2)}h1v1h-1z`
      art = <><rect x={x} y={y} width={w} height={h} rx={0.4} fill="#15181a" stroke="#6b757a" strokeWidth={0.4} /><path d={pins} fill="#d9b13b" /></>
      break
    }
    case 'sata': case 'satapower': {
      // The L-shaped slot that stops it going in upside down; power is the wide one.
      const n = t.family === 'sata' ? 7 : 15, step = (w - 5) / n
      art = <><rect x={x} y={y} width={w} height={h} rx={0.6} fill="#15181a" stroke={rim} strokeWidth={0.5} /><path d={`M${x + 1.5} ${y + 1.2}h${w - 3}v${h - 2.2}h-1.2v-${h - 3.4}h-${w - 4.2}z`} fill="#555f64" />{Array.from({ length: n }, (_, i) => <rect key={i} x={x + 1.9 + i * step} y={y + 1.3} width={step * 0.55} height={0.9} fill="#d9b13b" />)}</>
      break
    }
    case 'csi': case 'dsi': case 'mipi':
      art = <><rect x={x} y={y} width={w} height={h} rx={0.6} fill="#e9e5d8" /><rect x={x} y={h / 2 - 1.6} width={w} height={1.6} rx={0.4} fill="#4a4038" /><rect x={x + 1.5} y={y + 1} width={w - 3} height={1.3} fill={hole} />{Array.from({ length: Math.floor((w - 4) / 1.5) }, (_, i) => <rect key={i} x={x + 2.2 + i * 1.5} y={y + 1.2} width={0.6} height={0.9} fill="#c9a227" />)}</>
      break
    case 'usb':
      if (port.type === 'usbb') {
        art = <><path d={`M${x + 2} ${y}h${w - 4}l2 2v${h - 2}h${-w}v${-(h - 2)}z`} fill={rim} /><path d={`M${x + 2.3} ${y + 1}h${w - 4.6}l1.300 1.300v${h - 3.3}h${-(w - 2)}v${-(h - 3.3)}z`} fill={hole} /><rect x={-w * 0.2} y={-h * 0.14} width={w * 0.4} height={h * 0.4} fill={usbColor(port.speed)} /></>
        break
      }
      art = <><rect x={x} y={y} width={w} height={h} rx={h < 5 ? h / 2 : 0.8} fill={rim} /><rect x={x + 0.9} y={y + 0.9} width={w - 1.8} height={h - 1.8} rx={h < 5 ? h / 2 : 0.4} fill={hole} /><rect x={x + 2} y={h > 5 ? y + 1.3 : -0.4} width={w - 4} height={h > 5 ? h * 0.3 : 0.8} fill={h > 5 ? usbColor(port.speed) : rim} /></>
      break
    default:
      art = <><rect x={x} y={y} width={w} height={h} rx={1} fill={rim} /><rect x={x + 1.1} y={y + 1.1} width={w - 2.2} height={h - 2.2} rx={0.6} fill={hole} /></>
  }
  return <>{art}{plug && t.family === 'hdmi' && <path d={hdmi(w - 1.8, h - 1.2)} fill={plug} stroke="#fff" strokeOpacity={0.55} strokeWidth={0.6} />}{plug && t.family === 'gpio' && <rect x={x} y={y} width={w} height={h} rx={0.4} fill="none" stroke={plug} strokeWidth={1.4} />}{plug && t.family !== 'hdmi' && t.family !== 'gpio' && <rect x={x + 1.8} y={y + 1} width={w - 3.6} height={h - 2} rx={1.2} fill={plug} stroke="#fff" strokeOpacity={0.55} strokeWidth={0.6} />}</>
}

function DecorArt({ d, w, h }: { d: Decor; w: number; h: number }) {
  const W = d.w * w, H = d.h * h, m = Math.min(W, H)
  switch (d.type) {
    case 'led': return <circle cx={W / 2} cy={H / 2} r={m / 2} fill={d.color} />
    case 'button': return <><circle cx={W / 2} cy={H / 2} r={m / 2} fill={d.color} /><circle cx={W / 2} cy={H / 2} r={m / 3} fill="none" stroke="#0008" strokeWidth={0.7} /></>
    case 'screen': return <><rect width={W} height={H} rx={1.5} fill="#0a1014" stroke="#0008" /><text x={W / 2} y={H / 2} fontSize={H * 0.42} fill={d.color} textAnchor="middle" dominantBaseline="central">{d.text}</text></>
    case 'vent': return <>{Array.from({ length: Math.min(80, Math.max(1, Math.floor(W / 4))) }, (_, i) => <rect key={i} x={i * 4 + 0.8} width={2} height={H} rx={1} fill={d.color} fillOpacity={0.55} />)}</>
    case 'fan': return <g transform={`translate(${W / 2} ${H / 2})`}><circle r={m / 2} fill={d.color} fillOpacity={0.55} stroke="#9aa3ad" strokeWidth={0.6} />{[0.36, 0.24, 0.12].map((k) => <circle key={k} r={m * k} fill="none" stroke="#9aa3ad" strokeOpacity={0.6} strokeWidth={0.7} />)}<path d={`M${-m / 2} 0H${m / 2}M0 ${-m / 2}V${m / 2}`} stroke="#9aa3ad" strokeOpacity={0.6} strokeWidth={0.7} /></g>
    case 'text': return <text x={0} y={H / 2} fontSize={H} fill={d.color} dominantBaseline="central">{d.text}</text>
    case 'brush': {
      // Two rows of bristles that meet in the middle.
      let hair = ''
      for (let x = 2; x < W - 1.5; x += 1.6) hair += `M${x.toFixed(1)} 1.5V${(H / 2 - 0.3).toFixed(1)}M${(x + 0.8).toFixed(1)} ${(H - 1.5).toFixed(1)}V${(H / 2 + 0.3).toFixed(1)}`
      return <><rect width={W} height={H} rx={2} fill="#060708" stroke="#fff" strokeOpacity={0.25} strokeWidth={0.7} /><path d={hair} stroke={d.color} strokeWidth={0.9} fill="none" /></>
    }
    case 'handle': return <rect width={W} height={H} rx={m / 2} fill={d.color} stroke="#0006" strokeWidth={0.6} />
    default: return <><rect width={W} height={H} rx={1.5} fill={d.color} stroke="#0005" strokeWidth={0.6} />{d.text && <text x={W / 2} y={H / 2} fontSize={Math.min(H * 0.5, 12)} fill={inkOn(d.color)} textAnchor="middle" dominantBaseline="central">{d.text}</text>}</>
  }
}

const cut = (s: string, mm: number, size: number) => {
  const n = Math.floor(mm / (size * 0.47))
  return s.length > n ? s.slice(0, Math.max(1, n - 1)) + '…' : s
}

/** Width the label may use before it runs into something to its right. */
function labelRoom(d: Device, side: Side, w: number, h: number) {
  const y = d.label.y * h, half = d.label.size
  let end = w * 0.97
  const block = (x: number, y0: number, y1: number) => { if (x > d.label.x * w + 4 && x < end && y1 > y - half && y0 < y + half) end = x }
  for (const p of d.ports) if (p.face === side) { const t = portSize(p); block(p.x * w - t.w / 2, p.y * h - t.h / 2, p.y * h + t.h / 2) }
  const ends = side === 'front' || side === 'rear'
  const boxes = [...d.decor.filter((x) => x.face === side), ...(d.drives?.face === side ? [d.drives.region] : []), ...(d.holder && ends ? [d.holder.region] : [])]
  for (const b of boxes) block(b.x * w, b.y * h, (b.y + b.h) * h)
  return end - d.label.x * w - 3
}

export interface FaceProps { device: Device; side: Side; w: number; h: number; plugs?: Map<string, string>; ears?: boolean }

/** One face of a device, drawn in millimetres from its top-left corner. */
export const Face = memo(function Face({ device: d, side, w, h, plugs, ears }: FaceProps) {
  const ends = side === 'front' || side === 'rear'
  const pid = `${d.id}-${side}`
  const room = labelRoom(d, side, w, h)
  const lx = d.label.x * w, ly = d.label.y * h, size = d.label.size
  const two = d.label.model && !!d.model && size * 2.2 < h
  const ink = inkOn(d.color)
  return (
    <>
      <defs>
        <clipPath id={`c${pid}`}><rect width={w} height={h} rx={1.5} /></clipPath>
        {d.finish === 'mesh' && <pattern id={`m${pid}`} width={4} height={4} patternUnits="userSpaceOnUse"><circle cx={2} cy={2} r={1.1} fill="#000" fillOpacity={0.4} /></pattern>}
        {d.finish === 'brushed' && <pattern id={`m${pid}`} width={30} height={3} patternUnits="userSpaceOnUse"><path d="M0 1H30" stroke="#fff" strokeOpacity={0.1} strokeWidth={0.8} /><path d="M0 2.500H30" stroke="#000" strokeOpacity={0.12} strokeWidth={0.6} /></pattern>}
      </defs>
      <g clipPath={`url(#c${pid})`}>
        <rect width={w} height={h} rx={1.5} fill={d.color} />
        {d.finish !== 'plain' && <rect width={w} height={h} fill={`url(#m${pid})`} />}
        <path d={`M0 .6H${w}`} stroke="#fff" strokeOpacity={0.22} strokeWidth={1.2} /><path d={`M0 ${h - 0.6}H${w}`} stroke="#000" strokeOpacity={0.4} strokeWidth={1.2} />
        {ears && [6, w - 6].flatMap((x) => (h < 30 ? [h / 2] : [6.5, h - 6.5]).map((y) => <ellipse key={`${x},${y}`} cx={x} cy={y} rx={3.2} ry={2.1} fill="#0c0e10" fillOpacity={0.75} stroke={ink} strokeOpacity={0.35} strokeWidth={0.5} />))}
        {d.holder && !ends && <><rect x={w * 0.04} y={h * 0.12} width={w * 0.92} height={h * 0.76} rx={2} fill={d.holder.frame} /><rect x={w * 0.04 + 2} y={h * 0.12 + 2} width={Math.max(1, w * 0.92 - 4)} height={Math.max(1, h * 0.76 - 4)} rx={1} fill="#0c0e10" fillOpacity={0.6} /></>}
        {d.holder && ends && slotRects(d.holder, w, h, side).map((r, i) => (
          <g key={i}><rect x={r.x - 1.5} y={r.y - 1.5} width={r.w + 3} height={r.h + 3} fill={d.holder!.frame} /><rect x={r.x} y={r.y} width={r.w} height={r.h} rx={1} fill="#0c0e10" fillOpacity={0.55} /></g>
        ))}
        {d.drives?.face === side && <Drives d={d} w={w} h={h} />}
        {d.decor.map((x) => x.face === side && <g key={x.id} transform={`translate(${x.x * w} ${x.y * h})`}><DecorArt d={x} w={w} h={h} /></g>)}
        {d.label.show && (ends || !d.holder) && room > size && (
          <g fill={d.textColor} className="face-label">
            <text x={lx} y={two ? ly - size * 0.42 : ly} fontSize={size} dominantBaseline="central" fontWeight={600}>{cut(d.name, room, size)}</text>
            {two && <text x={lx} y={ly + size * 0.62} fontSize={size * 0.72} dominantBaseline="central" fillOpacity={0.75}>{cut(d.model, room, size * 0.72)}</text>}
          </g>
        )}
        {d.ports.map((p) => p.face === side && <g key={p.id} transform={`translate(${p.x * w} ${p.y * h})`}><PortGlyph port={p} plug={plugs?.get(p.id)} /></g>)}
      </g>
    </>
  )
})

function Drives({ d, w, h }: { d: Device; w: number; h: number }) {
  const { region: r, rows, cols, bays, upright } = d.drives!
  const cw = (r.w * w) / cols, ch = (r.h * h) / rows
  return (
    <g transform={`translate(${r.x * w} ${r.y * h})`}>
      {bays.map((b, i) => {
        const x = (i % cols) * cw + 0.8, y = Math.floor(i / cols) * ch + 0.8, W = Math.max(1, cw - 1.6), H = Math.max(1, ch - 1.6)
        const text = b.label || (b.tb ? `${b.tb} TB` : b.media)
        const fs = upright ? Math.min(W * 0.62, H * 0.2, 8) : Math.min(H * 0.55, W * 0.2, 8)
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <rect width={W} height={H} rx={1} fill={b.filled ? '#59636a' : '#0c0e10'} fillOpacity={b.filled ? 1 : 0.6} stroke="#0c0e10" strokeWidth={0.6} />
            {b.filled && <>
              {b.color && (upright ? <rect width={W} height={Math.min(4, H * 0.1)} rx={1} fill={b.color} /> : <rect width={Math.min(4, W * 0.08)} height={H} rx={1} fill={b.color} />)}
              {fs > 2 && (upright
                ? <text transform={`translate(${W / 2} ${H / 2}) rotate(-90)`} fontSize={fs} fill="#f4f5f3" textAnchor="middle" dominantBaseline="central">{text}</text>
                : <text x={W / 2} y={H / 2} fontSize={fs} fill="#f4f5f3" textAnchor="middle" dominantBaseline="central">{cut(text, W * 0.85, fs)}</text>)}
              <circle cx={W - 2.4} cy={upright ? H - 2.4 : H / 2} r={0.9} fill="#4ade80" />
            </>}
          </g>
        )
      })}
    </g>
  )
}
