import { ArrowDown, ArrowUp } from 'lucide-react'
import type { Backend } from '@/app/backend'
import type { Item, Output } from '@/app/types'
import { extOf } from '@/domain/kinds'
import type { ImageInput } from '@/pdf/ops'

export async function saveOne(backend: Backend, input: Item, what: string, ext: string, bytes: Uint8Array, extra: Partial<Output> = {}): Promise<Output> {
  const saved = await backend.save(input.path, what, ext, bytes)
  return { path: saved.path, name: saved.path.split(/[\\/]/).pop()!, size: bytes.length, before: input.size, fellBack: saved.fellBack, ...extra }
}

/**
 * Gets a photo ready to go into a PDF. PNGs go in as they are; everything else goes through the
 * image engine, which also turns phone photos upright (PDFs ignore the EXIF rotation).
 */
export async function pdfImage(backend: Backend, item: Item): Promise<ImageInput> {
  const bytes = await backend.read(item.path)
  if (extOf(item.name) === 'png') return { bytes, image: 'png' }
  const out = await backend.image(bytes, { format: 'jpeg', quality: 92 })
  return { bytes: out.bytes, image: 'jpg' }
}

/** A short list the person can put in order. */
export function OrderList({ items, onChange }: { items: Item[]; onChange(items: Item[]): void }) {
  const move = (i: number, by: number) => {
    const next = [...items]
    const [it] = next.splice(i, 1)
    next.splice(i + by, 0, it)
    onChange(next)
  }
  return (
    <div>
      <p className="label">Order</p>
      <ol className="card divide-y divide-[var(--rule)]">
        {items.map((it, i) => (
          <li key={it.path} className="flex items-center gap-3 px-3.5 py-2">
            <span className="ui tnum w-5 text-[var(--muted)]">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate text-[14px]">{it.name}</span>
            <button type="button" className="btn btn-quiet h-8" aria-label={`Move ${it.name} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-4" /></button>
            <button type="button" className="btn btn-quiet h-8" aria-label={`Move ${it.name} down`} disabled={i === items.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-4" /></button>
          </li>
        ))}
      </ol>
    </div>
  )
}
