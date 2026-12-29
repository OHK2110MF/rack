import type { Port, PowerRole } from './types'

export interface PortType { key: string; name: string; w: number; h: number; family: string; power?: PowerRole; cable: string; color: string }

const p = (key: string, name: string, w: number, h: number, family: string, cable: string, color: string, power?: PowerRole): PortType =>
  ({ key, name, w, h, family, cable, color, power })

/** Connector shapes only (sizes in mm). Anything else is "custom". */
export const PORT_TYPES: PortType[] = [
  p('rj45', 'RJ45', 13, 11.5, 'rj45', 'Cat 6', '#2f7de1'),
  p('sfp', 'SFP', 14, 9.5, 'sfp', 'Fiber OM4', '#19b5b0'),
  p('sfpplus', 'SFP+', 14, 9.5, 'sfp', 'DAC', '#5b6470'),
  p('sfp28', 'SFP28', 14, 9.5, 'sfp', 'DAC', '#5b6470'),
  p('qsfp', 'QSFP+ / QSFP28', 19, 9.5, 'qsfp', 'DAC', '#5b6470'),
  p('lc', 'Fiber LC', 12, 7, 'lc', 'Fiber OM4', '#19b5b0'),
  p('usba', 'USB-A', 13, 6, 'usb', 'USB', '#8b5cf6'),
  p('usbc', 'USB-C', 9.5, 4, 'usb', 'USB', '#8b5cf6'),
  p('usbb', 'USB-B', 9, 8.5, 'usb', 'USB', '#8b5cf6'),
  p('usbmicro', 'Micro / Mini USB', 8, 3.6, 'usb', 'USB', '#8b5cf6'),
  p('tb', 'Thunderbolt', 9.5, 4, 'usb', 'Thunderbolt', '#8b5cf6'),
  p('hdmi', 'HDMI', 15, 6, 'hdmi', 'HDMI', '#d6469a'),
  p('minihdmi', 'Mini / Micro HDMI', 9, 4, 'hdmi', 'HDMI', '#d6469a'),
  p('dp', 'DisplayPort', 16, 6, 'dp', 'DisplayPort', '#d6469a'),
  p('vga', 'VGA', 22, 10, 'vga', 'VGA', '#d6469a'),
  p('serial', 'Serial (DB9)', 22, 10, 'serial', 'Serial', '#9aa3ad'),
  p('csi', 'CSI camera', 17, 5, 'csi', 'Ribbon', '#d9d6cc'),
  p('dsi', 'DSI display', 17, 5, 'dsi', 'Ribbon', '#d9d6cc'),
  p('mipi', 'CSI / DSI (either)', 14, 5, 'mipi', 'Ribbon', '#d9d6cc'),
  p('gpio', 'GPIO header', 50.8, 5.1, 'gpio', 'Jumper wires', '#d6469a'),
  p('sata', 'SATA data', 13, 4, 'sata', 'SATA', '#d93a3a'),
  p('satapowerin', 'SATA power in', 24, 4.5, 'satapower', 'SATA power', '#f2b705', 'in'),
  p('satapowerout', 'SATA power out', 24, 4.5, 'satapower', 'SATA power', '#f2b705', 'out'),
  p('sasint', 'Mini-SAS internal', 17, 7, 'sas', 'SAS', '#e07b1f'),
  p('sasext', 'Mini-SAS external', 22, 9, 'sas', 'SAS', '#e07b1f'),
  p('sd', 'Card reader: SD', 26, 4.5, 'card', 'Custom', '#9aa3ad'),
  p('microsd', 'Card reader: microSD', 13, 3, 'card', 'Custom', '#9aa3ad'),
  p('cf', 'Card reader: CompactFlash', 44, 6, 'card', 'Custom', '#9aa3ad'),
  p('coax', 'Coax', 10, 10, 'coax', 'Coax', '#9aa3ad'),
  p('rj11', 'RJ11', 10, 9, 'rj11', 'Phone', '#9aa3ad'),
  p('audio', 'Audio 3.5 mm', 7, 7, 'audio', 'Audio', '#9aa3ad'),
  p('c14', 'C14 inlet', 24, 17, 'iec-c13', 'Power', '#22262b', 'in'),
  p('c13', 'C13 outlet', 24, 17, 'iec-c13', 'Power', '#22262b', 'out'),
  p('c20', 'C20 inlet', 28, 20, 'iec-c19', 'Power', '#22262b', 'in'),
  p('c19', 'C19 outlet', 28, 20, 'iec-c19', 'Power', '#22262b', 'out'),
  p('mainsout', 'Mains outlet', 25, 25, 'mains', 'Power', '#22262b', 'out'),
  p('mainsin', 'Mains plug', 20, 16, 'mains', 'Power', '#22262b', 'in'),
  p('dcin', 'DC barrel in', 9, 9, 'dc', 'DC power', '#22262b', 'in'),
  p('dcout', 'DC barrel out', 9, 9, 'dc', 'DC power', '#22262b', 'out'),
  p('atx', 'ATX / PSU lead', 26, 10, 'atx', 'Power', '#22262b', 'out'),
  p('custom', 'Custom', 13, 10, 'custom', 'Custom', '#9aa3ad'),
]
const byKey = new Map(PORT_TYPES.map((t) => [t.key, t]))
export const portType = (key: string): PortType => byKey.get(key) ?? byKey.get('custom')!

/** Usual spacing between header pins, in mm. */
export const PIN = 2.54
export const PINS_MAX = { rows: 10, cols: 60 }
/** Size in mm of one particular port. */
export const portSize = (q: Pick<Port, 'type' | 'pins'>): { w: number; h: number } =>
  q.type === 'gpio' && q.pins ? { w: q.pins.cols * PIN, h: q.pins.rows * PIN } : portType(q.type)

export const WIRELESS_TYPES = ['Wi-Fi', 'Wi-Fi 4', 'Wi-Fi 5', 'Wi-Fi 6', 'Wi-Fi 6E', 'Wi-Fi 7', 'Bluetooth', 'Zigbee', 'Z-Wave', 'Thread', 'LoRa', 'Cellular', 'Point-to-point radio']

export const SPEEDS = ['10/100 Mb', '10/100/1000 Mb', '10 Mb', '100 Mb', '1 Gb', '2.5 Gb', '5 Gb', '10 Gb', '25 Gb', '40 Gb', '100 Gb', '6 Gb SAS', '12 Gb SAS']
/** Names offered for USB ports, with the plastic color each one usually has. */
export const USB_GENS = [
  ['USB 1.1', 'USB 1.1, white'],
  ['USB 2.0', 'USB 2.0, black'],
  ['USB 3.0 (5 Gb)', 'USB 3.0 / 5 Gb, blue'],
  ['USB 3.1 (10 Gb)', 'USB 3.1 / 10 Gb, teal'],
  ['USB 3.2 (20 Gb)', 'USB 3.2 / 20 Gb, red'],
  ['USB4 (40 Gb)', 'USB4 / 40 Gb'],
  ['USB always on', 'Always-on charging, yellow'],
] as const
/** A sensible speed to start from when a connector is chosen. */
export const startSpeed = (key: string) => ({ usb: 'USB 3.0 (5 Gb)', rj45: '1 Gb', sfp: '10 Gb', qsfp: '40 Gb', sas: '12 Gb SAS' })[portType(key).family] ?? ''
export const CABLE_TYPES = ['Cat 5e', 'Cat 6', 'Cat 6a', 'Cat 7', 'Cat 8', 'DAC', 'AOC', 'Fiber OM3', 'Fiber OM4', 'Fiber OS2', 'USB', 'Thunderbolt', 'SATA', 'SATA power', 'SAS', 'Ribbon', 'Jumper wires', 'HDMI', 'DisplayPort', 'VGA', 'KVM', 'Serial', 'Coax', 'Power', 'DC power', 'Custom']
export const SWATCHES = ['#2f7de1', '#19b5b0', '#2e9e4f', '#f2b705', '#e07b1f', '#d93a3a', '#d6469a', '#8b5cf6', '#22262b', '#9aa3ad', '#f4f5f3']

export interface SpecDef { key: string; label: string; options?: string[] }
const s = (key: string, label: string, options?: string[]): SpecDef => ({ key, label, options })
const net = [s('hostname', 'Hostname'), s('ip', 'IP address')]
const cooling = s('cooling', 'Cooling', ['Fanless', 'Fanned'])
const computer = [s('cpu', 'CPU'), s('ram', 'RAM'), s('storage', 'Storage'), s('gpu', 'GPU'), s('board', 'Motherboard'), s('nic', 'Network card'), s('psu', 'Power supply'), s('os', 'Operating system'), ...net]

export interface Kind { key: string; /** Usual depth in mm, to start from. */ depth: number; name: string; hint: string; specs: SpecDef[]; supply?: boolean }
export const KINDS: Kind[] = [
  { key: 'computer', depth: 600, name: 'Computer', hint: 'Server, workstation, NAS', specs: computer },
  { key: 'sbc', depth: 95, name: 'Small computer', hint: 'Pi, mini PC, thin client', specs: computer },
  { key: 'switch', depth: 250, name: 'Switch', hint: 'Managed or not, any port count', specs: [s('managed', 'Management', ['Unmanaged', 'Smart managed', 'Managed']), cooling, s('poe', 'PoE budget'), s('capacity', 'Switching capacity'), s('vlans', 'VLANs'), ...net] },
  { key: 'router', depth: 200, name: 'Router / firewall', hint: 'Including wireless', specs: [s('cpu', 'CPU'), s('ram', 'RAM'), s('storage', 'Storage'), cooling, s('os', 'Firmware / OS'), s('wan', 'WAN'), ...net] },
  { key: 'patch', depth: 60, name: 'Patch panel', hint: 'Front and rear jacks', specs: [s('category', 'Category', ['Cat 5e', 'Cat 6', 'Cat 6a', 'Fiber', 'Keystone', 'Mixed'])] },
  { key: 'drives', depth: 600, name: 'HDD bay', hint: 'Disk shelf, JBOD, hot-swap cage', specs: [s('controller', 'Controller / HBA'), s('backplane', 'Backplane'), s('raid', 'RAID / pool layout'), cooling] },
  { key: 'mount', depth: 130, name: 'Mount', hint: '3D printed holders, Pi racks', specs: [s('material', 'Material'), s('source', 'Model file / link')] },
  { key: 'shelf', depth: 400, name: 'Shelf', hint: 'Small gear side by side', specs: [s('maxload', 'Max load')] },
  { key: 'psu', depth: 150, name: 'Power supply', hint: 'ATX, DC or bench supply', supply: true, specs: [s('efficiency', 'Efficiency'), s('rails', 'Rails / voltage'), cooling] },
  { key: 'ups', depth: 450, name: 'UPS', hint: 'Battery backup', supply: true, specs: [s('va', 'VA rating'), s('battery', 'Battery'), s('runtime', 'Runtime')] },
  { key: 'pdu', depth: 60, name: 'PDU', hint: 'Outlet strip, switched or metered', supply: true, specs: [s('type', 'Type', ['Basic', 'Metered', 'Switched']), s('input', 'Input')] },
  { key: 'outlet', depth: 40, name: 'Wall outlet', hint: 'Power or network, off the rack', supply: true, specs: [s('circuit', 'Circuit / breaker')] },
  { key: 'brush', depth: 20, name: 'Brush panel', hint: 'Pass cables front to rear', specs: [] },
  { key: 'blank', depth: 20, name: 'Blank panel', hint: 'Filler panel', specs: [] },
  { key: 'custom', depth: 300, name: 'Custom', hint: 'Start empty, build anything', specs: [] },
]
const kinds = new Map(KINDS.map((k) => [k.key, k]))
export const kindOf = (key: string): Kind => kinds.get(key) ?? kinds.get('custom')!

export const U = 44.45
export const RACK_19 = 482.6
export const RACK_10 = 254
export const RACK_DEPTH = 700
