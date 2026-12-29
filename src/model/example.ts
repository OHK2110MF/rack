import { cableDefaults, portIndex } from './rules'
import { makeDevice, makeDrive, makePorts, makeProject, makeRack, makeWireless, tidyPorts, uid } from './make'
import { RACK_19, U } from './catalog'
import type { Device, Project } from './types'
import { tidyAll } from './layout'

/** A compute rack next to a drive rack, to show what the planner can do. */
export function exampleProject(): Project {
  const p = makeProject('Example: compute + drives')
  const compute = makeRack({ name: 'Compute', units: 15 })
  const disks = makeRack({ name: 'Drives', units: 15, color: '#30363b' })
  p.racks = [compute, disks]
  const put = (rackId: string, u: number, kind: string, over: Partial<Device>, edit?: (d: Device) => void) => {
    const d = makeDevice(kind, { ...over, place: { at: 'rack', rackId, u, face: 'front' } })
    edit?.(d)
    p.devices[d.id] = d
    return d
  }
  const retidy = (d: Device) => { tidyPorts(d, 'front', RACK_19, d.u * U); tidyPorts(d, 'rear', RACK_19, d.u * U) }

  const router = put(compute.id, 15, 'router', { name: 'Edge router', model: 'Self-built N100', power: { idle: 9, max: 22, capacity: 0 } })
  const patch = put(compute.id, 14, 'patch', { name: 'Patch', model: '24-port keystone' })
  const sw = put(compute.id, 13, 'switch', { name: 'Core switch', model: '24 x 1 Gb + 4 x 10 Gb', specs: { managed: 'Managed', cooling: 'Fanless' }, power: { idle: 18, max: 34, capacity: 0 } }, (d) => {
    d.ports.splice(24, 0, ...makePorts({ n: 4, type: 'sfpplus', speed: '10 Gb', name: 'SFP+' })); retidy(d)
  })
  const mount = put(compute.id, 12, 'mount', { name: 'Pi mount', model: '3D printed, 3 x Pi', specs: { material: 'PETG' } })
  const pis = [0, 1, 2].map((slot) => {
    const d = makeDevice('sbc', { name: `pi-${slot + 1}`, model: 'Raspberry Pi 5', specs: { cpu: 'BCM2712', ram: '8 GB', storage: '256 GB NVMe' }, power: { idle: 3, max: 12, capacity: 0 }, place: { at: 'slot', parentId: mount.id, slot, face: 'front' } })
    p.devices[d.id] = d
    // As on a real board: power, video and camera connectors run along one long edge.
    d.ports = [...d.ports.filter((q) => q.face === 'front'), ...makePorts({ n: 1, type: 'usbc', name: 'Power in', power: 'in', face: 'left' }), ...makePorts({ n: 2, type: 'minihdmi', name: 'HDMI', face: 'left' }), ...makePorts({ n: 2, type: 'mipi', name: 'CSI/DSI', face: 'left' })]
    tidyAll(p, d)
    return d
  })
  const node = (n: number, u: number) => put(compute.id, u, 'computer', { name: `node-${n}`, model: 'Ryzen 9 build', finish: 'mesh', specs: { cpu: 'Ryzen 9 5950X', ram: '128 GB ECC', storage: '2 x 2 TB NVMe', os: 'Proxmox VE', psu: '650 W Gold' }, power: { idle: 65, max: 290, capacity: 0 } }, (d) => {
    d.ports.push(...makePorts({ n: 2, type: 'sfpplus', speed: '10 Gb', face: 'rear', name: '10G' }), ...makePorts({ n: 1, type: 'sasext', speed: '12 Gb SAS', face: 'rear', name: 'HBA' })); retidy(d)
  })
  const brush = put(compute.id, 11, 'brush', { name: 'Brush panel' })
  const n1 = node(1, 9), n2 = node(2, 7)
  const ups = put(compute.id, 1, 'ups', { name: 'UPS', model: '1500 VA line-interactive', power: { idle: 15, max: 25, capacity: 900 } })
  const pdu1 = put(compute.id, 4, 'pdu', { name: 'PDU A', model: '8 x C13' }, (d) => { d.place.face = 'rear' })
  put(compute.id, 5, 'blank', {})

  const drive = (tb: number, pool: string, c: string) => makeDrive({ filled: true, model: 'Refurb enterprise', tb, media: 'HDD', iface: 'SAS', pool, color: c, watts: 7 })
  const shelf = (name: string, u: number, tb: number, pool: string, c: string, filled: number) => put(disks.id, u, 'drives', { name, u: 4, model: '24-bay disk shelf', power: { idle: 40, max: 60, capacity: 0 } }, (d) => {
    d.drives = { ...d.drives!, rows: 6, cols: 4, bays: Array.from({ length: 24 }, (_, i) => (i < filled ? drive(tb, pool, c) : makeDrive())) }; retidy(d)
  })
  const a = shelf('Shelf A', 11, 12, 'tank', '#2f7de1', 24), b = shelf('Shelf B', 7, 8, 'backup', '#19b5b0', 16)
  const pdu2 = put(disks.id, 2, 'pdu', { name: 'PDU B', model: '8 x C13' }, (d) => { d.place.face = 'rear' })
  const wall = makeDevice('outlet', { name: 'Wall', model: '15 A circuit', power: { idle: 0, max: 0, capacity: 1440 } })
  const modem = makeDevice('custom', { name: 'Modem', model: 'ISP box', offWidth: 160, power: { idle: 8, max: 12, capacity: 0 }, label: { show: true, model: true, x: 0.06, y: 0.24, size: 9 } })
  modem.ports = makePorts({ n: 1, type: 'rj45', speed: '1 Gb', name: 'LAN' })
  tidyPorts(modem, 'front', 160, U)
  p.devices[wall.id] = wall; p.devices[modem.id] = modem

  const link = (x: Device, xn: string, y: Device, yn: string, over = {}) => {
    const pa = x.ports.find((q) => q.name === xn)!, pb = y.ports.find((q) => q.name === yn)!
    p.cables.push({ id: uid(), a: pa.id, b: pb.id, length: '', label: '', notes: '', via: [], ...cableDefaults(portIndex(p).get(pa.id)!.port, pb), ...over })
  }
  link(modem, 'LAN', router, 'WAN', { color: '#f2b705', label: 'WAN', length: '5 m' })
  link(router, 'LAN 1', sw, 'Port 1', { length: '0.3 m' })
  pis.forEach((pi, i) => link(pi, 'LAN', sw, `Port ${5 + i}`, { color: '#2e9e4f', length: '0.3 m' }))
  link(patch, 'Front 1', sw, 'Port 9', { length: '0.2 m' })
  link(patch, 'Front 2', sw, 'Port 10', { length: '0.2 m' })
  link(patch, 'Rear 1', n1, 'LAN 1', { length: '1 m' }); link(patch, 'Rear 2', n2, 'LAN 1', { length: '1 m' })
  link(n1, '10G 1', sw, 'SFP+ 1', { length: '2 m', via: [brush.id] }); link(n2, '10G 1', sw, 'SFP+ 2', { length: '2 m', via: [brush.id] })
  link(n1, 'HBA', a, 'SAS 1', { length: '3 m', label: 'tank' }); link(n2, 'HBA', b, 'SAS 1', { length: '3 m', label: 'backup' })
  link(wall, 'Outlet 1', ups, 'Mains in'); link(wall, 'Outlet 2', pdu2, 'Mains in')
  link(ups, 'Outlet 1', pdu1, 'Mains in')
  ;[sw, n1, n2].forEach((d, i) => link(pdu1, `Outlet ${i + 1}`, d, 'Power in'))
  ;[a, b].forEach((d, i) => link(pdu2, `Outlet ${i + 1}`, d, 'Power in'))
  p.wireless.push(makeWireless(router.id, pis[2].id, { type: 'Wi-Fi 6', network: 'homelab', speed: '5 GHz' }))
  return p
}
