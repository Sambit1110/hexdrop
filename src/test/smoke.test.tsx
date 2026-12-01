import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import App from '@/App'

describe('Hexdrop', () => {
  it('opens on the home screen', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: /what are you uploading/i })).toBeInTheDocument()
  })
})
