/** Everything the window asks of the computer. The Tauri version talks to Rust; tests use a fake. */

export interface FileMeta { path: string; name: string; size: number }
export interface Saved { path: string; fellBack: boolean }

export interface ImageJob {
  crop?: { x: number; y: number; w: number; h: number }
  resize?: { width: number; height: number; mode: 'exact' | 'fit' }
  clean?: boolean
  format: 'jpeg' | 'png'
  quality?: number
  target?: { minKb?: number; maxKb: number }
}
export interface ImageResult { bytes: Uint8Array; width: number; height: number; quality: number }

export interface Backend {
  meta(paths: string[]): Promise<{ path: string; meta?: FileMeta; error?: string }[]>
  read(path: string): Promise<Uint8Array>
  readRange(path: string, offset: number, length: number): Promise<Uint8Array>
  save(input: string, what: string, ext: string, bytes: Uint8Array): Promise<Saved>
  reveal(path: string): Promise<void>
  open(path: string): Promise<void>
  imageInfo(bytes: Uint8Array): Promise<{ width: number; height: number; format: string }>
  image(bytes: Uint8Array, job: ImageJob): Promise<ImageResult>
  pickFiles(): Promise<string[]>
  /** Calls back with dropped paths; `hovering` drives the drop overlay. Returns an unsubscribe. */
  onDrop(cb: (paths: string[]) => void, hovering: (on: boolean) => void): () => void
}

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

const enc = encodeURIComponent

function asBytes(v: unknown): Uint8Array {
  if (v instanceof Uint8Array) return v
  if (v instanceof ArrayBuffer) return new Uint8Array(v)
  if (Array.isArray(v)) return Uint8Array.from(v)
  throw new Error('Unexpected reply from Hexdrop')
}

export function tauriBackend(): Backend {
  const core = () => import('@tauri-apps/api/core')
  const call = async <T,>(cmd: string, args?: Record<string, unknown> | Uint8Array, headers?: Record<string, string>): Promise<T> => {
    const { invoke } = await core()
    return invoke<T>(cmd, args as never, headers ? { headers } : undefined)
  }
  return {
    meta: (paths) => call('file_meta', { paths }),
    read: async (path) => asBytes(await call('read_file', { path })),
    readRange: async (path, offset, len) => asBytes(await call('read_range', { path, offset, len })),
    save: (input, what, ext, bytes) => call('save_output', bytes, { 'x-input': enc(input), 'x-what': enc(what), 'x-ext': enc(ext) }),
    reveal: (path) => call('reveal', { path }),
    open: (path) => call('open_file', { path }),
    imageInfo: (bytes) => call('image_info', bytes),
    image: async (bytes, job) => {
      const reply = asBytes(await call('image_process', bytes, { 'x-job': enc(JSON.stringify(job)) }))
      const head = new DataView(reply.buffer, reply.byteOffset, 16)
      return { width: head.getUint32(0, true), height: head.getUint32(4, true), quality: head.getUint32(8, true), bytes: reply.slice(16) }
    },
    pickFiles: async () => {
      const { open } = await import('@tauri-apps/plugin-dialog')
      const picked = await open({ multiple: true, directory: false })
      return picked == null ? [] : Array.isArray(picked) ? picked : [picked]
    },
    onDrop: (cb, hovering) => {
      let off: (() => void) | null = null
      let cancelled = false
      void import('@tauri-apps/api/webview').then(({ getCurrentWebview }) =>
        getCurrentWebview().onDragDropEvent((e) => {
          const p = e.payload
          if (p.type === 'enter' || p.type === 'over') hovering(true)
          else if (p.type === 'leave') hovering(false)
          else if (p.type === 'drop') { hovering(false); if (p.paths.length) cb(p.paths) }
        }).then((u) => { if (cancelled) u(); else off = u }),
      )
      return () => { cancelled = true; off?.() }
    },
  }
}

/** A memory-only stand-in, for tests and for opening the UI in a plain browser. */
export function memoryBackend(files: Record<string, Uint8Array> = {}): Backend & { files: Map<string, Uint8Array>; saved: { input: string; what: string; ext: string; path: string }[]; drop(paths: string[]): void } {
  const store = new Map(Object.entries(files))
  const saved: { input: string; what: string; ext: string; path: string }[] = []
  let dropCb: ((paths: string[]) => void) | null = null
  const nameOf = (p: string) => p.split(/[\\/]/).pop() ?? p
  return {
    files: store,
    saved,
    drop: (paths) => dropCb?.(paths),
    meta: async (paths) => paths.map((path) => {
      const b = store.get(path)
      return b ? { path, meta: { path, name: nameOf(path), size: b.length } } : { path, error: 'File not found' }
    }),
    read: async (path) => {
      const b = store.get(path)
      if (!b) throw new Error('File not found')
      return b
    },
    readRange: async (path, offset, len) => (store.get(path) ?? new Uint8Array()).slice(offset, offset + len),
    save: async (input, what, ext, bytes) => {
      const dir = input.includes('/') ? input.slice(0, input.lastIndexOf('/') + 1) : ''
      const stem = nameOf(input).replace(/\.[^.]+$/, '')
      const path = `${dir}${stem}${what ? ` (${what})` : ''}.${ext}`
      store.set(path, bytes)
      saved.push({ input, what, ext, path })
      return { path, fellBack: false }
    },
    reveal: async () => {},
    open: async () => {},
    imageInfo: async () => ({ width: 100, height: 100, format: 'jpeg' }),
    image: async (bytes, job) => ({
      bytes: job.target ? new Uint8Array(Math.round((job.target.minKb ?? job.target.maxKb / 2) * 1024)) : bytes,
      width: job.resize?.width ?? 100, height: job.resize?.height ?? 100, quality: job.quality ?? 85,
    }),
    pickFiles: async () => [],
    onDrop: (cb) => { dropCb = cb; return () => { dropCb = null } },
  }
}
