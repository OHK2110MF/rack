import { expect, it } from 'vitest'
import { exampleProject } from '../src/model/example'
import { cablePath, layout, slotRects } from '../src/model/layout'
import { makeDevice, makeProject } from '../src/model/make'

it('draws every port exactly where its gear is, in every view', () => {
  const p = exampleProject()
  const all = Object.values(p.devices).flatMap((d) => d.ports)
  const both = layout(p, 'all')
  expect(both.spots.size).toBe(all.length)
  expect([...both.spots.values()].some((s) => s.hidden)).toBe(false)
  expect([...layout(p, 'front').spots.values()].some((s) => s.hidden)).toBe(true)
  for (const c of p.cables) for (const style of ['tidy', 'loose'] as const)
    expect(cablePath(both, both.spots.get(c.a)!, both.spots.get(c.b)!, style, 3)).toMatch(/^M[-\d. LQC]+$/)
})
it('stands racks of different heights on one floor', () => {
  const p = exampleProject()
  p.racks[1].units = 20
  const l = layout(p, 'front')
  expect(new Set(l.columns.map((c) => c.y + c.h)).size).toBe(1)
})
it('mirrors slots from behind', () => {
  const h = { ...makeDevice('mount').holder!, cols: [2, 1] }
  const f = slotRects(h, 100, 40, 'front'), r = slotRects(h, 100, 40, 'rear')
  expect(f[0].x).toBeLessThan(f[1].x)
  expect(r[0].x).toBeGreaterThan(r[1].x)
  expect(f[0].w).toBeGreaterThan(f[1].w)
})
it('shows the side of every Pi in a mount, none behind another', () => {
  const p = exampleProject()
  for (const side of ['left', 'right'] as const) {
    const l = layout(p, side)
    const pis = l.faces.filter((f) => f.device.name.startsWith('pi-')).sort((a, b) => a.x - b.x)
    expect(pis.map((f) => f.side)).toEqual([side, side, side])
    // Nearest first, so the order flips with the side you stand on.
    expect(pis.map((f) => f.device.name)).toEqual(side === 'left' ? ['pi-1', 'pi-2', 'pi-3'] : ['pi-3', 'pi-2', 'pi-1'])
    pis.slice(1).forEach((f, i) => expect(f.x).toBeGreaterThanOrEqual(pis[i].x + pis[i].w))
    const c = l.columns[pis[0].column]
    expect(pis[0].x).toBeGreaterThan(c.x + c.w)
    expect(pis[2].x + pis[2].w).toBeLessThanOrEqual(c.right + 30)
  }
  const left = layout(p, 'left')
  const pi = Object.values(p.devices).find((d) => d.name === 'pi-2')!
  expect(pi.ports.filter((q) => q.face === 'left').every((q) => !left.spots.get(q.id)!.hidden)).toBe(true)
})
it('keeps pulled-out gear apart when a rack is full of mounts', () => {
  const p = makeProject()
  for (let u = 1; u <= 12; u++) {
    const m = makeDevice('mount', { place: { at: 'rack', rackId: p.racks[0].id, u, face: 'front' } })
    p.devices[m.id] = m
    for (let slot = 0; slot < 3; slot++) { const d = makeDevice('sbc', { place: { at: 'slot', parentId: m.id, slot, face: 'front' } }); p.devices[d.id] = d }
  }
  const l = layout(p, 'left')
  const pis = l.faces.filter((f) => f.device.kind === 'sbc')
  expect(pis).toHaveLength(36)
  for (const a of pis) for (const b of pis) if (a !== b) expect(a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01).toBe(false)
  for (const a of pis) { expect(a.y).toBeGreaterThanOrEqual(l.columns[0].y - 25); expect(a.y + a.h).toBeLessThanOrEqual(l.floor + 20) }
})
it('leaves out sides without ports in the compact layout', () => {
  const p = exampleProject()
  const l = layout(p, 'all', true)
  expect(l.columns.map((c) => (c.rack?.name ?? 'off') + ' ' + c.side)).toEqual(['Compute front', 'Compute rear', 'Compute left', 'Drives front', 'Drives rear', 'off front'])
  for (const c of p.cables) { expect(l.spots.get(c.a)!.hidden).toBe(false); expect(l.spots.get(c.b)!.hidden).toBe(false) }
})
it('puts the front at the right seen from the left, and turns round for rear-facing gear', () => {
  const p = makeProject()
  const d = makeDevice('switch', { place: { at: 'rack', rackId: p.racks[0].id, u: 1, face: 'front' } })
  p.devices[d.id] = d
  const at = () => { const l = layout(p, 'left'); return { f: l.faces[0], c: l.columns[0] } }
  expect(at().f.side).toBe('left'); expect(at().f.x + at().f.w).toBeCloseTo(at().c.x + at().c.w)
  d.place.face = 'rear'
  expect(at().f.side).toBe('right'); expect(at().f.x).toBeCloseTo(at().c.x)
})
it('works with no racks at all', () => {
  const p = makeProject(); p.racks = []
  expect(layout(p, 'both').columns).toHaveLength(2)
})
