import { describe, expect, it } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import App from './AppFixed'

describe('BusinessFlow app', () => {
  it('renders welcome screen', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: /Tu negocio,/i, level: 1 })).toBeInTheDocument()
  })

  it('shows login when clicking iniciar sesión', async () => {
    render(<App />)
    fireEvent.click(screen.getAllByRole('button', { name: /Comenzar ahora/i })[0])
    expect(await screen.findByText(/Inicia sesión/i)).toBeInTheDocument()
  })
})
