import { expect, it } from 'vitest'
import { exampleProject } from '../src/model/example'
import { cablePath, layout, slotRects } from '../src/model/layout'
import { makeDevice, makeProject } from '../src/model/make'

it('draws every port exactly where its gear is, in every view', () => {
  const p = exampleProject()
  const all = Object.values(p.devices).flatMap((d) => d.ports)
  const both = layout(p, 'both')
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
it('works with no racks at all', () => {
  const p = makeProject(); p.racks = []
  expect(layout(p, 'both').columns).toHaveLength(2)
})
