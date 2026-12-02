import { describe, expect, it } from 'vitest'
import { kindOf, unsupportedReason } from './kinds'
import { actionsFor } from './actions'
import { EXAMS, PDF_SIZES, checkAgainst, findPreset } from './presets'
import { parseRanges } from './ranges'
import { findSensitive, verhoeffValid, type Word } from './detect'
import { evenFit, videoBitrateFor } from './media'

const f = (name: string, size = 100_000) => ({ name, size })

describe('kinds', () => {
  it('knows files by extension, ignoring case', () => {
    expect(kindOf('Marksheet.PDF')).toBe('pdf')
    expect(kindOf('photo.jpeg')).toBe('image')
    expect(kindOf('scan.webp')).toBe('image')
    expect(kindOf('clip.MOV')).toBe('video')
    expect(kindOf('voice.m4a')).toBe('audio')
    expect(kindOf('notes.docx')).toBe('other')
    expect(kindOf('no-extension')).toBe('other')
  })
  it('explains the files it cannot open', () => {
    expect(unsupportedReason('IMG_0001.HEIC')).toMatch(/iPhone/)
    expect(unsupportedReason('letter.docx')).toMatch(/Word/)
    expect(unsupportedReason('a.pdf')).toBeNull()
  })
})

describe('suggested actions', () => {
  const ids = (files: { name: string; size: number }[]) => actionsFor(files).map((a) => a.id)
  it('suggests compressing a big PDF first', () => {
    expect(ids([f('a.pdf', 4_000_000)])[0]).toBe('pdf-compress')
  })
  it('suggests merging when several PDFs are dropped', () => {
    expect(ids([f('a.pdf'), f('b.pdf')])[0]).toBe('pdf-merge')
    expect(ids([f('a.pdf'), f('b.pdf')])).not.toContain('pdf-split')
  })
  it('suggests one PDF from several photos', () => {
    expect(ids([f('1.jpg'), f('2.png')])[0]).toBe('images-to-pdf')
  })
  it('lets PDFs and photos be combined', () => {
    expect(ids([f('a.pdf'), f('b.jpg')])).toEqual(['pdf-merge'])
  })
  it('offers the photo tools for one photo', () => {
    expect(ids([f('a.jpg')])).toEqual(expect.arrayContaining(['img-compress', 'img-resize', 'img-convert', 'hide-details', 'extract-text']))
  })
  it('offers video and audio tools', () => {
    expect(ids([f('a.mp4')])[0]).toBe('video-compress')
    expect(ids([f('a.mp4')])).toContain('extract-audio')
    expect(ids([f('a.wav')])).toEqual(['audio-mp3'])
  })
  it('offers nothing for files it cannot handle', () => {
    expect(ids([f('a.docx')])).toEqual([])
  })
})

describe('presets', () => {
  it('has the bank exam photo rules', () => {
    const p = findPreset('bank-photo')!
    expect([p.width, p.height, p.minKb, p.maxKb]).toEqual([200, 230, 20, 50])
  })
  it('every preset is sane', () => {
    for (const e of EXAMS) for (const p of e.presets) {
      expect(p.width).toBeGreaterThan(0)
      expect(p.maxKb).toBeGreaterThan(p.minKb ?? 0)
    }
    expect(PDF_SIZES).toContain(200)
  })
  it('checks a result against the rules the same way the engine sizes it', () => {
    const p = findPreset('bank-signature')!
    expect(checkAgainst({ bytes: 15_000, width: 140, height: 60 }, p).ok).toBe(true)
    const bad = checkAgainst({ bytes: 25_000, width: 150, height: 60 }, p)
    expect(bad.ok).toBe(false)
    expect(bad.problems).toEqual(['150 × 60 pixels, needs 140 × 60', '25 KB, needs 10–20 KB'])
  })
})

describe('page ranges', () => {
  it('reads ranges people type', () => {
    expect(parseRanges('1-3, 5, 8-', 10)).toEqual([0, 1, 2, 4, 7, 8, 9])
    expect(parseRanges(' 2 ', 3)).toEqual([1])
    expect(parseRanges('3-1', 5)).toEqual([2, 1, 0])
  })
  it('explains mistakes in plain words', () => {
    expect(() => parseRanges('', 5)).toThrow('Type the pages you want, like 1-3, 5')
    expect(() => parseRanges('7', 5)).toThrow('This PDF has 5 pages, so page 7 doesn’t exist')
    expect(() => parseRanges('a-b', 5)).toThrow('“a-b” isn’t a page number or range')
  })
})

describe('finding private details', () => {
  const w = (text: string, x0: number, y = 0): Word => ({ text, bbox: { x0, y0: y, x1: x0 + text.length * 10, y1: y + 20 } })
  it('checks Aadhaar check digits', () => {
    expect(verhoeffValid('234123412346')).toBe(true)
    expect(verhoeffValid('234123412347')).toBe(false)
  })
  it('finds an Aadhaar number written in groups of four', () => {
    const boxes = findSensitive([w('Aadhaar', 0), w('2341', 100), w('2341', 150), w('2346', 200)], { keepLast4: false })
    expect(boxes).toEqual([{ kind: 'aadhaar', label: 'Aadhaar number', x0: 100, y0: 0, x1: 240, y1: 20 }])
  })
  it('leaves the last four digits visible when asked, like a masked Aadhaar', () => {
    const [box] = findSensitive([w('2341', 100), w('2341', 150), w('2346', 200)], { keepLast4: true })
    expect([box.x0, box.x1]).toEqual([100, 190])
  })
  it('ignores twelve digits that fail the check', () => {
    expect(findSensitive([w('2341', 0), w('2341', 50), w('2347', 100)], { keepLast4: false })).toEqual([])
  })
  it('finds a VID, PAN, phone and email', () => {
    const kinds = findSensitive([
      w('9123', 0, 0), w('4567', 50, 0), w('8912', 100, 0), w('3456', 150, 0),
      w('ABCDE1234F', 0, 40),
      w('+91', 0, 80), w('98765', 40, 80), w('43210', 100, 80),
      w('name@example.com', 0, 120),
    ], { keepLast4: false }).map((b) => b.kind)
    expect(kinds).toEqual(['vid', 'pan', 'phone', 'email'])
  })
  it('does not treat words on different lines as one number', () => {
    expect(findSensitive([w('2341', 0, 0), w('2341', 50, 100), w('2346', 100, 200)], { keepLast4: false })).toEqual([])
  })
})

describe('video sizing', () => {
  it('works out the video bitrate for a target size', () => {
    // 25 MB over 100 s with 96 kbps audio: 2,000,000 bps total minus audio minus 3% container
    expect(videoBitrateFor(25_000_000, 100, 96_000)).toBe(1_844_000)
  })
  it('says when a target is too small to be watchable', () => {
    expect(videoBitrateFor(1_000_000, 600, 96_000)).toBeNull()
  })
  it('fits a frame inside a long side, keeping even numbers for the encoder', () => {
    expect(evenFit(1920, 1080, 1280)).toEqual([1280, 720])
    expect(evenFit(1080, 1921, 1280)).toEqual([720, 1280])
    expect(evenFit(640, 360, 1280)).toEqual([640, 360])
    expect(evenFit(641, 361, 1280)).toEqual([640, 360])
  })
})

describe('video size limits', () => {
  it('says the smallest target worth trying for a length of video', async () => {
    const { minTargetBytes, durationText } = await import('./media')
    // (150 kbps video + 96 kbps audio) × 100 s ÷ 8, plus container room, rounded up to 0.1 MB
    expect(minTargetBytes(100, 96_000)).toBe(3_200_000)
    expect(durationText(83)).toBe('1:23')
    expect(durationText(3725)).toBe('1:02:05')
  })
})

describe('right-click actions', () => {
  it('picks the tool for "Compress" and "Convert to PDF" by file kind', async () => {
    const { toolForLaunch } = await import('./actions')
    expect(toolForLaunch('compress', [f('a.pdf')])).toBe('pdf-compress')
    expect(toolForLaunch('compress', [f('a.jpg')])).toBe('img-compress')
    expect(toolForLaunch('compress', [f('a.mov')])).toBe('video-compress')
    expect(toolForLaunch('compress', [f('a.wav')])).toBe('audio-mp3')
    expect(toolForLaunch('to-pdf', [f('a.jpg'), f('b.png')])).toBe('images-to-pdf')
    expect(toolForLaunch('to-pdf', [f('a.pdf'), f('b.jpg')])).toBe('pdf-merge')
    expect(toolForLaunch('to-pdf', [f('a.pdf')])).toBeUndefined()
    expect(toolForLaunch(null, [f('a.pdf')])).toBeUndefined()
    expect(toolForLaunch('compress', [f('a.docx')])).toBeUndefined()
  })
})
