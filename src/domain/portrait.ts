/**
 * Whether a person mask (0–1 per pixel) looks like an exam photo: head and shoulders, centred.
 * The segmenter happily "finds" hands or objects in other photos; whitening around those would ruin
 * the picture, so anything that isn't a portrait is left alone.
 */
export function looksLikePortrait(mask: ArrayLike<number>, w: number, h: number): boolean {
  const on = (x: number, y: number) => mask[y * w + x] > 0.5
  let total = 0
  for (let i = 0; i < w * h; i++) if (mask[i] > 0.5) total++
  const share = total / (w * h)
  if (share < 0.15 || share > 0.9) return false
  const covered = (x0: number, x1: number, y0: number, y1: number) => {
    let n = 0, c = 0
    for (let y = Math.floor(y0 * h); y < Math.ceil(y1 * h); y++) for (let x = Math.floor(x0 * w); x < Math.ceil(x1 * w); x++) { n++; if (on(x, y)) c++ }
    return n ? c / n : 0
  }
  // shoulders reach the bottom edge, and the face sits in the middle
  return covered(0.3, 0.7, 0.88, 1) >= 0.5 && covered(0.4, 0.6, 0.3, 0.5) >= 0.5
}
