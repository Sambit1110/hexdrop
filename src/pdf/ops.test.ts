// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PDFDocument, PDFName, PDFNumber, PDFRawStream, degrees } from 'pdf-lib'
import { compressKeepText, deletePages, imagesToPdf, merge, pageCount, pickPages, placeImage, rotatePages, splitEach } from './ops'

const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
// 1×1 images, small enough to inline
export const JPG = b64('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=')
export const PNG = b64('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==')

/** A PDF whose pages are 100, 200, 300… points wide, so tests can tell them apart. */
async function pdf(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (let i = 1; i <= pages; i++) doc.addPage([i * 100, 500])
  return doc.save()
}
const widths = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPages().map((p) => p.getWidth())

describe('PDF operations', () => {
  it('counts pages', async () => {
    expect(await pageCount(await pdf(3))).toBe(3)
  })

  it('merges PDFs and photos in the given order', async () => {
    const out = await merge([
      { name: 'a.pdf', bytes: await pdf(2) },
      { name: 'photo.jpg', bytes: JPG, image: 'jpg' },
      { name: 'b.pdf', bytes: await pdf(1) },
    ])
    expect(await widths(out)).toEqual([100, 200, 595.28, 100])
  })

  it('says which file is password-protected', async () => {
    const locked = await pdf(1)
    // a fake Encrypt entry is enough for pdf-lib to treat it as encrypted
    const doc = await PDFDocument.load(locked)
    doc.context.trailerInfo.Encrypt = doc.context.obj({ Filter: 'Standard' })
    const encrypted = await doc.save()
    await expect(merge([{ name: 'ok.pdf', bytes: locked }, { name: 'bank statement.pdf', bytes: encrypted }]))
      .rejects.toThrow('“bank statement.pdf” is password-protected')
  })

  it('says which file is damaged', async () => {
    await expect(merge([{ name: 'broken.pdf', bytes: new Uint8Array([1, 2, 3]) }, { name: 'x.pdf', bytes: await pdf(1) }]))
      .rejects.toThrow('“broken.pdf” isn’t a PDF Hexdrop can read')
  })

  it('picks pages in the order asked', async () => {
    expect(await widths(await pickPages(await pdf(4), [3, 0]))).toEqual([400, 100])
  })

  it('splits every page into its own PDF', async () => {
    const parts = await splitEach(await pdf(3))
    expect(await Promise.all(parts.map(widths))).toEqual([[100], [200], [300]])
  })

  it('deletes pages', async () => {
    expect(await widths(await deletePages(await pdf(4), [1, 2]))).toEqual([100, 400])
  })

  it('refuses to delete every page', async () => {
    await expect(deletePages(await pdf(2), [0, 1])).rejects.toThrow('can’t delete every page')
  })

  it('rotates chosen pages, adding to any rotation they had', async () => {
    const start = await PDFDocument.load(await pdf(2))
    start.getPage(1).setRotation(degrees(90))
    const out = await PDFDocument.load(await rotatePages(await start.save(), [1], 90))
    expect(out.getPages().map((p) => p.getRotation().angle)).toEqual([0, 180])
  })

  it('makes one page per photo on A4, or pages the size of each photo', async () => {
    expect(await widths(await imagesToPdf([{ bytes: JPG, image: 'jpg' }, { bytes: PNG, image: 'png' }], 'a4'))).toEqual([595.28, 595.28])
    expect(await widths(await imagesToPdf([{ bytes: PNG, image: 'png' }], 'fit'))).toEqual([1])
  })

  it('places a signature image on a page', async () => {
    const out = await placeImage(await pdf(2), 1, { bytes: PNG, image: 'png' }, { x: 10, y: 20, width: 120, height: 40 })
    const page = (await PDFDocument.load(out)).getPage(1)
    const xobjects = page.node.Resources()!.lookup(PDFName.of('XObject'))
    expect(xobjects).toBeTruthy()
  })

  it('re-encodes JPEG images inside a PDF and keeps everything else', async () => {
    const doc = await PDFDocument.create()
    const img = await doc.embedJpg(JPG)
    const page = doc.addPage([300, 300])
    page.drawImage(img, { x: 0, y: 0, width: 300, height: 300 })
    page.drawText('Marksheet')
    const original = await doc.save()

    const smaller = new Uint8Array([0xff, 0xd8, 0xff, 0xd9])
    const seen: number[] = []
    const { bytes, changed } = await compressKeepText(original, async (jpeg) => { seen.push(jpeg.length); return { bytes: smaller, width: 1, height: 1 } })
    expect(changed).toBe(1)
    expect(seen).toEqual([JPG.length])
    const out = await PDFDocument.load(bytes)
    const streams = out.context.enumerateIndirectObjects().map(([, o]) => o).filter((o): o is PDFRawStream => o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'))
    expect(streams).toHaveLength(1)
    expect(Array.from(streams[0].getContents())).toEqual(Array.from(smaller))
    expect((streams[0].dict.get(PDFName.of('Width')) as PDFNumber).asNumber()).toBe(1)
  })

  it('leaves an image alone when re-encoding would not make it smaller', async () => {
    const doc = await PDFDocument.create()
    doc.addPage().drawImage(await doc.embedJpg(JPG), { x: 0, y: 0, width: 10, height: 10 })
    const { changed } = await compressKeepText(await doc.save(), async () => null)
    expect(changed).toBe(0)
  })
})
