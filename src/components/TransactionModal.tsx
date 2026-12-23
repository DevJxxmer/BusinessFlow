import { useEffect, useRef, useState, type FormEvent } from 'react'
import { X, Plus, Minus } from 'lucide-react'
import { getShirtReferenceStock, supabase } from '../lib/supabase'

const modes = [
  { id: 'income', label: 'Ingreso', preview: 'Valor final calculado', submit: 'Guardar ingreso' },
  { id: 'simpleIncome', label: 'Ingreso simple', preview: 'Monto final (manual)', submit: 'Guardar ingreso simple' },
  { id: 'specialIncome', label: 'Ingreso especial', preview: 'Monto total de la venta', submit: 'Guardar venta especial' },
  { id: 'expense', label: 'Gasto', preview: 'Monto del gasto', submit: 'Guardar gasto' },
] as const

type ShirtCatalog = NonNullable<Awaited<ReturnType<typeof getShirtReferenceStock>>['data']>
type CatalogState = { data: ShirtCatalog; error?: never } | { data?: never; error: string } | null

type ProductVariant = { id: string; color: string; price: number; sku: string }

type ProductWithVariants = {
  id: string
  name: string
  sku: string
  price: number
  hasVariants?: boolean
  variantType?: 'color' | null
  variants?: ProductVariant[]
}

type SaleItem = {
  id: string
  productId: string
  variantId?: string | null
  variantColor?: string | null
  name: string
  sku: string
  quantity: number
  price: number
}

type SaleItemRowProps = { item: SaleItem; formatAmount: (amount: number) => string; onRemove: (id: string) => void; onChangeQuantity: (id: string, delta: number) => void }

function SaleItemRow({ item, formatAmount, onRemove, onChangeQuantity }: SaleItemRowProps) {
  return (
    <tr key={item.id} className="sale-item-row">
      <td className="product-cell">{item.name}{item.variantColor ? ` · ${item.variantColor}` : ''}</td>
      <td className="align-right">{item.sku}</td>
      <td className="align-right">{item.quantity}</td>
      <td className="align-right">{formatAmount(item.price)}</td>
      <td className="align-right subtotal-cell">{formatAmount(item.quantity * item.price)}</td>
      <td className="align-right">
        <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
          <button type="button" className="icon-button" onClick={() => onChangeQuantity(item.id, -1)} aria-label="Restar cantidad"><Minus size={12} /></button>
          <button type="button" className="icon-button danger" onClick={() => onRemove(item.id)} aria-label="Quitar producto de la venta"><X size={12} /></button>
        </div>
      </td>
    </tr>
  )
}

type Props = {
  projectId: string
  products: ProductWithVariants[]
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
  const income = mode.id === 'income'
  const simpleIncome = mode.id === 'simpleIncome'
  const canAddItems = income || simpleIncome
  const [catalog, setCatalog] = useState<CatalogState>(null)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [productId, setProductId] = useState('')
  const [variantId, setVariantId] = useState('')
  const [selectedVariantId, setSelectedVariantId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [amount, setAmount] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saleItems, setSaleItems] = useState<SaleItem[]>([])
  const [specialShirtItems, setSpecialShirtItems] = useState<{ id: string; variantId: string; quantity: number; amount: number }[]>([])
  const sortedProducts = products.slice().sort((a, b) => {
    const skuCmp = a.sku.localeCompare(b.sku, undefined, { numeric: true, sensitivity: 'base' })
    if (skuCmp !== 0) return skuCmp
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  })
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
  const productVariant = selectedProduct.variants?.find((v) => v.id === selectedVariantId)
  const units = Number(quantity)
  const exceedsStock = !!selectedVariant && units > selectedVariant.stock
  const itemsTotal = saleItems.reduce((sum, item) => sum + item.quantity * item.price, 0)
  const itemPrice = productVariant?.price ?? selectedProduct.price
  const amountValue = Number(amount)
  const specialTotal = specialShirtItems.reduce((sum, item) => sum + item.amount, 0)
  const finalAmount = income ? itemsTotal : simpleIncome ? amountValue || 0 : special ? specialTotal : units * itemPrice
  const accountField = <label>Cuenta<select name="account" defaultValue="Efectivo"><option>Efectivo</option><option>Nequi</option><option>Banco</option></select></label>
  const dateField = <label>Fecha<input name="date" type="date" defaultValue={defaultDate} required /></label>
  const amountField = (label: string) => <label>{label}<input name="amount" type="number" min="0.01" step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
  const quantityField = (max?: number) => <label>Cantidad<input name="quantity" type="number" min="1" max={max} step="1" required value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>

  const reloadCatalog = () => {
    setCatalog(null)
    setLoadAttempt((current) => current + 1)
  }
  const close = () => { if (!pending.current) onClose() }

  const addSaleItem = () => {
    if (!selectedProduct) return
    const qty = Math.max(1, units)
    if (income && qty > ((selectedProduct as any).stock ?? Infinity)) return
    // Si el producto tiene variantes, es obligatorio seleccionar una
    if (selectedProduct.hasVariants && selectedProduct.variants && selectedProduct.variants.length > 0 && !productVariant) return

    const variantIdToStore = productVariant?.id ?? null
    const variantColorToStore = productVariant?.color ?? null
    const itemSku = productVariant?.sku ?? selectedProduct.sku
    const itemPrice = productVariant?.price ?? selectedProduct.price

    const exists = saleItems.find((item) => item.productId === selectedProduct.id && item.variantId === variantIdToStore)
    if (exists) {
      setSaleItems(saleItems.map((item) => item.productId === selectedProduct.id && item.variantId === variantIdToStore ? { ...item, quantity: item.quantity + qty } : item))
    } else {
      setSaleItems([...saleItems, { id: `item-${Date.now()}`, productId: selectedProduct.id, variantId: variantIdToStore, variantColor: variantColorToStore, name: selectedProduct.name, sku: itemSku, quantity: qty, price: itemPrice }])
    }
    setQuantity('1')
    setSelectedVariantId('')
  }

  const removeSaleItem = (id: string) => {
    setSaleItems(saleItems.filter((item) => item.id !== id))
  }

  const changeItemQuantity = (id: string, delta: number) => {
    setSaleItems(saleItems.map((item) => {
      if (item.id !== id) return item
      const next = Math.max(1, item.quantity + delta)
      return { ...item, quantity: next }
    }))
  }

  const addShirtSaleItem = () => {
    if (!selectedVariant) return
    const qty = Math.max(1, units)
    if (qty > selectedVariant.stock) return
    const amt = Number(amount)
    if (!amt || amt <= 0) return

    const exists = specialShirtItems.find((item) => item.variantId === selectedVariant.id)
    if (exists) {
      setSpecialShirtItems(specialShirtItems.map((item) =>
        item.variantId === selectedVariant.id ? { ...item, quantity: item.quantity + qty, amount: item.amount + amt } : item
      ))
    } else {
      setSpecialShirtItems([...specialShirtItems, { id: `shirt-item-${Date.now()}`, variantId: selectedVariant.id, quantity: qty, amount: amt }])
    }
    setQuantity('1')
    setAmount('')
    setSelectedVariantId('')
  }

  const removeShirtSaleItem = (id: string) => {
    setSpecialShirtItems(specialShirtItems.filter((item) => item.id !== id))
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pending.current) return
    if (special && specialShirtItems.length === 0) { setSubmitError('Agrega al menos una camiseta al ingreso.'); return }
    if (simpleIncome && (!amountValue || amountValue <= 0)) { setSubmitError('Ingresa un monto final válido.'); return }
    const form = new FormData(event.currentTarget)
    pending.current = true
    setSaving(true)
    setSubmitError('')
    try {
      if ((income || simpleIncome) && saleItems.length > 0) {
        form.append('compoundItems', JSON.stringify(saleItems))
      }
      if (special && specialShirtItems.length > 0) {
        form.append('specialShirtItems', JSON.stringify(specialShirtItems))
      }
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

  // Variables para mantener el JSX limpio y evitar expresiones complejas inline
  const hasProducts = products.length > 0
  const isSameProductInList = saleItems.some((i) => i.productId === selectedProduct.id && (!selectedProduct.hasVariants || !selectedProduct.variants || selectedProduct.variants.length === 0 || saleItems.find((ii) => ii.productId === selectedProduct.id && ii.variantId === (selectedProduct.variants?.find((v) => v.id === selectedVariantId)?.id ?? null))))
  const variantRequired = selectedProduct.hasVariants && selectedProduct.variants && selectedProduct.variants.length > 0 && !productVariant
  const addButtonDisabled = !hasProducts || (!canAddItems && saleItems.length > 0) || (canAddItems && isSameProductInList) || variantRequired
  const submitDisabled = saving || (!expense && (special ? specialShirtItems.length === 0 : (income || simpleIncome) ? saleItems.length === 0 : (!amountValue || amountValue <= 0 || !selectedProduct)))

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
              setSaleItems([])
              setSelectedVariantId('')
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
                <div className="form-row">
                  <label>Camiseta (referencia, talla y color)
                    <select value={selectedVariant?.id ?? ''} onChange={(event) => { setVariantId(event.target.value); setQuantity('1') }}>
                      <option value="">Selecciona una variante</option>
                      {catalog?.data?.references.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })).map((reference) => {
                        const variants = availableVariants.filter((variant) => variant.reference_id === reference.id).slice().sort((a, b) => {
                          const sizeCmp = (a.size ?? '').localeCompare(b.size ?? '', undefined, { numeric: true, sensitivity: 'base' })
                          if (sizeCmp !== 0) return sizeCmp
                          return (a.color?.name ?? '').localeCompare(b.color?.name ?? '', undefined, { sensitivity: 'base' })
                        })
                        return variants.length > 0 && <optgroup key={reference.id} label={reference.name}>
                          {variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.size} · {variant.color?.name ?? 'Sin color'} · {variant.stock} disponibles</option>)}
                        </optgroup>
                      })}
                    </select>
                  </label>
                  {quantityField(selectedVariant?.stock)}
                  {amountField('Monto')}
                  <button type="button" className="add-sale-item-button" onClick={addShirtSaleItem} disabled={!selectedVariant || exceedsStock || !amount || Number(amount) <= 0} aria-label="Agregar camiseta al ingreso"><Plus size={14} /></button>
                </div>
                {!supabase ? <p className="transaction-warning">El inventario especial requiere una conexión con Supabase.</p>
                  : !catalog ? <p role="status">Cargando inventario de camisetas…</p>
                  : catalog.error ? <div className="transaction-warning"><p role="alert">{catalog.error}</p><button className="cancel-button" type="button" onClick={reloadCatalog}>Reintentar</button></div>
                  : !availableVariants.length ? <p className="transaction-warning">No hay camisetas con stock disponible en este proyecto.</p> : null}
                {exceedsStock && <p className="transaction-warning" role="alert">Stock insuficiente. Disponible: {selectedVariant.stock} unidades.</p>}
                {specialShirtItems.length > 0 && <>
                  <div className="sale-items-list">
                    <p className="sale-items-label">Camisetas del ingreso ({specialShirtItems.reduce((sum, i) => sum + i.quantity, 0)} ud.)</p>
                    <table className="sale-items-table">
                      <thead>
                        <tr><th>Camiseta</th><th className="align-right">Cant.</th><th className="align-right">Monto</th><th className="align-right"></th></tr>
                      </thead>
                      <tbody>
                        {specialShirtItems.map((item) => {
                          const variant = availableVariants.find((v) => v.id === item.variantId)
                          return (
                            <tr key={item.id} className="sale-item-row">
                              <td className="product-cell">{variant ? `${variant.size} · ${variant.color?.name ?? 'Sin color'}` : 'Camiseta'}</td>
                              <td className="align-right">{item.quantity}</td>
                              <td className="align-right">{formatAmount(item.amount)}</td>
                              <td className="align-right"><button type="button" className="icon-button danger" onClick={() => removeShirtSaleItem(item.id)} aria-label="Quitar camiseta del ingreso"><X size={12} /></button></td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                    <div className="sale-items-total">
                      <span>Total del ingreso especial</span>
                      <strong>{formatAmount(specialShirtItems.reduce((sum, i) => sum + i.amount, 0))}</strong>
                    </div>
                  </div>
                </>}
                {accountField}
              </> : <>
                <div className="form-row">
                  <label>Producto<select name="productId" required value={selectedProduct?.id ?? ''} onChange={(event) => { setProductId(event.target.value); setSelectedVariantId('') }} disabled={!hasProducts}>{sortedProducts.map((product) => <option value={product.id} key={product.id}>{product.name} · {product.sku} · {formatAmount(product.price)}</option>)}</select></label>
                  {selectedProduct.hasVariants && selectedProduct.variants && selectedProduct.variants.length > 0 && <>
                    <label>Variante
                      <select value={selectedVariantId} onChange={(event) => setSelectedVariantId(event.target.value)}>
                        <option value="">Selecciona una variante</option>
                        {selectedProduct.variants.slice().sort((a, b) => a.color.localeCompare(b.color, undefined, { sensitivity: 'base' })).map((v) => <option key={v.id} value={v.id}>{v.color} · {formatAmount(v.price)}</option>)}
                      </select>
                    </label>
                  </>}
                  {quantityField()}
                  <button type="button" className="add-sale-item-button" onClick={addSaleItem} disabled={addButtonDisabled} aria-label="Agregar producto a la venta"><Plus size={14} /></button>
                </div>
                {!hasProducts && <p className="transaction-warning">Primero agrega un producto en Inventario para registrar un ingreso.</p>}
                {saleItems.length > 0 && <>
                  <div className="sale-items-list">
                    <p className="sale-items-label">Productos de la venta ({saleItems.length})</p>
                    <table className="sale-items-table">
                      <thead>
                        <tr><th>Producto</th><th className="align-right">SKU</th><th className="align-right">Cant.</th><th className="align-right">Precio unit.</th><th className="align-right">Subtotal</th><th className="align-right"></th></tr>
                      </thead>
                      <tbody>
                        {saleItems.map((item) => (
                          <SaleItemRow key={item.id} item={item} formatAmount={formatAmount} onRemove={removeSaleItem} onChangeQuantity={changeItemQuantity} />
                        ))}
                      </tbody>
                    </table>
                    <div className="sale-items-total">
                      <span>Total de productos</span>
                      <strong>{formatAmount(itemsTotal)}</strong>
                    </div>
                    {income && <p className="transaction-hint">Venta con {saleItems.length} producto{saleItems.length === 1 ? '' : 's'}. {saleItems.length >= 2 ? 'Se registrará como venta compuesta.' : ''}</p>}
                    {simpleIncome && <p className="transaction-hint">Se registrarán {saleItems.length} producto{saleItems.length === 1 ? '' : 's'} con el monto final que escribas abajo.</p>}
                  </div>
                </>}
                <div className="form-row"><label>Categoría<select name="category" defaultValue="Ventas"><option>Ventas</option><option>Servicios</option><option>Marketing</option></select></label>{accountField}</div>
                {simpleIncome && amountField('Monto final')}
              </>}
            </>}
            <div className="transaction-preview" aria-live="polite">
              <span>{mode.preview}</span><strong className={expense ? 'amount-expense' : 'amount-income'}>{expense ? '-' : '+'}{formatAmount(finalAmount)}</strong>
              {mode.id === 'income' && saleItems.length > 0 && <small>{saleItems.map(i => i.quantity + '× ' + i.name + (i.variantColor ? ' (' + i.variantColor + ')' : '')).join(' + ')} · total calculado</small>}
              {mode.id === 'income' && selectedProduct && saleItems.length === 0 && <small>{units} × {formatAmount(itemPrice)} por unidad · respeta el stock</small>}
              {simpleIncome && saleItems.length > 0 && <small>{saleItems.map(i => i.quantity + '× ' + i.name + (i.variantColor ? ' (' + i.variantColor + ')' : '')).join(' + ')} · monto manual al guardar</small>}
              {simpleIncome && saleItems.length === 0 && <small>Selecciona productos y agrégalos con "+". El monto final se escribe manualmente.</small>}
              {mode.id === 'simpleIncome' && <small>El monto que escribas es el valor final; no se multiplica por la cantidad.</small>}
              {special && specialShirtItems.length > 0 && <small>{specialShirtItems.map(i => `${i.quantity}× ${availableVariants.find((v) => v.id === i.variantId)?.size ?? ''}`).join(' + ')} · total {formatAmount(specialTotal)}</small>}
              {special && specialShirtItems.length === 0 && <small>Selecciona una camiseta, cantidad y monto, luego agrégala con "+".</small>}
              {expense && <small>Este valor se registrará como gasto.</small>}
            </div>
            {submitError && <p className="transaction-warning" role="alert">{submitError}</p>}
          </div>
          <div className="modal-actions">
            <button type="button" className="cancel-button" onClick={close}>Cancelar</button>
            <button type="submit" className="primary-button" disabled={submitDisabled}>{saving ? 'Guardando…' : mode.submit}</button>
          </div>
        </fieldset>
      </form>
    </section>
  </div>
}
