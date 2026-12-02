/** Fitting a PDF under a size limit with the image engine and pdf.js, shared by every tool that needs it. */
import type { Backend } from '@/app/backend'
import { compressKeepText, picturesToPdf } from './ops'
import { pagesAsJpeg } from './render'
import { fitPdf, type KeepStep } from './target'

export function keepText(backend: Backend, bytes: Uint8Array, step: KeepStep): Promise<Uint8Array> {
  return compressKeepText(bytes, async (jpeg) => {
    try {
      const r = await backend.image(jpeg, { format: 'jpeg', quality: step.quality, resize: { width: step.side, height: step.side, mode: 'fit' } })
      return r.bytes.length < jpeg.length ? r : null
    } catch {
      return null // an image the engine can't read stays as it is
    }
  }).then((r) => r.bytes)
}

export function fitPdfBytes(backend: Backend, bytes: Uint8Array, maxBytes: number, progress?: (p: number) => void) {
  return fitPdf(bytes, maxBytes, {
    keep: (s) => keepText(backend, bytes, s),
    pictures: async (s) => picturesToPdf(await pagesAsJpeg(bytes, s.dpi, s.quality)),
  }, progress)
}
