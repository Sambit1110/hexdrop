import { ArrowRight, FolderOpen, GraduationCap, ShieldCheck } from 'lucide-react'
import { ACTIONS, type ActionId, type Group } from '@/domain/actions'
import { EXAMS } from '@/domain/presets'
import { ToolIcon } from './icons'
import { Mark } from './kit'

const GROUPS: Group[] = ['PDF', 'Images', 'Documents', 'Video and audio']

/** The three things people come to Hexdrop for, after the exam pack. */
const FEATURED: { id: ActionId; title: string; text: string; start?: string }[] = [
  { id: 'scan', title: 'Scan paper', text: 'Phone photos of pages become a straight, clean PDF.' },
  { id: 'photo-sheet', title: 'Passport photo sheet', text: '8 passport photos on one 6 × 4 print for any photo shop.' },
  { id: 'pdf-compress', title: 'PDF under a size limit', text: 'Marksheets and certificates under 100, 200 or 500 KB.', start: 'target' },
  { id: 'hide-details', title: 'Hide details on an ID', text: 'Blur Aadhaar, PAN and phone numbers before you share.' },
]

export function Home({ onExam, onTool, onChoose }: {
  onExam(examId: string): void
  onTool(id: ActionId, start?: string): void
  onChoose(): void
}) {
  return (
    <div className="mx-auto flex max-w-[1120px] flex-col gap-10 px-8 pb-16 pt-7">
      <header className="flex items-center justify-between">
        <span className="flex items-center gap-2.5 text-[15px] font-medium"><Mark className="size-6" /> Hexdrop</span>
        <span className="flex items-center gap-1.5 text-[12.5px] text-[var(--muted)]"><ShieldCheck className="size-4 text-[var(--good)]" aria-hidden /> Offline. Your files never leave this computer</span>
      </header>

      <section aria-labelledby="pack" className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="relative overflow-hidden rounded-[22px] border border-[var(--rule)] bg-[var(--raised)] p-7">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[12px] font-medium text-[var(--accent)]">
            <GraduationCap className="size-3.5" aria-hidden /> Exam form pack
          </span>
          <h1 id="pack" className="display mt-4 text-[clamp(2.2rem,3.6vw,3.1rem)] leading-[1.05]">What are you uploading?</h1>
          <p className="mt-3 max-w-[34rem] text-[15px] leading-relaxed text-[var(--muted)]">
            Photo, signature, thumb and documents at the exact pixels and KB the form wants, with a white background and your
            name and date if needed. Everything lands in one folder, ready to upload.
          </p>
          <div className="mt-6 grid gap-2 sm:grid-cols-2">
            {EXAMS.map((e) => (
              <button key={e.id} type="button" onClick={() => onExam(e.id)}
                className="group flex items-center justify-between gap-3 rounded-xl border border-[var(--rule)] bg-[var(--bg)] px-4 py-3 text-left transition-colors hover:border-[var(--accent)]">
                <span className="min-w-0">
                  <span className="block text-[15px] font-medium">{e.name}</span>
                  <span className="block truncate text-[12.5px] text-[var(--muted)]">{e.detail}</span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-[var(--muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent)]" aria-hidden />
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3">
          {FEATURED.map((f) => (
            <button key={f.id} type="button" onClick={() => onTool(f.id, f.start)}
              className="card group flex items-center gap-4 p-4 text-left transition-colors hover:border-[var(--fg)]">
              <ToolIcon id={f.id} size="lg" />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-medium">{f.title}</span>
                <span className="block text-[13px] leading-snug text-[var(--muted)]">{f.text}</span>
              </span>
              <ArrowRight className="size-4 shrink-0 text-[var(--muted)] transition-transform group-hover:translate-x-0.5" aria-hidden />
            </button>
          ))}
        </div>
      </section>

      <section aria-label="Drop any file" className="flex flex-col items-center gap-2 rounded-[22px] border-2 border-dashed border-[var(--rule)] px-6 py-10 text-center">
        <p className="display text-[26px]">Or drop any file here</p>
        <p className="text-[14px] text-[var(--muted)]">PDFs, photos, videos and audio. Hexdrop shows what you can do with them.</p>
        <button type="button" className="btn btn-primary mt-3" onClick={onChoose}><FolderOpen className="size-4" aria-hidden /> Choose files</button>
        <p className="mt-2 text-[12px] text-[var(--muted)]">Tip: on Windows, right-click any file and choose Hexdrop.</p>
      </section>

      <section aria-labelledby="all-tools">
        <h2 id="all-tools" className="ui mb-5 text-[var(--muted)]">All tools</h2>
        <div className="grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {GROUPS.map((g) => (
            <div key={g}>
              <h3 className="display mb-2.5 text-[19px]">{g}</h3>
              <ul className="flex flex-col gap-0.5">
                {ACTIONS.filter((a) => a.group === g).map((a) => (
                  <li key={a.id}>
                    <button type="button" onClick={() => onTool(a.id)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left text-[14px] hover:bg-[var(--surface)] hover:text-[var(--accent)]">
                      <ToolIcon id={a.id} size="sm" />
                      {a.label}
                    </button>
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
