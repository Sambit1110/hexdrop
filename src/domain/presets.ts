/**
 * Form-ready sizes for Indian exam and job applications. Rules change every year and published
 * guides disagree, so the app always shows these numbers, lets people edit them, and says when
 * they were last checked.
 */
export const CHECKED = 'December 2026'

export type Item = 'photo' | 'signature' | 'thumb' | 'declaration'

export interface Preset {
  id: string
  item: Item
  label: string
  width: number
  height: number
  minKb?: number
  maxKb: number
  /** Photos of paper (signatures, thumb prints) get the clean-up step by default. */
  clean?: boolean
  /** The form wants the name and the date printed under the photo (NEET does). */
  nameDate?: boolean
  note?: string
}

export interface Exam {
  id: string
  name: string
  detail: string
  note?: string
  presets: Preset[]
}

export const EXAMS: Exam[] = [
  {
    id: 'bank', name: 'Bank exams', detail: 'IBPS, SBI, RRB',
    presets: [
      { id: 'bank-photo', item: 'photo', label: 'Photo', width: 200, height: 230, minKb: 20, maxKb: 50 },
      { id: 'bank-signature', item: 'signature', label: 'Signature', width: 140, height: 60, minKb: 10, maxKb: 20, clean: true, note: 'Black ink on white paper.' },
      { id: 'bank-thumb', item: 'thumb', label: 'Left thumb impression', width: 240, height: 240, minKb: 20, maxKb: 50, clean: true, note: 'Black or blue ink on white paper.' },
      { id: 'bank-declaration', item: 'declaration', label: 'Handwritten declaration', width: 800, height: 400, minKb: 50, maxKb: 100, clean: true, note: 'In English, in your own handwriting.' },
    ],
  },
  {
    id: 'ssc', name: 'SSC', detail: 'CGL, CHSL, MTS, GD',
    note: 'SSC takes your photo live with a webcam during the application, so only the signature is uploaded.',
    presets: [
      { id: 'ssc-signature', item: 'signature', label: 'Signature', width: 140, height: 60, minKb: 10, maxKb: 20, clean: true },
    ],
  },
  {
    id: 'upsc', name: 'UPSC', detail: 'Civil Services and other UPSC exams',
    presets: [
      { id: 'upsc-photo', item: 'photo', label: 'Photo', width: 400, height: 500, minKb: 20, maxKb: 200 },
      { id: 'upsc-signature', item: 'signature', label: 'Signature', width: 400, height: 150, minKb: 20, maxKb: 100, clean: true },
    ],
  },
  {
    id: 'neet', name: 'NEET', detail: 'NTA',
    presets: [
      { id: 'neet-photo', item: 'photo', label: 'Passport-size photo', width: 350, height: 450, minKb: 10, maxKb: 200, nameDate: true, note: 'With your name and the date the photo was taken printed below it.' },
      { id: 'neet-postcard', item: 'photo', label: 'Postcard-size photo (4×6 in)', width: 1200, height: 1800, minKb: 10, maxKb: 200, nameDate: true, note: 'With your name and the date the photo was taken printed below it.' },
      { id: 'neet-signature', item: 'signature', label: 'Signature', width: 350, height: 150, minKb: 4, maxKb: 30, clean: true },
      { id: 'neet-thumb', item: 'thumb', label: 'Left thumb impression', width: 350, height: 350, minKb: 10, maxKb: 200, clean: true },
    ],
  },
  {
    id: 'jee', name: 'JEE Main and CUET', detail: 'NTA',
    presets: [
      { id: 'jee-photo', item: 'photo', label: 'Photo', width: 350, height: 450, minKb: 10, maxKb: 200 },
      { id: 'jee-signature', item: 'signature', label: 'Signature', width: 350, height: 150, minKb: 10, maxKb: 100, clean: true },
    ],
  },
  {
    id: 'general', name: 'Other forms', detail: 'Passport-size photo and your own sizes',
    presets: [
      { id: 'general-passport', item: 'photo', label: 'Passport-size photo (3.5×4.5 cm)', width: 413, height: 531, maxKb: 100 },
      { id: 'general-signature', item: 'signature', label: 'Signature', width: 300, height: 120, maxKb: 50, clean: true },
    ],
  },
]

/** Common upload limits for document PDFs, in KB. */
export const PDF_SIZES = [100, 200, 300, 500, 1000, 2000]

export function findPreset(id: string): Preset | undefined {
  return EXAMS.flatMap((e) => e.presets).find((p) => p.id === id)
}

export function formatKb(kb: number): string {
  return kb >= 1000 ? `${+(kb / 1000).toFixed(1)} MB` : `${+kb.toFixed(kb < 10 ? 1 : 0)} KB`
}

export function limitText(p: { minKb?: number; maxKb: number }): string {
  return p.minKb ? `${p.minKb}–${p.maxKb} KB` : `up to ${p.maxKb} KB`
}

/**
 * Checks a result against a preset. Sizes are judged the way the engine sizes them:
 * the maximum as 1000-byte KB and the minimum as 1024-byte KB, so either reading passes.
 */
export function checkAgainst(r: { bytes: number; width: number; height: number }, p: Preset): { ok: boolean; problems: string[] } {
  const problems: string[] = []
  if (r.width !== p.width || r.height !== p.height) problems.push(`${r.width} × ${r.height} pixels, needs ${p.width} × ${p.height}`)
  if (r.bytes > p.maxKb * 1000 || (p.minKb !== undefined && r.bytes < p.minKb * 1024)) problems.push(`${Math.round(r.bytes / 1000)} KB, needs ${limitText(p)}`)
  return { ok: problems.length === 0, problems }
}
