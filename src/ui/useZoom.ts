import { useEffect, useRef, useState } from 'react'

const clamp = (z: number) => Math.min(4, Math.max(0.15, z))

/** Zoom state for a scrolling stage: buttons, ctrl/pinch wheel, fit. */
export function useZoom(w: number, h: number) {
  const box = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(0.8)
  const size = useRef({ w, h }); size.current = { w, h }
  const now = useRef(zoom); now.current = zoom

  const fit = (min = 0.15) => {
    const el = box.current
    if (el) setZoom(Math.max(min, clamp(Math.min((el.clientWidth - 8) / size.current.w, (el.clientHeight - 8) / size.current.h, 1.4))))
  }
  const to = (next: number, cx?: number, cy?: number) => {
    const el = box.current
    if (!el) return
    const z = clamp(next), k = z / now.current
    const r = el.getBoundingClientRect()
    const x = (cx ?? r.left + r.width / 2) - r.left, y = (cy ?? r.top + r.height / 2) - r.top
    const left = (el.scrollLeft + x) * k - x, top = (el.scrollTop + y) * k - y
    setZoom(z)
    requestAnimationFrame(() => { el.scrollLeft = left; el.scrollTop = top })
  }
  useEffect(() => {
    fit(0.45)
    const el = box.current!
    const wheel = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); to(now.current * Math.exp(-e.deltaY / 300), e.clientX, e.clientY) } }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])
  return { box, zoom, fit: () => fit(), zoomIn: () => to(now.current * 1.25), zoomOut: () => to(now.current / 1.25) }
}
