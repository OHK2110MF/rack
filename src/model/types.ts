/** Which way gear is mounted. */
export type End = 'front' | 'rear'
/** A face of a device. Left and right are as seen from its front. */
export type Side = End | 'left' | 'right'
export type View = Side | 'both' | 'all'

/** Where a device sits. `face` is the way its front points. */
export type Place =
  | { at: 'rack'; rackId: string; u: number; face: End } // u = lowest unit it covers, 1 is the bottom; 5.5 starts halfway up unit 5
  | { at: 'slot'; parentId: string; slot: number; face: End }
  | { at: 'off'; face: End }

/** Rectangle as a fraction (0..1) of the face it is drawn on. */
export interface Region { x: number; y: number; w: number; h: number }

export type PowerRole = '' | 'in' | 'out'

export interface Port {
  id: string
  group: string
  name: string
  type: string
  /** Shown instead of the type name when type is "custom". */
  customType: string
  speed: string
  power: PowerRole
  multi: boolean
  /** On a patch panel: which jack it belongs to. The front and rear port of one jack share a number. */
  jack?: number
  /** Pin grid of a GPIO header; other connectors have a fixed size. */
  pins?: { rows: number; cols: number }
  face: Side
  x: number
  y: number
}

export interface Drive {
  filled: boolean
  label: string
  model: string
  tb: number
  media: string
  iface: string
  serial: string
  pool: string
  color: string
  watts: number
}

export interface DriveBays { region: Region; face: End; rows: number; cols: number; upright: boolean; bays: Drive[] }

export interface Holder { region: Region; rows: number; cols: number[]; frame: string }

export type DecorType = 'led' | 'button' | 'screen' | 'vent' | 'fan' | 'text' | 'handle' | 'brush' | 'block'
export interface Decor extends Region { id: string; type: DecorType; face: Side; color: string; text: string }

export interface Field { id: string; label: string; value: string }

export interface Device {
  id: string
  kind: string
  name: string
  model: string
  /** Height in rack units, in steps of 0.5. */
  u: number
  fullDepth: boolean
  /** Front to back, in mm. Sets the size of its left and right sides. */
  depth: number
  /** Width in mm when it stands outside a rack. */
  offWidth: number
  color: string
  textColor: string
  finish: 'plain' | 'brushed' | 'mesh'
  label: { show: boolean; model: boolean; x: number; y: number; size: number }
  place: Place
  specs: Record<string, string>
  fields: Field[]
  power: { idle: number; max: number; capacity: number }
  ports: Port[]
  drives: DriveBays | null
  holder: Holder | null
  decor: Decor[]
  notes: string
}

export interface Rack {
  id: string
  name: string
  units: number
  width: number // mm
  depth: number // mm
  color: string
  numberFrom: 'bottom' | 'top'
  location: string
  notes: string
}

export interface Cable {
  id: string
  a: string
  b: string
  type: string
  color: string
  length: string
  label: string
  notes: string
  /** Gear with a brush strip that the cable passes through, in order from a to b. */
  via: string[]
}

/** A wireless connection. Its ends are gear, not ports. */
export interface Wireless {
  id: string
  a: string
  b: string
  type: string
  network: string
  speed: string
  color: string
  notes: string
}

export interface Settings { currency: string; rate: number; load: number }

export interface Project {
  version: 1
  id: string
  name: string
  racks: Rack[]
  devices: Record<string, Device>
  cables: Cable[]
  wireless: Wireless[]
  settings: Settings
}

/** A device plus whatever sits in its slots. */
export interface Bundle { root: Device; children: Device[] }
export interface Template { id: string; name: string; bundle: Bundle }
