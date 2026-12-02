export interface Point { x: number; y: number }

/** Otsu's threshold: the grey level that best splits the picture into two groups (paper and table). */
function otsu(gray: ArrayLike<number>): number {
  const hist = new Array<number>(256).fill(0)
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++
  const total = gray.length
  let sum = 0
  for (let t = 0; t < 256; t++) sum += t * hist[t]
  let sumB = 0, wB = 0, best = 0, bestT = 127
  for (let t = 0; t < 256; t++) {
    wB += hist[t]
    if (!wB) continue
    const wF = total - wB
    if (!wF) break
    sumB += t * hist[t]
    const between = wB * wF * (sumB / wB - (sum - sumB) / wF) ** 2
    if (between > best) { best = between; bestT = t }
  }
  return bestT
}

/**
 * A first guess at a photographed page's corners (top-left, top-right, bottom-right, bottom-left):
 * the extreme points of the bright region. Falls back to nearly the whole photo when the picture
 * has no clear bright page; the person can always drag the corners.
 */
export function guessCorners(gray: ArrayLike<number>, w: number, h: number): Point[] {
  const inset = (f: number): Point[] => [
    { x: w * f, y: h * f }, { x: w * (1 - f), y: h * f }, { x: w * (1 - f), y: h * (1 - f) }, { x: w * f, y: h * (1 - f) },
  ]
  const t = otsu(gray)
  let bright = 0
  let tl = Infinity, br = -Infinity, tr = -Infinity, bl = Infinity
  const pts: Point[] = [inset(0)[0], inset(0)[1], inset(0)[2], inset(0)[3]]
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (gray[y * w + x] <= t) continue
      bright++
      const s = x + y, d = x - y
      if (s < tl) { tl = s; pts[0] = { x, y } }
      if (d > tr) { tr = d; pts[1] = { x, y } }
      if (s > br) { br = s; pts[2] = { x, y } }
      if (d < bl) { bl = d; pts[3] = { x, y } }
    }
  }
  const share = bright / (w * h)
  // no contrast, or a "page" that's a speck or the whole frame: let the person place the corners
  if (t <= 0 || share < 0.15 || share > 0.97) return inset(0.04)
  return pts
}
