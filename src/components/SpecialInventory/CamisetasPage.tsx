import { ShirtModalFrame } from './ShirtModalFrame'
import { useEffect, useState, useMemo } from 'react'
import { ChevronDown, Plus, Edit3, Trash2, Search, Minus, SlidersHorizontal, MoreVertical, History, Package, Upload, CheckCircle, X, Save, Shirt, Palette, Layers, List, LayoutGrid, Check, AlertTriangle, Ban, Settings, Settings2 } from 'lucide-react'
import {
  getShirtReferences,
  createShirtReference,
  updateShirtReference,
  deleteShirtReference,
  getShirtColors,
  createShirtColor,
  updateShirtColor,
  deleteShirtColor,
  getShirtVariants,
  getShirtSizes,
  importShirtSizes,
  saveShirtSize,
  deleteShirtSize,
  createShirtVariant,
  deleteShirtVariant,
  getShirtMovements,
  applyShirtMovements,
  type ShirtMovement,
  type ShirtMovementInput,
  type ShirtReference,
  type ShirtColor,
  type ShirtVariant,
  type ShirtSize,
} from '../../lib/supabase'
import { ShirtSizeRow } from './ShirtSizeRow'
import { ShirtInventorySummary } from './ShirtInventorySummary'
import { DEFAULT_SHIRT_COLOR, SHIRT_HEX_PATTERN, ShirtColorFields, ShirtColorForm } from './ShirtColorForm'
import './CamisetasPage.css'

export type Color = { id: string; name: string; hex: string; quantity: number }
export type Talla = { id: string; name: string; colores: Color[] }
export type CamisetaRef = { id: string; name: string; description: string; tallas: Talla[] }

const STOCK_LEGEND = [
  { label: 'Disponible (> 5)', icon: Check, tone: 'good' },
  { label: 'Stock bajo (1–5)', icon: AlertTriangle, tone: 'warning' },
  { label: 'Agotado (0)', icon: Ban, tone: 'critical' },
]

interface CamisetasPageProps {
  projectId: string
  name?: string
  inventoryId?: string
  onRename?: (id: string, name: string) => Promise<void>
}

export function CamisetasPage({ projectId, name, inventoryId, onRename }: CamisetasPageProps) {
  return <CamisetasWorkspace key={`${projectId}-${inventoryId ?? 'camisetas'}`} projectId={projectId} name={name} inventoryId={inventoryId} onRename={onRename} />
}

function CamisetasWorkspace({ projectId, name: inventoryNameProp, inventoryId, onRename }: CamisetasPageProps) {
  const [references, setReferences] = useState<ShirtReference[]>([])
  const [colors, setColors] = useState<ShirtColor[]>([])
  const [variants, setVariants] = useState<ShirtVariant[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [retry, setRetry] = useState(0)
  const [movementVariant, setMovementVariant] = useState<string | null>(null)
  const [movementType, setMovementType] = useState<ShirtMovement['type']>('entry')
  const [movementQuantity, setMovementQuantity] = useState('')
  const [movementReason, setMovementReason] = useState('')
  const [movementError, setMovementError] = useState('')
  const [savingMovement, setSavingMovement] = useState(false)
  const [history, setHistory] = useState<ShirtMovement[] | null>(null)
  const [historyError, setHistoryError] = useState('')
  const [expandedRef, setExpandedRef] = useState<string | null>(null)
  const [searchRef, setSearchRef] = useState('')
  const [showCreateRef, setShowCreateRef] = useState(false)
  const [newRefName, setNewRefName] = useState('')
  const [newRefDesc, setNewRefDesc] = useState('')
  const [editingRef, setEditingRef] = useState<ShirtReference | null>(null)
  const [editRefName, setEditRefName] = useState('')
  const [editRefDesc, setEditRefDesc] = useState('')

  const [showBulkPicker, setShowBulkPicker] = useState(false)
  const [bulkPick, setBulkPick] = useState('')
  const [showColorCatalog, setShowColorCatalog] = useState(false)
  const [view, setView] = useState<'list' | 'grid'>('list')
  const [bulkEntryRef, setBulkEntryRef] = useState<ShirtReference | null>(null)
  const [bulkEntryData, setBulkEntryData] = useState<Record<string, Record<string, number>>>({})
  const [editingColor, setEditingColor] = useState<ShirtColor | 'new' | null>(null)
  const [colorError, setColorError] = useState('')
  const [savingColor, setSavingColor] = useState(false)
  const [assignColor, setAssignColor] = useState<{ refId: string; size: string } | null>(null)
  const [assignedColorId, setAssignedColorId] = useState('')
  const [assignError, setAssignError] = useState('')
  const [savingAssignment, setSavingAssignment] = useState(false)
  const [editColorName, setEditColorName] = useState('')
  const [editColorHex, setEditColorHex] = useState('')
  const [sortBy, setSortBy] = useState<'name' | 'colors' | 'stock'>('name')
  const [target, setTarget] = useState<{ refId: string; action: ShirtMovement['type'] | 'color' } | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all')
  const [sizes, setSizes] = useState<ShirtSize[]>([])
  const [editingSizesRef, setEditingSizesRef] = useState<string | null>(null)
  const [editingSize, setEditingSize] = useState<string | null>(null)
  const [newSizeName, setNewSizeName] = useState('')
  const [sizeError, setSizeError] = useState('')
  const [savingSize, setSavingSize] = useState(false)
  const [referenceError, setReferenceError] = useState('')
  const [inventoryName, setInventoryName] = useState(inventoryNameProp ?? 'Camisetas')
  const [showRenameInventory, setShowRenameInventory] = useState(false)
  const [renameInventoryName, setRenameInventoryName] = useState('')

  useEffect(() => {
    setInventoryName(inventoryNameProp ?? 'Camisetas')
  }, [inventoryNameProp])

  function openSizesEditor(ref: ShirtReference) {
    setEditingSizesRef(ref.id)
    setEditingSize(null)
    setNewSizeName('')
    setSizeError('')
  }

  async function submitSize(e: React.FormEvent) {
    e.preventDefault()
    if (!editingSizesRef || savingSize) return
    const name = newSizeName.trim().toUpperCase()
    if (!name) return
    if (name !== editingSize && sizes.some(size => size.reference_id === editingSizesRef && size.name === name)) {
      setSizeError('Esta talla ya existe en la referencia.')
      return
    }
    setSizeError('')
    setSavingSize(true)
    try {
      const { data, error } = await saveShirtSize(editingSizesRef, name, editingSize ?? undefined)
      if (error || !data) {
        setSizeError(error && 'code' in error && error.code === '23505' ? 'Esta talla ya existe en la referencia.' : 'No se pudo guardar la talla.')
        return
      }
      setSizes(prev => [...prev.filter(size => size.reference_id !== editingSizesRef || size.name !== editingSize), data])
      if (editingSize) setVariants(prev => prev.map(variant => variant.reference_id === editingSizesRef && variant.size === editingSize ? { ...variant, size: name } : variant))
      setEditingSize(null)
      setNewSizeName('')
    } finally {
      setSavingSize(false)
    }
  }

  async function removeSize(refId: string, name: string) {
    if (savingSize || !window.confirm(`¿Eliminar la talla ${name}? Si tiene variantes, quita primero sus colores.`)) return
    setSizeError('')
    setSavingSize(true)
    try {
      const { error } = await deleteShirtSize(refId, name)
      if (error) {
        setSizeError('code' in error && error.code === '23503' ? 'Quita los colores de esta talla antes de eliminarla.' : 'No se pudo eliminar la talla.')
        return
      }
      setSizes(prev => prev.filter(size => size.reference_id !== refId || size.name !== name))
      if (editingSize === name) { setEditingSize(null); setNewSizeName('') }
    } finally {
      setSavingSize(false)
    }
  }

  useEffect(() => {
    let active = true
    async function loadData() {
      setLoading(true)
      setLoadError('')
      try {
        const [refsRes, colorsRes] = await Promise.all([
          getShirtReferences(projectId),
          getShirtColors(projectId),
        ])
        if (!refsRes.data || !colorsRes.data) {
          const error = refsRes.error ?? colorsRes.error
          const code = error && 'code' in error ? error.code : undefined
          throw new Error(code === 'PGRST205' || code === '42P01'
            ? 'Faltan las tablas de Camisetas. Aplica las migraciones pendientes en Supabase y vuelve a intentarlo.'
            : `No se pudieron cargar las referencias o los colores.${code ? ` Código: ${code}.` : ''}`)
        }
        if (!active) return
        const referenceIds = refsRes.data.map(ref => ref.id)
        await migrateLocalSizes(projectId, referenceIds)
        const [sizesRes, results] = await Promise.all([
          getShirtSizes(referenceIds),
          Promise.all(referenceIds.map(getShirtVariants)),
        ])
        if (!sizesRes.data || results.some(result => result.error)) throw new Error('No se pudieron cargar las tallas o las existencias.')
        if (!active) return
        setReferences(refsRes.data)
        setColors(colorsRes.data)
        setSizes(sizesRes.data)
        setVariants(results.flatMap(result => result.data ?? []))
      } catch (error) {
        if (active) setLoadError(error instanceof Error ? error.message : 'No se pudo cargar el inventario.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadData()
    return () => { active = false }
  }, [projectId, retry])

  const colorsById = useMemo(() => new Map(colors.map(color => [color.id, color])), [colors])

  function getFilteredRefs() {
    let result = references.filter(ref =>
      ref.name.toLowerCase().includes(searchRef.toLowerCase()) ||
      (ref.description?.toLowerCase().includes(searchRef.toLowerCase()) ?? false)
    )

    // Filtrar por stock
    if (stockFilter !== 'all') {
      result = result.filter(ref => {
        const { tallas } = getRefData(ref.id)
        const hasLow = tallas.some(t => t.colors.some(c => c.stock > 0 && c.stock <= 5))
        const hasOut = tallas.some(t => t.colors.some(c => c.stock === 0))
        return stockFilter === 'low' ? hasLow : hasOut
      })
    }

    // Ordenar
    result.sort((a, b) => {
      const { totalColors: colorsA, totalStock: stockA } = getRefData(a.id)
      const { totalColors: colorsB, totalStock: stockB } = getRefData(b.id)

      let valA: number, valB: number
      if (sortBy === 'name') return a.name.localeCompare(b.name, 'es', { numeric: true, sensitivity: 'base' }) * (sortDir === 'asc' ? 1 : -1)
      if (sortBy === 'colors') { valA = colorsA; valB = colorsB }
      else { valA = stockA; valB = stockB }

      if (valA < valB) return sortDir === 'asc' ? -1 : 1
      if (valA > valB) return sortDir === 'asc' ? 1 : -1
      return 0
    })

    return result
  }

  const filteredRefs = getFilteredRefs()
  const selectedVariant = variants.find(variant => variant.id === movementVariant)
  const selectedColor = selectedVariant && colorsById.get(selectedVariant.color_id)

  function getTallasForRef(refId: string): string[] {
    return sizes.filter(size => size.reference_id === refId)
      .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name, 'es', { numeric: true }))
      .map(size => size.name)
  }

  function getRefData(refId: string): {
    tallas: Array<{ size: string; colors: Array<{ color: ShirtColor; stock: number; variantId: string }>; total: number }>
    totalColors: number
    totalStock: number
  } {
    const refVariants = variants.filter(v => v.reference_id === refId)
    const tallasMap = new Map<string, { size: string; colors: Array<{ color: ShirtColor; stock: number; variantId: string }> }>()

    getTallasForRef(refId).forEach(size => {
      const sizeVariants = refVariants.filter(v => v.size === size)
      tallasMap.set(size, {
        size,
        colors: sizeVariants.flatMap(v => {
          const color = colorsById.get(v.color_id)
          return color ? [{ color, stock: v.stock, variantId: v.id }] : []
        }),
      })
    })

    const tallas = Array.from(tallasMap.values()).map(t => ({
      ...t,
      total: t.colors.reduce((sum, c) => sum + c.stock, 0),
    }))

    const totalColors = new Set(refVariants.map(v => v.color_id)).size
    const totalStock = refVariants.reduce((sum, v) => sum + v.stock, 0)

    return { tallas, totalColors, totalStock }
  }

  async function handleCreateRef(e: React.FormEvent) {
    e.preventDefault()
    if (!newRefName.trim()) return
    setReferenceError('')
    const { data, error } = await createShirtReference(projectId, { name: newRefName.trim(), description: newRefDesc.trim() })
    if (error || !data) {
      setReferenceError(error && 'code' in error && error.code === '23505' ? 'Ya existe una referencia con ese nombre.' : 'No se pudo crear la referencia.')
      return
    }
    setShowCreateRef(false)
    setNewRefName('')
    setNewRefDesc('')
    setExpandedRef(data.id)
    setRetry(count => count + 1)
  }

  async function handleUpdateRef(e: React.FormEvent) {
    e.preventDefault()
    if (!editingRef || !editRefName.trim()) return
    setReferenceError('')
    const { data, error } = await updateShirtReference(editingRef.id, { name: editRefName.trim(), description: editRefDesc.trim() })
    if (error || !data) {
      setReferenceError(error && 'code' in error && error.code === '23505' ? 'Ya existe una referencia con ese nombre.' : 'No se pudo guardar la referencia.')
      return
    }
    setReferences(prev => prev.map(r => r.id === editingRef.id ? data : r))
    setEditingRef(null)
  }

  async function handleRenameInventory(e: React.FormEvent) {
    e.preventDefault()
    const name = renameInventoryName.trim()
    if (!name) return
    if (inventoryId && onRename) { await onRename(inventoryId, name); setShowRenameInventory(false); return }
    setInventoryName(name)
    setShowRenameInventory(false)
  }

  async function handleDeleteRef(ref: ShirtReference) {
    if (!window.confirm(`¿Eliminar la referencia "${ref.name}"? Se borrarán sus tallas, variantes y movimientos.`)) return
    setReferenceError('')
    const { error } = await deleteShirtReference(ref.id)
    if (error) { setReferenceError('No se pudo eliminar la referencia.'); return }
    setReferences(prev => prev.filter(r => r.id !== ref.id))
    setSizes(prev => prev.filter(size => size.reference_id !== ref.id))
    setVariants(prev => prev.filter(variant => variant.reference_id !== ref.id))
    if (expandedRef === ref.id) setExpandedRef(null)
  }

  function openAssignment(refId: string, size: string) {
    setAssignColor({ refId, size })
    setAssignedColorId('')
    setAssignError('')
  }

  async function submitAssignment(e: React.FormEvent) {
    e.preventDefault()
    if (!assignColor || !assignedColorId || savingAssignment) return
    setAssignError('')
    setSavingAssignment(true)
    try {
      const { data, error } = await createShirtVariant({ reference_id: assignColor.refId, size: assignColor.size, color_id: assignedColorId })
      if (error || !data) {
        setAssignError(error && 'code' in error && error.code === '23505' ? 'Este color ya está en la talla.' : 'No se pudo agregar el color.')
        return
      }
      setVariants(prev => [...prev, data])
      setAssignColor(null)
    } finally {
      setSavingAssignment(false)
    }
  }

  async function handleRemoveColor(variantId: string) {
    if (!window.confirm('¿Quitar este color de esta talla? Se eliminarán las existencias y el historial de esta variante.')) return
    const res = await deleteShirtVariant(variantId)
    if (res.error) {
      setMovementError(res.error.message)
      return false
    }
    setVariants(prev => prev.filter(v => v.id !== variantId))
    return true
  }

  async function saveMovements(movements: ShirtMovementInput[]) {
    if (savingMovement) return false
    setMovementError('')
    if (!movements.length || movements.some(({ quantity }) => !Number.isInteger(quantity) || quantity === 0 || Math.abs(quantity) > 2147483647)) {
      setMovementError('Indica al menos una cantidad entera válida y distinta de cero.')
      return false
    }
    setSavingMovement(true)
    try {
      const { data, error } = await applyShirtMovements(projectId, movements)
      if (error) throw new Error(error.message)
      if (!data) throw new Error('No se recibió el saldo actualizado.')
      const balances = new Map(data.map(row => [row.variant_id, row.stock]))
      setVariants(prev => prev.map(variant => {
        const stock = balances.get(variant.id)
        return stock === undefined ? variant : { ...variant, stock }
      }))
      return true
    } catch (error) {
      setMovementError(error instanceof Error ? error.message : 'No se pudo registrar el movimiento.')
      return false
    } finally {
      setSavingMovement(false)
    }
  }

  function openMovement(variantId: string, type: ShirtMovement['type'] = 'entry') {
    setMovementType(type)
    setMovementQuantity('')
    setMovementReason('')
    setMovementError('')
    setMovementVariant(variantId)
  }

  useEffect(() => {
    if (!movementVariant) return
    let active = true
    setHistory(null)
    setHistoryError('')
    void getShirtMovements(movementVariant).then(({ data, error }) => {
      if (!active) return
      if (error) setHistoryError(error.message)
      else setHistory(data ?? [])
    }).catch(() => { if (active) setHistoryError('No se pudo cargar el historial.') })
    return () => { active = false }
  }, [movementVariant])

  async function submitMovement(e: React.FormEvent) {
    e.preventDefault()
    if (!movementVariant) return
    const quantity = Number(movementQuantity)
    if (movementType !== 'adjustment' && quantity <= 0) {
      setMovementError('Indica una cantidad mayor que cero.')
      return
    }
    if (await saveMovements([{
      variant_id: movementVariant,
      type: movementType,
      quantity: movementType === 'exit' ? -quantity : quantity,
      reason: movementReason,
    }])) setMovementVariant(null)
  }

  // Entradas masivas
  function openBulkEntry(ref: ShirtReference) {
    const { tallas } = getRefData(ref.id)
    const initialData: Record<string, Record<string, number>> = {}
    tallas.forEach(t => {
      initialData[t.size] = {}
      t.colors.forEach(c => { initialData[t.size][c.color.id] = 0 })
    })
    setMovementError('')
    setBulkEntryData(initialData)
    setBulkEntryRef(ref)
  }

  function handleBulkEntryChange(size: string, colorId: string, value: number) {
    setBulkEntryData(prev => ({
      ...prev,
      [size]: { ...prev[size], [colorId]: Math.max(0, value) }
    }))
  }

  async function importBulkFile(file: File, input: HTMLInputElement) {
    if (!bulkEntryRef) return
    const reference = bulkEntryRef
    const { tallas } = getRefData(reference.id)
    try {
      if (file.size > 256 * 1024) throw new Error('El archivo no puede superar los 256 KB.')
      const lines = (await file.text()).trim().split(/\r?\n/)
      if (!input.isConnected || input.disabled || input.files?.[0] !== file) return
      if (lines.shift()?.toLowerCase().replace(/\s/g, '') !== 'talla,color,cantidad' || !lines.length) {
        throw new Error('Usa un CSV con encabezado talla,color,cantidad y al menos una fila.')
      }
      const imported = new Map<string, Map<string, number>>()
      for (const [index, line] of lines.entries()) {
        if (!line.trim()) continue
        const fields = line.match(/^\s*("(?:[^"]|"")*"|[^,"]*)\s*,\s*("(?:[^"]|"")*"|[^,"]*)\s*,\s*(\d+)\s*$/)
        if (!fields) throw new Error(`Fila ${index + 2}: se esperaba talla, color y cantidad entera.`)
        const name = (value: string) => value.trim().replace(/^"(.*)"$/, '$1').replace(/""/g, '"').trim()
        const talla = tallas.find(row => row.size.toLowerCase() === name(fields[1]).toLowerCase())
        const color = talla?.colors.find(option => option.color.name.toLowerCase() === name(fields[2]).toLowerCase())
        const quantity = Number(fields[3])
        if (!talla || !color) throw new Error(`Fila ${index + 2}: la combinación de talla y color no existe en esta referencia.`)
        if (quantity < 1 || quantity > 2147483647) throw new Error(`Fila ${index + 2}: la cantidad debe ser un entero positivo válido.`)
        const values = imported.get(talla.size) ?? new Map<string, number>()
        if (values.has(color.color.id)) throw new Error(`Fila ${index + 2}: la combinación de talla y color está repetida.`)
        values.set(color.color.id, quantity)
        imported.set(talla.size, values)
      }
      if (!imported.size) throw new Error('El archivo no contiene cantidades para importar.')
      setBulkEntryData(Object.fromEntries(tallas.map(({ size, colors }) => [size, Object.fromEntries(colors.map(({ color }) => [color.id, imported.get(size)?.get(color.id) ?? 0]))])))
      setMovementError('')
    } catch (error) {
      setMovementError(error instanceof Error ? error.message : 'No se pudo leer el archivo CSV.')
    }
  }

  async function submitBulkEntry(e: React.FormEvent) {
    e.preventDefault()
    if (!bulkEntryRef) return
    const movements = getRefData(bulkEntryRef.id).tallas.flatMap(({ size, colors }) => colors.flatMap(({ color, variantId }): ShirtMovementInput[] => {
      const quantity = bulkEntryData[size]?.[color.id] ?? 0
      return quantity > 0 ? [{ variant_id: variantId, type: 'entry', quantity, reason: 'Entrada masiva' }] : []
    }))
    if (await saveMovements(movements)) {
      setBulkEntryRef(null)
      setBulkEntryData({})
    }
  }

  function openColorEditor(color: ShirtColor | 'new') {
    setEditingColor(color)
    setEditColorName(color === 'new' ? '' : color.name)
    setEditColorHex(color === 'new' ? DEFAULT_SHIRT_COLOR : color.hex_code)
    setColorError('')
  }

  async function saveColor(e: React.FormEvent) {
    e.preventDefault()
    if (!editingColor || savingColor) return
    const name = editColorName.trim()
    const hex_code = editColorHex.trim().toUpperCase()
    if (!name || !SHIRT_HEX_PATTERN.test(hex_code)) {
      setColorError('Indica un nombre y un código hexadecimal de seis dígitos (por ejemplo, #2563EB).')
      return
    }
    setSavingColor(true)
    setColorError('')
    try {
      const { data, error } = editingColor === 'new'
        ? await createShirtColor(projectId, { name, hex_code })
        : await updateShirtColor(editingColor.id, { name, hex_code })
      if (error || !data) {
        setColorError(error && 'code' in error && error.code === '23505' ? 'Ya existe un color con ese nombre.' : 'No se pudo guardar el color.')
        return
      }
      setColors(prev => editingColor === 'new' ? [...prev, data] : prev.map(color => color.id === data.id ? data : color))
      if (editingColor === 'new' && assignColor) setAssignedColorId(data.id)
      setEditingColor(null)
    } finally {
      setSavingColor(false)
    }
  }

  async function deleteColor(color: ShirtColor) {
    if (!window.confirm(`¿Eliminar el color "${color.name}" del catálogo?`)) return
    setColorError('')
    const { error } = await deleteShirtColor(color.id)
    if (error) {
      setColorError('code' in error && error.code === '23503' ? 'Quita el color de las tallas donde se usa antes de eliminarlo del catálogo.' : 'No se pudo eliminar el color.')
      return
    }
    setColors(prev => prev.filter(c => c.id !== color.id))
  }

  if (loading) return <div className="panel inventory-panel"><div className="no-results"><strong>Cargando...</strong></div></div>
  if (loadError) return <div className="panel inventory-panel"><div className="no-results">
    <p role="alert">{loadError}</p>
    <button className="primary-button" onClick={() => setRetry(count => count + 1)}>Reintentar</button>
  </div></div>

  const bulkRows = bulkEntryRef ? getRefData(bulkEntryRef.id).tallas.filter(talla => talla.colors.length > 0) : []
  const movementLabels = { entry: 'Entrada', exit: 'Salida', adjustment: 'Ajuste' }
  const assignableColors = assignColor ? colors.filter(color => !variants.some(variant => variant.reference_id === assignColor.refId && variant.size === assignColor.size && variant.color_id === color.id)) : []
  const bulkRefs = references.filter(ref => variants.some(variant => variant.reference_id === ref.id))

  function openGlobalBulk() {
    if (bulkRefs.length === 1) openBulkEntry(bulkRefs[0])
    else { setBulkPick(''); setShowBulkPicker(true) }
  }

  async function registerCatalogColor(name: string, hex_code: string) {
    const { data, error } = await createShirtColor(projectId, { name, hex_code })
    if (error || !data) return error && 'code' in error && error.code === '23505'
      ? 'Ya existe un color con ese nombre.' : 'No se pudo registrar el color.'
    setColors(prev => [...prev, data])
    return null
  }

  return (
    <div className="inventory-panel camisetas-page">
      <nav className="shirt-breadcrumb" aria-label="Ubicación"><span>Espacio de trabajo</span><span aria-hidden="true">/</span><span>Inventario</span><span aria-hidden="true">/</span><strong aria-current="page">{inventoryName}</strong></nav>
      <header className="shirt-page-header">
        <span className="shirt-page-icon"><Shirt size={29} aria-hidden="true" /></span>
        <div>
          <span className="shirt-kicker">Inventario especial</span>
          <div className="shirt-title-row">
            <h1>{inventoryName}</h1>
            <button type="button" className="icon-btn" aria-label="Renombrar inventario" title="Renombrar inventario" onClick={() => { setRenameInventoryName(inventoryName); setShowRenameInventory(true) }}><Edit3 size={16} /></button>
            <button type="button" className="icon-btn" aria-label="Gestionar colores" onClick={() => { setColorError(''); setShowColorCatalog(true) }}><Settings size={16} /></button>
            <details className="shirt-ref-overflow shirt-display-options">
              <summary className="icon-btn" aria-label="Opciones de visualización" title="Opciones de visualización"><Settings2 size={16} /></summary>
              <div><label>Filtrar por stock
                <select value={stockFilter} onChange={e => setStockFilter(e.target.value as typeof stockFilter)} className="filter-select">
                  <option value="all">Todos</option>
                  <option value="low">Stock bajo</option>
                  <option value="out">Agotado</option>
                </select>
              </label></div>
            </details>
          </div>
          <p>Gestiona tu inventario de {inventoryName.toLowerCase()} por referencia, talla y color.</p>
        </div>
        <div className="shirt-header-actions">
          <button type="button" className="cancel-button" onClick={openGlobalBulk}><Layers size={16} /> Importar / Entrada masiva</button>
          <button type="button" className="primary-button" onClick={() => { setReferenceError(''); setShowCreateRef(true) }}><Plus size={16} /> Nueva referencia</button>
        </div>
      </header>
      <ShirtInventorySummary variants={variants} referenceCount={references.length} colorCount={colors.length} />

      <div className="shirt-workspace-grid">
      <section className="shirt-main-column" aria-label="Referencias de camisetas">
      <div className="camisetas-toolbar">
        <label className="search-field">
          <Search size={16} />
          <input
            value={searchRef}
            onChange={e => setSearchRef(e.target.value)}
            aria-label="Buscar referencia"
            placeholder="Buscar referencia…"
          />
        </label>
        <div className="toolbar-actions">
          <label className="shirt-sort">Ordenar por:
            <select value={`${sortBy}:${sortDir}`} onChange={e => {
              const [criterion, direction] = e.target.value.split(':') as [typeof sortBy, typeof sortDir]
              setSortBy(criterion)
              setSortDir(direction)
            }} className="filter-select">
              <option value="name:asc">Nombre (A–Z)</option>
              <option value="name:desc">Nombre (Z–A)</option>
              <option value="stock:desc">Mayor stock</option>
              <option value="stock:asc">Menor stock</option>
              <option value="colors:desc">Más colores</option>
              <option value="colors:asc">Menos colores</option>
            </select>
          </label>
          <div className="shirt-view-toggle" role="group" aria-label="Vista de referencias">
            <button type="button" className="icon-btn" aria-label="Lista" aria-pressed={view === 'list'} onClick={() => setView('list')}><List size={16} /></button>
            <button type="button" className="icon-btn" aria-label="Cuadrícula" aria-pressed={view === 'grid'} onClick={() => setView('grid')}><LayoutGrid size={16} /></button>
          </div>
        </div>
      </div>

      {referenceError && !showCreateRef && <p role="alert">{referenceError}</p>}
      {showCreateRef && (
        <ShirtModalFrame onClick={() => setShowCreateRef(false)}>
        <form className="modal shirt-stock-modal" role="dialog" aria-modal="true" aria-labelledby="shirt-create-title" onSubmit={handleCreateRef}>
          <div className="modal-heading"><h3 id="shirt-create-title">Nueva referencia</h3><button type="button" className="close-button" aria-label="Cerrar" onClick={() => setShowCreateRef(false)}><X size={18} /></button></div>
          {referenceError && <p role="alert">{referenceError}</p>}
          <div className="form-row">
            <label>Nombre<input required value={newRefName} onChange={e => setNewRefName(e.target.value)} placeholder="Ej: Polo Classic" /></label>
            <label>Descripción<input value={newRefDesc} onChange={e => setNewRefDesc(e.target.value)} placeholder="Opcional" /></label>
          </div>
          <div className="modal-actions">
            <button type="button" className="cancel-button" onClick={() => setShowCreateRef(false)}>Cancelar</button>
            <button type="submit" className="primary-button"><Plus size={14} /> Crear</button>
          </div>
        </form>
        </ShirtModalFrame>
      )}

      <div className="shirt-reference-panel">
        {filteredRefs.length === 0 ? (
          <div className="no-results shirt-empty-state">
            <Package size={24} aria-hidden="true" />
            <strong>{references.length ? 'Sin resultados' : 'No hay referencias'}</strong>
            <span>{references.length ? 'No hay referencias que coincidan con la búsqueda o el filtro de stock.' : 'Crea una referencia para organizar sus tallas, colores y existencias.'}</span>
            {references.length > 0 ? (
              <button type="button" className="cancel-button" onClick={() => { setSearchRef(''); setStockFilter('all') }}>Limpiar búsqueda y filtros</button>
            ) : !showCreateRef && (
              <button type="button" className="primary-button" onClick={() => { setReferenceError(''); setShowCreateRef(true) }}><Plus size={16} /> Crear primera referencia</button>
            )}
          </div>
        ) : (
          <div className={`refs-list${view === 'grid' ? ' shirt-reference-grid' : ''}`}>
            {filteredRefs.map(ref => {
              const { tallas, totalColors, totalStock } = getRefData(ref.id)
              const thumbnailColor = tallas.find(row => row.colors.length)?.colors[0].color.hex_code
              const isExpanded = expandedRef === ref.id

              return (
                <article key={ref.id} className={`ref-card ${isExpanded ? 'expanded' : ''}`}>
                  <button className="ref-header" aria-expanded={isExpanded} onClick={() => setExpandedRef(isExpanded ? null : ref.id)}>
                    <span className="shirt-ref-icon" aria-hidden="true">
                      <svg viewBox="0 0 44 44" width="40" height="40" fill="none">
                        <path className="shirt-thumbnail-body" style={thumbnailColor && SHIRT_HEX_PATTERN.test(thumbnailColor) ? { fill: thumbnailColor } : undefined} d="M15 5 8 8 3 19l8 4 3-5-1 20q9 3 18 0l-1-20 3 5 8-4-5-11-7-3q-7 5-14 0Z" />
                        <path className="shirt-thumbnail-seams" d="M15 5q1 7 7 7t7-7M8 8l6 10m22-10-6 10M14 35q8 2 16 0" />
                      </svg>
                    </span>
                    <div className="ref-main">
                      <h3>{ref.name}</h3>
                      <div className="shirt-ref-meta">
                        <p className="ref-desc">{ref.description && `${ref.description} · `}{totalColors} {totalColors === 1 ? 'color' : 'colores'}</p>
                        <span className="shirt-ref-status">Activa</span>
                      </div>
                    </div>
                    <div className="ref-stats"><span className="stat"><strong>{totalStock}</strong> unidades</span></div>
                    <ChevronDown size={18} className={isExpanded ? 'rotated' : ''} />
                  </button>

                  {isExpanded && (
                    <div className="ref-expanded">
                      <div className="shirt-ref-toolbar">
                        <h4>Existencias por talla y color</h4>
                        <div className="shirt-ref-controls">
                          <button type="button" className="cancel-button" onClick={() => setTarget({ refId: ref.id, action: 'entry' })}><Plus size={14} /> Entrada</button>
                          <button type="button" className="cancel-button" onClick={() => setTarget({ refId: ref.id, action: 'exit' })}><Minus size={14} /> Salida</button>
                          <button type="button" className="cancel-button" onClick={() => setTarget({ refId: ref.id, action: 'adjustment' })}><SlidersHorizontal size={14} /> Ajustar stock</button>
                          <button type="button" className="cancel-button" onClick={() => openSizesEditor(ref)}><Shirt size={14} /> Gestionar tallas</button>
                          <button type="button" className="cancel-button" onClick={() => { setReferenceError(''); setEditRefName(ref.name); setEditRefDesc(ref.description ?? ''); setEditingRef(ref) }}><Edit3 size={14} /> Editar</button>
                          <details className="shirt-ref-overflow">
                            <summary className="icon-btn" aria-label="Más opciones"><MoreVertical size={16} /></summary>
                            <div>
                              <button type="button" className="cancel-button" onClick={() => openBulkEntry(ref)}><Upload size={14} /> Entrada masiva</button>
                              <button type="button" className="cancel-button danger" onClick={() => handleDeleteRef(ref)}><Trash2 size={14} /> Eliminar referencia</button>
                            </div>
                          </details>
                        </div>
                      </div>
                      {editingRef?.id === ref.id && (
                      <form className="ref-edit-form" onSubmit={handleUpdateRef}>
                        <input value={editRefName} onChange={e => setEditRefName(e.target.value)} autoFocus />
                        <input value={editRefDesc} onChange={e => setEditRefDesc(e.target.value)} placeholder="Descripción" />
                        <button type="submit" className="primary-button" style={{ padding: '6px 12px', fontSize: '11px' }}>Guardar</button>
                        <button type="button" className="cancel-button" style={{ padding: '6px 12px', fontSize: '11px' }} onClick={() => setEditingRef(null)}>Cancelar</button>
                      </form>
                      )}
                      {!tallas.length && <div className="shirt-empty-state shirt-empty-inline">
                        <Shirt size={20} aria-hidden="true" />
                        <div><strong>No hay tallas en esta referencia</strong><p>Usa «Gestionar tallas» para empezar. Luego podrás asignar colores y registrar existencias.</p></div>
                      </div>}
                      {tallas.length > 0 && <div className="shirt-sizes-table" role="table" aria-label={`Existencias de ${ref.name}`}>
                        <div className="shirt-size-row shirt-size-head" role="row">
                          <span role="columnheader">Talla</span>
                          <span role="columnheader">Colores disponibles ({totalColors})</span>
                          <span role="columnheader">Total</span>
                        </div>
                        {tallas.map(({ size, colors: sizeColors, total }) => (
                          <ShirtSizeRow key={size} size={size} total={total} onAddColor={() => openAssignment(ref.id, size)}>
                            {sizeColors.map(({ color, stock, variantId }) => (
                              <button key={variantId} type="button"
                                className={`color-cell ${stock === 0 ? 'out' : stock <= 5 ? 'low' : ''}`}
                                onClick={() => openMovement(variantId)}
                                aria-label={`Gestionar ${color.name}, talla ${size}: ${stock} unidades`}>
                                <span className="color-swatch" style={{ background: color.hex_code }} />
                                <span className="color-name" title={color.name}>{color.name}</span>
                                <span className="color-qty">{stock}</span>
                              </button>
                            ))}
                          </ShirtSizeRow>
                        ))}
                      </div>}
                      <div className="shirt-ref-footer">
                        <button type="button" className="cancel-button" disabled={!tallas.length} onClick={() => setTarget({ refId: ref.id, action: 'color' })}><Palette size={14} /> Agregar color</button>
                        <ul className="shirt-legend" aria-label="Estados de existencias">
                          {STOCK_LEGEND.map(({ label, icon: Icon, tone }) => <li key={tone}><Icon size={13} data-tone={tone} aria-hidden="true" />{label}</li>)}
                        </ul>
                        <span>Total de la referencia: <strong>{totalStock} unidades</strong></span>
                      </div>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </div>

      </section>
      <aside className="shirt-sidebar" aria-label="Herramientas de camisetas">
        <section className="shirt-side-card">
          <div className="shirt-side-heading"><Palette size={23} aria-hidden="true" /><div><h2>Colores registrados</h2><p>Reutiliza tus colores en distintas tallas.</p></div></div>
          {colors.length ? <ul className="shirt-swatch-list">
            {colors.slice(0, 6).map(color => <li key={color.id}><span className="color-swatch" style={{ background: color.hex_code }} title={color.name} aria-label={color.name} role="img" /></li>)}
            {colors.length > 6 && <li><span className="shirt-swatch-extra" aria-label={`${colors.length - 6} colores más`}>+{colors.length - 6}</span></li>}
          </ul> : <p>No hay colores registrados.</p>}
          <button type="button" className="cancel-button" onClick={() => { setColorError(''); setShowColorCatalog(true) }}><Settings2 size={15} /> Gestionar colores</button>
        </section>
        <section className="shirt-side-card">
          <div className="shirt-side-heading"><Edit3 size={22} aria-hidden="true" /><h2>Agregar nuevo color</h2></div>
          <ShirtColorForm onRegister={registerCatalogColor} />
        </section>
        <section className="shirt-side-card">
          <div className="shirt-side-heading"><Package size={23} aria-hidden="true" /><div><h2>Entrada masiva</h2><p>Registra unidades en varias tallas y colores a la vez.</p></div></div>
          <button type="button" className="cancel-button" onClick={openGlobalBulk}><Plus size={16} /> Registrar entrada masiva</button>
        </section>
      </aside>
      </div>

      {showRenameInventory && (
        <ShirtModalFrame onClick={() => setShowRenameInventory(false)}>
        <form className="modal shirt-stock-modal" role="dialog" aria-modal="true" aria-labelledby="shirt-rename-title" onSubmit={handleRenameInventory}>
          <div className="modal-heading"><h3 id="shirt-rename-title">Renombrar inventario</h3><button type="button" className="close-button" aria-label="Cerrar" onClick={() => setShowRenameInventory(false)}><X size={18} /></button></div>
          <div className="form-row">
            <label>Nombre<input required value={renameInventoryName} onChange={e => setRenameInventoryName(e.target.value)} placeholder="Ej: Ropa deportiva" /></label>
          </div>
          <div className="modal-actions">
            <button type="button" className="cancel-button" onClick={() => setShowRenameInventory(false)}>Cancelar</button>
            <button type="submit" className="primary-button"><Check size={14} /> Guardar</button>
          </div>
        </form>
        </ShirtModalFrame>
      )}

      {target && <ShirtModalFrame onClick={() => setTarget(null)}>
        <section className="modal shirt-stock-modal" role="dialog" aria-modal="true" aria-labelledby="shirt-target-title" onClick={e => e.stopPropagation()}>
          <div className="modal-heading"><h3 id="shirt-target-title">{target.action === 'color' ? 'Agregar color' : movementLabels[target.action]}</h3><button type="button" className="close-button" aria-label="Cerrar" onClick={() => setTarget(null)}><X size={18} /></button></div>
          <div className="shirt-target-list">
            {getRefData(target.refId).tallas.map(({ size, colors: options }) => target.action === 'color' ? (
              <button type="button" key={size} className="cancel-button" onClick={() => { openAssignment(target.refId, size); setTarget(null) }}>Talla {size}</button>
            ) : options.map(({ color, variantId }) => (
              <button type="button" key={variantId} className="cancel-button" onClick={() => { if (target.action !== 'color') openMovement(variantId, target.action); setTarget(null) }}>
                <span className="color-swatch" style={{ background: color.hex_code }} /> Talla {size} · {color.name}
              </button>
            )))}
            {(target.action === 'color' ? !getRefData(target.refId).tallas.length : !variants.some(variant => variant.reference_id === target.refId)) && <p>{target.action === 'color' ? 'Primero agrega una talla a esta referencia.' : 'Primero asigna un color a una talla de esta referencia.'}</p>}
          </div>
        </section>
      </ShirtModalFrame>}

      {showColorCatalog && !editingColor && <ShirtModalFrame onClick={() => setShowColorCatalog(false)}>
        <section className="modal shirt-stock-modal" role="dialog" aria-modal="true" aria-labelledby="shirt-catalog-title" onClick={e => e.stopPropagation()}>
          <div className="modal-heading"><h3 id="shirt-catalog-title">Gestionar colores</h3><button type="button" className="close-button" aria-label="Cerrar" onClick={() => setShowColorCatalog(false)}><X size={18} /></button></div>
          {colorError && <p role="alert">{colorError}</p>}
          {colors.length === 0 && <p>No hay colores registrados.</p>}
          <div className="shirt-catalog-list">
            {colors.map(color => <div key={color.id} className="color-chip-wrapper">
              <span className="color-swatch" style={{ background: color.hex_code }} aria-hidden="true" /><span>{color.name}</span><code>{color.hex_code}</code>
              <div className="color-chip-actions">
                <button type="button" className="icon-btn" onClick={() => openColorEditor(color)} aria-label={`Editar ${color.name}`}><Edit3 size={14} /></button>
                <button type="button" className="icon-btn danger" onClick={() => deleteColor(color)} aria-label={`Eliminar ${color.name}`}><Trash2 size={14} /></button>
              </div>
            </div>)}
          </div>
          <div className="modal-actions"><button type="button" className="primary-button" onClick={() => openColorEditor('new')}><Plus size={16} /> Nuevo color</button></div>
        </section>
      </ShirtModalFrame>}

      {showBulkPicker && <ShirtModalFrame onClick={() => setShowBulkPicker(false)}>
        <form className="modal shirt-stock-modal" role="dialog" aria-modal="true" aria-labelledby="shirt-bulk-picker-title"
          onClick={e => e.stopPropagation()} onSubmit={e => {
            e.preventDefault()
            const ref = bulkRefs.find(option => option.id === bulkPick)
            if (ref) { setShowBulkPicker(false); openBulkEntry(ref) }
          }}>
          <div className="modal-heading"><h3 id="shirt-bulk-picker-title">Entrada masiva</h3><button type="button" className="close-button" aria-label="Cerrar" onClick={() => setShowBulkPicker(false)}><X size={18} /></button></div>
          {bulkRefs.length ? <label>Referencia<select aria-label="Referencia" required value={bulkPick} onChange={e => setBulkPick(e.target.value)}>
            <option value="">Selecciona una referencia</option>{bulkRefs.map(ref => <option key={ref.id} value={ref.id}>{ref.name}</option>)}
          </select></label> : <p>Primero crea una referencia y asigna colores a sus tallas.</p>}
          {bulkRefs.length > 0 && <div className="modal-actions"><button type="submit" className="primary-button" disabled={!bulkPick}>Continuar</button></div>}
        </form>
      </ShirtModalFrame>}

      {selectedVariant && selectedColor && (
        <ShirtModalFrame onClick={() => { if (!savingMovement) setMovementVariant(null) }}>
          <form className="modal shirt-stock-modal" role="dialog" aria-modal="true" aria-labelledby="shirt-stock-title"
            onClick={e => e.stopPropagation()} onSubmit={submitMovement}>
            <div className="modal-heading">
              <h3 id="shirt-stock-title">{selectedColor.name} · Talla {selectedVariant.size}</h3>
              <button type="button" className="close-button" aria-label="Cerrar" disabled={savingMovement} onClick={() => setMovementVariant(null)}><X size={18} /></button>
            </div>
            <p>Existencias actuales: <strong>{selectedVariant.stock} unidades</strong></p>
            <fieldset disabled={savingMovement} className="shirt-stock-fields">
              <label>Movimiento
                <select value={movementType} onChange={e => setMovementType(e.target.value as ShirtMovement['type'])}>
                  {Object.entries(movementLabels).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
                </select>
              </label>
              <label>{movementType === 'adjustment' ? 'Variación (+/−)' : 'Cantidad'}
                <input type="number" step="1" required min={movementType === 'adjustment' ? undefined : 1}
                  value={movementQuantity} onChange={e => setMovementQuantity(e.target.value)} />
              </label>
              <label>Motivo (opcional)<input value={movementReason} onChange={e => setMovementReason(e.target.value)} /></label>
            </fieldset>
            {movementError && <p role="alert">{movementError}</p>}
            <div className="modal-actions">
              <button type="submit" className="primary-button" disabled={savingMovement}>{savingMovement ? 'Guardando…' : 'Registrar movimiento'}</button>
            </div>
            <section aria-label="Historial de movimientos">
              <h4><History size={14} /> Historial de movimientos</h4>
              {historyError ? <p role="alert">{historyError}</p> : history === null ? <p>Cargando historial…</p> : history.length === 0 ? <p>Sin movimientos registrados.</p> : (
                <ul className="shirt-stock-history">
                  {history.map(movement => <li key={movement.id}>
                    <time dateTime={movement.created_at}>{new Date(movement.created_at).toLocaleString('es')}</time>{' · '}
                    {movementLabels[movement.type]}: {movement.quantity > 0 ? '+' : ''}{movement.quantity}
                    {movement.reason && ` · ${movement.reason}`}
                  </li>)}
                </ul>
              )}
            </section>
            <button type="button" className="cancel-button" disabled={savingMovement} onClick={async () => {
              if (await handleRemoveColor(selectedVariant.id)) setMovementVariant(null)
            }}>Quitar color de esta talla</button>
          </form>
        </ShirtModalFrame>
      )}

      {bulkEntryRef && (
        <ShirtModalFrame onClick={() => { if (!savingMovement) setBulkEntryRef(null) }}>
          <form className="modal shirt-stock-modal" role="dialog" aria-modal="true" aria-labelledby="shirt-bulk-title"
            onClick={e => e.stopPropagation()} onSubmit={submitBulkEntry}>
            <div className="modal-heading">
              <h3 id="shirt-bulk-title">Entrada masiva: {bulkEntryRef.name}</h3>
              <button type="button" className="close-button" aria-label="Cerrar" disabled={savingMovement} onClick={() => setBulkEntryRef(null)}><X size={18} /></button>
            </div>
            {!bulkRows.length && <p>Agrega colores a esta referencia para registrar una entrada masiva.</p>}
            {bulkRows.length > 0 && <label>Importar cantidades desde CSV
              <input type="file" accept=".csv,text/csv" disabled={savingMovement} onChange={async e => {
                const input = e.currentTarget
                const file = input.files?.[0]
                if (file) await importBulkFile(file, input)
                if (input.files?.[0] === file) input.value = ''
              }} />
              <small>Usa el encabezado <code>talla,color,cantidad</code>. El archivo reemplaza las cantidades del formulario; revisa los valores antes de aplicar.</small>
            </label>}
            <div className="shirt-bulk-rows">
              {bulkRows.map(({ size, colors }) => (
                <fieldset key={size} className="shirt-stock-fields" disabled={savingMovement}>
                  <legend>Talla {size}</legend>
                  {colors.map(({ color }) => <label key={color.id}>{color.name}
                    <input type="number" min="0" step="1" placeholder="0" aria-label={`${color.name}, talla ${size}`}
                      value={bulkEntryData[size]?.[color.id] || ''}
                      onChange={e => handleBulkEntryChange(size, color.id, Number(e.target.value))} />
                  </label>)}
                </fieldset>
              ))}
            </div>
            {movementError && <p role="alert">{movementError}</p>}
            <div className="modal-actions">
              <button type="button" className="cancel-button" disabled={savingMovement} onClick={() => setBulkEntryRef(null)}>Cancelar</button>
              <button type="submit" className="primary-button" disabled={savingMovement || !bulkRows.length}><CheckCircle size={14} /> {savingMovement ? 'Guardando…' : 'Aplicar entrada'}</button>
            </div>
          </form>
        </ShirtModalFrame>
      )}

      {assignColor && !editingColor && (
        <ShirtModalFrame onClick={() => { if (!savingAssignment) setAssignColor(null) }}>
          <form className="modal shirt-stock-modal" role="dialog" aria-modal="true" aria-labelledby="shirt-assign-title"
            onClick={e => e.stopPropagation()} onSubmit={submitAssignment}>
            <div className="modal-heading">
              <h3 id="shirt-assign-title">Agregar color a {assignColor.size}</h3>
              <button type="button" className="close-button" aria-label="Cerrar" disabled={savingAssignment} onClick={() => setAssignColor(null)}><X size={18} /></button>
            </div>
            {assignableColors.length > 0 ? <label>Color registrado
              <select value={assignedColorId} onChange={e => setAssignedColorId(e.target.value)} required disabled={savingAssignment}>
                <option value="">Selecciona un color</option>
                {assignableColors.map(color => <option key={color.id} value={color.id}>{color.name} ({color.hex_code})</option>)}
              </select>
            </label> : <p>No hay colores registrados disponibles para esta talla.</p>}
            {assignError && <p role="alert">{assignError}</p>}
            <div className="modal-actions">
              <button type="button" className="cancel-button" disabled={savingAssignment} onClick={() => openColorEditor('new')}>Registrar nuevo color</button>
              <button type="submit" className="primary-button" disabled={savingAssignment || !assignedColorId}>Agregar a la talla</button>
            </div>
          </form>
        </ShirtModalFrame>
      )}

      {editingColor && (
        <ShirtModalFrame onClick={() => { if (!savingColor) setEditingColor(null) }}>
          <form className="modal shirt-stock-modal" role="dialog" aria-modal="true" aria-labelledby="shirt-color-title"
            onClick={e => e.stopPropagation()} onSubmit={saveColor}>
            <div className="modal-heading">
              <h3 id="shirt-color-title">{editingColor === 'new' ? 'Registrar color' : `Editar color: ${editingColor.name}`}</h3>
              <button type="button" className="close-button" aria-label="Cerrar" disabled={savingColor} onClick={() => setEditingColor(null)}><X size={18} /></button>
            </div>
            <ShirtColorFields name={editColorName} hex={editColorHex} onName={setEditColorName} onHex={setEditColorHex} disabled={savingColor} />
            {colorError && <p role="alert">{colorError}</p>}
            <div className="modal-actions">
              <button type="button" className="cancel-button" disabled={savingColor} onClick={() => setEditingColor(null)}>Cancelar</button>
              <button type="submit" className="primary-button" disabled={savingColor}><Save size={14} /> Guardar color</button>
            </div>
          </form>
        </ShirtModalFrame>
      )}

      {editingSizesRef && (
        <ShirtModalFrame onClick={() => { if (!savingSize) setEditingSizesRef(null) }}>
          <div className="modal shirt-stock-modal" role="dialog" aria-modal="true" aria-labelledby="shirt-sizes-title" onClick={e => e.stopPropagation()}>
            <div className="modal-heading">
              <h3 id="shirt-sizes-title">Gestionar tallas</h3>
              <button type="button" className="close-button" aria-label="Cerrar" disabled={savingSize} onClick={() => setEditingSizesRef(null)}><X size={18} /></button>
            </div>
            <form className="shirt-size-form" onSubmit={submitSize}>
              <label>{editingSize ? `Renombrar ${editingSize}` : 'Nueva talla'}
                <input required disabled={savingSize} value={newSizeName} onChange={e => setNewSizeName(e.target.value)} placeholder="Ej.: TALLA ÚNICA" />
              </label>
              <button type="submit" className="primary-button" disabled={savingSize}>{editingSize ? 'Guardar talla' : 'Agregar talla'}</button>
              {editingSize && <button type="button" className="cancel-button" disabled={savingSize} onClick={() => { setEditingSize(null); setNewSizeName(''); setSizeError('') }}>Cancelar edición</button>}
            </form>
            {sizeError && <p role="alert">{sizeError}</p>}
            <ul className="shirt-size-list">
              {getTallasForRef(editingSizesRef).map(size => <li key={size}>
                <strong>{size}</strong>
                <button type="button" className="cancel-button" disabled={savingSize} aria-label={`Renombrar talla ${size}`}
                  onClick={() => { setEditingSize(size); setNewSizeName(size); setSizeError('') }}><Edit3 size={14} /> Editar</button>
                <button type="button" className="cancel-button danger" disabled={savingSize} aria-label={`Eliminar talla ${size}`}
                  onClick={() => removeSize(editingSizesRef, size)}><Trash2 size={14} /> Eliminar</button>
              </li>)}
            </ul>
          </div>
        </ShirtModalFrame>
      )}
    </div>
  )
}

// Recuperar en Supabase las tallas que aún existan solo en este navegador.
async function migrateLocalSizes(projectId: string, referenceIds: string[]) {
  const key = `businessflow:shirt_sizes:${projectId}`
  let stored: unknown
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return
    stored = JSON.parse(raw)
  } catch { return }
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return
  const rows = referenceIds.flatMap(reference_id => {
    const entry: unknown = Object.hasOwn(stored, reference_id) ? (stored as Record<string, unknown>)[reference_id] : null
    if (!Array.isArray(entry)) return []
    const names = new Set(entry.flatMap(value => typeof value === 'string' && value.trim() ? [value.trim().toUpperCase()] : []))
    return [...names].map(name => ({ reference_id, name }))
  })
  if (rows.length) {
    const { error } = await importShirtSizes(rows)
    if (error) throw new Error('No se pudieron recuperar las tallas guardadas en este navegador.')
  }
  try { localStorage.removeItem(key) } catch { /* El almacenamiento puede estar bloqueado. */ }
}
