import { useRef, useState } from 'react'
import { ArrowLeft, Check, Circle, FileText, FolderOpen, Info, LoaderCircle, Plus, TriangleAlert } from 'lucide-react'
import type { Backend } from '@/app/backend'
import { nameOf, sizeText, type Item } from '@/app/types'
import { extOf, kindOf } from '@/domain/kinds'
import { CHECKED, EXAMS, PDF_SIZES, formatKb } from '@/domain/presets'
import { fileNameFor, folderName, packSteps, type PackStep } from '@/domain/pack'
import { imagesToPdf } from '@/pdf/ops'
import { fitPdfBytes } from '@/pdf/fit'
import { pdfImage } from '@/tools/common'
import { ItemMaker, type Made } from './ItemMaker'
import { Mark, Problem, useRun } from './kit'

interface SavedFile { step: string; name: string; path: string; size: number; check?: { ok: boolean; problems: string[] }; note?: string }

const stepKey = (s: PackStep) => (s.kind === 'item' ? s.preset.id : s.kind)
const stepTitle = (s: PackStep) => (s.kind === 'item' ? s.preset.label.replace(/ \(.*\)/, '') : 'Documents')

/** The guided exam pack: each upload item in turn, then documents, all saved into one new folder. */
export function PackFlow({ examId, file, backend, onChoose, onFileUsed, onHome }: {
  examId: string; file?: Item; backend: Backend; onChoose(): void; onFileUsed(): void; onHome(): void
}) {
  const exam = EXAMS.find((e) => e.id === examId)!
  const steps = packSteps(exam)
  const [at, setAt] = useState(0)
  const [saved, setSaved] = useState<SavedFile[]>([])
  const [finished, setFinished] = useState(false)
  const folder = useRef<Promise<string> | null>(null)
  const ensureFolder = () => (folder.current ??= backend.makeFolder(folderName(exam.name, new Date())))
  const step = steps[at]

  const go = (i: number) => { onFileUsed(); setFinished(false); setAt(Math.max(0, Math.min(steps.length - 1, i))) }
  const next = () => (at === steps.length - 1 ? (onFileUsed(), setFinished(true)) : go(at + 1))

  const saveItem = async (s: PackStep & { kind: 'item' }, made: Made) => {
    const name = fileNameFor(s.preset)
    const path = await backend.saveInFolder(await ensureFolder(), name, made.bytes)
    setSaved((list) => [...list.filter((f) => f.step !== s.preset.id), { step: s.preset.id, name: nameOf(path), path, size: made.bytes.length, check: made.check, note: made.note }])
    next()
  }

  return (
    <div className="grid h-full grid-cols-[280px_minmax(0,1fr)]">
      <aside className="flex min-h-0 flex-col border-r border-[var(--rule)] bg-[var(--surface)]">
        <div className="flex items-center justify-between px-5 pb-3 pt-5">
          <button type="button" className="btn btn-quiet -ml-2 h-8" onClick={onHome}><ArrowLeft className="size-4" aria-hidden /> Home</button>
          <Mark className="size-5" />
        </div>
        <div className="px-5 pb-4">
          <p className="ui text-[var(--muted)]">Exam form pack</p>
          <p className="display mt-1 text-[24px] leading-tight">{exam.name}</p>
          <p className="text-[13px] text-[var(--muted)]">{exam.detail}</p>
        </div>
        <ol aria-label="Steps" className="flex flex-col gap-0.5 px-3">
          {steps.map((s, i) => {
            const done = saved.some((f) => f.step === stepKey(s) || (s.kind === 'documents' && f.step.startsWith('doc:')))
            const current = !finished && i === at
            return (
              <li key={stepKey(s)}>
                <button type="button" onClick={() => go(i)} aria-current={current ? 'step' : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] ${current ? 'bg-[var(--raised)] font-medium shadow-[0_0_0_1px_var(--rule)]' : 'hover:bg-[var(--raised)]'}`}>
                  {done ? <span className="grid size-5 place-items-center rounded-full bg-[var(--good)] text-[var(--bg)]"><Check className="size-3" aria-hidden /></span>
                    : <Circle className={`size-5 ${current ? 'text-[var(--accent)]' : 'text-[var(--rule)]'}`} aria-hidden />}
                  {stepTitle(s)}
                </button>
              </li>
            )
          })}
          <li>
            <button type="button" onClick={() => { onFileUsed(); setFinished(true) }} aria-current={finished ? 'step' : undefined}
              className={`mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] ${finished ? 'bg-[var(--raised)] font-medium shadow-[0_0_0_1px_var(--rule)]' : 'hover:bg-[var(--raised)]'}`}>
              <FolderOpen className="size-5 text-[var(--muted)]" aria-hidden /> Your files
            </button>
          </li>
        </ol>
        {exam.note && <p className="mx-5 mt-auto flex gap-2 pb-5 text-[12.5px] leading-relaxed text-[var(--muted)]"><Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />{exam.note}</p>}
      </aside>

      <main className="min-h-0 overflow-y-auto">
        <div className="mx-auto flex max-w-[820px] flex-col gap-6 px-10 py-9">
          {finished ? (
            <Finished saved={saved} folder={folder.current} backend={backend} onHome={onHome} />
          ) : step.kind === 'item' ? (
            <>
              <header className="flex items-end justify-between gap-4">
                <div>
                  <p className="ui text-[var(--muted)]">Step {at + 1} of {steps.length}</p>
                  <h2 className="display mt-1 text-[34px] leading-tight">{stepTitle(step)}</h2>
                </div>
                <button type="button" className="btn btn-quiet" onClick={next}>Skip this</button>
              </header>
              <ItemMaker key={step.preset.id} preset={step.preset} file={file} backend={backend} onChoose={onChoose}
                onMade={(m) => saveItem(step, m)} actionLabel="Make it fit" />
              <p className="text-[12px] text-[var(--muted)]">Rules last checked {CHECKED}. Exams change them, so compare with your notice.</p>
            </>
          ) : (
            <Documents backend={backend} ensureFolder={ensureFolder} saved={saved.filter((f) => f.step.startsWith('doc:'))}
              onSaved={(f) => setSaved((list) => [...list, f])} onFinish={next} />
          )}
        </div>
      </main>
    </div>
  )
}

function Documents({ backend, ensureFolder, saved, onSaved, onFinish }: {
  backend: Backend; ensureFolder(): Promise<string>; saved: SavedFile[]; onSaved(f: SavedFile): void; onFinish(): void
}) {
  const [limit, setLimit] = useState(300)
  const job = useRun()
  const add = () => job.run(async (progress) => {
    const paths = await backend.pickFiles()
    const metas = await backend.meta(paths)
    for (const [i, m] of metas.entries()) {
      progress(i / metas.length)
      if (!m.meta) continue
      const item: Item = { path: m.path, name: m.meta.name, size: m.meta.size, kind: kindOf(m.meta.name) }
      if (item.kind !== 'pdf' && item.kind !== 'image') throw new Error(`“${item.name}” isn’t a PDF or a photo.`)
      const pdf = item.kind === 'pdf' ? await backend.read(item.path) : await imagesToPdf([await pdfImage(backend, item)], 'a4')
      const fit = await fitPdfBytes(backend, pdf, limit * 1000)
      const stem = item.name.slice(0, item.name.length - extOf(item.name).length - 1) || 'document'
      const path = await backend.saveInFolder(await ensureFolder(), `${stem}.pdf`, fit.bytes)
      onSaved({ step: `doc:${path}`, name: nameOf(path), path, size: fit.bytes.length, check: { ok: fit.bytes.length <= limit * 1000, problems: [] },
        note: fit.how === 'pictures' ? 'Pages became pictures to fit' : undefined })
    }
  })
  return (
    <>
      <header>
        <p className="ui text-[var(--muted)]">Last step</p>
        <h2 className="display mt-1 text-[34px] leading-tight">Documents</h2>
        <p className="mt-1 text-[14.5px] text-[var(--muted)]">Marksheets, certificates, ID proof. Photos of paper become PDFs too. Each one is made to fit the size limit.</p>
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <span className="label mb-0 mr-1">Size limit for each</span>
        {PDF_SIZES.slice(0, 5).map((kb) => (
          <button key={kb} type="button" aria-pressed={limit === kb} onClick={() => setLimit(kb)}
            className={`btn h-8 px-3 text-[13px] ${limit === kb ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : ''}`}>{formatKb(kb)}</button>
        ))}
      </div>
      {saved.length > 0 && (
        <ul className="card divide-y divide-[var(--rule)]">
          {saved.map((f) => (
            <li key={f.path} className="flex items-center gap-3 px-4 py-3 text-[14px]">
              <FileText className="size-4 text-[var(--muted)]" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="tnum text-[var(--muted)]">{sizeText(f.size)}</span>
            </li>
          ))}
        </ul>
      )}
      {job.error && <Problem>{job.error}</Problem>}
      <div className="flex flex-wrap gap-2.5">
        <button type="button" className="btn" onClick={add} disabled={job.running}>
          {job.running ? <><LoaderCircle className="size-4 animate-spin" aria-hidden /> Fitting…</> : <><Plus className="size-4" aria-hidden /> Add documents</>}
        </button>
        <button type="button" className="btn btn-primary" onClick={onFinish}>Finish</button>
      </div>
    </>
  )
}

function Finished({ saved, folder, backend, onHome }: { saved: SavedFile[]; folder: Promise<string> | null; backend: Backend; onHome(): void }) {
  return (
    <section className="flex flex-col gap-6">
      <header className="flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-full bg-[var(--good-soft)] text-[var(--good)]"><FolderOpen className="size-5" aria-hidden /></span>
        <div>
          <h2 className="display text-[32px] leading-tight">{saved.length ? 'Your form files' : 'Nothing saved yet'}</h2>
          <p className="text-[14px] text-[var(--muted)]">{saved.length ? 'All in one folder in Downloads, ready to upload.' : 'Go back to a step to make a file.'}</p>
        </div>
      </header>
      {saved.length > 0 && (
        <ul aria-label="Your form files" className="card divide-y divide-[var(--rule)]">
          {saved.map((f) => (
            <li key={f.path} className="flex items-center gap-4 px-5 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium" data-selectable>{f.name}</p>
                <p className="text-[12.5px] text-[var(--muted)] tnum">{sizeText(f.size)}{f.note ? ` · ${f.note}` : ''}</p>
              </div>
              {f.check && (f.check.ok
                ? <span className="flex items-center gap-1.5 rounded-full bg-[var(--good-soft)] px-2.5 py-1 text-[12.5px] text-[var(--good)]"><Check className="size-3.5" aria-hidden />Meets the rules</span>
                : <span className="flex items-center gap-1.5 rounded-full bg-[var(--bad-soft)] px-2.5 py-1 text-[12.5px] text-[var(--bad)]" title={f.check.problems.join('; ')}><TriangleAlert className="size-3.5" aria-hidden />Check this</span>)}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2.5">
        {folder && <button type="button" className="btn btn-primary" onClick={async () => backend.reveal(await folder)}><FolderOpen className="size-4" aria-hidden /> Show the folder</button>}
        <button type="button" className="btn" onClick={onHome}>Done</button>
      </div>
    </section>
  )
}
