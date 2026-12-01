import { ArrowRight, EyeOff, FileDown, FolderOpen } from 'lucide-react'
import { ACTIONS, type ActionId, type Group } from '@/domain/actions'
import { EXAMS } from '@/domain/presets'
import { Mark } from './kit'

const GROUPS: Group[] = ['PDF', 'Images', 'Documents', 'Video and audio']

export function Home({ onExam, onTool, onChoose }: {
  onExam(examId: string): void
  onTool(id: ActionId, start?: string): void
  onChoose(): void
}) {
  return (
    <div className="mx-auto flex max-w-[1080px] flex-col gap-12 px-8 pb-16 pt-8">
      <header className="flex items-center justify-between">
        <span className="flex items-center gap-2.5 text-[15px] font-medium"><Mark className="size-6" /> Hexdrop</span>
        <span className="ui text-[var(--muted)]">Offline · your files never leave this computer</span>
      </header>

      <section aria-labelledby="forms" className="flex flex-col gap-6">
        <div>
          <h1 id="forms" className="display text-[clamp(2.4rem,4.6vw,3.6rem)] leading-[1.05]">What are you uploading?</h1>
          <p className="mt-3 max-w-xl text-[15.5px] leading-relaxed text-[var(--muted)]">
            Make photos, signatures and documents fit the form’s rules: the right pixels, the right size in KB, ready to upload.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {EXAMS.map((e) => (
            <button key={e.id} type="button" onClick={() => onExam(e.id)}
              className="card group flex flex-col items-start gap-1 p-5 text-left transition-colors hover:border-[var(--fg)]">
              <span className="flex w-full items-center justify-between">
                <span className="display text-[22px]">{e.name}</span>
                <ArrowRight className="size-4 text-[var(--muted)] transition-transform group-hover:translate-x-0.5" aria-hidden />
              </span>
              <span className="text-[13px] text-[var(--muted)]">{e.detail}</span>
              <span className="mt-3 text-[13px]">{e.presets.map((p) => p.label.replace(/ \(.*\)/, '')).filter((v, i, a) => a.indexOf(v) === i).join(' · ')}</span>
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={() => onTool('pdf-compress', 'target')} className="card group flex items-center gap-4 p-5 text-left hover:border-[var(--fg)]">
            <span className="grid size-11 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]"><FileDown className="size-5" aria-hidden /></span>
            <span><span className="block text-[15px] font-medium">Document PDF under a size limit</span><span className="text-[13px] text-[var(--muted)]">Marksheets and certificates under 100 KB, 200 KB, 500 KB…</span></span>
          </button>
          <button type="button" onClick={() => onTool('hide-details')} className="card group flex items-center gap-4 p-5 text-left hover:border-[var(--fg)]">
            <span className="grid size-11 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]"><EyeOff className="size-5" aria-hidden /></span>
            <span><span className="block text-[15px] font-medium">Hide details on an ID</span><span className="text-[13px] text-[var(--muted)]">Cover your Aadhaar, PAN and phone number before you share a copy</span></span>
          </button>
        </div>
      </section>

      <section aria-label="Drop any file" className="flex flex-col items-center gap-3 rounded-[20px] border-2 border-dashed border-[var(--rule)] px-6 py-12 text-center">
        <p className="display text-[26px]">Or drop any file here</p>
        <p className="text-[14px] text-[var(--muted)]">PDFs, photos, videos and audio. Hexdrop shows what you can do with them.</p>
        <button type="button" className="btn btn-primary mt-2" onClick={onChoose}><FolderOpen className="size-4" aria-hidden /> Choose files</button>
      </section>

      <section aria-labelledby="all-tools">
        <h2 id="all-tools" className="ui mb-4 text-[var(--muted)]">All tools</h2>
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {GROUPS.map((g) => (
            <div key={g}>
              <h3 className="display mb-2 text-[19px]">{g}</h3>
              <ul className="flex flex-col">
                {ACTIONS.filter((a) => a.group === g).map((a) => (
                  <li key={a.id}>
                    <button type="button" onClick={() => onTool(a.id)} className="w-full rounded-lg py-1.5 text-left text-[14px] hover:text-[var(--accent)]">{a.label}</button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
