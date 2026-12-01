import { useState } from 'react'
import type { Backend } from '@/app/backend'
import { sizeText, type Output, type ToolProps } from '@/app/types'
import { PDF_SIZES, formatKb } from '@/domain/presets'
import { compressKeepText, picturesToPdf } from '@/pdf/ops'
import { canvasTo, openPdf, pagesAsJpeg } from '@/pdf/render'
import { fitPdf, KEEP_STEPS, PICTURE_STEPS, type KeepStep } from '@/pdf/target'
import { Choice, Note, NumberField, ToolShell, useRun } from '@/ui/kit'
import { saveOne } from './common'

function keepText(backend: Backend, bytes: Uint8Array, step: KeepStep) {
  return compressKeepText(bytes, async (jpeg) => {
    try {
      const r = await backend.image(jpeg, { format: 'jpeg', quality: step.quality, resize: { width: step.side, height: step.side, mode: 'fit' } })
      return r.bytes.length < jpeg.length ? r : null
    } catch {
      return null // an image the engine can't read stays as it is
    }
  }).then((r) => r.bytes)
}

export function CompressPdfTool({ files, backend, onDone, start }: ToolProps & { start?: string }) {
  const [mode, setMode] = useState<'smaller' | 'target' | 'smallest'>(start === 'target' ? 'target' : 'smaller')
  const [maxKb, setMaxKb] = useState(200)
  const job = useRun()
  const go = () => job.run(async (progress) => {
    const outs: Output[] = []
    for (const [i, f] of files.entries()) {
      const part = (p: number) => progress((i + p) / files.length)
      const bytes = await backend.read(f.path)
      let out: Uint8Array
      let note: string | undefined
      if (mode === 'smaller') {
        out = await keepText(backend, bytes, KEEP_STEPS[1])
        if (out.length >= bytes.length) { out = bytes; note = 'This PDF has no photos to shrink. Try “As small as possible”.' }
      } else if (mode === 'smallest') {
        out = await picturesToPdf(await pagesAsJpeg(bytes, PICTURE_STEPS[2].dpi, PICTURE_STEPS[2].quality, part))
      } else {
        const r = await fitPdf(bytes, maxKb * 1000, {
          keep: (s) => keepText(backend, bytes, s),
          pictures: async (s) => picturesToPdf(await pagesAsJpeg(bytes, s.dpi, s.quality)),
        }, part)
        out = r.bytes
        note = r.how === 'original' ? `Already under ${formatKb(maxKb)}; saved a copy as it is.` : r.how === 'pictures' ? 'Pages were turned into pictures to fit, so the text can’t be selected.' : undefined
      }
      outs.push(await saveOne(backend, f, 'compressed', 'pdf', out, { note }))
    }
    onDone(outs)
  })
  return (
    <ToolShell title={`Compress PDF${files.length > 1 ? ` (${files.length} files)` : ''}`} action="Compress" onRun={go} {...job} disabled={mode === 'target' && !(maxKb > 0)}>
      <fieldset className="grid gap-2 sm:grid-cols-3">
        <legend className="label">How small?</legend>
        <Choice name="pmode" checked={mode === 'smaller'} onChange={() => setMode('smaller')} title="Smaller" detail="Shrinks the photos inside; text stays sharp and selectable" />
        <Choice name="pmode" checked={mode === 'target'} onChange={() => setMode('target')} title="Under a size limit" detail="When a form says “PDF under 200 KB”" />
        <Choice name="pmode" checked={mode === 'smallest'} onChange={() => setMode('smallest')} title="As small as possible" detail="Pages become pictures; text can’t be selected" />
      </fieldset>
      {mode === 'target' && (
        <div className="flex flex-wrap items-end gap-3">
          <NumberField label="Largest size in KB" value={maxKb} onChange={setMaxKb} suffix="KB" />
          <div className="flex flex-wrap gap-1.5 pb-0.5" role="group" aria-label="Common limits">
            {PDF_SIZES.map((kb) => (
              <button key={kb} type="button" aria-pressed={maxKb === kb} onClick={() => setMaxKb(kb)}
                className={`btn h-8 px-3 text-[13px] ${maxKb === kb ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : ''}`}>{formatKb(kb)}</button>
            ))}
          </div>
        </div>
      )}
      <Note>Size now: {files.map((f) => sizeText(f.size)).join(', ')}. Your original stays as it is.</Note>
    </ToolShell>
  )
}

export function PdfToImagesTool({ files, backend, onDone }: ToolProps) {
  const [format, setFormat] = useState<'jpeg' | 'png'>('jpeg')
  const [dpi, setDpi] = useState(150)
  const job = useRun()
  const go = () => job.run(async (progress) => {
    const f = files[0]
    const pdf = await openPdf(await backend.read(f.path))
    const outs: Output[] = []
    try {
      for (let i = 0; i < pdf.pages; i++) {
        progress(i / pdf.pages)
        const canvas = await pdf.draw(i, dpi / 72)
        const bytes = await canvasTo(canvas, format === 'png' ? 'image/png' : 'image/jpeg', 0.9)
        outs.push(await saveOne(backend, f, `page ${i + 1}`, format === 'png' ? 'png' : 'jpg', bytes, { before: undefined, note: `${canvas.width} × ${canvas.height} pixels` }))
        canvas.width = canvas.height = 0
      }
    } finally {
      pdf.close()
    }
    onDone(outs)
  })
  return (
    <ToolShell title="PDF to images" hint="One picture for each page." action="Save pages as images" onRun={go} {...job}>
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="label">Format</legend>
        <Choice name="fmt" checked={format === 'jpeg'} onChange={() => setFormat('jpeg')} title="JPG" detail="Smaller files" />
        <Choice name="fmt" checked={format === 'png'} onChange={() => setFormat('png')} title="PNG" detail="Sharpest text" />
      </fieldset>
      <fieldset className="grid gap-2 sm:grid-cols-3">
        <legend className="label">Sharpness</legend>
        {[[100, 'Screen', 'Small'], [150, 'Standard', 'Good for most uses'], [300, 'Print', 'Large files']].map(([d, t, s]) => (
          <Choice key={d} name="dpi" checked={dpi === d} onChange={() => setDpi(d as number)} title={`${t} (${d} dpi)`} detail={s as string} />
        ))}
      </fieldset>
    </ToolShell>
  )
}
