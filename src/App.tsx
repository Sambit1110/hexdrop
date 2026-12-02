import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, FolderOpen } from 'lucide-react'
import { isTauri, memoryBackend, tauriBackend, type Backend } from '@/app/backend'
import { nameOf, type Item, type Output } from '@/app/types'
import { action, toolForLaunch, type ActionId } from '@/domain/actions'
import { kindOf, unsupportedReason } from '@/domain/kinds'
import { Home } from '@/ui/Home'
import { Mark } from '@/ui/kit'
import { PackFlow } from '@/ui/PackFlow'
import { Workspace } from '@/ui/Workspace'

type Screen =
  | { name: 'home' }
  | { name: 'pack'; examId: string; file?: Item }
  | { name: 'prompt'; open: ActionId; start?: string }
  | { name: 'work'; files: Item[]; open?: ActionId; start?: string; outputs?: Output[] }

async function toItems(backend: Backend, paths: string[]): Promise<Item[]> {
  const metas = await backend.meta(paths)
  return metas.map(({ path, meta, error }) => {
    const name = meta?.name ?? nameOf(path)
    return { path, name, size: meta?.size ?? 0, kind: kindOf(name), problem: error ?? unsupportedReason(name) ?? undefined }
  })
}

export default function App({ backend: given }: { backend?: Backend }) {
  const backend = useMemo(() => given ?? (isTauri() ? tauriBackend() : memoryBackend()), [given])
  const [screen, setScreen] = useState<Screen>({ name: 'home' })
  const [hovering, setHovering] = useState(false)
  const screenRef = useRef(screen)
  screenRef.current = screen

  /** New files arrive (dropped or chosen); where they go depends on the screen. */
  const receive = useCallback(async (paths: string[], launchAction?: string | null) => {
    if (!paths.length) return
    const items = await toItems(backend, paths)
    const s = screenRef.current
    const tool = toolForLaunch(launchAction, items.filter((i) => !i.problem))
    if (launchAction) { setScreen({ name: 'work', files: items, open: tool }); return }
    if (s.name === 'pack') { setScreen({ ...s, file: items.find((i) => !i.problem) ?? items[0] }); return }
    if (s.name === 'prompt') { setScreen({ name: 'work', files: items, open: s.open, start: s.start }); return }
    if (s.name === 'work' && !s.open && !s.outputs) {
      const known = new Set(s.files.map((f) => f.path))
      setScreen({ ...s, files: [...s.files, ...items.filter((i) => !known.has(i.path))] })
      return
    }
    setScreen({ name: 'work', files: items })
  }, [backend])

  useEffect(() => backend.onDrop((p, a) => { void receive(p, a) }, setHovering), [backend, receive])
  useEffect(() => { backend.launch().then((l) => receive(l.paths, l.action), () => {}) }, [backend, receive])
  const choose = useCallback(async () => receive(await backend.pickFiles()), [backend, receive])

  const asItems = (outputs: Output[]): Item[] => outputs.map((o) => ({ path: o.path, name: o.name, size: o.size, kind: kindOf(o.name) }))

  let body
  if (screen.name === 'home') {
    body = <Home onExam={(examId) => setScreen({ name: 'pack', examId })} onTool={(open, start) => setScreen({ name: 'prompt', open, start })} onChoose={choose} />
  } else if (screen.name === 'pack') {
    const s = screen
    body = (
      <PackFlow examId={s.examId} file={s.file} backend={backend} onChoose={choose}
        onFileUsed={() => setScreen((cur) => (cur.name === 'pack' ? { ...cur, file: undefined } : cur))}
        onHome={() => setScreen({ name: 'home' })} />
    )
  } else if (screen.name === 'prompt') {
    const a = action(screen.open)
    body = (
      <div className="mx-auto flex max-w-[760px] flex-col gap-8 px-8 pt-8">
        <header className="flex items-center justify-between">
          <button type="button" className="btn btn-quiet -ml-2 h-8" onClick={() => setScreen({ name: 'home' })}><ArrowLeft className="size-4" aria-hidden /> Home</button>
          <Mark className="size-5" />
        </header>
        <div>
          <h1 className="display text-[40px] leading-tight">{screen.start === 'target' ? 'Document PDF under a size limit' : a.label}</h1>
          <p className="mt-1 text-[15px] text-[var(--muted)]">{a.hint}</p>
        </div>
        <div className="flex flex-col items-center gap-3 rounded-[20px] border-2 border-dashed border-[var(--rule)] px-6 py-16 text-center">
          <p className="display text-[24px]">Drop {a.min > 1 ? 'your files' : a.max > 1 ? 'one or more files' : 'a file'} here</p>
          <p className="text-[14px] text-[var(--muted)]">{a.accepts.map((k) => ({ pdf: 'PDFs', image: 'photos', video: 'videos', audio: 'audio', other: '' })[k]).join(' or ')}</p>
          <button type="button" className="btn btn-primary mt-2" onClick={choose}><FolderOpen className="size-4" aria-hidden /> Choose {a.max > 1 ? 'files' : 'a file'}</button>
        </div>
      </div>
    )
  } else {
    const s = screen
    body = (
      <Workspace files={s.files} open={s.open} start={s.start} outputs={s.outputs} backend={backend}
        onOpen={(open) => setScreen({ ...s, open, outputs: undefined })}
        onDone={(outputs) => setScreen({ ...s, outputs })}
        onRemove={(path) => {
          const files = s.files.filter((f) => f.path !== path)
          setScreen(files.length ? { ...s, files } : { name: 'home' })
        }}
        onAdd={choose}
        onHome={() => setScreen({ name: 'home' })}
        onContinue={(outs) => setScreen({ name: 'work', files: asItems(outs) })} />
    )
  }

  return (
    <div className="relative h-full overflow-y-auto">
      {body}
      {hovering && (
        <div className="pointer-events-none fixed inset-3 z-50 grid place-items-center rounded-[24px] border-2 border-dashed border-[var(--accent)] bg-[var(--accent-soft)]/80 backdrop-blur-sm">
          <p className="display text-[34px] text-[var(--accent)]">Drop to add</p>
        </div>
      )}
    </div>
  )
}
