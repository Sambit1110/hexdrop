import { useEffect, useId, useRef, useState } from 'react'
import { FolderOpen, ImagePlus, LoaderCircle } from 'lucide-react'
import type { Backend, ImageResult } from '@/app/backend'
import type { Item } from '@/app/types'
import { checkAgainst, limitText, type Preset } from '@/domain/presets'
import { dateText } from '@/domain/stamp'
import { addNameStrip, canvasToPng, cropToCanvas, loadBitmap, whiteBackground } from '@/media/photo'
import { usePicture } from '@/tools/imageTools'
import { CropBox, centredCrop, type Rect } from './CropBox'
import { NumberField, Problem, useRun } from './kit'

export interface Made { bytes: Uint8Array; width: number; height: number; check: ReturnType<typeof checkAgainst>; note?: string }

const THING: Record<Preset['item'], string> = {
  photo: 'photo', signature: 'photo of your signature', thumb: 'photo of your thumb impression', declaration: 'photo of your declaration',
}

/**
 * One form item: choose a photo, crop it to the required shape, optional extras, then the engine makes
 * it exactly the right pixels and KB. `onMade` decides where it's saved.
 */
export function ItemMaker({ preset, file, backend, onChoose, onMade, actionLabel = 'Make it fit' }: {
  preset: Preset; file?: Item; backend: Backend; onChoose(): void
  onMade(made: Made): Promise<void>; actionLabel?: string
}) {
  const [p, setP] = useState(preset)
  const [clean, setClean] = useState(!!preset.clean)
  const [white, setWhite] = useState(false)
  const [named, setNamed] = useState(!!preset.nameDate)
  const [name, setName] = useState('')
  const [date, setDate] = useState(() => dateText(new Date()))
  const { pic, problem } = usePicture({ backend }, file)
  const [rect, setRect] = useState<Rect | null>(null)
  const aspect = p.width > 0 && p.height > 0 ? p.width / p.height : null
  useEffect(() => { if (pic) setRect(centredCrop(pic.width, pic.height, aspect)) }, [pic, aspect])
  const job = useRun()
  const [preview, setPreview] = useState<{ src: string; note?: string } | null>(null)
  const bitmap = useRef<{ for: Uint8Array; bmp: ImageBitmap } | null>(null)
  const nameId = useId()
  const dateId = useId()
  const isPhoto = preset.item === 'photo'
  const valid = p.width > 0 && p.height > 0 && p.maxKb > 0 && (p.minKb ?? 0) < p.maxKb && (!named || name.trim().length > 0)

  // live preview of the extras, so a wrong background guess shows before anything is saved
  useEffect(() => {
    if (!isPhoto || !(white || named) || !pic || !rect || typeof createImageBitmap !== 'function') { setPreview(null); return }
    let live = true
    const t = setTimeout(async () => {
      try {
        if (bitmap.current?.for !== pic.bytes) bitmap.current = { for: pic.bytes, bmp: await loadBitmap(pic.bytes) }
        let c = cropToCanvas(bitmap.current.bmp, rect, p.width, p.height)
        const found = white ? (await whiteBackground(c)).found : true
        if (named) c = addNameStrip(c, name.trim() || 'YOUR NAME', date.trim())
        if (live) setPreview({ src: c.toDataURL('image/jpeg', 0.85), note: found ? undefined : 'This doesn’t look like a head-and-shoulders photo, so the background stays as it is.' })
      } catch (e) {
        if (live) setPreview({ src: '', note: e instanceof Error ? e.message : String(e) })
      }
    }, 350)
    return () => { live = false; clearTimeout(t) }
  }, [isPhoto, white, named, name, date, pic, rect, p.width, p.height])

  const make = () => job.run(async () => {
    if (!pic || !rect) return
    const target = { minKb: p.minKb, maxKb: p.maxKb }
    const resize = { width: p.width, height: p.height, mode: 'exact' as const }
    let res: ImageResult
    let note: string | undefined
    if (isPhoto && (white || named)) {
      // drawn at twice the size so the background edge and the text stay sharp after resizing
      const bmp = await loadBitmap(pic.bytes)
      let c = cropToCanvas(bmp, rect, p.width * 2, p.height * 2)
      bmp.close()
      if (white && !(await whiteBackground(c)).found) note = 'Not a head-and-shoulders photo, so the background was left as it is'
      if (named) c = addNameStrip(c, name.trim(), date.trim())
      res = await backend.image(await canvasToPng(c), { resize, format: 'jpeg', target })
    } else {
      res = await backend.image(pic.bytes, { crop: rect, resize, clean: !isPhoto && clean, format: 'jpeg', target })
    }
    await onMade({ ...res, check: checkAgainst({ bytes: res.bytes.length, width: res.width, height: res.height }, p), note })
  })

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-[14px] text-[var(--muted)] tnum">{p.width} × {p.height} pixels · {limitText(p)} · JPG</p>
        {preset.note && <p className="mt-1 text-[14px] text-[var(--muted)]">{preset.note}</p>}
      </div>

      {!file ? (
        <div className="flex flex-col items-center gap-3 rounded-[20px] border-2 border-dashed border-[var(--rule)] px-6 py-12 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]"><ImagePlus className="size-5" aria-hidden /></span>
          <p className="display text-[22px]">Drop your {THING[preset.item]} here</p>
          <p className="text-[14px] text-[var(--muted)]">A clear phone photo is fine. You’ll choose the part to keep next.</p>
          <button type="button" className="btn btn-primary mt-1" onClick={onChoose}><FolderOpen className="size-4" aria-hidden /> Choose a photo</button>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
          <div className="flex flex-col gap-2">
            {pic && rect ? (
              <CropBox src={pic.src} width={pic.width} height={pic.height} aspect={aspect} value={rect} onChange={setRect} label="Part of the photo to keep" />
            ) : (
              <p className="flex items-center gap-2 text-[14px] text-[var(--muted)]"><LoaderCircle className="size-4 animate-spin" aria-hidden /> Opening the photo…</p>
            )}
            <p className="text-[12.5px] text-[var(--muted)]">Drag the box to choose what to keep. Drag a corner to resize it.</p>
          </div>
          <div className="flex flex-col gap-4">
            <p className="truncate text-[14px] font-medium" title={file.path}>{file.name}</p>
            {isPhoto ? (
              <>
                <Check checked={white} onChange={setWhite} title="Make the background white" detail="Finds you in the photo and whitens everything else" />
                <Check checked={named} onChange={setNamed} title="Add name and date below the photo" detail={preset.nameDate ? 'This exam asks for it' : 'Some forms ask for this'} />
                {preview && (
                  <figure className="flex flex-col gap-1.5">
                    <figcaption className="label mb-0">Preview</figcaption>
                    {preview.src && <img src={preview.src} alt="Preview of the finished photo" className="w-32 rounded-md border border-[var(--rule)] bg-white" />}
                    {preview.note && <p className="text-[12.5px] leading-snug text-[var(--muted)]">{preview.note}</p>}
                  </figure>
                )}
                {named && (
                  <div className="grid gap-2">
                    <label htmlFor={nameId} className="label">Name on the photo</label>
                    <input id={nameId} className="field" value={name} maxLength={40} placeholder="As on your application" onChange={(e) => setName(e.target.value)} />
                    <label htmlFor={dateId} className="label">Date the photo was taken</label>
                    <input id={dateId} className="field tnum" value={date} maxLength={10} onChange={(e) => setDate(e.target.value)} />
                  </div>
                )}
              </>
            ) : (
              <Check checked={clean} onChange={setClean} title="Clean up the paper" detail="Makes the background white and the ink crisp" />
            )}
            <button type="button" className="btn btn-primary" onClick={make} disabled={!rect || !valid || job.running}>
              {job.running ? <><LoaderCircle className="size-4 animate-spin" aria-hidden /> Working…</> : actionLabel}
            </button>
            {named && !name.trim() && <p className="text-[12.5px] text-[var(--muted)]">Type the name to print on the photo.</p>}
            <button type="button" className="btn" onClick={onChoose}>Use a different photo</button>
          </div>
        </div>
      )}

      <details className="rounded-xl border border-[var(--rule)] px-4 py-2.5">
        <summary className="cursor-pointer text-[13.5px]">Your notice says something different? Change the numbers</summary>
        <div className="flex flex-wrap gap-4 pb-2 pt-4">
          <NumberField label="Width" value={p.width} onChange={(width) => setP({ ...p, width })} suffix="px" />
          <NumberField label="Height" value={p.height} onChange={(height) => setP({ ...p, height })} suffix="px" />
          <NumberField label="Smallest size" min={0} value={p.minKb ?? 0} onChange={(v) => setP({ ...p, minKb: v || undefined })} suffix="KB" />
          <NumberField label="Largest size" value={p.maxKb} onChange={(maxKb) => setP({ ...p, maxKb })} suffix="KB" />
        </div>
      </details>
      {(job.error || problem) && <Problem>{job.error ?? problem}</Problem>}
    </div>
  )
}

function Check({ checked, onChange, title, detail }: { checked: boolean; onChange(v: boolean): void; title: string; detail: string }) {
  return (
    <label className="flex items-start gap-2.5 text-[14px]">
      <input type="checkbox" className="mt-1 accent-[var(--accent)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{title}<span className="block text-[12.5px] text-[var(--muted)]">{detail}</span></span>
    </label>
  )
}
