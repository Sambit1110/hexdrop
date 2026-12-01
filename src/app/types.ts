import type { Kind } from '@/domain/kinds'
import type { Backend } from './backend'

/** A file the person added. `problem` says why Hexdrop can't use it. */
export interface Item { path: string; name: string; size: number; kind: Kind; problem?: string }

/** A file Hexdrop saved. */
export interface Output {
  path: string
  name: string
  size: number
  /** Size of what it came from, to show the saving. */
  before?: number
  fellBack?: boolean
  /** For presets: whether the file meets the form's rules. */
  check?: { ok: boolean; problems: string[] }
  note?: string
}

export interface ToolProps {
  files: Item[]
  backend: Backend
  onDone(outputs: Output[]): void
  /** A starting choice from the home screen, such as 'target' for "Document PDF under a limit". */
  start?: string
}

export const nameOf = (path: string) => path.split(/[\\/]/).pop() ?? path

export function sizeText(bytes: number): string {
  if (bytes < 1000) return `${bytes} bytes`
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} KB`
  return `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`
}
