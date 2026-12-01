import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { Copy, LoaderCircle, PenLine } from 'lucide-react'
import type { Backend } from '@/app/backend'
import type { Item, ToolProps } from '@/app/types'
import { findSensitive, type BBox, type Box, type Word } from '@/domain/detect'
import { kindOf } from '@/domain/kinds'
import { normalise, paintRedacted, watermarkText, type HideStyle } from '@/domain/redact'
import { recognise, imageToCanvas } from '@/ocr/ocr'
import { load as loadPdf, picturesToPdf, placeImage } from '@/pdf/ops'
import { canvasTo, openPdf, type OpenPdf } from '@/pdf/render'
import { CropBox, type Rect } from '@/ui/CropBox'
import { Choice, Note, Problem, TextField, ToolShell, useRun } from '@/ui/kit'
import { useScreenshotBlock } from '@/app/protect'
import { saveOne } from './common'

/** A page ready to look at and to paint: its picture, and its size in PDF points when it came from a PDF. */
interface Page { canvas: HTMLCanvasElement; url: string; points?: { width: number; height: number } }

const MAX_PAGES = 30

async function loadPages(backend: Backend, item: Item, dpi: number, progress: (p: number) => void): Promise<Page[]> {
  const bytes = await backend.read(item.path)
  const withUrl = async (canvas: HTMLCanvasElement, points?: Page['points']): Promise<Page> => {
    const jpeg = await canvasTo(canvas, 'image/jpeg', 0.85)
    return { canvas, points, url: URL.createObjectURL(new Blob([jpeg as BlobPart], { type: 'image/jpeg' })) }
  }
  if (kindOf(item.name) !== 'pdf') return [await withUrl(await imageToCanvas(bytes))]
  const pdf = await openPdf(bytes)
  try {
    if (pdf.pages > MAX_PAGES) throw new Error(`This PDF has ${pdf.pages} pages. Hide details works on up to ${MAX_PAGES}; split out the pages you need first.`)
    const pages: Page[] = []
    for (let i = 0; i < pdf.pages; i++) {
      progress(i / pdf.pages)
      pages.push(await withUrl(await pdf.draw(i, dpi / 72), await pdf.size(i)))
    }
    return pages
  } finally {
    pdf.close()
  }
}

function useCleanup(urls: string[]) {
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls])
}

/* ------------------------------------------------------------------ copy the text */

export function ExtractTextTool({ files, backend, onDone }: ToolProps) {
  const f = files[0]
  const [text, setText] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const job = useRun()
  const read = () => job.run(async (progress) => {
    const bytes = await backend.read(f.path)
    if (kindOf(f.name) !== 'pdf') {
      setText((await recognise(await imageToCanvas(bytes), progress)).text)
      return
    }
    const pdf = await openPdf(bytes)
    const parts: string[] = []
    try {
      for (let i = 0; i < pdf.pages; i++) {
        const own = await pdf.text(i)
        // pages without their own text are scans: read them
        const t = own.replace(/\s/g, '').length >= 20 ? own : (await recognise(await pdf.draw(i, 250 / 72), (p) => progress((i + p) / pdf.pages))).text
        progress((i + 1) / pdf.pages)
        parts.push(pdf.pages > 1 ? `— Page ${i + 1} —\n${t}` : t)
      }
    } finally {
      pdf.close()
    }
    setText(parts.join('\n\n'))
  })
  const copy = async () => {
    try { await navigator.clipboard.writeText(text ?? ''); setCopied(true); setTimeout(() => setCopied(false), 1600) } catch { /* the text stays selectable */ }
  }
  const save = () => job.run(async () => {
    onDone([await saveOne(backend, f, '', 'txt', new TextEncoder().encode(text ?? ''), { before: undefined })])
  })
  if (text === null) {
    return (
      <ToolShell title="Copy the text" hint="Reads PDFs, scans and photos of printed text. English only for now." action="Read the text" onRun={read} {...job}>
        <Note>Scans and photos are read on this computer, which can take a little while for long documents.</Note>
      </ToolShell>
    )
  }
  return (
    <section aria-label="Text" className="flex flex-col gap-4">
      <h2 className="display text-[30px]">The text</h2>
      {text ? (
        <textarea readOnly aria-label="Text found" value={text} className="field h-[420px] w-full resize-y py-3 leading-relaxed" />
      ) : (
        <Note>No text was found. If it’s a photo, try a sharper, straighter one.</Note>
      )}
      {job.error && <Problem>{job.error}</Problem>}
      <div className="flex gap-2.5">
        <button type="button" className="btn btn-primary" onClick={copy} disabled={!text}><Copy className="size-4" aria-hidden /> {copied ? 'Copied' : 'Copy all'}</button>
        <button type="button" className="btn" onClick={save} disabled={!text || job.running}>Save as a text file</button>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ hide private details */

interface Found { words: Word[] }

export function HideDetailsTool({ files, backend, onDone }: ToolProps) {
  const f = files[0]
  const [pages, setPages] = useState<Page[] | null>(null)
  const [found, setFound] = useState<Found[]>([])
  const [status, setStatus] = useState('Getting the pages ready…')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [keepLast4, setKeepLast4] = useState(false)
  const [style, setStyle] = useState<HideStyle>('blur')
  useScreenshotBlock()
  const [off, setOff] = useState<Set<string>>(new Set())
  const [manual, setManual] = useState<BBox[][]>([])
  const [mark, setMark] = useState(true)
  const [purpose, setPurpose] = useState('')
  const urls = useMemo(() => pages?.map((p) => p.url) ?? [], [pages])
  useCleanup(urls)

  useEffect(() => {
    let live = true
    ;(async () => {
      const ps = await loadPages(backend, f, 200, () => {})
      if (!live) return
      setPages(ps)
      setManual(ps.map(() => []))
      const all: Found[] = []
      for (const [i, p] of ps.entries()) {
        setStatus(ps.length > 1 ? `Reading page ${i + 1} of ${ps.length}…` : 'Reading the document…')
        all.push({ words: (await recognise(p.canvas)).words })
        if (!live) return
        setFound([...all])
      }
      setStatus('')
    })().catch((e: Error) => live && setLoadError(e.message))
    return () => { live = false }
  }, [backend, f])

  const auto: Box[][] = found.map((fd) => findSensitive(fd.words, { keepLast4 }))
  const boxesFor = (i: number): BBox[] => [...(auto[i] ?? []).filter((_, j) => !off.has(`${i}-${j}`)), ...(manual[i] ?? [])]
  const total = auto.flat().length
  const reading = status !== ''

  const job = useRun()
  const save = () => job.run(async (progress) => {
    if (!pages) return
    const text = mark ? watermarkText(purpose, new Date()) : null
    const out: { jpeg: Uint8Array; width: number; height: number }[] = []
    for (const [i, p] of pages.entries()) {
      progress(i / pages.length)
      const c = document.createElement('canvas')
      c.width = p.canvas.width
      c.height = p.canvas.height
      paintRedacted(c.getContext('2d')!, p.canvas, c.width, c.height, boxesFor(i), text, style)
      out.push({ jpeg: await canvasTo(c, 'image/jpeg', 0.9), width: p.points?.width ?? c.width, height: p.points?.height ?? c.height })
    }
    const isPdf = kindOf(f.name) === 'pdf'
    const bytes = isPdf ? await picturesToPdf(out) : out[0].jpeg
    onDone([await saveOne(backend, f, 'details hidden', isPdf ? 'pdf' : 'jpg', bytes, { before: undefined, note: 'Flattened: the hidden parts can’t be recovered' })])
  })

  if (loadError) return <Problem>{loadError}</Problem>
  return (
    <ToolShell title="Hide private details" action="Save a safe copy" onRun={save} {...job} disabled={!pages || reading}
      hint={reading ? status : total ? `Found ${total} detail${total === 1 ? '' : 's'} to hide: ${[...new Set(auto.flat().map((b) => b.label))].join(', ')}.` : 'Nothing was found automatically. Drag across anything you want to hide.'}
      footnote="The saved copy is a picture of each page, so nothing hidden can be copied back out.">
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="label">How to hide them</legend>
        <Choice name="hstyle" checked={style === 'blur'} onChange={() => setStyle('blur')} title="Blur" detail="Too blurred for anyone to read, and can’t be sharpened back" />
        <Choice name="hstyle" checked={style === 'box'} onChange={() => setStyle('box')} title="Black box" detail="A solid block over each detail" />
      </fieldset>
      <div className="flex flex-col gap-2 text-[14px]">
        <label className="flex items-center gap-2.5"><input type="checkbox" className="accent-[var(--accent)]" checked={keepLast4} onChange={(e) => setKeepLast4(e.target.checked)} /> Leave the last 4 digits of the Aadhaar number readable (off: the whole number is hidden)</label>
        <label className="flex items-center gap-2.5"><input type="checkbox" className="accent-[var(--accent)]" checked={mark} onChange={(e) => setMark(e.target.checked)} /> Add a “shared only for…” watermark</label>
      </div>
      {mark && <TextField label="Shared only for" value={purpose} onChange={setPurpose} placeholder="flat rental, job application, hostel admission…" hint={`Writes: “${watermarkText(purpose, new Date())}” across each page.`} />}
      <Note>Click a box to turn it off or on. Drag across the page to hide anything else. Check every page before sharing: handwriting and blurry numbers can be missed. While your document is on screen, screenshots and screen recordings of this window are blocked.</Note>
      {!pages ? (
        <p className="flex items-center gap-2 text-[14px] text-[var(--muted)]"><LoaderCircle className="size-4 animate-spin" aria-hidden /> {status}</p>
      ) : (
        <div className="flex flex-col gap-5">
          {pages.map((p, i) => (
            <RedactPage key={p.url} page={p} index={i} auto={auto[i] ?? []} off={off} manual={manual[i] ?? []}
              onToggle={(id) => setOff((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })}
              onAdd={(b) => setManual((m) => m.map((list, k) => (k === i ? [...list, b] : list)))}
              onRemove={(j) => setManual((m) => m.map((list, k) => (k === i ? list.filter((_, x) => x !== j) : list)))} />
          ))}
        </div>
      )}
    </ToolShell>
  )
}

function RedactPage({ page, index, auto, off, manual, onToggle, onAdd, onRemove }: {
  page: Page; index: number; auto: Box[]; off: Set<string>; manual: BBox[]
  onToggle(id: string): void; onAdd(b: BBox): void; onRemove(i: number): void
}) {
  const svg = useRef<SVGSVGElement>(null)
  const [draft, setDraft] = useState<BBox | null>(null)
  const start = useRef<[number, number] | null>(null)
  const w = page.canvas.width
  const h = page.canvas.height
  const at = (e: RPointerEvent): [number, number] => {
    const r = svg.current!.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h]
  }
  return (
    <figure className="relative overflow-hidden rounded-xl border border-[var(--rule)] bg-white">
      <img src={page.url} alt={`Page ${index + 1}`} className="block w-full" draggable={false} />
      <svg ref={svg} viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 size-full cursor-crosshair touch-none"
        onPointerDown={(e) => { if (e.target !== svg.current) return; (e.target as Element).setPointerCapture(e.pointerId); start.current = at(e); setDraft(null) }}
        onPointerMove={(e) => { if (start.current) { const [x, y] = at(e); setDraft(normalise(start.current[0], start.current[1], x, y)) } }}
        onPointerUp={() => { if (draft && draft.x1 - draft.x0 > 6 && draft.y1 - draft.y0 > 6) onAdd(draft); start.current = null; setDraft(null) }}>
        {auto.map((b, j) => {
          const id = `${index}-${j}`
          const on = !off.has(id)
          return (
            <rect key={id} x={b.x0} y={b.y0} width={b.x1 - b.x0} height={b.y1 - b.y0} rx={3} role="button" aria-label={`${b.label}: ${on ? 'hidden' : 'shown'}`}
              className="cursor-pointer" fill={on ? 'rgba(0,0,0,0.82)' : 'transparent'} stroke="var(--accent)" strokeWidth={on ? 0 : 3} strokeDasharray={on ? undefined : '8 6'}
              onClick={() => onToggle(id)} />
          )
        })}
        {manual.map((b, j) => (
          <rect key={`m${j}`} x={b.x0} y={b.y0} width={b.x1 - b.x0} height={b.y1 - b.y0} rx={3} fill="rgba(0,0,0,0.82)" className="cursor-pointer" role="button" aria-label="Your box: click to remove" onClick={() => onRemove(j)} />
        ))}
        {draft && <rect x={draft.x0} y={draft.y0} width={draft.x1 - draft.x0} height={draft.y1 - draft.y0} fill="rgba(0,0,0,0.5)" stroke="var(--accent)" strokeWidth={2} />}
      </svg>
    </figure>
  )
}

/* ------------------------------------------------------------------ sign a PDF */

/** Makes a signature photo's paper see-through, so it sits on the page like ink. */
async function inkOnly(backend: Backend, path: string): Promise<{ png: Uint8Array; url: string; aspect: number }> {
  const cleaned = await backend.image(await backend.read(path), { format: 'png', clean: true, resize: { width: 1200, height: 1200, mode: 'fit' } })
  const canvas = await imageToCanvas(cleaned.bytes, 1200)
  const ctx = canvas.getContext('2d')!
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const light = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000
    d[i + 3] = light > 235 ? 0 : light > 190 ? Math.round(((235 - light) / 45) * 255) : 255
  }
  ctx.putImageData(img, 0, 0)
  const png = await canvasTo(canvas, 'image/png')
  return { png, url: URL.createObjectURL(new Blob([png as BlobPart], { type: 'image/png' })), aspect: canvas.width / canvas.height }
}

export function SignPdfTool({ files, backend, onDone }: ToolProps) {
  const f = files[0]
  const [pdf, setPdf] = useState<OpenPdf | null>(null)
  const [pageNo, setPageNo] = useState(0)
  const [view, setView] = useState<{ url: string; width: number; height: number; scale: number; rotated: boolean } | null>(null)
  const [sig, setSig] = useState<{ png: Uint8Array; url: string; aspect: number } | null>(null)
  const [rect, setRect] = useState<Rect | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const job = useRun()

  useEffect(() => {
    let doc: OpenPdf | null = null
    backend.read(f.path).then(openPdf).then((d) => { doc = d; setPdf(d); setPageNo(d.pages - 1) }, (e: Error) => setProblem(e.message))
    return () => doc?.close()
  }, [backend, f])

  useEffect(() => {
    if (!pdf) return
    let live = true
    let url = ''
    ;(async () => {
      const size = await pdf.size(pageNo)
      const scale = 900 / size.width
      const canvas = await pdf.draw(pageNo, scale)
      const jpeg = await canvasTo(canvas, 'image/jpeg', 0.85)
      url = URL.createObjectURL(new Blob([jpeg as BlobPart], { type: 'image/jpeg' }))
      const rotated = (await loadPdf(await backend.read(f.path))).getPage(pageNo).getRotation().angle % 360 !== 0
      if (live) setView({ url, width: canvas.width, height: canvas.height, scale, rotated })
    })().catch((e: Error) => live && setProblem(e.message))
    return () => { live = false; if (url) URL.revokeObjectURL(url) }
  }, [pdf, pageNo, backend, f])

  useEffect(() => {
    if (!view || !sig) return
    const w = Math.round(view.width * 0.28)
    const h = Math.round(w / sig.aspect)
    setRect({ x: Math.round(view.width * 0.64), y: Math.round(view.height * 0.82 - h), w, h })
  }, [view, sig])

  const choose = () => job.run(async () => {
    const [path] = await backend.pickFiles()
    if (!path) return
    if (kindOf(path) !== 'image') throw new Error('Choose a photo of your signature (JPG or PNG).')
    setSig(await inkOnly(backend, path))
  })
  const save = () => job.run(async () => {
    if (!view || !sig || !rect) return
    const s = view.scale
    const at = { x: rect.x / s, y: (view.height - rect.y - rect.h) / s, width: rect.w / s, height: rect.h / s }
    const bytes = await placeImage(await backend.read(f.path), pageNo, { bytes: sig.png, image: 'png' }, at)
    onDone([await saveOne(backend, f, 'signed', 'pdf', bytes)])
  })

  return (
    <ToolShell title="Sign a PDF" hint="Use a photo of your signature on white paper. The paper becomes see-through." action="Save signed copy" onRun={save} {...job}
      error={job.error ?? problem ?? (view?.rotated ? 'This page is turned sideways inside the PDF. Use “Rotate pages” to make it upright first.' : null)}
      disabled={!sig || !rect || !!view?.rotated}>
      <div className="flex flex-wrap items-end gap-3">
        <button type="button" className="btn" onClick={choose}><PenLine className="size-4" aria-hidden /> {sig ? 'Use a different signature' : 'Choose your signature'}</button>
        {pdf && pdf.pages > 1 && (
          <label className="text-[13px] text-[var(--muted)]">Page{' '}
            <select className="field ml-1 h-10 w-24" value={pageNo} onChange={(e) => setPageNo(Number(e.target.value))}>
              {Array.from({ length: pdf.pages }, (_, i) => <option key={i} value={i}>{i + 1}</option>)}
            </select>
          </label>
        )}
      </div>
      {view && (
        sig && rect ? (
          <CropBox src={view.url} width={view.width} height={view.height} aspect={sig.aspect} value={rect} onChange={setRect} shade={false} label="Signature position">
            <img src={sig.url} alt="" className="pointer-events-none absolute inset-0 size-full" draggable={false} />
          </CropBox>
        ) : (
          <img src={view.url} alt={`Page ${pageNo + 1}`} className="w-full rounded-xl border border-[var(--rule)]" />
        )
      )}
      {sig && <Note>Drag the signature into place. Drag a corner to resize it.</Note>}
    </ToolShell>
  )
}
