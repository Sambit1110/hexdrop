import { sizeText } from '@/app/types'

export interface KeepStep { side: number; quality: number }
export interface PictureStep { dpi: number; quality: number }

/** Photos inside the PDF: longest side in pixels and JPEG quality, gentlest first. */
export const KEEP_STEPS: KeepStep[] = [
  { side: 2000, quality: 75 }, { side: 1600, quality: 65 }, { side: 1200, quality: 55 }, { side: 1000, quality: 45 },
]
/** Whole pages as pictures: dots per inch and JPEG quality (0–1), sharpest first. */
export const PICTURE_STEPS: PictureStep[] = [
  { dpi: 150, quality: 0.7 }, { dpi: 120, quality: 0.6 }, { dpi: 100, quality: 0.5 }, { dpi: 85, quality: 0.45 }, { dpi: 72, quality: 0.4 },
]

export interface FitWays {
  keep(step: KeepStep): Promise<Uint8Array>
  pictures(step: PictureStep): Promise<Uint8Array>
}

/**
 * Finds the gentlest compression that gets a PDF to `maxBytes`: first shrinking only its photos
 * (text stays selectable), then turning whole pages into pictures.
 */
export async function fitPdf(original: Uint8Array, maxBytes: number, ways: FitWays, progress?: (p: number) => void): Promise<{ bytes: Uint8Array; how: 'original' | 'keep' | 'pictures' }> {
  if (original.length <= maxBytes) return { bytes: original, how: 'original' }
  let smallest = original.length
  const total = KEEP_STEPS.length + PICTURE_STEPS.length
  let n = 0
  for (const step of KEEP_STEPS) {
    progress?.(n++ / total)
    const out = await ways.keep(step)
    smallest = Math.min(smallest, out.length)
    if (out.length <= maxBytes) return { bytes: out, how: 'keep' }
  }
  for (const step of PICTURE_STEPS) {
    progress?.(n++ / total)
    const out = await ways.pictures(step)
    smallest = Math.min(smallest, out.length)
    if (out.length <= maxBytes) return { bytes: out, how: 'pictures' }
  }
  throw new Error(`Hexdrop couldn’t get this PDF under ${sizeText(maxBytes)}. The smallest it managed was ${sizeText(smallest)}. Try splitting it into parts, or removing pages you don’t need.`)
}
