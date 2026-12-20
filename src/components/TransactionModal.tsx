import { useEffect, useRef, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { getShirtReferenceStock, supabase } from '../lib/supabase'

const modes = [
  { id: 'income', label: 'Ingreso', preview: 'Valor final calculado', submit: 'Guardar ingreso' },
  { id: 'simpleIncome', label: 'Ingreso simple', preview: 'Monto final (manual)', submit: 'Guardar ingreso simple' },
  { id: 'specialIncome', label: 'Ingreso especial', preview: 'Monto total de la venta', submit: 'Guardar venta especial' },
  { id: 'expense', label: 'Gasto', preview: 'Monto del gasto', submit: 'Guardar gasto' },
] as const

type ShirtCatalog = NonNullable<Awaited<ReturnType<typeof getShirtReferenceStock>>['data']>
type CatalogState = { data: ShirtCatalog; error?: never } | { data?: never; error: string } | null

type Props = {
  projectId: string
  products: { id: string; name: string; sku: string; price: number }[]
  defaultDate: string
  formatAmount: (amount: number) => string
  onClose: () => void
  onSubmit: (form: FormData) => Promise<string | null>
}

export function TransactionModal({ projectId, products, defaultDate, formatAmount, onClose, onSubmit }: Props) {
  const [modeIndex, setModeIndex] = useState(0)
  const mode = modes[modeIndex]
  const special = mode.id === 'specialIncome'
  const expense = mode.id === 'expense'
  const [catalog, setCatalog] = useState<CatalogState>(null)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [productId, setProductId] = useState('')
  const [variantId, setVariantId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [amount, setAmount] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [saving, setSaving] = useState(false)
  const pending = useRef(false)

  useEffect(() => {
    if (!special || !supabase) return
    let cancelled = false
    void getShirtReferenceStock(projectId).then(({ data, error }) => {
      if (cancelled) return
      setCatalog(data && !error ? { data } : { error: error?.message ?? 'No se pudo cargar el inventario especial.' })
    }).catch(() => {
      if (!cancelled) setCatalog({ error: 'No se pudo cargar el inventario especial.' })
    })
    return () => { cancelled = true }
  }, [loadAttempt, projectId, special])

  const selectedProduct = products.find((item) => item.id === productId) ?? products[0]
  const availableVariants = catalog?.data?.variants.filter((variant) => variant.stock > 0) ?? []
  const selectedVariant = availableVariants.find((variant) => variant.id === variantId)
  const units = Number(quantity)
  const exceedsStock = !!selectedVariant && units > selectedVariant.stock
  const finalAmount = mode.id === 'income' ? units * (selectedProduct?.price ?? 0) : Number(amount) || 0
  const accountField = <label>Cuenta<select name="account" defaultValue="Efectivo"><option>Efectivo</option><option>Nequi</option><option>Banco</option></select></label>
  const dateField = <label>Fecha<input name="date" type="date" defaultValue={defaultDate} required /></label>
  const amountField = (label: string) => <label>{label}<input name="amount" type="number" min="0.01" step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
  const quantityField = (max?: number) => <label>Cantidad<input name="quantity" type="number" min="1" max={max} step="1" required value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>

  const reloadCatalog = () => {
    setCatalog(null)
    setLoadAttempt((current) => current + 1)
  }
  const close = () => { if (!pending.current) onClose() }
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pending.current || (special && (!selectedVariant || exceedsStock))) return
    const form = new FormData(event.currentTarget)
    pending.current = true
    setSaving(true)
    setSubmitError('')
    try {
      const error = await onSubmit(form)
      if (error) {
        setSubmitError(error)
        if (special && /stock insuficiente/i.test(error)) reloadCatalog()
      } else onClose()
    } catch {
      setSubmitError('No se pudo guardar la operación. Comprueba tu conexión y revisa los movimientos antes de volver a intentarlo.')
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  return <div className="modal-backdrop transaction-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) close() }}>
    <section className="modal transaction-modal" role="dialog" aria-modal="true" aria-labelledby="transaction-title" onKeyDown={(event) => { if (event.key === 'Escape') close() }}>
      <div className="modal-heading">
        <div><p className="eyebrow">NUEVO MOVIMIENTO</p><h2 id="transaction-title">Registrar operación</h2></div>
        <button type="button" className="close-button" onClick={close} disabled={saving} aria-label="Cerrar"><X size={18} /></button>
      </div>
      <form onSubmit={submit}>
        <input type="hidden" name="mode" value={mode.id} />
        <fieldset className="transaction-fieldset" disabled={saving}>
          <div className={`mode-toggle ${expense ? 'expense' : ''}`} role="group" aria-label="Tipo de operación">
            <span className="mode-toggle-indicator" style={{ transform: `translateX(${modeIndex * 100}%)` }} />
            {modes.map((item, index) => <button type="button" key={item.id} className={index === modeIndex ? 'active' : ''} aria-pressed={index === modeIndex} onClick={() => {
              if (index === modeIndex) return
              setModeIndex(index)
              setQuantity('1')
              setAmount('')
              setSubmitError('')
              setCatalog(null)
            }}>{item.label}</button>)}
          </div>
          <div className={`transaction-fields mode-${mode.id}`} key={mode.id}>
            {expense ? <>
              <input type="hidden" name="quantity" value="1" />
              <input type="hidden" name="account" value="Efectivo" />
              <div className="form-row"><label>Descripción<input name="title" required placeholder="¿En qué se gastó?" /></label>{dateField}</div>
              <div className="form-row">{amountField('Monto')}<label>Proveedor<input name="client" placeholder="Nombre del proveedor" /></label></div>
              <label>Categoría<select name="category" defaultValue="Gastos"><option>Gastos</option><option>Compras</option><option>Servicios</option><option>Marketing</option></select></label>
            </> : <>
              <div className="form-row"><label>Cliente<input name="client" required placeholder="Nombre del cliente" /></label>{dateField}</div>
              {special ? <>
                <label>Camiseta (referencia, talla y color)
                  <select name="variantId" required disabled={!availableVariants.length} value={selectedVariant?.id ?? ''} onChange={(event) => { setVariantId(event.target.value); setQuantity('1') }}>
                    <option value="">Selecciona una variante</option>
                    {catalog?.data?.references.map((reference) => {
                      const variants = availableVariants.filter((variant) => variant.reference_id === reference.id)
                      return variants.length > 0 && <optgroup key={reference.id} label={reference.name}>
                        {variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.size} · {variant.color?.name ?? 'Sin color'} · {variant.stock} disponibles</option>)}
                      </optgroup>
                    })}
                  </select>
                </label>
                {!supabase ? <p className="transaction-warning">El inventario especial requiere una conexión con Supabase.</p>
                  : !catalog ? <p role="status">Cargando inventario de camisetas…</p>
                  : catalog.error ? <div className="transaction-warning"><p role="alert">{catalog.error}</p><button className="cancel-button" type="button" onClick={reloadCatalog}>Reintentar</button></div>
                  : !availableVariants.length ? <p className="transaction-warning">No hay camisetas con stock disponible en este proyecto.</p> : null}
                <div className="form-row">{quantityField(selectedVariant?.stock)}{amountField('Monto total de la venta')}</div>
                {exceedsStock && <p className="transaction-warning" role="alert">Stock insuficiente. Disponible: {selectedVariant.stock} unidades.</p>}
                {accountField}
              </> : <>
                <div className="form-row">
                  <label>Producto<select name="productId" required value={selectedProduct?.id ?? ''} onChange={(event) => setProductId(event.target.value)} disabled={!products.length}>{products.map((product) => <option value={product.id} key={product.id}>{product.name} · {product.sku} · {formatAmount(product.price)}</option>)}</select></label>
                  {quantityField()}
                </div>
                {!products.length && <p className="transaction-warning">Primero agrega un producto en Inventario para registrar un ingreso.</p>}
                <div className="form-row"><label>Categoría<select name="category" defaultValue="Ventas"><option>Ventas</option><option>Servicios</option><option>Marketing</option></select></label>{accountField}</div>
                {mode.id === 'simpleIncome' && amountField('Monto final')}
              </>}
            </>}
            <div className="transaction-preview" aria-live="polite">
              <span>{mode.preview}</span><strong className={expense ? 'amount-expense' : 'amount-income'}>{expense ? '-' : '+'}{formatAmount(finalAmount)}</strong>
              {mode.id === 'income' && selectedProduct && <small>{units} × {formatAmount(selectedProduct.price)} por unidad · respeta el stock</small>}
              {mode.id === 'simpleIncome' && <small>El monto que escribas es el valor final; no se multiplica por la cantidad.</small>}
              {special && <small>El monto es el total cobrado. Al guardar se registrará una salida de la cantidad indicada en el inventario de camisetas.</small>}
              {expense && <small>Este valor se registrará como gasto.</small>}
            </div>
            {submitError && <p className="transaction-warning" role="alert">{submitError}</p>}
          </div>
          <div className="modal-actions">
            <button type="button" className="cancel-button" onClick={close}>Cancelar</button>
            <button type="submit" className="primary-button" disabled={saving || (!expense && (special ? !selectedVariant || exceedsStock : !selectedProduct))}>{saving ? 'Guardando…' : mode.submit}</button>
          </div>
        </fieldset>
      </form>
    </section>
  </div>
}
