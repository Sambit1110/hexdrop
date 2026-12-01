/** Drawing PDF pages with pdf.js (the legacy build, for older system web views). Loaded only when needed. */
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'

let lib: Promise<typeof import('pdfjs-dist/legacy/build/pdf.mjs')> | null = null

function pdfjs() {
  lib ??= (async () => {
    const [mod, worker] = await Promise.all([
      import('pdfjs-dist/legacy/build/pdf.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    ])
    mod.GlobalWorkerOptions.workerSrc = worker.default
    return mod
  })()
  return lib
}

export interface OpenPdf {
  pages: number
  /** Page size in PDF points (1/72 inch), as displayed (rotation applied). */
  size(i: number): Promise<{ width: number; height: number }>
  /** Draws page i at `scale` pixels per point. */
  draw(i: number, scale: number): Promise<HTMLCanvasElement>
  /** The page's own text, if it has any (scans don't). */
  text(i: number): Promise<string>
  close(): void
}

const base = () => `${import.meta.env.BASE_URL ?? '/'}vendor/pdfjs/`

export async function openPdf(bytes: Uint8Array): Promise<OpenPdf> {
  const { getDocument } = await pdfjs()
  let doc: PDFDocumentProxy
  // pdf.js takes ownership of the buffer it's given, so hand it a copy
  const task = getDocument({
    data: bytes.slice(), cMapUrl: `${base()}cmaps/`, cMapPacked: true,
    standardFontDataUrl: `${base()}standard_fonts/`, wasmUrl: `${base()}wasm/`, iccUrl: `${base()}iccs/`,
  })
  try {
    doc = await task.promise
  } catch (e) {
    const msg = String((e as Error)?.message ?? e)
    if (/password/i.test(msg)) throw new Error('This PDF is password-protected. Remove the password first (open it and save or print it as a new PDF).')
    throw new Error('This PDF couldn’t be opened. It may be damaged.')
  }
  return {
    pages: doc.numPages,
    async size(i) {
      const v = (await doc.getPage(i + 1)).getViewport({ scale: 1 })
      return { width: v.width, height: v.height }
    },
    async draw(i, scale) {
      const page = await doc.getPage(i + 1)
      const v = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.floor(v.width))
      canvas.height = Math.max(1, Math.floor(v.height))
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      await page.render({ canvasContext: ctx, viewport: v, canvas }).promise
      page.cleanup()
      return canvas
    },
    async text(i) {
      const content = await (await doc.getPage(i + 1)).getTextContent()
      let out = ''
      for (const item of content.items) {
        if (!('str' in item)) continue
        out += item.str + (item.hasEOL ? '\n' : ' ')
      }
      return out.replace(/[ \t]+\n/g, '\n').trim()
    },
    close: () => { void task.destroy() },
  }
}

export function canvasTo(canvas: HTMLCanvasElement, type: 'image/jpeg' | 'image/png', quality = 0.85): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? b.arrayBuffer().then((a) => resolve(new Uint8Array(a)), reject) : reject(new Error('Couldn’t draw the page'))), type, quality)
  })
}

/** Every page as a JPEG at `dpi`, with its size in points, for rebuilding a picture-only PDF. */
export async function pagesAsJpeg(bytes: Uint8Array, dpi: number, quality: number, progress?: (p: number) => void) {
  const pdf = await openPdf(bytes)
  try {
    const out: { jpeg: Uint8Array; width: number; height: number }[] = []
    for (let i = 0; i < pdf.pages; i++) {
      progress?.(i / pdf.pages)
      const size = await pdf.size(i)
      const canvas = await pdf.draw(i, dpi / 72)
      out.push({ jpeg: await canvasTo(canvas, 'image/jpeg', quality), width: size.width, height: size.height })
      canvas.width = canvas.height = 0
    }
    return out
  } finally {
    pdf.close()
  }
}
