import { describe, expect, it } from 'vitest'
import { makeDevice, makePorts, makeProject, numberJacks, uid } from '../src/model/make'
import { cableDefaults, checkCable, connectProblem, jacks, monthlyCost, otherSideText, portIndex, ownPower, rawTb, speedOf, supplyLoads, totalPower, usbColor } from '../src/model/rules'
import { readProject } from '../src/model/normalize'
import type { Device, Project } from '../src/model/types'

const port = (type: string, speed = '') => makePorts({ n: 1, type, speed })[0]
const cable = (p: Project, a: string, b: string) => p.cables.push({ id: uid(), a, b, type: '', color: '#000000', length: '', label: '', notes: '', via: [] })
const link = (p: Project, from: Device, to: Device, n = 0) =>
  cable(p, from.ports.filter((x) => x.power === 'out')[n].id, to.ports.find((x) => x.power === 'in')!.id)

describe('cable checks', () => {
  it('reads speeds the way people write them', () => {
    expect(['10/100/1000 Mb', '2.5 Gb', '100 mbps', '10G', 'fast'].map(speedOf)).toEqual([1000, 2500, 100, 10000, 0])
  })
  it('knows USB generations by name and colors them as real ports are', () => {
    expect(['USB 1.1', 'USB 2.0', 'USB 3.0', 'USB 3.2 Gen 1', 'USB 3.1 Gen 2', 'USB 3.2 Gen 2x2', 'USB4'].map(speedOf)).toEqual([12, 480, 5000, 5000, 10000, 20000, 40000])
    const [white, black, blue, teal, red, yellow] = ['USB 1.1', 'USB 2.0', 'USB 3.0 (5 Gb)', 'USB 3.1 (10 Gb)', 'USB 3.2 (20 Gb)', 'USB always on'].map(usbColor)
    expect(new Set([white, black, blue, teal, red, yellow]).size).toBe(6)
    expect(usbColor('USB 3.2 Gen 2')).toBe(teal)
    expect(usbColor('')).toBe(black)
  })
  it('keeps camera and display ribbons apart', () => {
    expect(checkCable(port('csi'), port('dsi'))[0].level).toBe('warn')
    expect(checkCable(port('csi'), port('mipi'))[0].level).toBe('info')
    expect(checkCable(port('csi'), port('csi'))).toEqual([])
  })
  it('knows SATA power from SATA data', () => {
    const [data, into, out] = [port('sata'), port('satapowerin'), port('satapowerout')]
    expect(checkCable(data, port('sata'))).toEqual([])
    expect(checkCable(out, into)).toEqual([])
    expect(checkCable(data, into).some((f) => f.level === 'warn')).toBe(true)
    expect(checkCable(into, port('satapowerin'))[0].level).toBe('warn')
    expect(checkCable(port('atx'), into).map((f) => f.level)).toEqual(['info'])
    expect(cableDefaults(data, port('sata')).type).toBe('SATA')
    expect(cableDefaults(out, into).type).toBe('SATA power')
    expect(cableDefaults(port('atx'), into).type).toBe('SATA power')
  })
  it('does not take cables in a card reader', () => {
    expect(checkCable(port('sd'), port('usba'))[0].text).toContain('memory card')
  })
  it('accepts matching connectors', () => {
    expect(checkCable(port('rj45', '1 Gb'), port('rj45', '10/100/1000 Mb'))).toEqual([])
    expect(checkCable(port('c13'), port('c14'))).toEqual([])
  })
  it('warns about connectors that cannot join and notes adapters and slow links', () => {
    expect(checkCable(port('rj45'), port('sasext'))[0].level).toBe('warn')
    expect(checkCable(port('usbc'), port('hdmi'))[0].level).toBe('info')
    expect(checkCable(port('rj45', '1 Gb'), port('rj45', '2.5 Gb'))[0].text).toContain('1 Gb')
    expect(checkCable(port('c14'), port('c14'))[0].text).toContain('Both ends take power')
  })
  it('warns when a power input is plugged into something that supplies none', () => {
    const pi = makePorts({ n: 1, type: 'usbc', power: 'in' })[0]
    expect(checkCable(port('rj45'), pi)[0]).toMatchObject({ level: 'warn' })
    expect(checkCable(port('usba'), pi)).toEqual([]) // USB ports can power small gear
  })
  it('allows one cable per port unless told otherwise', () => {
    const p = makeProject()
    const a = makeDevice('router'), b = makeDevice('switch')
    p.devices = { [a.id]: a, [b.id]: b }
    cable(p, a.ports[0].id, b.ports[0].id)
    expect(connectProblem(p, a.ports[0].id, b.ports[1].id)).toContain('already in use')
    a.ports[0].multi = true
    expect(connectProblem(p, a.ports[0].id, b.ports[1].id)).toBe('')
    expect(connectProblem(p, a.ports[1].id, a.ports[1].id)).toContain('two different')
  })
})

describe('patch panels', () => {
  const setup = () => {
    const p = makeProject()
    const add = (kind: string, name: string) => { const d = makeDevice(kind, { name, place: { at: 'off', face: 'front' } }); p.devices[d.id] = d; return d }
    const a = add('patch', 'A'), b = add('patch', 'B'), sw = add('switch', 'Switch')
    const at = (d: Device, name: string) => d.ports.find((q) => q.name === name)!
    const text = (id: string) => otherSideText(p, portIndex(p), id)
    return { p, a, b, sw, at, text }
  }
  it('tell you what the other side is plugged into, from either side', () => {
    const { p, a, sw, at, text } = setup()
    expect(text(at(a, 'Front 3').id)).toBe('Other side (Rear 3) has nothing plugged in')
    cable(p, at(a, 'Rear 3').id, sw.ports[4].id)
    expect(text(at(a, 'Front 3').id)).toBe(`Other side (Rear 3) goes to Switch: ${sw.ports[4].name}`)
    expect(text(at(a, 'Rear 3').id)).toBe('Other side (Front 3) has nothing plugged in')
    expect(text(at(a, 'Front 4').id)).toContain('nothing')
    expect(text(sw.ports[0].id)).toBe('')
  })
  it('follow the cable through a second panel, and stop at loops', () => {
    const { p, a, b, sw, at, text } = setup()
    cable(p, at(a, 'Rear 1').id, at(b, 'Rear 7').id)
    cable(p, at(b, 'Front 7').id, sw.ports[0].id)
    expect(text(at(a, 'Front 1').id)).toBe(`Other side (Rear 1) goes to B: Rear 7, then Switch: ${sw.ports[0].name}`)
    cable(p, at(a, 'Rear 2').id, at(b, 'Rear 2').id); cable(p, at(b, 'Front 2').id, at(a, 'Front 2').id)
    expect(text(at(a, 'Front 2').id)).toContain('B: Rear 2')
  })
  it('keep jacks paired when ports are renamed, removed, added or saved', () => {
    const { p, a, at } = setup()
    const rearOf = (d: Device, front: string) => jacks(d).find((j) => j.front?.name === front)?.rear?.name
    at(a, 'Front 1').name = 'Bedroom 2'
    a.ports = a.ports.filter((q) => q.name !== 'Front 3')
    numberJacks(a)
    expect(rearOf(a, 'Bedroom 2')).toBe('Rear 1')
    expect(rearOf(a, 'Front 4')).toBe('Rear 4')
    expect(jacks(a)).toHaveLength(24)
    const back = readProject(JSON.parse(JSON.stringify(p))).devices[a.id]
    expect(rearOf(back, 'Bedroom 2')).toBe('Rear 1')
    a.ports.push(...makePorts({ n: 1, type: 'rj45', name: 'New' })); numberJacks(a)
    expect(rearOf(a, 'New')).toBe('Rear 3')
  })
  it('work in projects saved before jacks were numbered', () => {
    const { p, a } = setup()
    a.ports = a.ports.filter((q) => q.name !== 'Front 2')
    const back = readProject(JSON.parse(JSON.stringify(p, (k, v) => (k === 'jack' ? undefined : v)))).devices[a.id]
    expect(jacks(back).find((j) => j.front?.name === 'Front 3')!.rear!.name).toBe('Rear 3')
  })
})

describe('power', () => {
  const lab = () => {
    const p = makeProject()
    p.settings = { currency: '$', rate: 0.2, load: 50 }
    const pc = makeDevice('computer', { power: { idle: 50, max: 150, capacity: 0 } })
    const ups = makeDevice('ups', { power: { idle: 10, max: 10, capacity: 100 } }), pdu = makeDevice('pdu')
    p.devices = { [pc.id]: pc, [ups.id]: ups, [pdu.id]: pdu }
    return { p, pc, ups, pdu }
  }
  it('adds up idle, average and max', () => {
    expect(totalPower(lab().p)).toEqual({ idle: 60, avg: 110, max: 160 })
    expect(monthlyCost(lab().p, 1000)).toBeCloseTo(146)
  })
  it('counts drives, and never lets max fall below idle', () => {
    const { p } = lab()
    const d = makeDevice('drives', { power: { idle: 20, max: 5, capacity: 0 } })
    Object.assign(d.drives!.bays[0], { filled: true, watts: 7, tb: 12 }); Object.assign(d.drives!.bays[1], { watts: 7, tb: 12 })
    expect(ownPower(p, d)).toEqual({ idle: 27, avg: 27, max: 27 })
    expect(rawTb([d])).toBe(12)
  })
  it('passes load up through a PDU to the UPS', () => {
    const { p, pc, ups, pdu } = lab()
    link(p, ups, pdu); link(p, pdu, pc)
    expect(supplyLoads(p).get(pdu.id)!.load.max).toBe(150)
    expect(supplyLoads(p).get(ups.id)!.load.max).toBe(150)
  })
  it('splits the draw of gear with two feeds', () => {
    const { p, pc, ups, pdu } = lab()
    pc.ports.push(...makePorts({ n: 1, type: 'c14' }))
    const ins = pc.ports.filter((x) => x.power === 'in')
    cable(p, ups.ports[0].id, ins[0].id); cable(p, pdu.ports[0].id, ins[1].id)
    expect(supplyLoads(p).get(ups.id)!.load.max).toBe(75)
    expect(supplyLoads(p).get(pdu.id)!.load.max).toBe(75)
  })
  it('ends when power is wired in a loop', () => {
    const { p, ups, pdu } = lab()
    link(p, ups, pdu); link(p, pdu, ups)
    expect(supplyLoads(p).get(ups.id)!.load.max).toBe(0)
  })
})
