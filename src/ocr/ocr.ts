/** Reading text from pictures with tesseract.js, using the engine and English data bundled in the app. */
import type { Worker } from 'tesseract.js'
import type { Word } from '@/domain/detect'

let worker: Promise<Worker> | null = null
let onProgress: ((p: number) => void) | null = null

const base = () => `${import.meta.env.BASE_URL ?? '/'}vendor/tesseract/`

function getWorker(): Promise<Worker> {
  worker ??= import('tesseract.js').then(({ createWorker, OEM }) =>
    createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: `${base()}worker.min.js`,
      corePath: `${base()}core`,
      langPath: `${base()}lang`,
      workerBlobURL: false,
      gzip: true,
      cacheMethod: 'none',
      logger: (m) => { if (m.status === 'recognizing text') onProgress?.(m.progress) },
    }),
  ).catch((e) => {
    worker = null
    throw new Error(`The text reader couldn’t start (${String((e as Error)?.message ?? e)}).`)
  })
  return worker
}

export interface Recognised { text: string; words: Word[] }

/** Reads the text and the position of every word in a picture. */
export async function recognise(image: HTMLCanvasElement, progress?: (p: number) => void): Promise<Recognised> {
  const w = await getWorker()
  onProgress = progress ?? null
  try {
    const { data } = await w.recognize(image, {}, { text: true, blocks: true })
    const words: Word[] = []
    for (const block of data.blocks ?? []) for (const para of block.paragraphs) for (const line of para.lines) for (const word of line.words) {
      if (word.text.trim()) words.push({ text: word.text, bbox: { ...word.bbox } })
    }
    return { text: data.text.trim(), words }
  } finally {
    onProgress = null
  }
}

/** Draws image bytes (any format the browser shows) onto a canvas, scaled to fit `maxSide`. */
export async function imageToCanvas(bytes: Uint8Array, maxSide = 3000): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart]), { imageOrientation: 'from-image' })
  const s = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * s)
  canvas.height = Math.round(bitmap.height * s)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas
}
