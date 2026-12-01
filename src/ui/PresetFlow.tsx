import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, FolderOpen, Info } from 'lucide-react'
import type { Backend } from '@/app/backend'
import type { Item, Output } from '@/app/types'
import { CHECKED, EXAMS, checkAgainst, limitText, type Preset } from '@/domain/presets'
import { saveOne } from '@/tools/common'
import { usePicture } from '@/tools/imageTools'
import { CropBox, centredCrop, type Rect } from './CropBox'
import { Mark, NumberField, Problem, useRun } from './kit'
import { Results } from './Workspace'

export function PresetFlow({ examId, file, backend, onChoose, onBack, onHome, onContinue }: {
  examId: string; file?: Item; backend: Backend
  onChoose(): void; onBack(): void; onHome(): void; onContinue(outputs: Output[]): void
}) {
  const exam = EXAMS.find((e) => e.id === examId)!
  const [chosen, setChosen] = useState<Preset | null>(exam.presets.length === 1 ? exam.presets[0] : null)
  return (
    <div className="mx-auto flex max-w-[860px] flex-col gap-8 px-8 pb-16 pt-8">
      <header className="flex items-center justify-between">
        <button type="button" className="btn btn-quiet -ml-2 h-8" onClick={chosen && exam.presets.length > 1 ? () => setChosen(null) : onBack}>
          <ArrowLeft className="size-4" aria-hidden /> {chosen && exam.presets.length > 1 ? exam.name : 'Home'}
        </button>
        <Mark className="size-5" />
      </header>
      {!chosen ? (
        <section className="flex flex-col gap-6">
          <div>
            <h1 className="display text-[40px] leading-tight">{exam.name}</h1>
            <p className="mt-1 text-[15px] text-[var(--muted)]">{exam.detail}. What do you need?</p>
          </div>
          {exam.note && <p className="flex gap-2 text-[14px] text-[var(--muted)]"><Info className="mt-0.5 size-4 shrink-0" aria-hidden />{exam.note}</p>}
          <div className="grid gap-2.5">
            {exam.presets.map((p) => (
              <button key={p.id} type="button" onClick={() => setChosen(p)} className="card group flex items-center gap-4 px-5 py-4 text-left hover:border-[var(--fg)]">
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-medium">{p.label}</span>
                  <span className="block text-[13px] text-[var(--muted)] tnum">{p.width} × {p.height} pixels · {limitText(p)} · JPG</span>
                </span>
                <ArrowRight className="size-4 text-[var(--muted)]" aria-hidden />
              </button>
            ))}
          </div>
          <Checked />
        </section>
      ) : (
        <PresetMaker key={chosen.id} examName={exam.name} preset={chosen} file={file} backend={backend} onChoose={onChoose} onHome={onHome} onContinue={onContinue} />
      )}
    </div>
  )
}

function Checked() {
  return <p className="text-[12.5px] text-[var(--muted)]">Rules last checked {CHECKED}. Exams change them, so compare with your notice and edit the numbers if they differ.</p>
}

function PresetMaker({ examName, preset, file, backend, onChoose, onHome, onContinue }: {
  examName: string; preset: Preset; file?: Item; backend: Backend; onChoose(): void; onHome(): void; onContinue(outputs: Output[]): void
}) {
  const [p, setP] = useState(preset)
  const [clean, setClean] = useState(!!preset.clean)
  const [outputs, setOutputs] = useState<Output[] | null>(null)
  const { pic, problem } = usePicture({ backend }, file)
  const [rect, setRect] = useState<Rect | null>(null)
  const aspect = p.width > 0 && p.height > 0 ? p.width / p.height : null
  useEffect(() => { if (pic) setRect(centredCrop(pic.width, pic.height, aspect)) }, [pic, aspect])
  useEffect(() => setOutputs(null), [file])
  const job = useRun()
  const valid = p.width > 0 && p.height > 0 && p.maxKb > 0 && (p.minKb ?? 0) < p.maxKb
  const make = () => job.run(async () => {
    if (!pic || !rect || !file) return
    const res = await backend.image(pic.bytes, {
      crop: rect, resize: { width: p.width, height: p.height, mode: 'exact' }, clean, format: 'jpeg',
      target: { minKb: p.minKb, maxKb: p.maxKb },
    })
    const what = `${examName} ${preset.label.replace(/ \(.*\)/, '')}`.toLowerCase()
    const out = await saveOne(backend, file, what, 'jpg', res.bytes, {
      note: `${res.width} × ${res.height} pixels`, check: checkAgainst({ bytes: res.bytes.length, width: res.width, height: res.height }, p),
    })
    setOutputs([out])
  })
  const thing = preset.item === 'photo' ? 'photo' : preset.item === 'signature' ? 'photo of your signature' : preset.item === 'thumb' ? 'photo of your thumb impression' : 'photo of your declaration'

  if (outputs) {
    return <Results outputs={outputs} backend={backend} onAgain={() => setOutputs(null)} onContinue={() => onContinue(outputs)} onHome={onHome} />
  }
  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="display text-[40px] leading-tight">{examName}: {preset.label}</h1>
        <p className="mt-1 text-[15px] text-[var(--muted)] tnum">{p.width} × {p.height} pixels · {limitText(p)} · JPG</p>
        {preset.note && <p className="mt-1 text-[14px] text-[var(--muted)]">{preset.note}</p>}
      </div>
      <details className="card px-5 py-3">
        <summary className="cursor-pointer text-[14px] font-medium">Your notice says something different? Change the numbers</summary>
        <div className="flex flex-wrap gap-4 pb-2 pt-4">
          <NumberField label="Width" value={p.width} onChange={(width) => setP({ ...p, width })} suffix="px" />
          <NumberField label="Height" value={p.height} onChange={(height) => setP({ ...p, height })} suffix="px" />
          <NumberField label="Smallest size" min={0} value={p.minKb ?? 0} onChange={(v) => setP({ ...p, minKb: v || undefined })} suffix="KB" />
          <NumberField label="Largest size" value={p.maxKb} onChange={(maxKb) => setP({ ...p, maxKb })} suffix="KB" />
        </div>
        <Checked />
      </details>

      {!file ? (
        <div className="flex flex-col items-center gap-3 rounded-[20px] border-2 border-dashed border-[var(--rule)] px-6 py-14 text-center">
          <p className="display text-[24px]">Drop your {thing} here</p>
          <p className="text-[14px] text-[var(--muted)]">A clear phone photo is fine. You’ll choose the part to keep next.</p>
          <button type="button" className="btn btn-primary mt-2" onClick={onChoose}><FolderOpen className="size-4" aria-hidden /> Choose a photo</button>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_240px]">
          <div className="flex flex-col gap-2">
            {pic && rect && <CropBox src={pic.src} width={pic.width} height={pic.height} aspect={aspect} value={rect} onChange={setRect} label="Part of the photo to keep" />}
            <p className="text-[12.5px] text-[var(--muted)]">Drag the box to choose what to keep. Drag a corner to resize it.</p>
          </div>
          <div className="flex flex-col gap-4">
            <p className="truncate text-[14px]" title={file.path}>{file.name}</p>
            {preset.item !== 'photo' && (
              <label className="flex items-start gap-2.5 text-[14px]">
                <input type="checkbox" className="mt-1 accent-[var(--accent)]" checked={clean} onChange={(e) => setClean(e.target.checked)} />
                <span>Clean up the paper<span className="block text-[12.5px] text-[var(--muted)]">Makes the background white and the ink crisp</span></span>
              </label>
            )}
            <button type="button" className="btn btn-primary" onClick={make} disabled={!rect || !valid || job.running}>{job.running ? 'Working…' : 'Make it fit'}</button>
            <button type="button" className="btn" onClick={onChoose}>Use a different photo</button>
          </div>
        </div>
      )}
      {(job.error || problem) && <Problem>{job.error ?? problem}</Problem>}
    </section>
  )
}
