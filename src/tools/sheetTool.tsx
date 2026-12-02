import { useEffect, useState } from 'react'
import type { ToolProps } from '@/app/types'
import { PASSPORT, SHEET, sheetSlots } from '@/domain/sheet'
import { cropToCanvas, loadBitmap, whiteBackground } from '@/media/photo'
import { picturesToPdf } from '@/pdf/ops'
import { canvasTo } from '@/pdf/render'
import { CropBox, centredCrop, type Rect } from '@/ui/CropBox'
import { Note, ToolShell, useRun } from '@/ui/kit'
import { saveOne } from './common'
import { usePicture } from './imageTools'

/** Eight passport photos on one 6 × 4 inch print, with light guides to cut along. */
export function PhotoSheetTool({ files, backend, onDone }: ToolProps) {
  const f = files[0]
  const { pic, problem } = usePicture({ backend }, f)
  const [rect, setRect] = useState<Rect | null>(null)
  const [white, setWhite] = useState(false)
  const aspect = PASSPORT.width / PASSPORT.height
  useEffect(() => { if (pic) setRect(centredCrop(pic.width, pic.height, aspect)) }, [pic, aspect])
  const job = useRun()

  const go = () => job.run(async () => {
    if (!pic || !rect) return
    const bmp = await loadBitmap(pic.bytes)
    const photo = cropToCanvas(bmp, rect, PASSPORT.width, PASSPORT.height)
    bmp.close()
    let note: string | undefined
    if (white && !(await whiteBackground(photo)).found) note = 'No person found, so the background was left as it is'
    const sheet = document.createElement('canvas')
    sheet.width = SHEET.width
    sheet.height = SHEET.height
    const g = sheet.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, SHEET.width, SHEET.height)
    g.strokeStyle = '#c8c8c8'
    g.lineWidth = 2
    g.setLineDash([10, 8])
    for (const s of sheetSlots()) {
      g.drawImage(photo, s.x, s.y, s.width, s.height)
      g.strokeRect(s.x - 1, s.y - 1, s.width + 2, s.height + 2)
    }
    const jpeg = await canvasTo(sheet, 'image/jpeg', 0.94)
    // 6 × 4 inches is 432 × 288 points
    const pdf = await picturesToPdf([{ jpeg, width: 432, height: 288 }])
    onDone([
      await saveOne(backend, f, 'print sheet', 'jpg', jpeg, { before: undefined, note: note ?? 'Print at 6 × 4 inches (4R), no borders' }),
      await saveOne(backend, f, 'print sheet', 'pdf', pdf, { before: undefined, note: 'The same sheet as a PDF' }),
    ])
  })

  return (
    <ToolShell title="Passport photo print sheet" hint="8 passport-size photos (3.5 × 4.5 cm) on one 6 × 4 inch print. Any photo shop can print it."
      action="Make print sheet" onRun={go} {...job} error={job.error ?? problem} disabled={!rect}>
      {pic && rect && (
        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_240px]">
          <CropBox src={pic.src} width={pic.width} height={pic.height} aspect={aspect} value={rect} onChange={setRect} label="Part of the photo to use" />
          <div className="flex flex-col gap-3">
            <label className="flex items-start gap-2.5 text-[14px]">
              <input type="checkbox" className="mt-1 accent-[var(--accent)]" checked={white} onChange={(e) => setWhite(e.target.checked)} />
              <span>Make the background white<span className="block text-[12.5px] text-[var(--muted)]">Most offices want a plain white background</span></span>
            </label>
            <Note>Keep your face centred, with a little space above your head. Ask the shop for a borderless 4R (6 × 4 inch) print.</Note>
          </div>
        </div>
      )}
    </ToolShell>
  )
}
