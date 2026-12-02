import { ArrowLeft, Check, File, FileText, Film, FolderOpen, Image as ImageIcon, Music, Plus, RotateCcw, TriangleAlert, X } from 'lucide-react'
import type { Backend } from '@/app/backend'
import { sizeText, type Item, type Output } from '@/app/types'
import { action, actionsFor, type ActionId } from '@/domain/actions'
import type { Kind } from '@/domain/kinds'
import { TOOLS } from '@/tools'
import { Mark } from './kit'
import { ToolIcon } from './icons'
import { useEffect, useState } from 'react'

const ICON: Record<Kind, typeof File> = { pdf: FileText, image: ImageIcon, video: Film, audio: Music, other: File }

export function Workspace({ files, open, start, outputs, backend, onOpen, onDone, onRemove, onAdd, onHome, onContinue }: {
  files: Item[]; open?: ActionId; start?: string; outputs?: Output[]; backend: Backend
  onOpen(id: ActionId | undefined): void; onDone(outputs: Output[]): void; onRemove(path: string): void
  onAdd(): void; onHome(): void; onContinue(outputs: Output[]): void
}) {
  const usable = files.filter((f) => !f.problem)
  const actions = actionsFor(usable)
  const Tool = open ? TOOLS[open] : undefined
  return (
    <div className="grid h-full grid-cols-[320px_minmax(0,1fr)]">
      <aside className="flex min-h-0 flex-col border-r border-[var(--rule)] bg-[var(--surface)]">
        <div className="flex items-center justify-between px-5 pb-3 pt-5">
          <button type="button" className="btn btn-quiet -ml-2 h-8" onClick={onHome}><ArrowLeft className="size-4" aria-hidden /> Home</button>
          <Mark className="size-5" />
        </div>
        <h2 className="ui px-5 pb-2 text-[var(--muted)]">Your files</h2>
        <ul aria-label="Your files" className="min-h-0 flex-1 overflow-y-auto px-3">
          {files.map((f) => {
            return (
              <li key={f.path} className="group flex items-start gap-3 rounded-xl px-2 py-2.5 hover:bg-[var(--raised)]">
                <Thumb item={f} backend={backend} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px]" title={f.path}>{f.name}</p>
                  <p className="text-[12px] text-[var(--muted)] tnum">{sizeText(f.size)}</p>
                  {f.problem && <p className="mt-1 text-[12.5px] leading-snug text-[var(--bad)]">{f.problem}</p>}
                </div>
                {!outputs && (
                  <button type="button" aria-label={`Remove ${f.name}`} onClick={() => onRemove(f.path)}
                    className="rounded-md p-1 text-[var(--muted)] opacity-0 hover:text-[var(--fg)] focus:opacity-100 group-hover:opacity-100"><X className="size-4" /></button>
                )}
              </li>
            )
          })}
        </ul>
        <div className="flex gap-2 border-t border-[var(--rule)] p-4">
          <button type="button" className="btn h-9 flex-1" onClick={onAdd}><Plus className="size-4" aria-hidden /> Add files</button>
        </div>
      </aside>

      <main className="min-h-0 overflow-y-auto">
        <div className="mx-auto max-w-[760px] px-10 py-10">
          {outputs ? (
            <Results outputs={outputs} backend={backend} onAgain={() => onOpen(open)} onContinue={() => onContinue(outputs)} onHome={onHome} />
          ) : open ? (
            <div className="flex flex-col gap-6">
              {actions.length > 1 && (
                <button type="button" className="btn btn-quiet -ml-2 h-8 self-start" onClick={() => onOpen(undefined)}><ArrowLeft className="size-4" aria-hidden /> Other things to do</button>
              )}
              {!actions.some((a) => a.id === open) ? (
                <p className="text-[15px] text-[var(--muted)]">“{action(open).label}” needs {describe(action(open))}. Add the right files on the left.</p>
              ) : Tool ? (
                <Tool key={`${open}-${usable.map((f) => f.path).join('|')}`} files={usable} backend={backend} onDone={onDone} start={start} />
              ) : (
                <p className="text-[15px] text-[var(--muted)]">This tool isn’t ready yet.</p>
              )}
            </div>
          ) : actions.length === 0 ? (
            <Empty files={files} onAdd={onAdd} />
          ) : (
            <section>
              <h2 className="display text-[30px]">What do you want to do?</h2>
              <ul aria-label="What you can do" className="mt-6 grid gap-2.5">
                {actions.map((a, i) => (
                  <li key={a.id}>
                    <button type="button" onClick={() => onOpen(a.id)}
                      className={`card flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:border-[var(--fg)] ${i === 0 ? 'border-[var(--accent)] shadow-[0_0_0_3px_var(--accent-soft)]' : ''}`}>
                      <ToolIcon id={a.id} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-medium">{a.label}</span>
                        <span className="block text-[13px] text-[var(--muted)]">{a.hint}</span>
                      </span>
                      {i === 0 && <span className="ui rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[var(--accent)]">Suggested</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </main>
    </div>
  )
}

/** A small picture of the file: the photo itself for images, an icon for everything else. */
function Thumb({ item, backend }: { item: Item; backend: Backend }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    if (item.kind !== 'image' || item.problem || item.size > 20_000_000 || typeof URL.createObjectURL !== 'function') return
    let url = ''
    let live = true
    backend.read(item.path).then((b) => {
      url = URL.createObjectURL(new Blob([b as BlobPart]))
      if (live) setSrc(url)
    }, () => {})
    return () => { live = false; if (url) URL.revokeObjectURL(url) }
  }, [item, backend])
  const Icon = ICON[item.kind]
  return src
    ? <img src={src} alt="" className="size-10 shrink-0 rounded-lg border border-[var(--rule)] object-cover" />
    : <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-[var(--rule)] bg-[var(--raised)] text-[var(--muted)]" aria-hidden><Icon className="size-[18px]" /></span>
}

function describe(a: ReturnType<typeof action>): string {
  const what = a.accepts.map((k) => ({ pdf: 'PDFs', image: 'photos', video: 'videos', audio: 'audio files', other: 'files' })[k]).join(' or ')
  return a.min > 1 ? `at least ${a.min} ${what}` : what
}

function Empty({ files, onAdd }: { files: Item[]; onAdd(): void }) {
  return (
    <section className="flex flex-col items-start gap-4">
      <h2 className="display text-[30px]">{files.length ? 'Hexdrop can’t use these files' : 'No files yet'}</h2>
      <p className="text-[15px] text-[var(--muted)]">{files.length ? 'The reasons are next to each file. Try a PDF, a photo, a video or an audio file.' : 'Add a PDF, a photo, a video or an audio file.'}</p>
      <button type="button" className="btn btn-primary" onClick={onAdd}><Plus className="size-4" aria-hidden /> Add files</button>
    </section>
  )
}

export function Results({ outputs, backend, onAgain, onContinue, onHome }: { outputs: Output[]; backend: Backend; onAgain(): void; onContinue(): void; onHome(): void }) {
  return (
    <section aria-label="Results" className="flex flex-col gap-6">
      <header className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-full bg-[var(--good-soft)] text-[var(--good)]"><Check className="size-5" aria-hidden /></span>
        <h2 className="display text-[30px]">{outputs.length === 1 ? 'Saved' : `Saved ${outputs.length} files`}</h2>
      </header>
      <ul className="flex flex-col gap-2.5">
        {outputs.map((o) => (
          <li key={o.path} className="card flex flex-col gap-3 px-5 py-4">
            <div className="flex items-start gap-4">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium" data-selectable>{o.name}</p>
                <p className="mt-0.5 text-[13px] text-[var(--muted)] tnum">
                  {sizeText(o.size)}
                  {o.before ? <> · {saving(o.before, o.size)}</> : null}
                  {o.note ? <> · {o.note}</> : null}
                </p>
              </div>
              <div className="flex shrink-0 gap-1.5">
                <button type="button" className="btn h-8 px-3 text-[13px]" onClick={() => backend.reveal(o.path)}><FolderOpen className="size-3.5" aria-hidden /> Show in folder</button>
                <button type="button" className="btn h-8 px-3 text-[13px]" onClick={() => backend.open(o.path)}>Open</button>
              </div>
            </div>
            {o.check && (o.check.ok ? (
              <p className="flex items-center gap-2 rounded-lg bg-[var(--good-soft)] px-3 py-2 text-[13px] text-[var(--good)]"><Check className="size-4" aria-hidden /> Meets the rules you set</p>
            ) : (
              <p className="flex items-start gap-2 rounded-lg bg-[var(--bad-soft)] px-3 py-2 text-[13px] text-[var(--bad)]"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> Doesn’t meet the rules: {o.check.problems.join('; ')}</p>
            ))}
            {o.fellBack && <p className="text-[12.5px] text-[var(--muted)]">The original’s folder couldn’t be written to, so this was saved in Downloads.</p>}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2.5">
        <button type="button" className="btn btn-primary" onClick={onContinue}>Do something else with {outputs.length === 1 ? 'it' : 'them'}</button>
        <button type="button" className="btn" onClick={onAgain}><RotateCcw className="size-4" aria-hidden /> Change settings</button>
        <button type="button" className="btn btn-quiet" onClick={onHome}>Start over</button>
      </div>
    </section>
  )
}

function saving(before: number, after: number): string {
  if (after < before) return `${Math.round((1 - after / before) * 100)}% smaller`
  if (after > before) return `${Math.round((after / before - 1) * 100)}% bigger`
  return 'same size'
}
