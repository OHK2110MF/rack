import { useEffect, useId, useState, type ReactNode } from 'react'
import { SWATCHES } from '../model/catalog'

export function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={wide ? 'field wide' : 'field'}><span>{label}</span>{children}</label>
}

export function Text({ label, value, onChange, options, placeholder, wide, autoFocus }: { label: string; value: string; onChange: (v: string) => void; options?: string[]; placeholder?: string; wide?: boolean; autoFocus?: boolean }) {
  const id = useId()
  return (
    <Field label={label} wide={wide}>
      <input value={value} placeholder={placeholder} list={options ? id : undefined} autoFocus={autoFocus} onFocus={autoFocus ? (e) => e.target.select() : undefined} onChange={(e) => onChange(e.target.value)} />
      {options && <datalist id={id}>{options.map((o) => <option key={o} value={o} />)}</datalist>}
    </Field>
  )
}

/** Keeps what you type while it is not a valid number yet; restores the real value on leaving. */
export function Num({ label, value, onChange, min = 0, max = 1e6, step = 1, unit, exact }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; unit?: string; /** Accept only multiples of step. */ exact?: boolean }) {
  const [draft, setDraft] = useState(String(value))
  const [editing, setEditing] = useState(false)
  useEffect(() => { if (!editing) setDraft(String(value)) }, [value, editing])
  return (
    <Field label={unit ? `${label} (${unit})` : label}>
      <input
        type="number" inputMode="decimal" min={min} max={max} step={step} value={editing ? draft : String(value)}
        onFocus={() => { setDraft(String(value)); setEditing(true) }} onBlur={() => setEditing(false)}
        onChange={(e) => {
          setDraft(e.target.value)
          const n = e.target.valueAsNumber
          if (Number.isFinite(n) && n >= min && n <= max && (step < 1 && !exact ? true : Number.isInteger(n / step))) onChange(n)
        }}
      />
    </Field>
  )
}

export function Pick<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[] }) {
  return (
    <Field label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
      </select>
    </Field>
  )
}

export function Check({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return <label className="check"><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>
}

export const VIEWS = [['front', 'Front'], ['rear', 'Rear'], ['left', 'Left'], ['right', 'Right'], ['both', 'Front + rear'], ['all', 'All sides']] as const

export function Color({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="field wide color" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="swatches">
        <input type="color" aria-label={`${label}, any color`} value={value || '#9aa3ad'} onChange={(e) => onChange(e.target.value)} />
        {SWATCHES.map((c) => <button key={c} type="button" className="swatch" style={{ background: c }} aria-label={`${label} ${c}`} aria-pressed={c === value} onClick={() => onChange(c)} />)}
      </div>
    </div>
  )
}

export function Seg<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[] }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, n]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{n}</button>)}
    </div>
  )
}
