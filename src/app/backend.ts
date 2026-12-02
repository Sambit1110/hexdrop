/** Everything the window asks of the computer. The Tauri version talks to Rust; tests use a fake. */

export interface FileMeta { path: string; name: string; size: number }
export interface Launch { action: string | null; paths: string[] }
export interface Saved { path: string; fellBack: boolean }

export interface ImageJob {
  crop?: { x: number; y: number; w: number; h: number }
  resize?: { width: number; height: number; mode: 'exact' | 'fit' }
  clean?: boolean
  format: 'jpeg' | 'png'
  quality?: number
  target?: { minKb?: number; maxKb: number }
}
export interface ScanJob { corners: { x: number; y: number }[]; mode: 'bw' | 'colour'; maxSide?: number }
export interface ImageResult { bytes: Uint8Array; width: number; height: number; quality: number }

export interface Backend {
  meta(paths: string[]): Promise<{ path: string; meta?: FileMeta; error?: string }[]>
  read(path: string): Promise<Uint8Array>
  readRange(path: string, offset: number, length: number): Promise<Uint8Array>
  save(input: string, what: string, ext: string, bytes: Uint8Array): Promise<Saved>
  /** Reserves an empty result file, for results written in pieces (video and audio). */
  createOutput(input: string, what: string, ext: string): Promise<Saved>
  writeAt(path: string, offset: number, bytes: Uint8Array): Promise<void>
  /** Removes a half-written result after a cancel or an error. */
  discard(path: string): Promise<void>
  reveal(path: string): Promise<void>
  open(path: string): Promise<void>
  imageInfo(bytes: Uint8Array): Promise<{ width: number; height: number; format: string }>
  image(bytes: Uint8Array, job: ImageJob): Promise<ImageResult>
  /** Straightens a photographed page from its four corners (any order) and cleans it up. */
  scan(bytes: Uint8Array, job: ScanJob): Promise<{ bytes: Uint8Array; width: number; height: number }>
  pickFiles(): Promise<string[]>
  /** Files Hexdrop was opened with, and the right-click choice if any. */
  launch(): Promise<Launch>
  /** Calls back with dropped paths, or files sent by another launch / Finder; `hovering` drives the drop overlay. */
  onDrop(cb: (paths: string[], action?: string | null) => void, hovering: (on: boolean) => void): () => void
  /** A new folder in Downloads for an exam form pack; returns its path. */
  makeFolder(name: string): Promise<string>
  saveInFolder(folder: string, name: string, bytes: Uint8Array): Promise<string>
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
    createOutput: (input, what, ext) => call('create_output', { input, what, ext }),
    writeAt: (path, offset, bytes) => call('write_output_at', bytes, { 'x-path': enc(path), 'x-offset': String(offset) }),
    discard: (path) => call('discard_output', { path }),
    reveal: (path) => call('reveal', { path }),
    open: (path) => call('open_file', { path }),
    imageInfo: (bytes) => call('image_info', bytes),
    image: async (bytes, job) => {
      const reply = asBytes(await call('image_process', bytes, { 'x-job': enc(JSON.stringify(job)) }))
      const head = new DataView(reply.buffer, reply.byteOffset, 16)
      return { width: head.getUint32(0, true), height: head.getUint32(4, true), quality: head.getUint32(8, true), bytes: reply.slice(16) }
    },
    launch: () => call('launch_info'),
    makeFolder: (name) => call('make_folder', { name }),
    saveInFolder: (folder, name, bytes) => call('save_in_folder', bytes, { 'x-folder': enc(folder), 'x-name': enc(name) }),
    scan: async (bytes, job) => {
      const reply = asBytes(await call('scan_page', bytes, { 'x-job': enc(JSON.stringify(job)) }))
      const head = new DataView(reply.buffer, reply.byteOffset, 16)
      return { width: head.getUint32(0, true), height: head.getUint32(4, true), bytes: reply.slice(16) }
    },
    pickFiles: async () => {
      const { open } = await import('@tauri-apps/plugin-dialog')
      const picked = await open({ multiple: true, directory: false })
      return picked == null ? [] : Array.isArray(picked) ? picked : [picked]
    },
    onDrop: (cb, hovering) => {
      const offs: (() => void)[] = []
      let cancelled = false
      const keep = (u: () => void) => { if (cancelled) u(); else offs.push(u) }
      void import('@tauri-apps/api/webview').then(({ getCurrentWebview }) =>
        getCurrentWebview().onDragDropEvent((e) => {
          const p = e.payload
          if (p.type === 'enter' || p.type === 'over') hovering(true)
          else if (p.type === 'leave') hovering(false)
          else if (p.type === 'drop') { hovering(false); if (p.paths.length) cb(p.paths) }
        }).then(keep),
      )
      void import('@tauri-apps/api/event').then(({ listen }) =>
        listen<Launch>('open-files', (e) => { if (e.payload.paths.length) cb(e.payload.paths, e.payload.action) }).then(keep),
      )
      return () => { cancelled = true; offs.forEach((u) => u()) }
    },
  }
}

/** A memory-only stand-in, for tests and for opening the UI in a plain browser. */
export function memoryBackend(files: Record<string, Uint8Array> = {}, launchWith: Launch = { action: null, paths: [] }): Backend & { files: Map<string, Uint8Array>; saved: { input: string; what: string; ext: string; path: string }[]; folders: string[]; picks: string[][]; drop(paths: string[], action?: string | null): void } {
  const store = new Map(Object.entries(files))
  const folders: string[] = []
  /** What the next "Choose files" calls return, in order (tests set this). */
  const picks: string[][] = []
  const saved: { input: string; what: string; ext: string; path: string }[] = []
  let dropCb: ((paths: string[], action?: string | null) => void) | null = null
  const nameOf = (p: string) => p.split(/[\\/]/).pop() ?? p
  const save = async (input: string, what: string, ext: string, bytes: Uint8Array) => {
    const dir = input.includes('/') ? input.slice(0, input.lastIndexOf('/') + 1) : ''
    const stem = nameOf(input).replace(/\.[^.]+$/, '')
    const path = `${dir}${stem}${what ? ` (${what})` : ''}.${ext}`
    store.set(path, bytes)
    saved.push({ input, what, ext, path })
    return { path, fellBack: false }
  }
  return {
    files: store,
    saved,
    folders,
    picks,
    drop: (paths, action) => dropCb?.(paths, action),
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
    save: (input, what, ext, bytes) => save(input, what, ext, bytes),
    createOutput: async (input, what, ext) => {
      const r = await save(input, what, ext, new Uint8Array())
      return r
    },
    writeAt: async (path, offset, bytes) => {
      const old = store.get(path) ?? new Uint8Array()
      const next = new Uint8Array(Math.max(old.length, offset + bytes.length))
      next.set(old)
      next.set(bytes, offset)
      store.set(path, next)
    },
    discard: async (path) => { store.delete(path) },
    reveal: async () => {},
    open: async () => {},
    imageInfo: async () => ({ width: 100, height: 100, format: 'jpeg' }),
    image: async (bytes, job) => ({
      bytes: job.target ? new Uint8Array(Math.round((job.target.minKb ?? job.target.maxKb / 2) * 1024)) : bytes,
      width: job.resize?.width ?? 100, height: job.resize?.height ?? 100, quality: job.quality ?? 85,
    }),
    // a real 1×1 JPEG, so PDFs built from fake scans still open
    scan: async () => ({ bytes: Uint8Array.from(atob('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA='), (c) => c.charCodeAt(0)), width: 1240, height: 1754 }),
    pickFiles: async () => picks.shift() ?? [],
    launch: async () => launchWith,
    makeFolder: async (name) => { const path = `/Downloads/${name}`; folders.push(path); return path },
    saveInFolder: async (folder, name, bytes) => { const path = `${folder}/${name}`; store.set(path, bytes); return path },
    onDrop: (cb) => { dropCb = cb; return () => { dropCb = null } },
  }
}
