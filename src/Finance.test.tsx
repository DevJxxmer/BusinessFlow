import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from './AppFixed'
import {
  createFinancialTransaction, createSaleTransaction, createShirtSaleTransaction, deleteSaleTransaction,
  getFinancialTransactions, getShirtReferenceStock,
} from './lib/supabase'

vi.mock('./lib/supabase', () => ({
  supabase: { auth: {
    getSession: async () => ({ data: { session: { user: { id: 'usuario' } } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
  } },
  getProjects: async () => ({ data: [{ id: 'taller', name: 'Taller' }], error: null }),
  getUserSettings: async () => ({ data: null, error: null }),
  saveUserSettings: async () => ({ error: null }),
  getProducts: async () => ({ data: [{ id: 'libreta', name: 'Libreta', code: 'LIB', sale_price: 10 }], error: null }),
  getInventoryMovements: async () => ({ data: [{ id: 'entrada', product_id: 'libreta', movement_type: 'entry', quantity: 10, movement_date: '2026-12-19' }], error: null }),
  getFinancialTransactions: vi.fn(),
  getShirtReferenceStock: vi.fn(),
  createShirtSaleTransaction: vi.fn(),
  createFinancialTransaction: vi.fn(),
  createSaleTransaction: vi.fn(),
  deleteSaleTransaction: vi.fn(),
}))

const success = <T,>(data: T) => ({ data, error: null, success: true as const, count: null, status: 200, statusText: 'OK' })

const shirtSale = {
  id: 'venta-camiseta', title: 'Camiseta básica · M · Rojo × 2', client: 'Sam', product_id: null,
  shirt_variant_id: 'roja-m', quantity: 2, category: 'Ventas', transaction_date: '2026-12-19',
  amount: 45, transaction_type: 'income', account: 'Nequi',
} as const

async function openFinance() {
  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: 'Finanzas' }))
}

function newOperation() {
  fireEvent.click(screen.getByRole('button', { name: 'Nueva operación' }))
  return within(screen.getByRole('dialog', { name: 'Registrar operación' }))
}

function submitForm(button: HTMLElement) {
  const form = button.closest('form')
  if (!form) throw new Error('No se encontró el formulario de operaciones')
  fireEvent.submit(form)
}

describe('Operaciones de Finanzas', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
    localStorage.setItem('businessflow:selectedProject', '"taller"')
    vi.mocked(getFinancialTransactions).mockResolvedValue(success([]))
    vi.mocked(getShirtReferenceStock).mockResolvedValue({ data: {
      references: [{ id: 'basica', name: 'Camiseta básica' }],
      variants: [
        { id: 'roja-m', reference_id: 'basica', size: 'M', stock: 3, color: { name: 'Rojo' } },
        { id: 'azul-g', reference_id: 'basica', size: 'G', stock: 0, color: { name: 'Azul' } },
      ],
    }, error: null })
  })

  afterEach(() => vi.unstubAllGlobals())

  it('registra el total cobrado y envía la salida especial en una sola solicitud', async () => {
    vi.mocked(createShirtSaleTransaction).mockResolvedValue({ data: shirtSale, error: null })
    await openFinance()
    const dialog = newOperation()
    fireEvent.click(dialog.getByRole('button', { name: 'Ingreso especial' }))
    const variant = dialog.getByRole('combobox', { name: /Camiseta/ })
    expect(await dialog.findByRole('group', { name: 'Camiseta básica' })).toBeInTheDocument()
    expect(dialog.queryByRole('option', { name: /Azul/ })).not.toBeInTheDocument()
    const save = dialog.getByRole('button', { name: 'Guardar venta especial' })
    expect(save).toBeDisabled()
    fireEvent.change(variant, { target: { value: 'roja-m' } })
    fireEvent.change(dialog.getByLabelText('Cantidad'), { target: { value: '4' } })
    expect(save).toBeDisabled()
    expect(dialog.getByRole('alert')).toHaveTextContent('Stock insuficiente. Disponible: 3 unidades.')
    fireEvent.change(dialog.getByLabelText('Cantidad'), { target: { value: '2' } })
    fireEvent.change(dialog.getByLabelText('Monto total de la venta'), { target: { value: '45' } })
    fireEvent.change(dialog.getByLabelText('Cliente'), { target: { value: 'Sam' } })
    fireEvent.change(dialog.getByLabelText('Fecha'), { target: { value: '2026-12-19' } })
    fireEvent.change(dialog.getByLabelText('Cuenta'), { target: { value: 'Nequi' } })
    submitForm(save)
    expect(await screen.findByText(shirtSale.title)).toBeInTheDocument()
    expect(screen.getByText('Ingreso especial')).toBeInTheDocument()
    expect(createShirtSaleTransaction).toHaveBeenCalledExactlyOnceWith('taller', {
      variant_id: 'roja-m', client: 'Sam', transaction_date: '2026-12-19', quantity: 2, amount: 45, account: 'Nequi',
    })
    expect(createSaleTransaction).not.toHaveBeenCalled()
    expect(createFinancialTransaction).not.toHaveBeenCalled()
  })

  it('permite recuperar un error al cargar y no agrega un ingreso si el stock cambió', async () => {
    vi.mocked(getShirtReferenceStock).mockResolvedValueOnce({ data: null, error: new Error('Error de conexión') })
    vi.mocked(createShirtSaleTransaction).mockResolvedValue({ data: null, error: new Error('Stock insuficiente para registrar el movimiento.') })
    await openFinance()
    const dialog = newOperation()
    fireEvent.click(dialog.getByRole('button', { name: 'Ingreso especial' }))
    expect(await dialog.findByRole('alert')).toHaveTextContent('Error de conexión')
    fireEvent.click(dialog.getByRole('button', { name: 'Reintentar' }))
    await dialog.findByRole('option', { name: 'M · Rojo · 3 disponibles' })
    fireEvent.change(dialog.getByRole('combobox', { name: /Camiseta/ }), { target: { value: 'roja-m' } })
    fireEvent.change(dialog.getByLabelText('Monto total de la venta'), { target: { value: '15' } })
    fireEvent.change(dialog.getByLabelText('Cliente'), { target: { value: 'Sam' } })
    submitForm(dialog.getByRole('button', { name: 'Guardar venta especial' }))
    expect(await dialog.findByRole('alert')).toHaveTextContent('Stock insuficiente')
    expect(dialog.getByLabelText('Cliente')).toHaveValue('Sam')
    expect(screen.getByText('No hay movimientos')).toBeInTheDocument()
    expect(getShirtReferenceStock).toHaveBeenCalledTimes(3)
  })

  it('reconoce una venta especial al recargar y confirma su eliminación con reposición de stock', async () => {
    vi.mocked(getFinancialTransactions).mockResolvedValue(success([shirtSale]))
    vi.mocked(deleteSaleTransaction).mockResolvedValue(success(null))
    const confirm = vi.fn(() => true)
    vi.stubGlobal('confirm', confirm)
    await openFinance()
    const row = await screen.findByRole('row', { name: /Camiseta básica/ })
    expect(within(row).getByText('Ingreso especial')).toBeInTheDocument()
    fireEvent.click(within(row).getByRole('button', { name: 'Eliminar operación' }))
    await waitFor(() => expect(row).not.toBeInTheDocument())
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Se devolverán las unidades'))
    expect(deleteSaleTransaction).toHaveBeenCalledExactlyOnceWith(shirtSale.id)
  })

  it.each([{ mode: 'Ingreso', submit: 'Guardar ingreso', amount: 20 }, { mode: 'Ingreso simple', submit: 'Guardar ingreso simple', amount: 16 }])('conserva el flujo de $mode', async ({ mode, submit, amount }) => {
    vi.mocked(createSaleTransaction).mockResolvedValue(success({
      transaction: { id: 'venta', title: 'Libreta × 2', client: 'Sam', productId: 'libreta', quantity: 2, category: 'Ventas', date: '2026-12-19', amount, account: 'Efectivo' },
      movement: { id: 'salida', productId: 'libreta', quantity: 2, date: '2026-12-19' },
    }))
    await openFinance()
    const dialog = newOperation()
    await dialog.findByRole('option', { name: /Libreta/ })
    fireEvent.click(dialog.getByRole('button', { name: mode }))
    fireEvent.change(dialog.getByLabelText('Cliente'), { target: { value: 'Sam' } })
    fireEvent.change(dialog.getByLabelText('Cantidad'), { target: { value: '2' } })
    if (mode === 'Ingreso simple') fireEvent.change(dialog.getByLabelText('Monto final'), { target: { value: '16' } })
    submitForm(dialog.getByRole('button', { name: submit }))
    expect(await screen.findByText('Libreta × 2')).toBeInTheDocument()
    expect(createSaleTransaction).toHaveBeenCalledExactlyOnceWith('taller', expect.objectContaining({ product_id: 'libreta', quantity: 2, amount }))
    expect(createShirtSaleTransaction).not.toHaveBeenCalled()
  })

  it('conserva el registro de gastos', async () => {
    vi.mocked(createFinancialTransaction).mockResolvedValue(success({
      id: 'gasto', title: 'Transporte', client: 'Sin proveedor', product_id: null, transaction_type: 'expense',
      category: 'Gastos', quantity: 1, amount: 12, transaction_date: '2026-12-19', account: 'Efectivo',
    }))
    await openFinance()
    const dialog = newOperation()
    fireEvent.click(dialog.getByRole('button', { name: 'Gasto' }))
    fireEvent.change(dialog.getByLabelText('Descripción'), { target: { value: 'Transporte' } })
    fireEvent.change(dialog.getByLabelText('Monto'), { target: { value: '12' } })
    submitForm(dialog.getByRole('button', { name: 'Guardar gasto' }))
    expect(await screen.findByText('Transporte')).toBeInTheDocument()
    expect(createFinancialTransaction).toHaveBeenCalledExactlyOnceWith('taller', expect.objectContaining({ transaction_type: 'expense', amount: 12 }))
    expect(createShirtSaleTransaction).not.toHaveBeenCalled()
  })
})
