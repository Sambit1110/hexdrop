/** Below this the picture falls apart; better to say the target is too small. */
const MIN_VIDEO_BPS = 150_000
/** Room for the MP4 container's own bookkeeping. */
const CONTAINER_SHARE = 0.03

/** The video bitrate that lands a file near `targetBytes`, or null if it would be unwatchable. */
export function videoBitrateFor(targetBytes: number, durationSec: number, audioBps: number): number | null {
  if (durationSec <= 0) return null
  const total = (targetBytes * 8) / durationSec
  const video = Math.floor(total - audioBps - total * CONTAINER_SHARE)
  return video >= MIN_VIDEO_BPS ? Math.floor(video / 1000) * 1000 : null
}

/** Scales a frame to fit `maxSide` (never enlarging), rounded down to even numbers for H.264. */
export function evenFit(w: number, h: number, maxSide: number): [number, number] {
  const s = Math.min(1, maxSide / Math.max(w, h))
  // nearest even number, but never past the (rounded) scaled size
  const even = (n: number) => {
    const v = n * s
    const e = Math.round(v / 2) * 2
    return Math.max(2, e > Math.round(v) ? e - 2 : e)
  }
  return [even(w), even(h)]
}

/** The smallest file size worth asking for: anything less would fall below a watchable bitrate. */
export function minTargetBytes(durationSec: number, audioBps: number): number {
  const bytes = (((MIN_VIDEO_BPS + audioBps) / (1 - CONTAINER_SHARE)) * durationSec) / 8
  return Math.ceil(bytes / 100_000) * 100_000
}

export function durationText(sec: number): string {
  const s = Math.round(sec)
  const two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`
}
