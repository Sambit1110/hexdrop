import { describe, expect, it } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PDFDocument } from 'pdf-lib'
import App from '@/App'
import { memoryBackend } from './backend'
import { folderName } from '@/domain/pack'

async function pdf(pages: number) {
  const d = await PDFDocument.create()
  for (let i = 0; i < pages; i++) d.addPage([200, 200])
  return d.save()
}

async function setup(files: Record<string, Uint8Array>) {
  const backend = memoryBackend(files)
  const user = userEvent.setup()
  render(<App backend={backend} />)
  return { backend, user }
}

describe('Hexdrop app', () => {
  it('opens on the form presets and a place to drop files', async () => {
    await setup({})
    expect(screen.getByRole('heading', { name: /what are you uploading/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /bank exams/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /choose files/i })).toBeInTheDocument()
  })

  it('suggests combining when two PDFs are dropped, and saves the result beside the first', async () => {
    const { backend, user } = await setup({ '/docs/a.pdf': await pdf(1), '/docs/b.pdf': await pdf(2) })
    await act(async () => backend.drop(['/docs/a.pdf', '/docs/b.pdf']))
    const actions = await screen.findByRole('list', { name: /what you can do/i })
    const first = within(actions).getAllByRole('button')[0]
    expect(first).toHaveTextContent(/combine into one pdf/i)
    await user.click(first)
    await user.click(screen.getByRole('button', { name: /^combine$/i }))
    expect(await screen.findByText('a (combined).pdf')).toBeInTheDocument()
    const out = await PDFDocument.load(backend.files.get('/docs/a (combined).pdf')!)
    expect(out.getPageCount()).toBe(3)
    expect(screen.getByRole('button', { name: /show in folder/i })).toBeInTheDocument()
  })

  it('explains files it cannot open', async () => {
    const { backend } = await setup({ '/x/IMG_1.HEIC': new Uint8Array(10) })
    await act(async () => backend.drop(['/x/IMG_1.HEIC']))
    expect(await screen.findByText(/iPhone HEIC photos aren’t supported yet/)).toBeInTheDocument()
  })

  it('compresses a photo to fit a size limit', async () => {
    const { backend, user } = await setup({ '/p/photo.png': new Uint8Array(500_000) })
    await act(async () => backend.drop(['/p/photo.png']))
    await user.click(await screen.findByRole('button', { name: /^compress/i }))
    await user.click(screen.getByRole('radio', { name: /under a size limit/i }))
    const kb = screen.getByRole('spinbutton', { name: /largest size in kb/i })
    await user.clear(kb)
    await user.type(kb, '50')
    await user.click(screen.getByRole('button', { name: /^compress$/i }))
    expect(await screen.findByText('photo (compressed).jpg')).toBeInTheDocument()
    expect(backend.saved.at(-1)).toMatchObject({ what: 'compressed', ext: 'jpg' })
  })

  it('builds an exam form pack in one folder, step by step', async () => {
    const { backend, user } = await setup({ '/p/me.jpg': new Uint8Array(300_000), '/p/sign.jpg': new Uint8Array(100_000) })
    await user.click(screen.getByRole('button', { name: /bank exams/i }))
    expect(await screen.findByRole('heading', { level: 2, name: /^photo$/i })).toBeInTheDocument()
    expect(screen.getByText(/200 × 230 pixels/)).toBeInTheDocument()
    await act(async () => backend.drop(['/p/me.jpg']))
    await user.click(await screen.findByRole('button', { name: /make it fit/i }))
    expect(await screen.findByRole('heading', { level: 2, name: /^signature$/i })).toBeInTheDocument()
    await act(async () => backend.drop(['/p/sign.jpg']))
    await user.click(await screen.findByRole('button', { name: /make it fit/i }))
    await user.click(await screen.findByRole('button', { name: /skip this/i })) // thumb
    await user.click(await screen.findByRole('button', { name: /skip this/i })) // declaration
    await user.click(await screen.findByRole('button', { name: /finish/i })) // documents
    const folder = `/Downloads/${folderName('Bank exams', new Date())}`
    expect(backend.files.has(`${folder}/photo.jpg`)).toBe(true)
    expect(backend.files.has(`${folder}/signature.jpg`)).toBe(true)
    const list = await screen.findByRole('list', { name: /your form files/i })
    expect(within(list).getByText('photo.jpg')).toBeInTheDocument()
    expect(within(list).getAllByText(/meets the rules/i)).toHaveLength(2)
  })

  it('opens straight into the tool picked from the right-click menu', async () => {
    const backend = memoryBackend({ '/d/bill.pdf': await pdf(2) }, { action: 'compress', paths: ['/d/bill.pdf'] })
    render(<App backend={backend} />)
    expect(await screen.findByRole('heading', { name: /compress pdf/i })).toBeInTheDocument()
  })

  it('adds files sent from another right-click while open', async () => {
    const { backend } = await setup({ '/d/a.jpg': new Uint8Array(10), '/d/b.jpg': new Uint8Array(10) })
    await act(async () => backend.drop(['/d/a.jpg', '/d/b.jpg'], 'to-pdf'))
    expect(await screen.findByRole('heading', { name: /photos to pdf/i })).toBeInTheDocument()
  })

  it('scans phone photos of pages into one PDF', async () => {
    const { backend, user } = await setup({ '/s/p1.jpg': new Uint8Array(50), '/s/p2.jpg': new Uint8Array(50) })
    await act(async () => backend.drop(['/s/p1.jpg', '/s/p2.jpg']))
    await user.click(await screen.findByRole('button', { name: /^scan paper/i }))
    await user.click(await screen.findByRole('button', { name: /make pdf \(2 pages\)/i }))
    expect(await screen.findByText('p1 (scanned).pdf')).toBeInTheDocument()
    const out = await PDFDocument.load(backend.files.get('/s/p1 (scanned).pdf')!)
    expect(out.getPageCount()).toBe(2)
  })
})
