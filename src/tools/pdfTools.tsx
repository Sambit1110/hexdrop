import { useEffect, useState } from 'react'
import type { ToolProps } from '@/app/types'
import { kindOf } from '@/domain/kinds'
import { parseRanges } from '@/domain/ranges'
import { deletePages, imagesToPdf, merge, pageCount, pickPages, rotatePages, splitEach, type MergeInput } from '@/pdf/ops'
import { Choice, Note, TextField, ToolShell, useRun } from '@/ui/kit'
import { OrderList, pdfImage, saveOne } from './common'

export function MergeTool({ files, backend, onDone }: ToolProps) {
  const [order, setOrder] = useState(files)
  const job = useRun()
  const go = () => job.run(async (progress) => {
    const inputs: MergeInput[] = []
    for (const [i, f] of order.entries()) {
      progress(i / (order.length + 1))
      inputs.push(kindOf(f.name) === 'image' ? { name: f.name, ...(await pdfImage(backend, f)) } : { name: f.name, bytes: await backend.read(f.path) })
    }
    const bytes = await merge(inputs)
    onDone([await saveOne(backend, order[0], 'combined', 'pdf', bytes, { before: undefined })])
  })
  return (
    <ToolShell title="Combine into one PDF" hint="Pages follow the order below. Photos become A4 pages." action="Combine" onRun={go} {...job}>
      <OrderList items={order} onChange={setOrder} />
    </ToolShell>
  )
}

export function ImagesToPdfTool({ files, backend, onDone }: ToolProps) {
  const [order, setOrder] = useState(files)
  const [layout, setLayout] = useState<'a4' | 'fit'>('a4')
  const job = useRun()
  const go = () => job.run(async (progress) => {
    const images = []
    for (const [i, f] of order.entries()) {
      progress(i / (order.length + 1))
      images.push(await pdfImage(backend, f))
    }
    onDone([await saveOne(backend, order[0], '', 'pdf', await imagesToPdf(images, layout), { before: undefined })])
  })
  return (
    <ToolShell title="Photos to PDF" hint="One page for each photo." action="Make PDF" onRun={go} {...job}>
      {order.length > 1 && <OrderList items={order} onChange={setOrder} />}
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="label">Page size</legend>
        <Choice name="layout" checked={layout === 'a4'} onChange={() => setLayout('a4')} title="A4 pages" detail="Best for printing and for forms" />
        <Choice name="layout" checked={layout === 'fit'} onChange={() => setLayout('fit')} title="Same size as each photo" detail="No white border" />
      </fieldset>
    </ToolShell>
  )
}

/** Loads the page count once, for tools that take page numbers. */
function usePages(props: ToolProps) {
  const [pages, setPages] = useState<number | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    props.backend.read(props.files[0].path).then(pageCount).then((n) => { if (live) setPages(n) }, (e: Error) => { if (live) setProblem(e.message) })
    return () => { live = false }
  }, [props.backend, props.files])
  return { pages, problem }
}

const pagesNote = (n: number | null) => (n == null ? 'Counting pages…' : `This PDF has ${n} page${n === 1 ? '' : 's'}.`)

export function SplitTool(props: ToolProps) {
  const { files, backend, onDone } = props
  const { pages, problem } = usePages(props)
  const [mode, setMode] = useState<'pick' | 'each'>('pick')
  const [ranges, setRanges] = useState('')
  const job = useRun()
  const go = () => job.run(async (progress) => {
    const bytes = await backend.read(files[0].path)
    if (mode === 'pick') {
      const list = parseRanges(ranges, pages ?? (await pageCount(bytes)))
      onDone([await saveOne(backend, files[0], `pages ${ranges.replace(/\s+/g, '')}`, 'pdf', await pickPages(bytes, list))])
      return
    }
    const parts = await splitEach(bytes)
    const outs = []
    for (const [i, part] of parts.entries()) {
      progress(i / parts.length)
      outs.push(await saveOne(backend, files[0], `page ${i + 1}`, 'pdf', part, { before: undefined }))
    }
    onDone(outs)
  })
  return (
    <ToolShell title="Split or pick pages" hint={pagesNote(pages)} action={mode === 'pick' ? 'Save these pages' : 'Split'} onRun={go} {...job} error={job.error ?? problem} disabled={pages == null}>
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="label">What do you need?</legend>
        <Choice name="split" checked={mode === 'pick'} onChange={() => setMode('pick')} title="Some pages, as one PDF" detail="For example, only the pages a form asks for" />
        <Choice name="split" checked={mode === 'each'} onChange={() => setMode('each')} title="Every page as its own PDF" />
      </fieldset>
      {mode === 'pick' && <TextField label="Pages" value={ranges} onChange={setRanges} placeholder="1-3, 5" hint="Use commas and dashes. “8-” means page 8 to the end." />}
    </ToolShell>
  )
}

export function DeleteTool(props: ToolProps) {
  const { files, backend, onDone } = props
  const { pages, problem } = usePages(props)
  const [ranges, setRanges] = useState('')
  const job = useRun()
  const go = () => job.run(async () => {
    const bytes = await backend.read(files[0].path)
    const list = parseRanges(ranges, pages!)
    onDone([await saveOne(backend, files[0], 'pages removed', 'pdf', await deletePages(bytes, list))])
  })
  return (
    <ToolShell title="Delete pages" hint={pagesNote(pages)} action="Delete pages" onRun={go} {...job} error={job.error ?? problem} disabled={pages == null}>
      <TextField label="Pages to delete" value={ranges} onChange={setRanges} placeholder="2, 4-5" />
      <Note>Your original PDF stays as it is. Hexdrop saves a copy without these pages.</Note>
    </ToolShell>
  )
}

export function RotateTool(props: ToolProps) {
  const { files, backend, onDone } = props
  const { pages, problem } = usePages(props)
  const [which, setWhich] = useState<'all' | 'some'>('all')
  const [ranges, setRanges] = useState('')
  const [by, setBy] = useState<90 | 180 | 270>(90)
  const job = useRun()
  const go = () => job.run(async () => {
    const bytes = await backend.read(files[0].path)
    const list = which === 'all' ? 'all' : parseRanges(ranges, pages!)
    onDone([await saveOne(backend, files[0], 'rotated', 'pdf', await rotatePages(bytes, list, by))])
  })
  return (
    <ToolShell title="Rotate pages" hint={pagesNote(pages)} action="Rotate" onRun={go} {...job} error={job.error ?? problem} disabled={pages == null}>
      <fieldset className="grid gap-2 sm:grid-cols-3">
        <legend className="label">Turn</legend>
        <Choice name="by" checked={by === 90} onChange={() => setBy(90)} title="Right" detail="Clockwise" />
        <Choice name="by" checked={by === 270} onChange={() => setBy(270)} title="Left" detail="Anticlockwise" />
        <Choice name="by" checked={by === 180} onChange={() => setBy(180)} title="Upside down" />
      </fieldset>
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="label">Which pages</legend>
        <Choice name="which" checked={which === 'all'} onChange={() => setWhich('all')} title="All pages" />
        <Choice name="which" checked={which === 'some'} onChange={() => setWhich('some')} title="Some pages" />
      </fieldset>
      {which === 'some' && <TextField label="Pages" value={ranges} onChange={setRanges} placeholder="1, 3" />}
    </ToolShell>
  )
}
