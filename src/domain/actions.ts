import { kindOf, type Kind } from './kinds'

export type ActionId =
  | 'pdf-compress' | 'pdf-merge' | 'pdf-split' | 'pdf-rotate' | 'pdf-delete' | 'pdf-to-images' | 'images-to-pdf'
  | 'img-compress' | 'img-resize' | 'img-convert' | 'img-crop'
  | 'hide-details' | 'extract-text' | 'sign-pdf' | 'scan' | 'photo-sheet'
  | 'video-compress' | 'video-mp4' | 'extract-audio' | 'audio-mp3'

export type Group = 'PDF' | 'Images' | 'Documents' | 'Video and audio'

export interface Action {
  id: ActionId
  group: Group
  label: string
  hint: string
  /** Kinds every chosen file must be. */
  accepts: Kind[]
  /** How many files it takes. */
  min: number
  max: number
  /** Runs once per file when several are chosen. */
  each?: boolean
}

const MANY = Infinity

export const ACTIONS: Action[] = [
  { id: 'pdf-compress', group: 'PDF', label: 'Compress', hint: 'Make it smaller, or fit a size limit', accepts: ['pdf'], min: 1, max: MANY, each: true },
  { id: 'pdf-merge', group: 'PDF', label: 'Combine into one PDF', hint: 'PDFs and photos, in the order you choose', accepts: ['pdf', 'image'], min: 2, max: MANY },
  { id: 'pdf-split', group: 'PDF', label: 'Split or pick pages', hint: 'Take out the pages you need', accepts: ['pdf'], min: 1, max: 1 },
  { id: 'pdf-delete', group: 'PDF', label: 'Delete pages', hint: 'Remove pages you don’t want', accepts: ['pdf'], min: 1, max: 1 },
  { id: 'pdf-rotate', group: 'PDF', label: 'Rotate pages', hint: 'Turn sideways scans the right way up', accepts: ['pdf'], min: 1, max: 1 },
  { id: 'pdf-to-images', group: 'PDF', label: 'PDF to images', hint: 'Every page as a JPG or PNG', accepts: ['pdf'], min: 1, max: 1 },
  { id: 'images-to-pdf', group: 'PDF', label: 'Photos to PDF', hint: 'One page per photo', accepts: ['image'], min: 1, max: MANY },
  { id: 'img-compress', group: 'Images', label: 'Compress', hint: 'Make it smaller, or fit a size limit', accepts: ['image'], min: 1, max: MANY, each: true },
  { id: 'img-resize', group: 'Images', label: 'Resize', hint: 'Exact pixels, or a smaller size', accepts: ['image'], min: 1, max: MANY, each: true },
  { id: 'img-crop', group: 'Images', label: 'Crop', hint: 'Keep just the part you need', accepts: ['image'], min: 1, max: 1 },
  { id: 'photo-sheet', group: 'Images', label: 'Passport photo print sheet', hint: '8 passport photos on one 6 × 4 inch print', accepts: ['image'], min: 1, max: 1 },
  { id: 'img-convert', group: 'Images', label: 'Convert', hint: 'To JPG or PNG', accepts: ['image'], min: 1, max: MANY, each: true },
  { id: 'scan', group: 'Documents', label: 'Scan paper', hint: 'Phone photos of pages become a clean, straight PDF', accepts: ['image'], min: 1, max: MANY },
  { id: 'hide-details', group: 'Documents', label: 'Hide private details', hint: 'Cover Aadhaar, PAN and phone numbers before sharing', accepts: ['pdf', 'image'], min: 1, max: 1 },
  { id: 'extract-text', group: 'Documents', label: 'Copy the text', hint: 'From a PDF, a scan or a photo', accepts: ['pdf', 'image'], min: 1, max: 1 },
  { id: 'sign-pdf', group: 'Documents', label: 'Sign a PDF', hint: 'Place your signature on a page', accepts: ['pdf'], min: 1, max: 1 },
  { id: 'video-compress', group: 'Video and audio', label: 'Compress video', hint: 'Smaller, or under a size limit', accepts: ['video'], min: 1, max: 1 },
  { id: 'video-mp4', group: 'Video and audio', label: 'Convert to MP4', hint: 'Plays everywhere', accepts: ['video'], min: 1, max: 1 },
  { id: 'extract-audio', group: 'Video and audio', label: 'Save the audio', hint: 'The sound as an MP3', accepts: ['video'], min: 1, max: 1 },
  { id: 'audio-mp3', group: 'Video and audio', label: 'Convert to MP3', hint: 'Smaller and plays everywhere', accepts: ['audio'], min: 1, max: 1 },
]

export const action = (id: ActionId): Action => ACTIONS.find((a) => a.id === id)!

const BIG_PDF = 1_000_000

/** The actions that fit these files, most likely first. */
export function actionsFor(files: { name: string; size: number }[]): Action[] {
  if (files.length === 0) return []
  const kinds = files.map((f) => kindOf(f.name))
  const fits = ACTIONS.filter((a) => files.length >= a.min && files.length <= a.max && kinds.every((k) => a.accepts.includes(k)))
  const first: ActionId[] = []
  const many = files.length > 1
  if (many && kinds.every((k) => k === 'image')) first.push('images-to-pdf')
  if (many && kinds.includes('pdf')) first.push('pdf-merge')
  if (!many && kinds[0] === 'pdf' && files[0].size > BIG_PDF) first.push('pdf-compress')
  // photos-to-PDF leads only when several photos are dropped
  const rest = fits.filter((a) => !(a.id === 'images-to-pdf' && !many))
  const tail = fits.filter((a) => a.id === 'images-to-pdf' && !many)
  return [...first.map(action).filter((a) => fits.includes(a)), ...rest.filter((a) => !first.includes(a.id)), ...tail]
}

/** The tool a right-click menu choice ("compress", "to-pdf") opens for these files, if any. */
export function toolForLaunch(action: string | null | undefined, files: { name: string; size: number }[]): ActionId | undefined {
  if (!action || files.length === 0) return undefined
  const kinds = new Set(files.map((f) => kindOf(f.name)))
  const only = (k: Kind) => kinds.size === 1 && kinds.has(k)
  if (action === 'compress') {
    if (only('pdf')) return 'pdf-compress'
    if (only('image')) return 'img-compress'
    if (only('video') && files.length === 1) return 'video-compress'
    if (only('audio') && files.length === 1) return 'audio-mp3'
    return undefined
  }
  if (action === 'to-pdf') {
    if (only('image')) return 'images-to-pdf'
    if ([...kinds].every((k) => k === 'pdf' || k === 'image') && files.length > 1) return 'pdf-merge'
  }
  return undefined
}
