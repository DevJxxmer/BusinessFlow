import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from './AppFixed'
import {
  createFinancialTransaction, createCompoundSaleTransaction, createCompoundShirtSaleTransaction, deleteSaleTransaction,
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
  getProducts: async () => ({ data: [
    { id: 'libreta', name: 'Libreta', code: 'LIB', sale_price: 10 },
    { id: 'bolso', name: 'Bolso', code: 'BOL', sale_price: 12 },
    { id: 'bolso-rojo', parent_product_id: 'bolso', variant_color: 'Rojo', name: 'Bolso', code: 'BOL-R', sale_price: 15 },
    { id: 'bolso-azul', parent_product_id: 'bolso', variant_color: 'Azul', name: 'Bolso', code: 'BOL-A', sale_price: 18 },
  ], error: null }),
  getInventoryMovements: async () => ({ data: ['libreta', 'bolso-rojo', 'bolso-azul'].map((product_id) => ({ id: `entrada-${product_id}`, product_id, movement_type: 'entry', quantity: 10, movement_date: '2026-12-19' })), error: null }),
  getFinancialTransactions: vi.fn(),
  getShirtReferenceStock: vi.fn(),
  createCompoundShirtSaleTransaction: vi.fn(),
  createFinancialTransaction: vi.fn(),
  createCompoundSaleTransaction: vi.fn(),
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
    vi.mocked(createCompoundShirtSaleTransaction).mockResolvedValue({ data: { sales: [shirtSale], count: 1 }, error: null })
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
    fireEvent.change(dialog.getByLabelText('Monto', { exact: true }), { target: { value: '45' } })
    fireEvent.change(dialog.getByLabelText('Cliente'), { target: { value: 'Sam' } })
    fireEvent.change(dialog.getByLabelText('Fecha'), { target: { value: '2026-12-19' } })
    fireEvent.change(dialog.getByLabelText('Cuenta'), { target: { value: 'Nequi' } })
    fireEvent.click(dialog.getByRole('button', { name: 'Agregar camiseta al ingreso' }))
    submitForm(save)
    expect(await screen.findByText(shirtSale.title)).toBeInTheDocument()
    expect(screen.getByText('Ingreso especial')).toBeInTheDocument()
    expect(createCompoundShirtSaleTransaction).toHaveBeenCalledExactlyOnceWith('taller', {
      client: 'Sam', transaction_date: '2026-12-19', account: 'Nequi', items: [{ variantId: 'roja-m', quantity: 2, amount: 45 }],
    })
    expect(createCompoundSaleTransaction).not.toHaveBeenCalled()
    expect(createFinancialTransaction).not.toHaveBeenCalled()
  })

  it('permite recuperar un error al cargar y no agrega un ingreso si el stock cambió', async () => {
    vi.mocked(getShirtReferenceStock).mockResolvedValueOnce({ data: null, error: new Error('Error de conexión') })
    vi.mocked(createCompoundShirtSaleTransaction).mockResolvedValue({ data: null, error: new Error('Stock insuficiente para registrar el movimiento.') })
    await openFinance()
    const dialog = newOperation()
    fireEvent.click(dialog.getByRole('button', { name: 'Ingreso especial' }))
    expect(await dialog.findByRole('alert')).toHaveTextContent('Error de conexión')
    fireEvent.click(dialog.getByRole('button', { name: 'Reintentar' }))
    await dialog.findByRole('option', { name: 'M · Rojo · 3 disponibles' })
    fireEvent.change(dialog.getByRole('combobox', { name: /Camiseta/ }), { target: { value: 'roja-m' } })
    fireEvent.change(dialog.getByLabelText('Monto', { exact: true }), { target: { value: '15' } })
    fireEvent.change(dialog.getByLabelText('Cliente'), { target: { value: 'Sam' } })
    fireEvent.click(dialog.getByRole('button', { name: 'Agregar camiseta al ingreso' }))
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

  it.each([{ mode: 'Ingreso', submit: 'Guardar ingreso', amount: 20 }, { mode: 'Ingreso simple', submit: 'Guardar ingreso simple', amount: 16 }])('exige factura y registra una sola línea como individual en $mode', async ({ mode, submit, amount }) => {
    vi.mocked(createCompoundSaleTransaction).mockResolvedValue({ data: {
      id: 'venta', title: 'Libreta × 2', client: 'Sam', productId: 'libreta', quantity: 2,
      category: 'Ventas', date: '2026-12-19', amount, account: 'Efectivo', saleType: 'individual',
    }, error: null })
    await openFinance()
    const dialog = newOperation()
    fireEvent.click(dialog.getByRole('button', { name: mode }))
    fireEvent.change(dialog.getByLabelText('Cliente'), { target: { value: 'Sam' } })
    fireEvent.change(dialog.getByLabelText('Producto'), { target: { value: 'libreta' } })
    fireEvent.change(dialog.getByLabelText('Cantidad'), { target: { value: '2' } })
    const save = dialog.getByRole('button', { name: submit })
    expect(save).toBeDisabled()
    submitForm(save)
    expect(await dialog.findByRole('alert')).toHaveTextContent('Agrega al menos un producto a la factura')
    expect(createCompoundSaleTransaction).not.toHaveBeenCalled()
    fireEvent.click(dialog.getByRole('button', { name: 'Agregar producto a la venta' }))
    if (mode === 'Ingreso simple') fireEvent.change(dialog.getByLabelText('Monto final'), { target: { value: '16' } })
    submitForm(save)
    expect(await screen.findByText('Libreta × 2')).toBeInTheDocument()
    expect(screen.queryByText('Venta compuesta')).not.toBeInTheDocument()
    expect(createCompoundSaleTransaction).toHaveBeenCalledExactlyOnceWith('taller', expect.objectContaining({
      amount, items: [{ productId: 'libreta', variantColor: undefined, quantity: 2, unitPrice: 10, subtotal: 20 }],
    }))
  })

  it('factura dos variantes hermanas por sus SKU reales y muestra una venta compuesta', async () => {
    vi.mocked(createCompoundSaleTransaction).mockResolvedValue({ data: {
      id: 'venta-variantes', title: 'Venta compuesta', client: 'Sam', productId: null, quantity: 2,
      category: 'Ventas', date: '2026-12-19', amount: 33, account: 'Efectivo', saleType: 'compound',
      movements: [{ id: 'salida-roja', productId: 'bolso-rojo', quantity: 1, date: '2026-12-19' }, { id: 'salida-azul', productId: 'bolso-azul', quantity: 1, date: '2026-12-19' }],
    }, error: null })
    await openFinance()
    const dialog = newOperation()
    fireEvent.change(dialog.getByLabelText('Cliente'), { target: { value: 'Sam' } })
    fireEvent.change(dialog.getByLabelText('Producto'), { target: { value: 'bolso' } })
    const add = dialog.getByRole('button', { name: 'Agregar producto a la venta' })
    expect(add).toBeDisabled()
    fireEvent.change(dialog.getByLabelText('Variante'), { target: { value: 'bolso-rojo' } })
    fireEvent.click(add)
    fireEvent.change(dialog.getByLabelText('Variante'), { target: { value: 'bolso-rojo' } })
    expect(add).toBeDisabled()
    fireEvent.change(dialog.getByLabelText('Variante'), { target: { value: 'bolso-azul' } })
    fireEvent.click(add)
    submitForm(dialog.getByRole('button', { name: 'Guardar ingreso' }))
    expect(await screen.findByText('Venta compuesta')).toBeInTheDocument()
    expect(createCompoundSaleTransaction).toHaveBeenCalledExactlyOnceWith('taller', expect.objectContaining({
      amount: 33, items: [
        { productId: 'bolso-rojo', variantColor: 'Rojo', quantity: 1, unitPrice: 15, subtotal: 15 },
        { productId: 'bolso-azul', variantColor: 'Azul', quantity: 1, unitPrice: 18, subtotal: 18 },
      ],
    }))
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalles de la venta compuesta' }))
    expect(screen.getByText('BOL-R')).toBeInTheDocument()
    expect(screen.getByText('BOL-A')).toBeInTheDocument()
  })

  it('reconstruye la clasificación y el detalle de facturas guardadas al recargar', async () => {
    const base = { ...shirtSale, shirt_variant_id: null }
    const red = { id: 'línea-roja', product_id: 'bolso-rojo', variant_color: 'Rojo', quantity: 2, unit_price: 15, product: { name: 'Bolso', code: 'BOL-R' } }
    const blue = { id: 'línea-azul', product_id: 'bolso-azul', variant_color: 'Azul', quantity: 1, unit_price: 18, product: { name: 'Bolso', code: 'BOL-A' } }
    vi.mocked(getFinancialTransactions).mockResolvedValue(success([
      { ...base, id: 'individual', title: 'Venta compuesta', sale_items: [red] },
      { ...base, id: 'compuesta', sale_items: [red, blue] },
    ]))
    await openFinance()
    expect(await screen.findByText('Bolso · Rojo × 2')).toBeInTheDocument()
    expect(screen.getAllByText('Venta compuesta')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalles de la venta compuesta' }))
    expect(screen.getByText('BOL-A')).toBeInTheDocument()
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
    expect(createCompoundShirtSaleTransaction).not.toHaveBeenCalled()
  })
})
