import type { BBox } from './detect'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Shared only for <purpose> on <date>": stops a copy of an ID being reused for something else. */
export function watermarkText(purpose: string, date: Date): string {
  const when = `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`
  const p = purpose.trim()
  return p ? `Shared only for ${p} on ${when}` : `Shared only on ${when}`
}

export function padBox(b: BBox, pad: number, width: number, height: number): BBox {
  return { x0: Math.max(0, b.x0 - pad), y0: Math.max(0, b.y0 - pad), x1: Math.min(width, b.x1 + pad), y1: Math.min(height, b.y1 + pad) }
}

export function normalise(ax: number, ay: number, bx: number, by: number): BBox {
  return { x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) }
}

/** Paints the final, flattened page: picture, solid boxes, then the watermark repeated diagonally. */
export function paintRedacted(ctx: CanvasRenderingContext2D, page: CanvasImageSource, width: number, height: number, boxes: BBox[], watermark: string | null) {
  ctx.drawImage(page, 0, 0, width, height)
  ctx.fillStyle = '#000'
  const pad = Math.max(2, Math.round(Math.min(width, height) * 0.004))
  for (const b of boxes) {
    const p = padBox(b, pad, width, height)
    ctx.fillRect(p.x0, p.y0, p.x1 - p.x0, p.y1 - p.y0)
  }
  if (!watermark) return
  const size = Math.max(14, Math.round(Math.min(width, height) / 26))
  ctx.save()
  ctx.font = `600 ${size}px system-ui, sans-serif`
  ctx.fillStyle = 'rgba(200, 30, 30, 0.28)'
  ctx.textBaseline = 'middle'
  ctx.translate(width / 2, height / 2)
  ctx.rotate(-Math.PI / 6)
  const step = size * 4
  const tw = ctx.measureText(watermark).width + size * 2
  const reach = Math.hypot(width, height)
  for (let y = -reach / 2; y < reach / 2; y += step) {
    const shift = (Math.round(y / step) % 2) * (tw / 2)
    for (let x = -reach / 2 - shift; x < reach / 2; x += tw) ctx.fillText(watermark, x, y)
  }
  ctx.restore()
}
