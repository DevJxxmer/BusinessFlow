import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ rpc }) }))

beforeEach(() => {
  vi.resetModules()
  vi.stubEnv('VITE_SUPABASE_URL', 'https://supabase.example')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'clave-de-prueba')
  rpc.mockResolvedValue({ data: null, error: null })
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

describe('Contrato RPC de las facturas de catálogo', () => {
  it('envía target_project_id y el SKU real como product_id', async () => {
    const { createCompoundSaleTransaction } = await import('./supabase')
    await createCompoundSaleTransaction('proyecto', {
      client: 'Sam', category: 'Ventas', transaction_date: '2026-12-24', amount: 30, account: 'Efectivo',
      items: [{ productId: 'variante-roja', variantColor: 'Rojo', quantity: 2, unitPrice: 15, subtotal: 30 }],
    })
    expect(rpc).toHaveBeenCalledExactlyOnceWith('create_compound_sale_transaction', {
      target_project_id: 'proyecto', p_client: 'Sam', p_category: 'Ventas', p_transaction_date: '2026-12-24',
      p_amount: 30, p_account: 'Efectivo',
      p_items: [{ product_id: 'variante-roja', variant_color: 'Rojo', quantity: 2, unit_price: 15, subtotal: 30 }],
    })
  })

  it('pide el detalle con target_transaction_id', async () => {
    const { getSaleItems } = await import('./supabase')
    await getSaleItems('venta')
    expect(rpc).toHaveBeenCalledExactlyOnceWith('get_sale_items', { target_transaction_id: 'venta' })
  })
})
