import { useEffect, useRef, useState } from 'react'
import type { ToolProps } from '@/app/types'
import { durationText } from '@/domain/media'
import { convert, probe, type Probe, type Recipe } from '@/media/convert'
import { Choice, Note, NumberField, ToolShell, useRun } from '@/ui/kit'

function useMedia({ files, backend, onDone }: ToolProps) {
  const f = files[0]
  const [info, setInfo] = useState<Probe | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  const job = useRun()
  useEffect(() => {
    let live = true
    probe(backend, f).then((p) => live && setInfo(p), (e: Error) => live && setProblem(e.message))
    return () => { live = false; abort.current?.abort() }
  }, [backend, f])
  const go = (recipe: Recipe) => job.run(async (progress) => {
    abort.current = new AbortController()
    onDone([await convert(backend, f, recipe, progress, abort.current.signal)])
  })
  const summary = info ? [durationText(info.duration), info.width ? `${info.width} × ${info.height}` : null, info.hasAudio ? null : 'no sound'].filter(Boolean).join(' · ') : 'Reading the file…'
  return { info, problem, job, go, summary, cancel: () => abort.current?.abort() }
}

const LIMITS_MB = [10, 16, 25, 50, 100]

export function CompressVideoTool(props: ToolProps) {
  const m = useMedia(props)
  const [mode, setMode] = useState<'smaller' | 'target'>('smaller')
  const [limit, setLimit] = useState(25)
  return (
    <ToolShell title="Compress video" hint={m.summary} action="Compress" onRun={() => m.go(mode === 'target' ? { kind: 'target', bytes: limit * 1_000_000 } : { kind: 'smaller' })}
      {...m.job} error={m.job.error ?? m.problem} disabled={!m.info || (mode === 'target' && !(limit > 0))} onCancel={m.cancel}
      footnote="Saved as MP4 (H.264), which plays everywhere.">
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="label">How small?</legend>
        <Choice name="vmode" checked={mode === 'smaller'} onChange={() => setMode('smaller')} title="Smaller, still clear" detail="720p, good for WhatsApp and email" />
        <Choice name="vmode" checked={mode === 'target'} onChange={() => setMode('target')} title="Under a size limit" detail="When a site says “under 25 MB”" />
      </fieldset>
      {mode === 'target' && (
        <div className="flex flex-wrap items-end gap-3">
          <NumberField label="Largest size in MB" value={limit} onChange={setLimit} suffix="MB" />
          <div className="flex flex-wrap gap-1.5 pb-0.5" role="group" aria-label="Common limits">
            {LIMITS_MB.map((n) => (
              <button key={n} type="button" aria-pressed={limit === n} onClick={() => setLimit(n)}
                className={`btn h-8 px-3 text-[13px] ${limit === n ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : ''}`}>{n} MB</button>
            ))}
          </div>
        </div>
      )}
      <Note>Long videos take a while. Hexdrop uses this computer’s video hardware, and nothing is uploaded.</Note>
    </ToolShell>
  )
}

export function VideoToMp4Tool(props: ToolProps) {
  const m = useMedia(props)
  return (
    <ToolShell title="Convert to MP4" hint={m.summary} action="Convert" onRun={() => m.go({ kind: 'mp4' })} {...m.job} error={m.job.error ?? m.problem} disabled={!m.info} onCancel={m.cancel}>
      <Note>Keeps the picture size. MP4 with H.264 plays on phones, laptops, TVs and every website.</Note>
    </ToolShell>
  )
}

export function ExtractAudioTool(props: ToolProps) {
  const m = useMedia(props)
  return (
    <ToolShell title="Save the audio" hint={m.summary} action="Save as MP3" onRun={() => m.go({ kind: 'audio' })} {...m.job} error={m.job.error ?? m.problem} disabled={!m.info} onCancel={m.cancel}>
      <Note>Saves just the sound as an MP3 (192 kbps).</Note>
    </ToolShell>
  )
}

export function AudioToMp3Tool(props: ToolProps) {
  const m = useMedia(props)
  return (
    <ToolShell title="Convert to MP3" hint={m.summary} action="Convert" onRun={() => m.go({ kind: 'mp3' })} {...m.job} error={m.job.error ?? m.problem} disabled={!m.info} onCancel={m.cancel}>
      <Note>MP3 (192 kbps) plays everywhere.</Note>
    </ToolShell>
  )
}
