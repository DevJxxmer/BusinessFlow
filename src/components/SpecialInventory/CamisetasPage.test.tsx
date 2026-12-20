import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CamisetasPage } from './CamisetasPage'
import { applyShirtMovements, createShirtColor, createShirtVariant, getShirtColors, getShirtMovements, getShirtReferences, getShirtSizes, getShirtVariants, importShirtSizes, saveShirtSize } from '../../lib/supabase'

vi.mock('../../lib/supabase')

const reference = { id: 'polo', project_id: 'taller', name: 'Polo', description: null, created_at: '' }
const blue = { id: 'azul', project_id: 'taller', name: 'Azul', hex_code: '#2563EB', created_at: '' }
const red = { ...blue, id: 'rojo', name: 'Rojo', hex_code: '#DC2626' }
const variant = { id: 'azul-m', reference_id: reference.id, size: 'M', color_id: blue.id, stock: 10, updated_at: '' }

function successfulQuery<T>(data: T) {
  return { data, error: null, success: true as const, count: null, status: 200, statusText: 'OK' }
}

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  vi.mocked(getShirtSizes).mockResolvedValue(successfulQuery(['XS', 'M', 'L'].map((name, position) => ({ name, position, reference_id: reference.id }))))
  vi.mocked(getShirtReferences).mockResolvedValue(successfulQuery([reference]))
  vi.mocked(getShirtColors).mockResolvedValue(successfulQuery([blue, red]))
  vi.mocked(getShirtVariants).mockResolvedValue(successfulQuery([variant, { ...variant, id: 'rojo-l', color_id: red.id, size: 'L' }]))
  vi.mocked(getShirtMovements).mockResolvedValue(successfulQuery([]))
})

afterEach(cleanup)

async function openBlue() {
  render(<CamisetasPage projectId="taller" />)
  fireEvent.click(await screen.findByRole('button', { name: /Polo/ }))
  fireEvent.click(screen.getByRole('button', { name: /Gestionar Azul, talla M/ }))
  return screen.getByRole('dialog')
}

describe('Existencias de Camisetas', () => {
  it.each([['Entrada', 'entry'], ['Salida', 'exit'], ['Ajustar stock', 'adjustment']])('selecciona el movimiento de %s desde la tarjeta', async (label, type) => {
    render(<CamisetasPage projectId="taller" />)
    fireEvent.click(await screen.findByRole('button', { name: /Polo/ }))
    fireEvent.click(screen.getByRole('button', { name: label }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Talla M · Azul' }))
    expect(within(screen.getByRole('dialog')).getByLabelText('Movimiento')).toHaveValue(type)
    expect(applyShirtMovements).not.toHaveBeenCalled()
  })

  it('previsualiza las cantidades del CSV y no las guarda hasta confirmar', async () => {
    render(<CamisetasPage projectId="taller" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Importar / Entrada masiva' }))
    const dialog = within(screen.getByRole('dialog'))
    const file = new File(['talla,color,cantidad\nM,Azul,4\nL,Rojo,2'], 'entrada.csv')
    fireEvent.change(dialog.getByLabelText(/Importar cantidades/), { target: { files: [file] } })
    expect(await dialog.findByDisplayValue('4')).toHaveAccessibleName('Azul, talla M')
    expect(dialog.getByRole('spinbutton', { name: 'Rojo, talla L' })).toHaveValue(2)
    expect(applyShirtMovements).not.toHaveBeenCalled()
    vi.mocked(applyShirtMovements).mockResolvedValue({ data: [{ variant_id: variant.id, stock: 14 }, { variant_id: 'rojo-l', stock: 12 }], error: null })
    fireEvent.click(dialog.getByRole('button', { name: 'Aplicar entrada' }))
    expect(applyShirtMovements).toHaveBeenCalledExactlyOnceWith('taller', [
      { variant_id: variant.id, type: 'entry', quantity: 4, reason: 'Entrada masiva' },
      { variant_id: 'rojo-l', type: 'entry', quantity: 2, reason: 'Entrada masiva' },
    ])
    expect(await within(screen.getByLabelText('Indicadores de inventario')).findByText('26')).toHaveTextContent('26 unidades')
  })

  it.each([
    ['M,Azul,4\nM,Azul,2', /Fila 3:.*repetida/],
    ['XS,Azul,4', /Fila 2:.*no existe/],
    ['M,Azul,0', /Fila 2:.*positivo/],
  ])('rechaza el CSV inválido sin modificar el formulario (%s)', async (rows, message) => {
    render(<CamisetasPage projectId="taller" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Importar / Entrada masiva' }))
    const dialog = within(screen.getByRole('dialog'))
    const quantity = dialog.getByRole('spinbutton', { name: 'Azul, talla M' })
    fireEvent.change(quantity, { target: { value: '7' } })
    const file = new File([`talla,color,cantidad\n${rows}`], 'entrada.csv')
    fireEvent.change(dialog.getByLabelText(/Importar cantidades/), { target: { files: [file] } })
    expect(await dialog.findByRole('alert')).toHaveTextContent(message)
    expect(quantity).toHaveValue(7)
    expect(applyShirtMovements).not.toHaveBeenCalled()
  })
  it('no registra al pulsar el color y muestra el saldo confirmado al registrar una salida', async () => {
    const dialog = await openBlue()
    expect(applyShirtMovements).not.toHaveBeenCalled()
    expect(await within(dialog).findByText('Sin movimientos registrados.')).toBeInTheDocument()
    vi.mocked(applyShirtMovements).mockResolvedValue({ data: [{ variant_id: variant.id, stock: 7 }], error: null })
    fireEvent.change(within(dialog).getByLabelText('Movimiento'), { target: { value: 'exit' } })
    fireEvent.change(within(dialog).getByLabelText('Cantidad'), { target: { value: '3' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Registrar movimiento' }))
    expect(await screen.findByRole('button', { name: 'Gestionar Azul, talla M: 7 unidades' })).toBeInTheDocument()
    expect(applyShirtMovements).toHaveBeenCalledWith('taller', [{ variant_id: variant.id, type: 'exit', quantity: -3, reason: '' }])
  })

  it('mantiene el saldo y el formulario si se rechaza un ajuste', async () => {
    const dialog = await openBlue()
    vi.mocked(applyShirtMovements).mockResolvedValue({ data: null, error: new Error('Stock insuficiente.') })
    fireEvent.change(within(dialog).getByLabelText('Movimiento'), { target: { value: 'adjustment' } })
    fireEvent.change(within(dialog).getByRole('spinbutton'), { target: { value: '-11' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Registrar movimiento' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Stock insuficiente.')
    expect(within(dialog).getByText('10 unidades')).toBeInTheDocument()
  })

  it('envía en una sola operación las variantes de distintas tallas cuando XS está vacía', async () => {
    render(<CamisetasPage projectId="taller" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar entrada masiva' }))
    const dialog = screen.getByRole('dialog')
    vi.mocked(applyShirtMovements).mockResolvedValue({ data: [{ variant_id: variant.id, stock: 12 }, { variant_id: 'rojo-l', stock: 15 }], error: null })
    fireEvent.change(within(dialog).getByRole('spinbutton', { name: 'Azul, talla M' }), { target: { value: '2' } })
    fireEvent.change(within(dialog).getByRole('spinbutton', { name: 'Rojo, talla L' }), { target: { value: '5' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Aplicar entrada' }))
    expect(applyShirtMovements).toHaveBeenCalledExactlyOnceWith('taller', [
      { variant_id: variant.id, type: 'entry', quantity: 2, reason: 'Entrada masiva' },
      { variant_id: 'rojo-l', type: 'entry', quantity: 5, reason: 'Entrada masiva' },
    ])
    expect(await within(screen.getByLabelText('Indicadores de inventario')).findByText('27')).toHaveTextContent('27 unidades')
  })

  it('permite reutilizar un color de otra talla y excluye los ya asignados a la talla actual', async () => {
    render(<CamisetasPage projectId="taller" />)
    fireEvent.click(await screen.findByRole('button', { name: /Polo/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Agregar color a L' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).queryByRole('option', { name: /Rojo/ })).not.toBeInTheDocument()
    vi.mocked(createShirtVariant).mockResolvedValue(successfulQuery({ ...variant, id: 'azul-l', size: 'L', stock: 0 }))
    fireEvent.change(within(dialog).getByLabelText('Color registrado'), { target: { value: blue.id } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Agregar a la talla' }))
    expect(await screen.findByRole('button', { name: 'Gestionar Azul, talla L: 0 unidades' })).toBeInTheDocument()
  })

  it('sincroniza la paleta y guarda el código hexadecimal normalizado', async () => {
    render(<CamisetasPage projectId="taller" />)
    const tools = within(await screen.findByRole('complementary', { name: 'Herramientas de camisetas' }))
    const hex = tools.getByLabelText('Código hexadecimal')
    fireEvent.input(tools.getByLabelText('Paleta'), { target: { value: '#335577' } })
    expect(hex).toHaveValue('#335577')
    fireEvent.change(hex, { target: { value: '#aabbcc' } })
    expect(tools.getByLabelText('Paleta')).toHaveValue('#aabbcc')
    fireEvent.change(tools.getByLabelText('Nombre del color'), { target: { value: 'Verde oliva' } })
    vi.mocked(createShirtColor).mockResolvedValue(successfulQuery({ ...blue, id: 'oliva', name: 'Verde oliva', hex_code: '#AABBCC' }))
    fireEvent.click(tools.getByRole('button', { name: 'Registrar color' }))
    expect(await tools.findByRole('status')).toHaveTextContent('Verde oliva: color registrado.')
    expect(tools.getByRole('img', { name: 'Verde oliva' })).toBeInTheDocument()
    expect(createShirtColor).toHaveBeenCalledWith('taller', { name: 'Verde oliva', hex_code: '#AABBCC' })
  })

  it('importa las tallas locales del proyecto y conserva el stock al renombrar', async () => {
    const key = 'businessflow:shirt_sizes:taller'
    localStorage.setItem(key, JSON.stringify({ polo: [' 4xl ', '4XL'], 'otra-referencia': ['ÚNICA'] }))
    vi.mocked(importShirtSizes).mockResolvedValue(successfulQuery(null))
    render(<CamisetasPage projectId="taller" />)
    fireEvent.click(await screen.findByRole('button', { name: /Polo/ }))
    expect(importShirtSizes).toHaveBeenCalledWith([{ reference_id: 'polo', name: '4XL' }])
    expect(localStorage.getItem(key)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Gestionar tallas' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Renombrar talla M' }))
    fireEvent.change(within(dialog).getByLabelText('Renombrar M'), { target: { value: 'mediana' } })
    vi.mocked(saveShirtSize).mockResolvedValue(successfulQuery({ reference_id: 'polo', name: 'MEDIANA', position: 1 }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar talla' }))
    expect(await screen.findByRole('button', { name: 'Gestionar Azul, talla MEDIANA: 10 unidades' })).toBeInTheDocument()
    expect(saveShirtSize).toHaveBeenCalledWith('polo', 'MEDIANA', 'M')
  })
})
