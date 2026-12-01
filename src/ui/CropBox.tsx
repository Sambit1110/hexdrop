import { useRef, type PointerEvent as RPointerEvent, type KeyboardEvent, type ReactNode } from 'react'

export interface Rect { x: number; y: number; w: number; h: number }

/** The largest rectangle of `aspect` (w/h) centred in the picture; the whole picture when free. */
export function centredCrop(width: number, height: number, aspect: number | null): Rect {
  if (!aspect) return { x: 0, y: 0, w: width, h: height }
  let w = width
  let h = Math.round(w / aspect)
  if (h > height) { h = height; w = Math.round(h * aspect) }
  return { x: Math.round((width - w) / 2), y: Math.round((height - h) / 2), w, h }
}

type Drag = { mode: 'move' | 'nw' | 'ne' | 'sw' | 'se'; startX: number; startY: number; start: Rect }

/**
 * A picture with a crop rectangle on top: drag inside to move it, drag a corner to resize it
 * (keeping `aspect` when one is set), or use the arrow keys. Coordinates are in picture pixels.
 */
export function CropBox({ src, width, height, aspect, value, onChange, label = 'Crop area', shade = true, children }: {
  src: string; width: number; height: number; aspect: number | null; value: Rect; onChange(r: Rect): void; label?: string
  /** Darken everything outside the box (cropping); off when placing something on the picture. */
  shade?: boolean; children?: ReactNode
}) {
  const frame = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const scale = () => (frame.current ? frame.current.clientWidth / width : 1)
  const min = Math.max(16, Math.round(Math.min(width, height) * 0.05))

  const clamp = (r: Rect): Rect => {
    const w = Math.min(Math.max(r.w, min), width)
    const h = Math.min(Math.max(r.h, min), height)
    return { w, h, x: Math.min(Math.max(r.x, 0), width - w), y: Math.min(Math.max(r.y, 0), height - h) }
  }

  const begin = (mode: Drag['mode']) => (e: RPointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    drag.current = { mode, startX: e.clientX, startY: e.clientY, start: value }
  }
  const move = (e: RPointerEvent) => {
    const d = drag.current
    if (!d) return
    const s = scale()
    const dx = (e.clientX - d.startX) / s
    const dy = (e.clientY - d.startY) / s
    const r = d.start
    if (d.mode === 'move') { onChange(clamp({ ...r, x: Math.round(r.x + dx), y: Math.round(r.y + dy) })); return }
    const left = d.mode === 'nw' || d.mode === 'sw'
    const top = d.mode === 'nw' || d.mode === 'ne'
    let w = r.w + (left ? -dx : dx)
    let h = aspect ? w / aspect : r.h + (top ? -dy : dy)
    // keep inside the picture, from the fixed corner
    const maxW = left ? r.x + r.w : width - r.x
    const maxH = top ? r.y + r.h : height - r.y
    if (w > maxW) { w = maxW; if (aspect) h = w / aspect }
    if (h > maxH) { h = maxH; if (aspect) w = h * aspect }
    w = Math.max(w, min); h = Math.max(h, aspect ? min / aspect : min)
    onChange(clamp({ x: Math.round(left ? r.x + r.w - w : r.x), y: Math.round(top ? r.y + r.h - h : r.y), w: Math.round(w), h: Math.round(h) }))
  }
  const end = () => { drag.current = null }

  const key = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 20 : 4
    const by: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    const d = by[e.key]
    if (!d) return
    e.preventDefault()
    onChange(clamp({ ...value, x: value.x + d[0], y: value.y + d[1] }))
  }

  const pct = (n: number, of: number) => `${(n / of) * 100}%`
  const corner = 'absolute size-3.5 rounded-full border-2 border-white bg-[var(--accent)] shadow'
  return (
    <div ref={frame} className="relative w-full touch-none select-none overflow-hidden rounded-xl bg-[var(--surface)]"
      style={{ aspectRatio: `${width} / ${height}` }} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <img src={src} alt="" draggable={false} className="pointer-events-none absolute inset-0 size-full object-contain" />
      <div role="slider" tabIndex={0} aria-label={label} aria-valuetext={`${value.w} by ${value.h} pixels`} aria-valuenow={value.x}
        onKeyDown={key} onPointerDown={begin('move')}
        className="absolute cursor-move outline-none ring-2 ring-white focus-visible:ring-[var(--accent)]"
        style={{ left: pct(value.x, width), top: pct(value.y, height), width: pct(value.w, width), height: pct(value.h, height), boxShadow: shade ? '0 0 0 9999px rgba(0,0,0,0.45)' : undefined }}>
        {children}
        <span className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
          {shade && Array.from({ length: 9 }, (_, i) => <span key={i} className="border-[0.5px] border-white/30" />)}
        </span>
        <span className={`${corner} -left-2 -top-2 cursor-nwse-resize`} onPointerDown={begin('nw')} />
        <span className={`${corner} -right-2 -top-2 cursor-nesw-resize`} onPointerDown={begin('ne')} />
        <span className={`${corner} -bottom-2 -left-2 cursor-nesw-resize`} onPointerDown={begin('sw')} />
        <span className={`${corner} -bottom-2 -right-2 cursor-nwse-resize`} onPointerDown={begin('se')} />
      </div>
    </div>
  )
}
