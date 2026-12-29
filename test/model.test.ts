import { describe, expect, it } from 'vitest'
import { copyBundle, makeDevice, makePorts, makeProject, makeWireless } from '../src/model/make'
import { KINDS, portSize } from '../src/model/catalog'
import { bundleOf, childrenOf, firstFree, fits, placeProblem, rackOf, removeDevice, resizeHolder, settles, snapUnit, tallest, typeName, usedUnits } from '../src/model/rules'
import { exampleProject } from '../src/model/example'
import { airPath, cableRun, faceSize, layout, resize } from '../src/model/layout'
import { readProject } from '../src/model/normalize'
import type { Device, Project } from '../src/model/types'

const inRack = (p: Project, d: Device, u: number, face: 'front' | 'rear' = 'front') => {
  d.place = { at: 'rack', rackId: p.racks[0].id, u, face }; p.devices[d.id] = d; return d
}
const piMount = () => {
  const p = makeProject()
  const m = inRack(p, makeDevice('mount'), 5)
  const pis = [0, 1, 2].map((slot) => { const d = makeDevice('sbc', { name: `pi${slot}`, place: { at: 'slot', parentId: m.id, slot, face: 'front' } }); p.devices[d.id] = d; return d })
  return { p, m, pis }
}

describe('placing gear', () => {
  it('refuses overlaps and gear that sticks out of the rack', () => {
    const p = makeProject()
    inRack(p, makeDevice('computer'), 3) // 2U: units 3 and 4
    const one = makeDevice('blank', { fullDepth: true })
    const at = (u: number) => fits(p, one, { at: 'rack', rackId: p.racks[0].id, u, face: 'front' })
    expect([2, 3, 4, 5].map(at)).toEqual([true, false, false, true])
    expect(at(0)).toBe(false); expect(at(12)).toBe(true); expect(at(13)).toBe(false)
  })
  it('lets shallow gear share a unit front and rear, but not full-depth gear', () => {
    const p = makeProject()
    inRack(p, makeDevice('switch'), 1)
    const rear = { at: 'rack', rackId: p.racks[0].id, u: 1, face: 'rear' } as const
    expect(fits(p, makeDevice('pdu'), rear)).toBe(true)
    expect(fits(p, makeDevice('ups'), rear)).toBe(false)
  })
  it('holds three Pis in one 1U mount, each its own device', () => {
    const { p, m, pis } = piMount()
    expect(m.u).toBe(1)
    expect(childrenOf(p, m.id)).toHaveLength(3)
    expect(rackOf(p, pis[2])).toBe(p.racks[0].id)
    expect(placeProblem(p, makeDevice('sbc'), { at: 'slot', parentId: m.id, slot: 1, face: 'front' })).toContain('pi1')
    expect(fits(p, makeDevice('mount'), { at: 'slot', parentId: m.id, slot: 1, face: 'front' })).toBe(false)
  })
  it('finds no spot when the rack is full', () => {
    const p = makeProject()
    inRack(p, makeDevice('computer', { u: 12 }), 1)
    expect(firstFree(p, makeDevice('blank'))).toBeNull()
  })
})

describe('half units', () => {
  const setup = () => {
    const p = makeProject(), rackId = p.racks[0].id
    const at = (u: number) => ({ at: 'rack' as const, rackId, u, face: 'front' as const })
    const add = (h: number, u: number) => { const d = makeDevice('blank', { u: h, place: at(u) }); p.devices[d.id] = d; return d }
    return { p, rackId, at, add, one: makeDevice('blank'), half: makeDevice('blank', { u: 0.5 }) }
  }
  it('fits two in one unit and no third', () => {
    const { p, at, add, half, one, rackId } = setup()
    add(0.5, 3)
    expect(fits(p, half, at(3))).toBe(false)
    expect(fits(p, half, at(3.5))).toBe(true)
    expect(fits(p, one, at(3))).toBe(false)
    add(0.5, 3.5)
    expect(usedUnits(p, rackId)).toBe(1)
    expect(fits(p, one, at(4))).toBe(true)
  })
  it('stops at the top of the rack', () => {
    const { p, at, add, half, one, rackId } = setup()
    expect(fits(p, half, at(12.5))).toBe(true)
    expect(fits(p, half, at(13))).toBe(false)
    expect(fits(p, one, at(12.5))).toBe(false)
    expect(firstFree(p, half)).toMatchObject({ u: 12.5 })
    add(0.5, 12.5)
    expect(tallest(p, rackId)).toBe(12)
    expect(firstFree(p, one)).toMatchObject({ u: 11 })
  })
  it('keeps whole gear on whole units unless only a half-way gap is left', () => {
    const { p, at, add, one } = setup()
    expect(settles(p, one, at(5.5))).toBe(false)
    add(0.5, 5); add(0.5, 6.5)
    expect(settles(p, one, at(5.5))).toBe(true)
  })
  it('lets whole gear drop into any free half position', () => {
    const { p, rackId, add, one } = setup()
    const drop = (low: number) => snapUnit(p, one, rackId, low, 'front').u
    expect([5, 5.2, 5.5, 5.8, 6].map(drop)).toEqual([5, 5, 5.5, 6, 6])
    add(0.5, 5) // the top half of unit 5 is free, and so is unit 6
    expect(drop(5.1)).toBe(5.5)
    expect(drop(5.5)).toBe(5.5)
    expect(drop(6)).toBe(6)
    add(1, 8)
    expect(drop(7.5)).toBe(7) // slides out from under unit 8
    expect(fits(p, one, snapUnit(p, one, rackId, 8, 'front'))).toBe(false) // right on top is still refused
    expect(drop(-3)).toBe(1); expect(drop(99)).toBe(12)
  })
  it('survives saving, and rounds odd sizes', () => {
    const { p, add } = setup()
    const a = add(0.5, 4.5), b = add(1.5, 6)
    const read = () => readProject(JSON.parse(JSON.stringify(p))).devices
    expect(read()[a.id]).toMatchObject({ u: 0.5, place: { u: 4.5 } })
    expect(read()[b.id].u).toBe(1.5)
    a.u = 0.1; b.u = 1.7
    expect(read()[a.id].u).toBe(0.5); expect(read()[b.id].u).toBe(1.5)
  })
  it('re-tidies ports only when a shorter face crowds them', () => {
    const { p, at } = setup()
    const d = makeDevice('switch', { place: at(1) }); p.devices[d.id] = d
    resize(p, d.id, { u: 0.5 })
    const s = faceSize(p, d)
    for (const q of d.ports.filter((x) => x.face === 'front')) { const h = portSize(q).h / 2; expect(q.y * s.h - h).toBeGreaterThan(-0.5); expect(q.y * s.h + h).toBeLessThan(s.h + 0.5) }
    const xs = d.ports.map((q) => [q.x, q.y])
    resize(p, d.id, { u: 2 })
    expect(d.ports.map((q) => [q.x, q.y])).toEqual(xs)
  })
})

describe('brush panels', () => {
  const setup = () => {
    const p = exampleProject()
    const cable = p.cables.find((c) => c.via.length)!
    return { p, cable, brush: p.devices[cable.via[0]] }
  }
  it('take a cable in at the front and out at the rear', () => {
    const { p, cable, brush } = setup()
    const l = layout(p, 'both')
    const run = cableRun(p, l, cable, 'tidy', 0)!
    expect(run.holes.map((h) => l.columns[h.column].side).sort()).toEqual(['front', 'rear'])
    expect(run.ends).toHaveLength(2)
    expect(run.d.match(/M/g)).toHaveLength(2)
    for (const h of run.holes) { const f = l.faces.find((x) => x.device === brush && x.column === h.column)!; expect(h.x > f.x && h.x < f.x + f.w && h.y > f.y && h.y < f.y + f.h).toBe(true) }
  })
  it('end the cable at the brush when only one side is shown', () => {
    const { p, cable } = setup()
    for (const v of ['front', 'rear'] as const) { const run = cableRun(p, layout(p, v), cable, 'tidy', 0)!; expect(run.ends).toHaveLength(1); expect(run.ends[0].hidden).toBe(false); expect(run.holes).toHaveLength(1) }
    for (const v of ['left', 'right', 'all'] as const) expect(cableRun(p, layout(p, v), cable, 'loose', 0)!.d).not.toContain('NaN')
  })
  it('can be chained, are kept when saved, and leave the cable plugged in when deleted', () => {
    const { p, cable, brush } = setup()
    const two = makeDevice('brush', { place: { at: 'rack', rackId: p.racks[1].id, u: 5, face: 'front' } }); p.devices[two.id] = two
    cable.via.push(two.id)
    expect(cableRun(p, layout(p, 'both'), cable, 'tidy', 0)!.holes).toHaveLength(4)
    const back = readProject(JSON.parse(JSON.stringify(p)))
    const same = back.cables.find((c) => c.id === cable.id)!
    expect(same.via).toEqual([brush.id, two.id])
    removeDevice(back, brush.id)
    expect(back.cables).toHaveLength(p.cables.length)
    expect(same.via).toEqual([two.id])
    expect(readProject(JSON.parse(JSON.stringify(p, (k, v) => (k === 'via' ? undefined : v)))).cables.every((c) => !c.via.length)).toBe(true)
  })
})

describe('wireless links', () => {
  const linked = () => {
    const p = makeProject(), a = makeDevice('router', { name: 'AP' }), b = makeDevice('blank', { name: 'Laptop', place: { at: 'off', face: 'front' } })
    a.place = { at: 'rack', rackId: p.racks[0].id, u: 3, face: 'front' }
    p.devices[a.id] = a; p.devices[b.id] = b
    p.wireless.push(makeWireless(a.id, b.id, { type: 'Wi-Fi 6', network: 'home' }))
    return { p, a, b }
  }
  it('need no ports, survive saving, and go with their gear', () => {
    const { p, b } = linked()
    const back = readProject(JSON.parse(JSON.stringify(p)))
    expect(back.wireless).toEqual(p.wireless)
    removeDevice(back, b.id)
    expect(back.wireless).toEqual([])
  })
  it('opens projects saved before they existed, and drops broken ones', () => {
    const { p, a } = linked()
    expect(readProject({ ...p, wireless: undefined }).wireless).toEqual([])
    expect(readProject({ ...p, wireless: [makeWireless(a.id, a.id), makeWireless(a.id, 'gone'), null] }).wireless).toEqual([])
  })
  it('are drawn in every view, even to gear hidden behind other gear', () => {
    const { p, a, b } = linked()
    a.fullDepth = false
    const back = makeDevice('blank', { fullDepth: false, place: { at: 'rack', rackId: p.racks[0].id, u: 3, face: 'rear' } }); p.devices[back.id] = back
    for (const v of ['front', 'rear', 'left', 'right', 'both', 'all'] as const) for (const compact of [true, false]) expect(airPath(p, layout(p, v, compact), a.id, b.id, 0)?.d).toMatch(/^M[\d.-]+ /)
  })
})

describe('mount slots', () => {
  it('keeps gear at its row and column when the grid grows', () => {
    const { p, m, pis } = piMount()
    expect(resizeHolder(p, m.id, 2, 4)).toBe('')
    expect(pis.map((d) => d.place.at === 'slot' && d.place.slot)).toEqual([0, 1, 2])
  })
  it('refuses to shrink over gear', () => {
    const { p, m } = piMount()
    expect(resizeHolder(p, m.id, 1, 2)).toContain('pi2')
    expect(m.holder!.cols).toHaveLength(3)
  })
})

describe('copy and delete', () => {
  it('copies a mount with everything in it and shares no ids', () => {
    const { p, m } = piMount()
    const c = copyBundle(bundleOf(p, m.id))
    const ids = (ds: Device[]) => ds.flatMap((d) => [d.id, ...d.ports.map((x) => x.id)])
    const old = new Set(ids(Object.values(p.devices)))
    expect(c.children).toHaveLength(3)
    expect(ids([c.root, ...c.children]).some((i) => old.has(i))).toBe(false)
    expect(c.children.every((k) => k.place.at === 'slot' && k.place.parentId === c.root.id)).toBe(true)
  })
  it('deletes a mount with its contents and their cables', () => {
    const p = exampleProject()
    const m = Object.values(p.devices).find((d) => d.name === 'Pi mount')!
    const [n, c] = [Object.keys(p.devices).length, p.cables.length]
    removeDevice(p, m.id)
    expect(Object.keys(p.devices)).toHaveLength(n - 4)
    expect(p.cables).toHaveLength(c - 3)
  })
})

describe('starting points', () => {
  it('keeps every port on the face', () => {
    for (const k of KINDS) for (const q of makeDevice(k.key).ports) {
      expect(q.x, k.key).toBeGreaterThan(0); expect(q.x).toBeLessThan(1); expect(q.y).toBeGreaterThan(0); expect(q.y).toBeLessThan(1)
    }
  })
})

describe('reading files', () => {
  it('round-trips a project unchanged', () => {
    const p = exampleProject()
    expect(readProject(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })
  it('opens projects saved before gear had sides and depth', () => {
    const p = exampleProject()
    const old = JSON.parse(JSON.stringify(p, (k, v) => (k === 'depth' ? undefined : v)))
    const out = readProject(old)
    expect(out.racks[0].depth).toBe(700)
    expect(Object.values(out.devices).find((d) => d.kind === 'sbc')!.depth).toBe(95)
    expect(out.cables).toHaveLength(p.cables.length)
  })
  it('keeps GPIO header sizes and limits silly ones', () => {
    const p = makeProject(), d = makeDevice('sbc')
    d.ports.push(...makePorts({ n: 1, type: 'gpio' }), ...makePorts({ n: 1, type: 'gpio', pins: { rows: 3, cols: 10 } })); p.devices[d.id] = d
    const read = () => readProject(JSON.parse(JSON.stringify(p))).devices[d.id].ports.filter((q) => q.type === 'gpio')
    expect(read().map(typeName)).toEqual(['GPIO 2x20', 'GPIO 3x10'])
    expect(portSize(read()[1])).toEqual({ w: 25.4, h: 3 * 2.54 })
    d.ports.at(-1)!.pins = { rows: 1e9, cols: -4 }
    expect(read()[1].pins).toEqual({ rows: 10, cols: 1 })
  })
  it('updates the older USB speed names', () => {
    const p = makeProject(), d = makeDevice('sbc')
    d.ports[1].speed = '5 Gb USB'; p.devices[d.id] = d
    expect(readProject(p).devices[d.id].ports[1].speed).toBe('USB 3.0 (5 Gb)')
  })
  it('rejects something that is not a project', () => {
    for (const bad of [null, 3, [], {}, { racks: 'x', devices: {} }]) expect(() => readProject(bad)).toThrow('not a rack project')
  })
  it('repairs damaged data instead of failing', () => {
    const p = exampleProject() as unknown as { racks: { units: unknown }[]; devices: Record<string, unknown>; cables: unknown[] }
    p.devices.junk = { u: 'huge', color: 'url(x)', ports: [null, { type: 'nope', x: 1e9 }], place: { at: 'slot', parentId: 'gone', slot: 2 }, power: { idle: -5 } }
    p.cables.push({ a: 'gone', b: 'gone' }, null)
    const out = readProject(p)
    const junk = Object.values(out.devices).find((d) => d.ports.some((q) => q.type === 'custom'))!
    expect(junk).toMatchObject({ u: 1, color: '#2b3136', place: { at: 'off' }, power: { idle: 0 } })
    expect(out.cables).toHaveLength(p.cables.length - 2)
  })
  it('moves overlapping gear off the rack rather than dropping it', () => {
    const p = makeProject()
    inRack(p, makeDevice('computer'), 1); inRack(p, makeDevice('computer'), 2)
    const out = Object.values(readProject(p).devices)
    expect(out.map((d) => d.place.at).sort()).toEqual(['off', 'rack'])
  })
})
