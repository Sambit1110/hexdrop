import { useCallback, useId, useRef, useState, type ReactNode } from 'react'
import { LoaderCircle, TriangleAlert } from 'lucide-react'

/** Hextrove's hexagon with Hexdrop's arrow. */
export function Mark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <path d="M16 2.5 L27.7 9.25 V22.75 L16 29.5 L4.3 22.75 V9.25 Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M16 10.5 V19.5 M12.3 16 L16 19.7 L19.7 16" fill="none" stroke="var(--accent)" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Choice({ name, checked, onChange, title, detail }: { name: string; checked: boolean; onChange(): void; title: string; detail?: string }) {
  return (
    <label className="choice">
      <input type="radio" name={name} checked={checked} onChange={onChange} aria-label={title} />
      <span>
        <span className="block text-[14px] font-medium">{title}</span>
        {detail && <span className="mt-0.5 block text-[13px] text-[var(--muted)]">{detail}</span>}
      </span>
    </label>
  )
}

export function NumberField({ label, value, onChange, min = 1, max, step = 1, suffix, className = '' }: {
  label: string; value: number; onChange(n: number): void; min?: number; max?: number; step?: number; suffix?: string; className?: string
}) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="label">{label}</label>
      <div className="flex items-center gap-2">
        <input id={id} type="number" inputMode="numeric" className="field w-28 tnum" min={min} max={max} step={step}
          value={Number.isFinite(value) ? value : ''} onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))} />
        {suffix && <span className="text-[13px] text-[var(--muted)]">{suffix}</span>}
      </div>
    </div>
  )
}

export function TextField({ label, value, onChange, placeholder, hint }: { label: string; value: string; onChange(v: string): void; placeholder?: string; hint?: string }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <input id={id} className="field w-full" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {hint && <p className="mt-1.5 text-[12px] text-[var(--muted)]">{hint}</p>}
    </div>
  )
}

export function Problem({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-xl bg-[var(--bad-soft)] px-3.5 py-2.5 text-[13.5px] text-[var(--bad)]">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  )
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="text-[13px] leading-relaxed text-[var(--muted)]">{children}</p>
}

/** Runs a job once at a time, with progress and a readable error. */
export function useRun() {
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const busy = useRef(false)
  const run = useCallback(async (job: (progress: (p: number) => void) => Promise<void>) => {
    if (busy.current) return
    busy.current = true
    setRunning(true); setError(null); setProgress(null)
    try {
      await job((p) => setProgress(Math.max(0, Math.min(1, p))))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      busy.current = false
      setRunning(false)
    }
  }, [])
  return { running, progress, error, run, setError }
}

/** The panel every tool sits in: title, options, then the action button. */
export function ToolShell({ title, hint, children, action, onRun, running, progress, error, disabled, footnote, onCancel }: {
  title: string; hint?: string; children?: ReactNode; action: string; onRun(): void
  running: boolean; progress?: number | null; error?: string | null; disabled?: boolean; footnote?: ReactNode; onCancel?(): void
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-6">
      <header>
        <h2 className="display text-[30px] leading-tight">{title}</h2>
        {hint && <p className="mt-1 text-[14px] text-[var(--muted)]">{hint}</p>}
      </header>
      {children}
      {error && <Problem>{error}</Problem>}
      <div className="flex flex-wrap items-center gap-4 border-t border-[var(--rule)] pt-5">
        <button type="button" className="btn btn-primary min-w-36" onClick={onRun} disabled={running || disabled}>
          {running ? <><LoaderCircle className="size-4 animate-spin" aria-hidden /> Working…</> : action}
        </button>
        {running && progress != null && (
          <div className="flex flex-1 items-center gap-3" aria-label="Progress">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface)]">
              <div className="h-full rounded-full bg-[var(--accent)] transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <span className="ui tnum text-[var(--muted)]">{Math.round(progress * 100)}%</span>
          </div>
        )}
        {running && onCancel && <button type="button" className="btn h-9" onClick={onCancel}>Stop</button>}
        {!running && footnote && <div className="text-[12.5px] text-[var(--muted)]">{footnote}</div>}
      </div>
    </section>
  )
}
