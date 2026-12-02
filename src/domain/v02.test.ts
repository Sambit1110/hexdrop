import { describe, expect, it } from 'vitest'
import { guessCorners } from './corners'
import { SHEET, sheetSlots } from './sheet'
import { fileNameFor, folderName, packSteps } from './pack'
import { dateText, fitSize } from './stamp'
import { EXAMS, findPreset } from './presets'

describe('page corners', () => {
  // a dark table with a bright, slightly tilted page
  const w = 200, h = 160
  const quad = [[30, 20], [170, 28], [165, 140], [25, 132]]
  const inside = (x: number, y: number) => {
    let c = false
    for (let i = 0, j = 3; i < 4; j = i++) {
      const [xi, yi] = quad[i], [xj, yj] = quad[j]
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
    }
    return c
  }
  it('finds the corners of a bright page on a dark table', () => {
    const gray = new Uint8ClampedArray(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) gray[y * w + x] = inside(x, y) ? 210 : 50
    const c = guessCorners(gray, w, h)
    c.forEach((p, i) => {
      expect(Math.abs(p.x - quad[i][0])).toBeLessThanOrEqual(3)
      expect(Math.abs(p.y - quad[i][1])).toBeLessThanOrEqual(3)
    })
  })
  it('falls back to nearly the whole photo when there is no clear page', () => {
    const c = guessCorners(new Uint8ClampedArray(w * h).fill(120), w, h)
    expect(c[0].x).toBeLessThan(w * 0.1)
    expect(c[2].x).toBeGreaterThan(w * 0.9)
  })
})

describe('passport photo sheet', () => {
  it('fits 8 passport photos on a 6 × 4 inch sheet with room to cut', () => {
    const slots = sheetSlots()
    expect(SHEET).toMatchObject({ width: 1800, height: 1200 })
    expect(slots).toHaveLength(8)
    for (const s of slots) {
      expect([s.width, s.height]).toEqual([413, 531])
      expect(s.x).toBeGreaterThanOrEqual(20)
      expect(s.y).toBeGreaterThanOrEqual(20)
      expect(s.x + s.width).toBeLessThanOrEqual(1780)
      expect(s.y + s.height).toBeLessThanOrEqual(1180)
    }
    for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) {
      const a = slots[i], b = slots[j]
      const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
      expect(overlap).toBe(false)
    }
  })
})

describe('exam form pack', () => {
  it('walks through every item of an exam, then documents', () => {
    const bank = EXAMS.find((e) => e.id === 'bank')!
    expect(packSteps(bank).map((s) => s.kind === 'item' ? s.preset.id : s.kind)).toEqual(['bank-photo', 'bank-signature', 'bank-thumb', 'bank-declaration', 'documents'])
  })
  it('names the files plainly', () => {
    expect(fileNameFor(findPreset('bank-photo')!)).toBe('photo.jpg')
    expect(fileNameFor(findPreset('bank-thumb')!)).toBe('left thumb impression.jpg')
    expect(fileNameFor(findPreset('neet-postcard')!)).toBe('postcard-size photo.jpg')
  })
  it('names the folder after the exam and the day', () => {
    expect(folderName('NEET', new Date(2026, 11, 2))).toBe('NEET form files 2 Dec')
  })
  it('puts the name and date on NEET photos by default', () => {
    expect(findPreset('neet-photo')!.nameDate).toBe(true)
    expect(findPreset('bank-photo')!.nameDate).toBeFalsy()
  })
})

describe('name and date strip', () => {
  it('shrinks the text until it fits', () => {
    const measure = (size: number) => size * 10 // 10 characters
    expect(fitSize(measure, 300, 40, 8)).toBe(30)
    expect(fitSize(measure, 1000, 40, 8)).toBe(40)
    expect(fitSize(measure, 20, 40, 8)).toBe(8)
  })
  it('writes the date as day/month/year', () => {
    expect(dateText(new Date(2026, 11, 2))).toBe('02/12/2026')
  })
})
