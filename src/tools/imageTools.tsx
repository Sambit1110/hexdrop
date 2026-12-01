import { useEffect, useState } from 'react'
import type { ImageJob } from '@/app/backend'
import type { Item, ToolProps } from '@/app/types'
import { extOf } from '@/domain/kinds'
import { CropBox, centredCrop, type Rect } from '@/ui/CropBox'
import { Choice, Note, NumberField, ToolShell, useRun } from '@/ui/kit'
import { saveOne } from './common'

/** Runs one image job per file and reports every result. */
function useEach({ files, backend, onDone }: ToolProps) {
  const job = useRun()
  const each = (what: string, jobFor: (f: Item) => ImageJob) => job.run(async (progress) => {
    const outs = []
    for (const [i, f] of files.entries()) {
      progress(i / files.length)
      const j = jobFor(f)
      const res = await backend.image(await backend.read(f.path), j)
      outs.push(await saveOne(backend, f, what, j.format === 'png' ? 'png' : 'jpg', res.bytes, { note: `${res.width} × ${res.height} pixels` }))
    }
    onDone(outs)
  })
  return { ...job, each }
}

const many = (files: Item[]) => (files.length > 1 ? ` (${files.length} photos)` : '')
const isPng = (f: Item) => extOf(f.name) === 'png'

export function CompressImageTool(props: ToolProps) {
  const [mode, setMode] = useState<'smaller' | 'target'>('smaller')
  const [strength, setStrength] = useState<'light' | 'strong'>('light')
  const [maxKb, setMaxKb] = useState(200)
  const job = useEach(props)
  const go = () => job.each('compressed', () => mode === 'target'
    ? { format: 'jpeg', target: { maxKb } }
    : strength === 'light'
      ? { format: 'jpeg', quality: 78, resize: { width: 2400, height: 2400, mode: 'fit' } }
      : { format: 'jpeg', quality: 62, resize: { width: 1600, height: 1600, mode: 'fit' } })
  return (
    <ToolShell title={`Compress${many(props.files)}`} hint="Saved as JPG, which is what most forms and websites expect." action="Compress" onRun={go} {...job}
      disabled={mode === 'target' && !(maxKb > 0)}>
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="label">How small?</legend>
        <Choice name="mode" checked={mode === 'smaller'} onChange={() => setMode('smaller')} title="Smaller, still sharp" detail="Good for sharing and email" />
        <Choice name="mode" checked={mode === 'target'} onChange={() => setMode('target')} title="Under a size limit" detail="When a form says “under 200 KB”" />
      </fieldset>
      {mode === 'smaller' ? (
        <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="label">Strength</legend>
          <Choice name="strength" checked={strength === 'light'} onChange={() => setStrength('light')} title="Light" detail="Hard to tell apart from the original" />
          <Choice name="strength" checked={strength === 'strong'} onChange={() => setStrength('strong')} title="Strong" detail="Much smaller, a little softer" />
        </fieldset>
      ) : (
        <NumberField label="Largest size in KB" value={maxKb} onChange={setMaxKb} suffix="KB" />
      )}
      {props.files.some(isPng) && <Note>Transparent areas in PNGs become white.</Note>}
    </ToolShell>
  )
}

export function ResizeImageTool(props: ToolProps) {
  const [mode, setMode] = useState<'exact' | 'side'>('side')
  const [w, setW] = useState(1280)
  const [h, setH] = useState(720)
  const [side, setSide] = useState(1600)
  const job = useEach(props)
  const go = () => job.each('resized', (f) => ({
    format: isPng(f) ? 'png' : 'jpeg', quality: 90,
    resize: mode === 'exact' ? { width: w, height: h, mode: 'exact' } : { width: side, height: side, mode: 'fit' },
  }))
  const valid = mode === 'exact' ? w > 0 && h > 0 : side > 0
  return (
    <ToolShell title={`Resize${many(props.files)}`} action="Resize" onRun={go} {...job} disabled={!valid}>
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="label">New size</legend>
        <Choice name="rmode" checked={mode === 'side'} onChange={() => setMode('side')} title="Longest side" detail="Keeps the shape of the photo" />
        <Choice name="rmode" checked={mode === 'exact'} onChange={() => setMode('exact')} title="Exact pixels" detail="Stretches to fit; crop first to avoid that" />
      </fieldset>
      {mode === 'side'
        ? <NumberField label="Longest side" value={side} onChange={setSide} suffix="pixels" />
        : <div className="flex flex-wrap gap-4"><NumberField label="Width" value={w} onChange={setW} suffix="px" /><NumberField label="Height" value={h} onChange={setH} suffix="px" /></div>}
      <Note>Photos are never made bigger with “Longest side”.</Note>
    </ToolShell>
  )
}

export function ConvertImageTool(props: ToolProps) {
  const [to, setTo] = useState<'jpeg' | 'png'>('jpeg')
  const job = useEach(props)
  return (
    <ToolShell title={`Convert${many(props.files)}`} action={`Convert to ${to === 'jpeg' ? 'JPG' : 'PNG'}`} onRun={() => job.each('', () => ({ format: to, quality: 92 }))} {...job}>
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="label">Convert to</legend>
        <Choice name="to" checked={to === 'jpeg'} onChange={() => setTo('jpeg')} title="JPG" detail="Photos; small files; accepted everywhere" />
        <Choice name="to" checked={to === 'png'} onChange={() => setTo('png')} title="PNG" detail="Screenshots and sharp text; bigger files" />
      </fieldset>
    </ToolShell>
  )
}

/** Shows a picture for cropping: a blob URL for the original plus its upright size. */
export function usePicture(props: Pick<ToolProps, 'backend'>, item: Item | undefined) {
  const [pic, setPic] = useState<{ src: string; width: number; height: number; bytes: Uint8Array } | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    if (!item) return
    let live = true
    let url = ''
    ;(async () => {
      const bytes = await props.backend.read(item.path)
      const info = await props.backend.imageInfo(bytes)
      url = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(new Blob([bytes as BlobPart])) : ''
      if (live) setPic({ src: url, width: info.width, height: info.height, bytes })
    })().catch((e: Error) => live && setProblem(e.message))
    return () => { live = false; if (url) URL.revokeObjectURL?.(url) }
  }, [props.backend, item])
  return { pic, problem }
}

const SHAPES: { label: string; aspect: number | null }[] = [
  { label: 'Free', aspect: null }, { label: 'Square', aspect: 1 }, { label: 'Passport (3.5 × 4.5)', aspect: 35 / 45 },
  { label: '4 : 3', aspect: 4 / 3 }, { label: '16 : 9', aspect: 16 / 9 },
]

export function CropImageTool(props: ToolProps) {
  const f = props.files[0]
  const { pic, problem } = usePicture(props, f)
  const [shape, setShape] = useState(0)
  const [rect, setRect] = useState<Rect | null>(null)
  useEffect(() => { if (pic) setRect(centredCrop(pic.width, pic.height, SHAPES[shape].aspect)) }, [pic, shape])
  const job = useRun()
  const go = () => job.run(async () => {
    if (!pic || !rect) return
    const res = await props.backend.image(pic.bytes, { format: isPng(f) ? 'png' : 'jpeg', quality: 92, crop: rect })
    props.onDone([await saveOne(props.backend, f, 'cropped', isPng(f) ? 'png' : 'jpg', res.bytes, { note: `${res.width} × ${res.height} pixels` })])
  })
  return (
    <ToolShell title="Crop" hint={rect ? `${rect.w} × ${rect.h} pixels` : undefined} action="Crop" onRun={go} {...job} error={job.error ?? problem} disabled={!rect}>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Shape">
        {SHAPES.map((s, i) => (
          <button key={s.label} type="button" aria-pressed={shape === i} onClick={() => setShape(i)}
            className={`btn h-8 px-3 text-[13px] ${shape === i ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : ''}`}>{s.label}</button>
        ))}
      </div>
      {pic && rect && <div className="max-w-[560px]"><CropBox src={pic.src} width={pic.width} height={pic.height} aspect={SHAPES[shape].aspect} value={rect} onChange={setRect} /></div>}
    </ToolShell>
  )
}
