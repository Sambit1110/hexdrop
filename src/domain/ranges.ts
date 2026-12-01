/** Reads "1-3, 5, 8-" into 0-based page indexes, in the order typed. "8-" runs to the last page. */
export function parseRanges(text: string, pageCount: number): number[] {
  const parts = text.split(/[,;]/).map((p) => p.trim()).filter(Boolean)
  if (parts.length === 0) throw new Error('Type the pages you want, like 1-3, 5')
  const page = (s: string, whole: string) => {
    if (!/^\d+$/.test(s)) throw new Error(`“${whole}” isn’t a page number or range`)
    const n = Number(s)
    if (n < 1 || n > pageCount) throw new Error(`This PDF has ${pageCount} page${pageCount === 1 ? '' : 's'}, so page ${n} doesn’t exist`)
    return n - 1
  }
  const out: number[] = []
  for (const part of parts) {
    const m = part.match(/^(\S*?)\s*[-–]\s*(\S*)$/)
    if (!m) { out.push(page(part, part)); continue }
    const from = m[1] ? page(m[1], part) : 0
    const to = m[2] ? page(m[2], part) : pageCount - 1
    const step = from <= to ? 1 : -1
    for (let i = from; i !== to + step; i += step) out.push(i)
  }
  return out
}
