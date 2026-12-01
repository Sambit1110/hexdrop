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

/**
 * How many pixels a hidden area is shrunk to before it is blurred: about one per box-height of
 * width, so a whole digit becomes less than one pixel and can't be recovered by any sharpening.
 */
export function mosaicGrid(width: number, height: number): [number, number] {
  const cell = Math.max(1, Math.min(width, height))
  return [Math.max(1, Math.floor(width / cell)), Math.max(1, Math.floor(height / cell))]
}

export type HideStyle = 'blur' | 'box'

/** Covers one area: a heavy, unrecoverable blur, or a solid black box. */
function hideArea(ctx: CanvasRenderingContext2D, page: CanvasImageSource, p: BBox, style: HideStyle) {
  const w = p.x1 - p.x0
  const h = p.y1 - p.y0
  if (style === 'box' || w < 2 || h < 2) {
    ctx.fillStyle = '#000'
    ctx.fillRect(p.x0, p.y0, w, h)
    return
  }
  const [gw, gh] = mosaicGrid(w, h)
  const tiny = document.createElement('canvas')
  tiny.width = gw
  tiny.height = gh
  const t = tiny.getContext('2d')!
  t.imageSmoothingEnabled = true
  t.imageSmoothingQuality = 'high'
  t.drawImage(page, p.x0, p.y0, w, h, 0, 0, gw, gh)
  ctx.save()
  ctx.beginPath()
  ctx.rect(p.x0, p.y0, w, h)
  ctx.clip()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  if ('filter' in ctx) ctx.filter = `blur(${Math.max(4, Math.round(h / 3))}px)`
  // drawn a little larger than the area so the blur has no see-through edges
  const m = h / 2
  ctx.drawImage(tiny, p.x0 - m, p.y0 - m, w + m * 2, h + m * 2)
  ctx.restore()
}

/** Paints the final, flattened page: picture, hidden areas, then the watermark repeated diagonally. */
export function paintRedacted(ctx: CanvasRenderingContext2D, page: CanvasImageSource, width: number, height: number, boxes: BBox[], watermark: string | null, style: HideStyle = 'blur') {
  ctx.drawImage(page, 0, 0, width, height)
  const pad = Math.max(2, Math.round(Math.min(width, height) * 0.004))
  for (const b of boxes) hideArea(ctx, page, padBox(b, pad, width, height), style)
  if (!watermark) return
  const size = Math.max(14, Math.round(Math.min(width, height) / 26))
  ctx.save()
  ctx.font = `600 ${size}px system-ui, sans-serif`
  ctx.fillStyle = 'rgba(200, 30, 30, 0.28)'
  ctx.textBaseline = 'middle'
  ctx.translate(width / 2, height / 2)
  ctx.rotate(-Math.PI / 6)
  const step = size * 5
  const tw = ctx.measureText(watermark).width + size * 4
  const reach = Math.hypot(width, height)
  let row = 0
  for (let y = -reach / 2; y < reach / 2; y += step, row++) {
    // alternate rows start half a copy later, so the lines interleave instead of stacking
    const shift = (row % 2) * (tw / 2)
    for (let x = -reach / 2 - shift; x < reach / 2; x += tw) ctx.fillText(watermark, x, y)
  }
  ctx.restore()
}
