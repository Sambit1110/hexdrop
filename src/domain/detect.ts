/** Finding private details in OCR results: Aadhaar, VID, PAN, phone numbers and email addresses. */

export interface BBox { x0: number; y0: number; x1: number; y1: number }
export interface Word { text: string; bbox: BBox }
export type SensitiveKind = 'aadhaar' | 'vid' | 'pan' | 'phone' | 'email'
export interface Box extends BBox { kind: SensitiveKind; label: string }

// Verhoeff tables (used by UIDAI for the Aadhaar check digit)
const D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
]
const P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
]

export function verhoeffValid(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false
  let c = 0
  const ds = digits.split('').reverse().map(Number)
  ds.forEach((d, i) => { c = D[c][P[i % 8][d]] })
  return c === 0
}

const clean = (t: string) => t.replace(/^[^\w+@]+|[^\w@]+$/g, '')
const digitsOnly = (t: string) => t.replace(/[\s-]/g, '')

/** Same line: vertical centres close compared with the word height. */
function sameLine(a: BBox, b: BBox): boolean {
  const h = Math.max(a.y1 - a.y0, b.y1 - b.y0, 1)
  return Math.abs((a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2) < h * 0.6 && b.x0 >= a.x0
}

const union = (bs: BBox[]): BBox => ({
  x0: Math.min(...bs.map((b) => b.x0)), y0: Math.min(...bs.map((b) => b.y0)),
  x1: Math.max(...bs.map((b) => b.x1)), y1: Math.max(...bs.map((b) => b.y1)),
})

/** Part of a box, by share of its width (for a number OCR read as one word). */
const slice = (b: BBox, from: number, to: number): BBox => ({ ...b, x0: b.x0 + (b.x1 - b.x0) * from, x1: b.x0 + (b.x1 - b.x0) * to })

/** Consecutive words on one line, each matching `re`, starting at i. */
function run(words: Word[], i: number, n: number, re: RegExp): Word[] | null {
  const out: Word[] = []
  for (let k = 0; k < n; k++) {
    const w = words[i + k]
    if (!w || !re.test(clean(w.text))) return null
    if (k > 0 && !sameLine(out[k - 1].bbox, w.bbox)) return null
    out.push(w)
  }
  return out
}

export function findSensitive(words: Word[], opts: { keepLast4: boolean }): Box[] {
  const boxes: Box[] = []
  const add = (kind: SensitiveKind, label: string, b: BBox) => boxes.push({ kind, label, ...b })
  for (let i = 0; i < words.length; i++) {
    const t = clean(words[i].text)
    // VID: 16 digits, usually 4-4-4-4
    const vid4 = run(words, i, 4, /^\d{4}$/)
    if (vid4) { add('vid', 'Virtual ID', union(vid4.map((w) => w.bbox))); i += 3; continue }
    if (/^\d{16}$/.test(t)) { add('vid', 'Virtual ID', words[i].bbox); continue }
    // Aadhaar: 12 digits, first 2–9, valid check digit; usually 4-4-4
    const a3 = run(words, i, 3, /^\d{4}$/)
    if (a3) {
      const num = a3.map((w) => clean(w.text)).join('')
      if (/^[2-9]/.test(num) && verhoeffValid(num)) {
        const cover = opts.keepLast4 ? a3.slice(0, 2) : a3
        add('aadhaar', 'Aadhaar number', union(cover.map((w) => w.bbox)))
        i += 2
        continue
      }
    }
    if (/^[2-9]\d{11}$/.test(t) && verhoeffValid(t)) {
      add('aadhaar', 'Aadhaar number', opts.keepLast4 ? slice(words[i].bbox, 0, 8 / 12) : words[i].bbox)
      continue
    }
    if (/^[A-Z]{5}\d{4}[A-Z]$/.test(t)) { add('pan', 'PAN', words[i].bbox); continue }
    if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(t)) { add('email', 'Email address', words[i].bbox); continue }
    // Phone: optional +91 / 0, then 10 digits starting 6–9, as one word or 5 + 5
    const prefix = /^(\+?91|0)$/.test(t) ? 1 : 0
    const start = i + prefix
    const one = words[start] && clean(words[start].text)
    if (one && /^(\+?91)?[6-9]\d{9}$/.test(digitsOnly(one)) && (!prefix || sameLine(words[i].bbox, words[start].bbox))) {
      add('phone', 'Phone number', union(words.slice(i, start + 1).map((w) => w.bbox)))
      i = start
      continue
    }
    const halves = run(words, start, 2, /^\d{5}$/)
    if (halves && /^[6-9]/.test(clean(halves[0].text)) && (!prefix || sameLine(words[i].bbox, halves[0].bbox))) {
      add('phone', 'Phone number', union(words.slice(i, start + 2).map((w) => w.bbox)))
      i = start + 1
    }
  }
  return boxes
}
