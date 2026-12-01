import { describe, expect, it } from 'vitest'
import { mosaicGrid, normalise, padBox, watermarkText } from './redact'

describe('hiding details', () => {
  it('writes the watermark line with the purpose and date', () => {
    expect(watermarkText('flat rental', new Date(2026, 11, 2))).toBe('Shared only for flat rental on 2 Dec 2026')
    expect(watermarkText('  ', new Date(2026, 0, 15))).toBe('Shared only on 15 Jan 2026')
  })
  it('pads boxes so no edge of a digit peeks out, staying on the page', () => {
    expect(padBox({ x0: 10, y0: 10, x1: 50, y1: 30 }, 4, 100, 100)).toEqual({ x0: 6, y0: 6, x1: 54, y1: 34 })
    expect(padBox({ x0: 1, y0: 1, x1: 99, y1: 99 }, 4, 100, 100)).toEqual({ x0: 0, y0: 0, x1: 100, y1: 100 })
  })
  it('turns a drag in any direction into a proper box', () => {
    expect(normalise(50, 40, 10, 20)).toEqual({ x0: 10, y0: 20, x1: 50, y1: 40 })
  })
  it('shrinks a hidden area to so few pixels that no digit survives before blurring it', () => {
    // a 12-digit number 600 px wide and 60 px tall becomes a strip with less than one pixel per digit
    const [w, h] = mosaicGrid(600, 60)
    expect(h).toBe(1)
    expect(w).toBeLessThan(12)
    expect(mosaicGrid(40, 40)).toEqual([1, 1])
  })
})
