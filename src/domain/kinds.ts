export type Kind = 'pdf' | 'image' | 'video' | 'audio' | 'other'

const BY_EXT: Record<string, Kind> = {
  pdf: 'pdf',
  jpg: 'image', jpeg: 'image', png: 'image', webp: 'image', bmp: 'image', gif: 'image', tif: 'image', tiff: 'image',
  mp4: 'video', m4v: 'video', mov: 'video', webm: 'video', mkv: 'video',
  mp3: 'audio', wav: 'audio', m4a: 'audio', aac: 'audio', ogg: 'audio', oga: 'audio', opus: 'audio', flac: 'audio',
}

export function extOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

export function kindOf(name: string): Kind {
  return BY_EXT[extOf(name)] ?? 'other'
}

/** A plain-words reason for files Hexdrop can't open, or null when it can. */
export function unsupportedReason(name: string): string | null {
  const ext = extOf(name)
  if (BY_EXT[ext]) return null
  if (ext === 'heic' || ext === 'heif')
    return 'iPhone HEIC photos aren’t supported yet. Share the photo as JPG, or on the iPhone choose Settings → Camera → Formats → Most Compatible.'
  if (['doc', 'docx', 'odt', 'rtf'].includes(ext)) return 'Word documents aren’t supported yet. Save it as a PDF first.'
  if (['xls', 'xlsx', 'ppt', 'pptx'].includes(ext)) return 'Office files aren’t supported yet. Save it as a PDF first.'
  if (['avi', 'wmv', 'flv', '3gp'].includes(ext)) return 'This video format isn’t supported yet. MP4, MOV, WebM and MKV work.'
  return ext ? `Hexdrop can’t open .${ext} files yet.` : 'Hexdrop can’t tell what kind of file this is.'
}
