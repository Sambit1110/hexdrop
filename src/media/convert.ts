/**
 * Video and audio with the computer's own encoders (WebCodecs), via Mediabunny. The input is read
 * from disk in pieces and the result written to disk in pieces, so big videos never sit in memory.
 */
import type { Backend } from '@/app/backend'
import type { Item, Output } from '@/app/types'
import { evenFit, minTargetBytes, videoBitrateFor } from '@/domain/media'
import { sizeText } from '@/app/types'

export type Recipe =
  | { kind: 'smaller' }
  | { kind: 'target'; bytes: number }
  | { kind: 'mp4' }
  | { kind: 'audio' }
  | { kind: 'mp3' }

export interface Probe { duration: number; width?: number; height?: number; hasAudio: boolean; hasVideo: boolean }

const AUDIO_BPS = 96_000
const mb = () => import('mediabunny')

async function openInput(backend: Backend, item: Item) {
  const { Input, StreamSource, ALL_FORMATS } = await mb()
  const source = new StreamSource({
    getSize: () => item.size,
    read: (start, end) => backend.readRange(item.path, start, end - start),
  })
  return new Input({ source, formats: ALL_FORMATS })
}

export async function probe(backend: Backend, item: Item): Promise<Probe> {
  const input = await openInput(backend, item)
  try {
    const [duration, video, audio] = await Promise.all([input.computeDuration(), input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()])
    return { duration, width: video?.displayWidth, height: video?.displayHeight, hasVideo: !!video, hasAudio: !!audio }
  } catch {
    throw new Error('Hexdrop couldn’t read this file. It may be damaged, or use a format it doesn’t know yet.')
  } finally {
    input.dispose?.()
  }
}

/** True when this computer can make H.264 video (needed for MP4). */
export async function canMakeMp4(): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined') return false
  const { canEncodeVideo } = await mb()
  return canEncodeVideo('avc', { width: 1280, height: 720, bitrate: 1_500_000 })
}

const WHAT: Record<Recipe['kind'], [string, string]> = {
  smaller: ['compressed', 'mp4'], target: ['compressed', 'mp4'], mp4: ['', 'mp4'], audio: ['audio', 'mp3'], mp3: ['', 'mp3'],
}

export async function convert(backend: Backend, item: Item, recipe: Recipe, progress: (p: number) => void, signal: AbortSignal): Promise<Output> {
  const m = await mb()
  const info = await probe(backend, item)
  const audioOnly = recipe.kind === 'audio' || recipe.kind === 'mp3'
  if (audioOnly && !info.hasAudio) throw new Error('This file has no sound to save.')
  if (!audioOnly && !info.hasVideo) throw new Error('This file has no video in it.')

  // choose encoders this computer actually has
  let audioCodec: 'aac' | 'opus' | 'mp3' | null = null
  if (audioOnly) {
    if (!(await m.canEncodeAudio('mp3'))) (await import('@mediabunny/mp3-encoder')).registerMp3Encoder()
    audioCodec = 'mp3'
  } else if (info.hasAudio) {
    audioCodec = (await m.canEncodeAudio('aac', { bitrate: AUDIO_BPS })) ? 'aac' : (await m.canEncodeAudio('opus', { bitrate: AUDIO_BPS })) ? 'opus' : null
  }

  let video: Record<string, unknown> = { discard: true }
  if (!audioOnly) {
    if (!(await canMakeMp4())) throw new Error('This computer’s video encoder isn’t available to Hexdrop, so it can’t make MP4 videos here.')
    const w0 = info.width ?? 1280
    const h0 = info.height ?? 720
    let maxSide = recipe.kind === 'mp4' ? Math.max(w0, h0) : 1280
    // never aim above what the original already uses, so "smaller" can't come out bigger
    const sourceBps = info.duration > 0 ? (item.size * 8) / info.duration : 4_000_000
    let bitrate = recipe.kind === 'mp4'
      ? Math.min(8_000_000, Math.max(500_000, Math.round(sourceBps * 0.9)))
      : Math.min(1_500_000, Math.max(200_000, Math.round((sourceBps - AUDIO_BPS) * 0.6)))
    if (recipe.kind === 'target' && item.size <= recipe.bytes) throw new Error(`This video is already ${sizeText(item.size)}, which is under your limit.`)
    if (recipe.kind === 'target') {
      const audio = audioCodec ? AUDIO_BPS : 0
      const b = videoBitrateFor(recipe.bytes, info.duration, audio)
      if (b == null) throw new Error(`That’s too small for a video this long. Try ${sizeText(minTargetBytes(info.duration, audio))} or more, or trim the video first.`)
      bitrate = Math.min(b, 4_000_000)
      maxSide = bitrate < 400_000 ? 640 : bitrate < 900_000 ? 854 : 1280
    }
    const [width, height] = evenFit(w0, h0, maxSide)
    video = { codec: 'avc', width, height, fit: 'contain', bitrate, forceTranscode: true }
  }

  const [what, ext] = WHAT[recipe.kind]
  const out = await backend.createOutput(item.path, what, ext)
  let size = 0
  let failed = false
  try {
    const target = new m.StreamTarget(new WritableStream({
      write: async (chunk) => {
        await backend.writeAt(out.path, chunk.position, chunk.data)
        size = Math.max(size, chunk.position + chunk.data.length)
      },
    }), { chunked: true, chunkSize: 4 << 20 })
    const output = new m.Output({ format: ext === 'mp3' ? new m.Mp3OutputFormat() : new m.Mp4OutputFormat(), target })
    const conversion = await m.Conversion.init({
      input: await openInput(backend, item),
      output,
      video: video as never,
      audio: audioCodec ? { codec: audioCodec, bitrate: audioOnly ? 192_000 : AUDIO_BPS, forceTranscode: true } : { discard: true },
    })
    if (!conversion.isValid) {
      const why = conversion.discardedTracks.map((t) => t.reason).join(', ')
      throw new Error(`Hexdrop can’t convert this file on this computer (${why || 'no usable tracks'}).`)
    }
    conversion.onProgress = (p) => progress(p)
    const stop = () => { void conversion.cancel() }
    signal.addEventListener('abort', stop)
    try {
      await conversion.execute()
    } finally {
      signal.removeEventListener('abort', stop)
    }
  } catch (e) {
    failed = true
    if (signal.aborted) throw new Error('Stopped. Nothing was saved.')
    throw e
  } finally {
    if (failed) await backend.discard(out.path).catch(() => {})
  }
  const name = out.path.split(/[\\/]/).pop()!
  const note = recipe.kind === 'smaller' && size >= item.size ? 'This video was already well compressed, so the result isn’t smaller.' : undefined
  return { path: out.path, name, size, before: item.size, fellBack: out.fellBack, note }
}
