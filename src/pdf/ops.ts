/** PDF work that doesn't need pages drawn: merge, pick, split, delete, rotate, photos → PDF, sign, compress. */
import { EncryptedPDFError, PDFArray, PDFDocument, PDFName, PDFNumber, PDFRawStream, degrees } from 'pdf-lib'

export type ImageType = 'jpg' | 'png'
export interface ImageInput { bytes: Uint8Array; image: ImageType }
export interface MergeInput { name: string; bytes: Uint8Array; image?: ImageType }

const A4: [number, number] = [595.28, 841.89]
const MARGIN = 28

/** Loads a PDF, turning pdf-lib's errors into ones a person can act on. */
export async function load(bytes: Uint8Array, name = 'This file'): Promise<PDFDocument> {
  const label = name === 'This file' ? name : `“${name}”`
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false })
  } catch (e) {
    // pdf-lib's EncryptedPDFError fails instanceof (ES5 class output), so check the message too
    if (e instanceof EncryptedPDFError || /encrypted/i.test(String((e as Error)?.message))) throw new Error(`${label} is password-protected. Remove the password first (open it and print or save it as a new PDF).`)
    throw new Error(`${label} isn’t a PDF Hexdrop can read. It may be damaged.`)
  }
}

export async function pageCount(bytes: Uint8Array): Promise<number> {
  return (await load(bytes)).getPageCount()
}

async function embed(doc: PDFDocument, img: ImageInput) {
  return img.image === 'png' ? doc.embedPng(img.bytes) : doc.embedJpg(img.bytes)
}

/** Adds a page for a photo: on A4 (fitted inside a margin, turned to landscape for wide photos) or sized to the photo. */
async function addImagePage(doc: PDFDocument, img: ImageInput, layout: 'a4' | 'fit') {
  const e = await embed(doc, img)
  if (layout === 'fit') {
    doc.addPage([e.width, e.height]).drawImage(e, { x: 0, y: 0, width: e.width, height: e.height })
    return
  }
  const [pw, ph] = e.width > e.height * 1.15 ? [A4[1], A4[0]] : A4
  const s = Math.min((pw - MARGIN * 2) / e.width, (ph - MARGIN * 2) / e.height, 1)
  const [w, h] = [e.width * s, e.height * s]
  doc.addPage([pw, ph]).drawImage(e, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h })
}

export async function merge(inputs: MergeInput[]): Promise<Uint8Array> {
  const out = await PDFDocument.create()
  for (const input of inputs) {
    if (input.image) {
      await addImagePage(out, { bytes: input.bytes, image: input.image }, 'a4')
      continue
    }
    const src = await load(input.bytes, input.name)
    const pages = await out.copyPages(src, src.getPageIndices())
    pages.forEach((p) => out.addPage(p))
  }
  return out.save()
}

export async function pickPages(bytes: Uint8Array, pages: number[]): Promise<Uint8Array> {
  const src = await load(bytes)
  const out = await PDFDocument.create()
  ;(await out.copyPages(src, pages)).forEach((p) => out.addPage(p))
  return out.save()
}

export async function splitEach(bytes: Uint8Array): Promise<Uint8Array[]> {
  const src = await load(bytes)
  const parts: Uint8Array[] = []
  for (const i of src.getPageIndices()) {
    const out = await PDFDocument.create()
    out.addPage((await out.copyPages(src, [i]))[0])
    parts.push(await out.save())
  }
  return parts
}

export async function deletePages(bytes: Uint8Array, pages: number[]): Promise<Uint8Array> {
  const doc = await load(bytes)
  const drop = new Set(pages)
  if (drop.size >= doc.getPageCount()) throw new Error('Hexdrop can’t delete every page. Keep at least one.')
  ;[...drop].sort((a, b) => b - a).forEach((i) => doc.removePage(i))
  return doc.save()
}

export async function rotatePages(bytes: Uint8Array, pages: number[] | 'all', by: 90 | 180 | 270): Promise<Uint8Array> {
  const doc = await load(bytes)
  const which = pages === 'all' ? doc.getPageIndices() : pages
  for (const i of which) {
    const p = doc.getPage(i)
    p.setRotation(degrees((p.getRotation().angle + by) % 360))
  }
  return doc.save()
}

export async function imagesToPdf(images: ImageInput[], layout: 'a4' | 'fit'): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (const img of images) await addImagePage(doc, img, layout)
  return doc.save()
}

/** A rectangle in PDF points, measured from the page's bottom-left corner. */
export interface Place { x: number; y: number; width: number; height: number }

export async function placeImage(bytes: Uint8Array, page: number, img: ImageInput, at: Place): Promise<Uint8Array> {
  const doc = await load(bytes)
  doc.getPage(page).drawImage(await embed(doc, img), at)
  return doc.save()
}

/** Builds a PDF from page pictures (used for "smallest" compression and for hidden details). */
export async function picturesToPdf(pages: { jpeg: Uint8Array; width: number; height: number }[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (const p of pages) {
    const e = await doc.embedJpg(p.jpeg)
    doc.addPage([p.width, p.height]).drawImage(e, { x: 0, y: 0, width: p.width, height: p.height })
  }
  return doc.save()
}

export type Recompress = (jpeg: Uint8Array, width: number, height: number) => Promise<{ bytes: Uint8Array; width: number; height: number } | null>

const isName = (v: unknown, name: string) => v === PDFName.of(name)

/**
 * Shrinks the photos inside a PDF and keeps its text selectable. Only plain JPEG images in RGB or
 * grey are touched; anything unusual (CMYK, masks drawn as JPEG, custom decode arrays) is left as is.
 */
export async function compressKeepText(bytes: Uint8Array, recompress: Recompress): Promise<{ bytes: Uint8Array; changed: number }> {
  const doc = await load(bytes)
  let changed = 0
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue
    const d = obj.dict
    if (!isName(d.get(PDFName.of('Subtype')), 'Image')) continue
    const filter = d.get(PDFName.of('Filter'))
    const dct = isName(filter, 'DCTDecode') || (filter instanceof PDFArray && filter.size() === 1 && isName(filter.get(0), 'DCTDecode'))
    if (!dct || d.has(PDFName.of('Decode')) || d.get(PDFName.of('ImageMask'))) continue
    const cs = d.lookup(PDFName.of('ColorSpace'))
    const plain = isName(cs, 'DeviceRGB') || isName(cs, 'DeviceGray')
    const icc3 = cs instanceof PDFArray && isName(cs.get(0), 'ICCBased') && (cs.lookup(1) as PDFRawStream | undefined)?.dict.get(PDFName.of('N'))?.toString() !== '4'
    if (!plain && !icc3) continue
    const w = (d.get(PDFName.of('Width')) as PDFNumber).asNumber()
    const h = (d.get(PDFName.of('Height')) as PDFNumber).asNumber()
    const original = obj.getContents()
    const result = await recompress(original, w, h)
    if (!result || result.bytes.length >= original.length) continue
    const dict = d.clone(doc.context)
    dict.set(PDFName.of('Width'), PDFNumber.of(result.width))
    dict.set(PDFName.of('Height'), PDFNumber.of(result.height))
    dict.set(PDFName.of('ColorSpace'), PDFName.of('DeviceRGB'))
    dict.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8))
    dict.set(PDFName.of('Filter'), PDFName.of('DCTDecode'))
    dict.delete(PDFName.of('DecodeParms'))
    dict.set(PDFName.of('Length'), PDFNumber.of(result.bytes.length))
    doc.context.assign(ref, PDFRawStream.of(dict, result.bytes))
    changed++
  }
  return { bytes: await doc.save({ useObjectStreams: true }), changed }
}
