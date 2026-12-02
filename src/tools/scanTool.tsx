import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { LoaderCircle } from 'lucide-react'
import type { Backend } from '@/app/backend'
import type { Item, ToolProps } from '@/app/types'
import { guessCorners, type Point } from '@/domain/corners'
import { PDF_SIZES, formatKb } from '@/domain/presets'
import { picturesToPdf } from '@/pdf/ops'
import { fitPdfBytes } from '@/pdf/fit'
import { loadBitmap } from '@/media/photo'
import { Choice, Note, ToolShell, useRun } from '@/ui/kit'
import { saveOne } from './common'

interface Page { item: Item; bytes: Uint8Array; src: string; width: number; height: number; corners: Point[] }

/** A first guess at the page corners from a small greyscale copy; nearly the whole photo if that fails. */
async function firstCorners(bytes: Uint8Array, w: number, h: number): Promise<Point[]> {
  const inset = [{ x: w * 0.04, y: h * 0.04 }, { x: w * 0.96, y: h * 0.04 }, { x: w * 0.96, y: h * 0.96 }, { x: w * 0.04, y: h * 0.96 }]
  try {
    const bmp = await loadBitmap(bytes)
    const s = 256 / Math.max(bmp.width, bmp.height)
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(bmp.width * s))
    c.height = Math.max(1, Math.round(bmp.height * s))
    const g = c.getContext('2d')
    if (!g) return inset
    g.drawImage(bmp, 0, 0, c.width, c.height)
    bmp.close()
    const d = g.getImageData(0, 0, c.width, c.height).data
    const gray = new Uint8ClampedArray(c.width * c.height)
    for (let i = 0; i < gray.length; i++) gray[i] = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000
    return guessCorners(gray, c.width, c.height).map((p) => ({ x: (p.x / c.width) * w, y: (p.y / c.height) * h }))
  } catch {
    return inset
  }
}

async function loadPage(backend: Backend, item: Item): Promise<Page> {
  const bytes = await backend.read(item.path)
  const info = await backend.imageInfo(bytes)
  const src = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(new Blob([bytes as BlobPart])) : ''
  return { item, bytes, src, width: info.width, height: info.height, corners: await firstCorners(bytes, info.width, info.height) }
}

export function ScanTool({ files, backend, onDone }: ToolProps) {
  const [pages, setPages] = useState<Page[]>([])
  const [at, setAt] = useState(0)
  const [mode, setMode] = useState<'bw' | 'colour'>('bw')
  const [limit, setLimit] = useState<number | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const job = useRun()

  useEffect(() => {
    let live = true
    const made: Page[] = []
    ;(async () => {
      for (const f of files) {
        const p = await loadPage(backend, f)
        made.push(p)
        if (live) setPages([...made])
      }
    })().catch((e: Error) => live && setLoadError(e.message))
    return () => { live = false; made.forEach((p) => p.src && URL.revokeObjectURL?.(p.src)) }
  }, [backend, files])

  const go = () => job.run(async (progress) => {
    const out: { jpeg: Uint8Array; width: number; height: number }[] = []
    for (const [i, p] of pages.entries()) {
      progress(i / (pages.length + 1))
      const r = await backend.scan(p.bytes, { corners: p.corners, mode })
      // A4 width in points; the height follows the page's own shape
      out.push({ jpeg: r.bytes, width: 595.28, height: (595.28 * r.height) / r.width })
    }
    let pdf = await picturesToPdf(out)
    let note: string | undefined
    if (limit) {
      const fit = await fitPdfBytes(backend, pdf, limit * 1000)
      pdf = fit.bytes
      note = `Under ${formatKb(limit)}`
    }
    onDone([await saveOne(backend, files[0], 'scanned', 'pdf', pdf, { before: undefined, note: note ?? `${pages.length} page${pages.length === 1 ? '' : 's'}` })])
  })

  const page = pages[at]
  return (
    <ToolShell title="Scan paper" hint="Drag the four dots onto the corners of the paper. Hexdrop straightens it and makes it look scanned."
      action={`Make PDF${pages.length > 1 ? ` (${pages.length} pages)` : ''}`} onRun={go} {...job} error={job.error ?? loadError} disabled={pages.length < files.length}>
      {!page ? (
        <p className="flex items-center gap-2 text-[14px] text-[var(--muted)]"><LoaderCircle className="size-4 animate-spin" aria-hidden /> Finding the pages…</p>
      ) : (
        <div className="flex flex-col gap-3">
          <CornerEditor key={page.item.path} page={page} onChange={(corners) => setPages((ps) => ps.map((p, i) => (i === at ? { ...p, corners } : p)))} />
          {pages.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Pages">
              {pages.map((p, i) => (
                <button key={p.item.path} type="button" aria-pressed={i === at} aria-label={`Page ${i + 1}`} onClick={() => setAt(i)}
                  className={`relative h-20 w-16 shrink-0 overflow-hidden rounded-lg border-2 ${i === at ? 'border-[var(--accent)]' : 'border-[var(--rule)]'}`}>
                  {p.src && <img src={p.src} alt="" className="size-full object-cover" />}
                  <span className="ui absolute bottom-0.5 right-1 rounded bg-black/60 px-1 text-[10px] text-white">{i + 1}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="label">Look</legend>
        <Choice name="smode" checked={mode === 'bw'} onChange={() => setMode('bw')} title="Black and white" detail="Crisp text on white paper. Best for forms and notes" />
        <Choice name="smode" checked={mode === 'colour'} onChange={() => setMode('colour')} title="Colour" detail="Whiter paper, colours kept. For certificates and photos" />
      </fieldset>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Size limit">
        <span className="label mb-0 mr-1">Size limit</span>
        {[null, ...PDF_SIZES.slice(0, 5)].map((kb) => (
          <button key={kb ?? 'none'} type="button" aria-pressed={limit === kb} onClick={() => setLimit(kb)}
            className={`btn h-8 px-3 text-[13px] ${limit === kb ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : ''}`}>{kb ? formatKb(kb) : 'None'}</button>
        ))}
      </div>
      <Note>Pages appear in the order you chose the photos. Shadows and uneven light are fine.</Note>
    </ToolShell>
  )
}

function CornerEditor({ page, onChange }: { page: Page; onChange(c: Point[]): void }) {
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<number | null>(null)
  const { width: w, height: h, corners } = page
  const at = (e: RPointerEvent): Point => {
    const r = svg.current!.getBoundingClientRect()
    return { x: Math.min(w, Math.max(0, ((e.clientX - r.left) / r.width) * w)), y: Math.min(h, Math.max(0, ((e.clientY - r.top) / r.height) * h)) }
  }
  const r = Math.max(w, h) * 0.014
  return (
    <figure className="relative mx-auto w-full max-w-[560px] overflow-hidden rounded-xl bg-[var(--surface)]" style={{ aspectRatio: `${w} / ${h}` }}>
      {page.src && <img src={page.src} alt={page.item.name} className="absolute inset-0 size-full object-contain" draggable={false} />}
      <svg ref={svg} viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 size-full touch-none"
        onPointerMove={(e) => { if (drag.current !== null) onChange(corners.map((c, i) => (i === drag.current ? at(e) : c))) }}
        onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
        <path d={`M ${corners.map((c) => `${c.x} ${c.y}`).join(' L ')} Z M 0 0 H ${w} V ${h} H 0 Z`} fill="rgba(0,0,0,0.42)" fillRule="evenodd" />
        <polygon points={corners.map((c) => `${c.x},${c.y}`).join(' ')} fill="none" stroke="var(--accent)" strokeWidth={r * 0.35} strokeLinejoin="round" />
        {corners.map((c, i) => (
          <circle key={i} cx={c.x} cy={c.y} r={r} fill="var(--accent)" stroke="#fff" strokeWidth={r * 0.3} className="cursor-grab" role="slider" tabIndex={0}
            aria-label={['Top-left corner', 'Top-right corner', 'Bottom-right corner', 'Bottom-left corner'][i]} aria-valuenow={Math.round(c.x)}
            onPointerDown={(e) => { e.preventDefault(); (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = i }}
            onKeyDown={(e) => {
              const step = (e.shiftKey ? 0.02 : 0.005) * Math.max(w, h)
              const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
              if (!d[e.key]) return
              e.preventDefault()
              onChange(corners.map((q, k) => (k === i ? { x: Math.min(w, Math.max(0, q.x + d[e.key][0])), y: Math.min(h, Math.max(0, q.y + d[e.key][1])) } : q)))
            }} />
        ))}
      </svg>
    </figure>
  )
}
