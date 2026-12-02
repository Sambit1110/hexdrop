import type { Exam, Preset } from './presets'

export type PackStep = { kind: 'item'; preset: Preset } | { kind: 'documents' }

/** Every upload item of the exam in order, then the documents step. */
export function packSteps(exam: Exam): PackStep[] {
  return [...exam.presets.map((preset) => ({ kind: 'item' as const, preset })), { kind: 'documents' as const }]
}

/** "photo.jpg", "left thumb impression.jpg", "postcard-size photo.jpg". */
export function fileNameFor(p: Preset): string {
  return `${p.label.replace(/\s*\(.*?\)\s*/g, ' ').trim().toLowerCase()}.jpg`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function folderName(exam: string, date: Date): string {
  return `${exam} form files ${date.getDate()} ${MONTHS[date.getMonth()]}`
}
