/**
 * Exam photo extras, drawn in the window: a white background (Google's selfie segmenter, bundled and
 * offline) and a name-and-date strip. The result then goes to the Rust engine for exact pixels and KB.
 */
import type { ImageSegmenter } from '@mediapipe/tasks-vision'
import { STRIP_SHARE, fitSize } from '@/domain/stamp'
import { looksLikePortrait } from '@/domain/portrait'

let segmenter: Promise<ImageSegmenter> | null = null
const base = () => `${import.meta.env.BASE_URL ?? '/'}vendor/mediapipe/`

function getSegmenter(): Promise<ImageSegmenter> {
  segmenter ??= (async () => {
    const { FilesetResolver, ImageSegmenter } = await import('@mediapipe/tasks-vision')
    const fileset = await FilesetResolver.forVisionTasks(`${base()}wasm`)
    return ImageSegmenter.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${base()}selfie_segmenter.tflite`, delegate: 'CPU' },
      runningMode: 'IMAGE',
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    })
  })().catch((e) => {
    segmenter = null
    throw new Error(`White backgrounds aren’t available on this computer (${String((e as Error)?.message ?? e)}).`)
  })
  return segmenter
}

/** Draws `src` (a crop rectangle of an image) onto a new canvas of the given size. */
export function cropToCanvas(img: CanvasImageSource, crop: { x: number; y: number; w: number; h: number }, width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  const g = c.getContext('2d')
  if (!g) throw new Error('This computer couldn’t draw the photo.')
  g.imageSmoothingQuality = 'high'
  g.fillStyle = '#fff'
  g.fillRect(0, 0, width, height)
  g.drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, 0, width, height)
  return c
}

/**
 * Replaces everything that isn't the person with white. Returns `found: false` (and leaves the
 * photo alone) when it isn't a clear head-and-shoulders photo, so a wrong guess never ruins it.
 */
export async function whiteBackground(canvas: HTMLCanvasElement): Promise<{ found: boolean }> {
  const seg = await getSegmenter()
  const result = seg.segment(canvas)
  try {
    const mask = result.confidenceMasks?.[0]
    if (!mask) return { found: false }
    const conf = mask.getAsFloat32Array()
    // only head-and-shoulders photos: anything else would come out mangled
    if (!looksLikePortrait(conf, mask.width, mask.height)) return { found: false }
    const g = canvas.getContext('2d')!
    const data = g.getImageData(0, 0, canvas.width, canvas.height)
    const sx = mask.width / canvas.width
    const sy = mask.height / canvas.height
    for (let y = 0; y < canvas.height; y++) {
      const my = Math.min(mask.height - 1, Math.floor(y * sy))
      for (let x = 0; x < canvas.width; x++) {
        const c = conf[my * mask.width + Math.min(mask.width - 1, Math.floor(x * sx))]
        // soft edge between 0.35 and 0.65 so hair doesn't get a hard cut-out line
        const a = Math.min(1, Math.max(0, (c - 0.35) / 0.3))
        const i = (y * canvas.width + x) * 4
        for (let k = 0; k < 3; k++) data.data[i + k] = Math.round(data.data[i + k] * a + 255 * (1 - a))
      }
    }
    g.putImageData(data, 0, 0)
    return { found: true }
  } finally {
    result.close?.()
  }
}

/**
 * Makes room for a white strip at the bottom and writes the name (bold) and the date in it, sized to
 * fit. The photo above is scaled to the remaining height so nothing is cropped.
 */
export function addNameStrip(photo: HTMLCanvasElement, name: string, date: string): HTMLCanvasElement {
  const { width: w, height: h } = photo
  const strip = Math.round(h * STRIP_SHARE)
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const g = out.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, w, h)
  // keep the photo's shape: scale it into the area above the strip and centre it
  const ph = h - strip
  const pw = Math.round((w * ph) / h)
  g.imageSmoothingQuality = 'high'
  g.drawImage(photo, Math.round((w - pw) / 2), 0, pw, ph)
  g.fillStyle = '#000'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const pad = w * 0.06
  const family = 'Arial, Helvetica, sans-serif'
  const nameSize = fitSize((s) => { g.font = `700 ${s}px ${family}`; return g.measureText(name.toUpperCase()).width }, w - pad * 2, Math.round(strip * 0.42), 6)
  g.font = `700 ${nameSize}px ${family}`
  g.fillText(name.toUpperCase(), w / 2, ph + strip * 0.34)
  const dateSize = Math.min(nameSize, fitSize((s) => { g.font = `400 ${s}px ${family}`; return g.measureText(date).width }, w - pad * 2, Math.round(strip * 0.34), 6))
  g.font = `400 ${dateSize}px ${family}`
  g.fillText(date, w / 2, ph + strip * 0.74)
  return out
}

export function canvasToPng(c: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? b.arrayBuffer().then((a) => resolve(new Uint8Array(a)), reject) : reject(new Error('Couldn’t make the image'))), 'image/png'))
}

/** Loads image bytes as a drawable, upright (EXIF) bitmap. */
export function loadBitmap(bytes: Uint8Array): Promise<ImageBitmap> {
  return createImageBitmap(new Blob([bytes as BlobPart]), { imageOrientation: 'from-image' })
}
