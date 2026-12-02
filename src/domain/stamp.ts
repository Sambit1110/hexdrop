/** The largest font size from `start` down to `min` whose text fits in `maxWidth`. */
export function fitSize(measure: (size: number) => number, maxWidth: number, start: number, min: number): number {
  for (let s = start; s > min; s--) if (measure(s) <= maxWidth) return s
  return min
}

/** Day/month/year, the way Indian forms write the date a photo was taken. */
export function dateText(d: Date): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`
}

/** Share of the photo's height given to the white name-and-date strip. */
export const STRIP_SHARE = 0.18
