import {
  AudioLines, Clapperboard, Combine, Crop, EyeOff, FileDown, FileImage, Film, Images, LayoutGrid, Minimize2, Music,
  PenLine, RefreshCw, RotateCw, Scaling, ScanLine, Scissors, TextSelect, Trash2, type LucideIcon,
} from 'lucide-react'
import type { ActionId } from '@/domain/actions'

export const ACTION_ICON: Record<ActionId, LucideIcon> = {
  'pdf-compress': FileDown, 'pdf-merge': Combine, 'pdf-split': Scissors, 'pdf-delete': Trash2, 'pdf-rotate': RotateCw,
  'pdf-to-images': Images, 'images-to-pdf': FileImage, 'img-compress': Minimize2, 'img-resize': Scaling, 'img-crop': Crop,
  'img-convert': RefreshCw, 'photo-sheet': LayoutGrid, scan: ScanLine, 'hide-details': EyeOff, 'extract-text': TextSelect,
  'sign-pdf': PenLine, 'video-compress': Film, 'video-mp4': Clapperboard, 'extract-audio': AudioLines, 'audio-mp3': Music,
}

/** A soft square tile holding a tool's icon. */
export function ToolIcon({ id, size = 'md' }: { id: ActionId; size?: 'sm' | 'md' | 'lg' }) {
  const Icon = ACTION_ICON[id]
  const box = size === 'lg' ? 'size-12 rounded-2xl' : size === 'sm' ? 'size-8 rounded-lg' : 'size-10 rounded-xl'
  const icon = size === 'lg' ? 'size-6' : size === 'sm' ? 'size-4' : 'size-5'
  return (
    <span className={`grid shrink-0 place-items-center bg-[var(--accent-soft)] text-[var(--accent)] ${box}`} aria-hidden>
      <Icon className={icon} strokeWidth={1.75} />
    </span>
  )
}
