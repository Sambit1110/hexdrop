import { describe, expect, it } from 'vitest'
import { fitPdf, KEEP_STEPS, PICTURE_STEPS } from './target'

const bytes = (n: number) => new Uint8Array(n)

describe('fitting a PDF under a size limit', () => {
  it('keeps the original when it already fits', async () => {
    const r = await fitPdf(bytes(900), 1000, { keep: async () => bytes(1), pictures: async () => bytes(1) })
    expect(r.how).toBe('original')
    expect(r.bytes.length).toBe(900)
  })

  it('prefers keeping the text, trying gentler settings first', async () => {
    const tried: number[] = []
    const r = await fitPdf(bytes(5000), 1000, {
      keep: async (s) => { tried.push(s.side); return bytes(s.side) },
      pictures: async () => bytes(1),
    })
    expect(r.how).toBe('keep')
    expect(r.bytes.length).toBeLessThanOrEqual(1000)
    expect(tried).toEqual(KEEP_STEPS.filter((s) => s.side > 1000).map((s) => s.side).concat(1000).slice(0, tried.length))
    expect(tried[0]).toBe(KEEP_STEPS[0].side)
  })

  it('turns pages into pictures when keeping the text can’t get there', async () => {
    const r = await fitPdf(bytes(5000), 1000, { keep: async () => bytes(3000), pictures: async (s) => bytes(s.dpi * 9) })
    expect(r.how).toBe('pictures')
    expect(r.bytes.length).toBeLessThanOrEqual(1000)
  })

  it('says how small it could get when nothing fits', async () => {
    await expect(fitPdf(bytes(5000), 100, { keep: async () => bytes(3000), pictures: async () => bytes(2500) }))
      .rejects.toThrow('Hexdrop couldn’t get this PDF under 100 bytes. The smallest it managed was 3 KB')
  })

  it('has steps from gentle to strong', () => {
    expect(KEEP_STEPS[0].side).toBeGreaterThan(KEEP_STEPS.at(-1)!.side)
    expect(PICTURE_STEPS[0].dpi).toBeGreaterThan(PICTURE_STEPS.at(-1)!.dpi)
  })
})
