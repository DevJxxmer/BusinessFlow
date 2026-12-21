import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StockTable } from './AppFixed'

const white = { id: 'blanco', sku: 'M1.1', color: 'Blanco', price: 10 }
const yellow = { id: 'amarillo', sku: 'M1.2', color: 'Amarillo', price: 11 }
const mug = { id: 'mug', sku: 'M1', name: 'Mug 11oz', price: 10, hasVariants: true, variants: [white, yellow] }
const notebook = { id: 'libreta', sku: 'L1', name: 'Libreta', price: 5 }

function movement(productId: string, quantity: number) {
  return { id: `${productId}-${quantity}`, productId, quantity, date: '2026-12-20' }
}

function quantities(row: HTMLElement) {
  return within(row).getAllByRole('cell').slice(2).map((cell) => cell.textContent)
}

describe('Stock de variantes', () => {
  it('muestra el total sin volver a contar el producto principal y permite expandir y contraer sus colores', () => {
    render(<StockTable products={[mug, notebook]}
      entries={[movement('mug', 50), movement('blanco', 10), movement('amarillo', 15), movement('libreta', 7)]}
      exits={[movement('blanco', 2), movement('amarillo', 5), movement('libreta', 1)]} />)

    const toggle = screen.getByRole('button', { name: 'Variantes de Mug 11oz' })
    const parent = screen.getByRole('row', { name: /M1 Mug 11oz/ })
    const standalone = screen.getByRole('row', { name: /Libreta/ })
    expect(quantities(parent)).toEqual(['25', '7', '18'])
    expect(quantities(standalone)).toEqual(['7', '1', '6'])
    expect(within(standalone).queryByRole('button')).not.toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('M1.1')).not.toBeInTheDocument()

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(quantities(screen.getByRole('row', { name: /M1\.1.*Blanco/ }))).toEqual(['10', '2', '8'])
    expect(quantities(screen.getByRole('row', { name: /M1\.2.*Amarillo/ }))).toEqual(['15', '5', '10'])

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('M1.1')).not.toBeInTheDocument()
  })

  it('actualiza las filas abiertas cuando cambian las variantes, los SKU y los movimientos', () => {
    const entries = [movement('blanco', 10), movement('amarillo', 15)]
    const { rerender } = render(<StockTable products={[mug]} entries={entries} exits={[]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Variantes de Mug 11oz' }))

    const green = { id: 'verde', sku: 'M1.2', color: 'Verde', price: 12 }
    rerender(<StockTable products={[{ ...mug, variants: [{ ...yellow, sku: 'M1.1' }, green] }]}
      entries={[...entries, movement('verde', 6)]} exits={[movement('amarillo', 3)]} />)

    expect(screen.queryByText(/Blanco/)).not.toBeInTheDocument()
    expect(quantities(screen.getByRole('row', { name: /M1\.1.*Amarillo/ }))).toEqual(['15', '3', '12'])
    expect(quantities(screen.getByRole('row', { name: /M1\.2.*Verde/ }))).toEqual(['6', '0', '6'])
    expect(quantities(screen.getByRole('row', { name: /M1 Mug 11oz/ }))).toEqual(['21', '3', '18'])
  })
})
