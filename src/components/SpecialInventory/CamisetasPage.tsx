import { useEffect, useState, useMemo } from 'react'
import { ChevronDown, Plus, Edit3, Trash2, Search, ArrowLeft, ArrowRight, History, Package, Upload, AlertTriangle, CheckCircle, XCircle, X, Save } from 'lucide-react'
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
  createShirtVariant,
  deleteShirtVariant,
  getShirtMovements,
  createShirtMovement,
  type ShirtReference,
  type ShirtColor,
  type ShirtVariant,
} from '../../lib/supabase'

export type Color = { id: string; name: string; hex: string; quantity: number }
export type Talla = { id: string; name: string; colores: Color[] }
export type CamisetaRef = { id: string; name: string; description: string; tallas: Talla[] }

const DEFAULT_TALLAS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL']

interface CamisetasPageProps {
  projectId: string
}

export function CamisetasPage({ projectId }: CamisetasPageProps) {
  const [references, setReferences] = useState<ShirtReference[]>([])
  const [colors, setColors] = useState<ShirtColor[]>([])
  const [variants, setVariants] = useState<ShirtVariant[]>([])
  const [loading, setLoading] = useState(true)
  const [expandedRef, setExpandedRef] = useState<string | null>(null)
  const [searchRef, setSearchRef] = useState('')
  const [showCreateRef, setShowCreateRef] = useState(false)
  const [newRefName, setNewRefName] = useState('')
  const [newRefDesc, setNewRefDesc] = useState('')
  const [editingRef, setEditingRef] = useState<ShirtReference | null>(null)
  const [editRefName, setEditRefName] = useState('')
  const [editRefDesc, setEditRefDesc] = useState('')

  const [scrollPositions, setScrollPositions] = useState<Record<string, number>>({})
  const [bulkEntryRef, setBulkEntryRef] = useState<ShirtReference | null>(null)
  const [bulkEntryData, setBulkEntryData] = useState<Record<string, Record<string, number>>>({})
  const [editingColor, setEditingColor] = useState<ShirtColor | null>(null)
  const [editColorName, setEditColorName] = useState('')
  const [editColorHex, setEditColorHex] = useState('')
  const [sortBy, setSortBy] = useState<'name' | 'colors' | 'stock'>('name')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all')
  const [customSizes, setCustomSizes] = useState<Record<string, string[]>>({})
  const [editingSizesRef, setEditingSizesRef] = useState<string | null>(null)
  const [newSizeName, setNewSizeName] = useState('')

  // Cargar tallas personalizadas de localStorage
  useEffect(() => {
    const stored = localStorage.getItem(`businessflow:shirt_sizes:${projectId}`)
    if (stored) {
      try { setCustomSizes(JSON.parse(stored)) } catch {}
    }
  }, [projectId])

  // Guardar tallas personalizadas en localStorage
  useEffect(() => {
    localStorage.setItem(`businessflow:shirt_sizes:${projectId}`, JSON.stringify(customSizes))
  }, [customSizes, projectId])

  function openSizesEditor(ref: ShirtReference) {
    setEditingSizesRef(ref.id)
    setNewSizeName('')
  }

  function addCustomSize() {
    if (!editingSizesRef || !newSizeName.trim()) return
    const name = newSizeName.trim().toUpperCase()
    setCustomSizes(prev => {
      const existing = prev[editingSizesRef] || []
      if (existing.includes(name) || DEFAULT_TALLAS.includes(name)) return prev
      return { ...prev, [editingSizesRef]: [...existing, name] }
    })
    setNewSizeName('')
  }

  function removeCustomSize(refId: string, size: string) {
    setCustomSizes(prev => {
      const existing = prev[refId] || []
      return { ...prev, [refId]: existing.filter(s => s !== size) }
    })
  }

  useEffect(() => {
    async function loadData() {
      setLoading(true)
      const [refsRes, colorsRes] = await Promise.all([
        getShirtReferences(projectId),
        getShirtColors(projectId),
      ])
      if (refsRes.data) setReferences(refsRes.data)
      if (colorsRes.data) setColors(colorsRes.data)

      if (refsRes.data) {
        const allVariants: ShirtVariant[] = []
        for (const ref of refsRes.data) {
          const vRes = await getShirtVariants(ref.id)
          if (vRes.data) allVariants.push(...vRes.data)
        }
        setVariants(allVariants)
      }
      setLoading(false)
    }
    loadData()
  }, [projectId])

  const filteredRefs = useMemo(() => {
    let result = references.filter(ref =>
      ref.name.toLowerCase().includes(searchRef.toLowerCase()) ||
      (ref.description?.toLowerCase().includes(searchRef.toLowerCase()) ?? false)
    )

    // Filtrar por stock
    if (stockFilter !== 'all') {
      result = result.filter(ref => {
        const { tallas } = getRefData(ref.id)
        const hasLow = tallas.some(t => t.colors.some(c => c.stock > 0 && c.stock < 5))
        const hasOut = tallas.some(t => t.colors.some(c => c.stock === 0))
        return stockFilter === 'low' ? hasLow : hasOut
      })
    }

    // Ordenar
    result.sort((a, b) => {
      const { totalColors: colorsA, totalStock: stockA } = getRefData(a.id)
      const { totalColors: colorsB, totalStock: stockB } = getRefData(b.id)

      let valA: string | number, valB: string | number
      if (sortBy === 'name') { valA = a.name.toLowerCase(); valB = b.name.toLowerCase() }
      else if (sortBy === 'colors') { valA = colorsA; valB = colorsB }
      else { valA = stockA; valB = stockB }

      if (valA < valB) return sortDir === 'asc' ? -1 : 1
      if (valA > valB) return sortDir === 'asc' ? 1 : -1
      return 0
    })

    return result
  }, [references, searchRef, stockFilter, sortBy, sortDir])

  // Helper para obtener tallas de una referencia (default + personalizadas)
  function getTallasForRef(refId: string): string[] {
    const custom = customSizes[refId] || []
    return [...DEFAULT_TALLAS, ...custom.filter(s => !DEFAULT_TALLAS.includes(s))]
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
        colors: sizeVariants.map(v => ({
          color: v.color!,
          stock: v.stock,
          variantId: v.id,
        })),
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

  function scrollRow(refId: string, size: string, direction: 'left' | 'right') {
    const key = `${refId}-${size}`
    const current = scrollPositions[key] || 0
    const step = 140
    setScrollPositions(prev => ({
      ...prev,
      [key]: direction === 'left' ? Math.max(0, current - step) : current + step,
    }))
  }

  async function handleCreateRef(e: React.FormEvent) {
    e.preventDefault()
    if (!newRefName.trim()) return
    const res = await createShirtReference(projectId, { name: newRefName.trim(), description: newRefDesc.trim() })
    if (res.data) setReferences(prev => [...prev, res.data!])
    setShowCreateRef(false)
    setNewRefName('')
    setNewRefDesc('')
  }

  async function handleUpdateRef(e: React.FormEvent) {
    e.preventDefault()
    if (!editingRef) return
    const res = await updateShirtReference(editingRef.id, { name: editRefName.trim(), description: editRefDesc.trim() })
    if (res.data) setReferences(prev => prev.map(r => r.id === editingRef.id ? res.data! : r))
    setEditingRef(null)
  }

  async function handleDeleteRef(ref: ShirtReference) {
    if (!window.confirm(`¿Eliminar la referencia "${ref.name}"? Se borrarán sus tallas, colores y movimientos.`)) return
    const res = await deleteShirtReference(ref.id)
    if (!res.error) setReferences(prev => prev.filter(r => r.id !== ref.id))
    if (expandedRef === ref.id) setExpandedRef(null)
  }

  async function handleAddColor(refId: string, size: string, colorId: string) {
    const exists = variants.some(v => v.reference_id === refId && v.size === size && v.color_id === colorId)
    if (exists) return window.alert('Este color ya existe en esta talla.')
    const res = await createShirtVariant({ reference_id: refId, color_id: colorId, size, stock: 0 })
    if (res.data) setVariants(prev => [...prev, res.data!])
  }

  async function handleRemoveColor(variantId: string) {
    if (!window.confirm('¿Quitar este color de esta talla?')) return
    const res = await deleteShirtVariant(variantId)
    if (!res.error) setVariants(prev => prev.filter(v => v.id !== variantId))
  }

  async function handleMovement(variantId: string, type: 'entry' | 'exit' | 'adjustment', quantity: number, reason?: string) {
    if (quantity <= 0) return
    const variant = variants.find(v => v.id === variantId)
    if (!variant) return
    if (type === 'exit' && variant.stock < quantity) return window.alert('Stock insuficiente.')
    if (type === 'adjustment' && variant.stock + quantity < 0) return window.alert('El ajuste dejaría stock negativo.')

    const res = await createShirtMovement({ variant_id: variantId, type, quantity: type === 'exit' ? -quantity : quantity, reason })
    if (res.data) {
      const delta = type === 'exit' ? -quantity : quantity
      setVariants(prev => prev.map(v => v.id === variantId ? { ...v, stock: v.stock + delta } : v))
    }
  }

  async function showMovements(variantId: string) {
    const res = await getShirtMovements(variantId)
    if (res.data?.length) {
      const lines = res.data.map(m => `${m.created_at.slice(0,16)} | ${m.type} | ${m.quantity > 0 ? '+' : ''}${m.quantity} | ${m.reason ?? ''}`).join('\n')
      window.alert(`Historial de movimientos:\n${lines}`)
    } else {
      window.alert('Sin movimientos registrados.')
    }
  }

  // Entradas masivas
  function openBulkEntry(ref: ShirtReference) {
    const { tallas } = getRefData(ref.id)
    const initialData: Record<string, Record<string, number>> = {}
    tallas.forEach(t => {
      initialData[t.size] = {}
      t.colors.forEach(c => { initialData[t.size][c.color.id] = 0 })
    })
    setBulkEntryData(initialData)
    setBulkEntryRef(ref)
  }

  function handleBulkEntryChange(size: string, colorId: string, value: number) {
    setBulkEntryData(prev => ({
      ...prev,
      [size]: { ...prev[size], [colorId]: Math.max(0, value) }
    }))
  }

  async function submitBulkEntry() {
    if (!bulkEntryRef) return
    for (const [size, colorsData] of Object.entries(bulkEntryData)) {
      for (const [colorId, qty] of Object.entries(colorsData)) {
        if (qty > 0) {
          const variant = variants.find(v => v.reference_id === bulkEntryRef.id && v.size === size && v.color_id === colorId)
          if (variant) {
            await handleMovement(variant.id, 'entry', qty, 'Entrada masiva')
          }
        }
      }
    }
    setBulkEntryRef(null)
    setBulkEntryData({})
  }

  // Editar color
  function openEditColor(color: ShirtColor) {
    setEditingColor(color)
    setEditColorName(color.name)
    setEditColorHex(color.hex_code)
  }

  async function saveEditColor() {
    if (!editingColor || !editColorName.trim() || !editColorHex.trim()) return
    const res = await updateShirtColor(editingColor.id, { name: editColorName.trim(), hex_code: editColorHex.trim() })
    if (res.data) {
      setColors(prev => prev.map(c => c.id === editingColor.id ? res.data! : c))
      setEditingColor(null)
    }
  }

  async function deleteColor(color: ShirtColor) {
    if (!window.confirm(`¿Eliminar el color "${color.name}"? Se quitará de todas las referencias.`)) return
    const res = await deleteShirtColor(color.id)
    if (!res.error) setColors(prev => prev.filter(c => c.id !== color.id))
  }

  if (loading) return <div className="panel inventory-panel"><div className="no-results"><strong>Cargando...</strong></div></div>

  return (
    <div className="inventory-panel camisetas-page">
      <div className="finance-heading">
        <h1>Inventario de Camisetas</h1>
        <p className="subheading">Gestiona tus referencias, tallas y colores de camisetas.</p>
      </div>

      <div className="camisetas-toolbar">
        <label className="search-field">
          <Search size={16} />
          <input
            value={searchRef}
            onChange={e => setSearchRef(e.target.value)}
            placeholder="Buscar referencias..."
          />
        </label>
        <div className="toolbar-actions">
          <select value={stockFilter} onChange={e => setStockFilter(e.target.value as 'all' | 'low' | 'out')} className="filter-select" title="Filtrar por stock">
            <option value="all">Todos</option>
            <option value="low"><AlertTriangle size={12} /> Stock bajo</option>
            <option value="out"><XCircle size={12} /> Agotado</option>
          </select>
          <select value={sortBy} onChange={e => setSortBy(e.target.value as 'name' | 'colors' | 'stock')} className="filter-select" title="Ordenar por">
            <option value="name">Nombre</option>
            <option value="colors">Colores</option>
            <option value="stock">Stock total</option>
          </select>
          <button className="icon-btn" onClick={() => setSortDir(d => d === 'asc' ? 'desc' : 'asc')} title={sortDir === 'asc' ? 'Descendente' : 'Ascendente'}>
            {sortDir === 'asc' ? <ArrowRight size={14} /> : <ArrowLeft size={14} />}
          </button>
          <button className="primary-button" onClick={() => setShowCreateRef(true)}>
            <Plus size={16} /> Nueva referencia
          </button>
        </div>
      </div>

      {showCreateRef && (
        <form className="camisetas-ref-form" onSubmit={handleCreateRef}>
          <div className="form-row">
            <label>Nombre<input required value={newRefName} onChange={e => setNewRefName(e.target.value)} placeholder="Ej: Polo Classic" /></label>
            <label>Descripción<input value={newRefDesc} onChange={e => setNewRefDesc(e.target.value)} placeholder="Opcional" /></label>
          </div>
          <div className="modal-actions">
            <button type="button" className="cancel-button" onClick={() => setShowCreateRef(false)}>Cancelar</button>
            <button type="submit" className="primary-button"><Plus size={14} /> Crear</button>
          </div>
        </form>
      )}

      <div className="panel inventory-panel">
        {filteredRefs.length === 0 ? (
          <div className="no-results">
            <Package size={24} />
            <strong>No hay referencias</strong>
            <span>Comienza agregando tu primera referencia de camiseta.</span>
          </div>
        ) : (
          <div className="refs-list">
            {filteredRefs.map(ref => {
              const { tallas, totalColors, totalStock } = getRefData(ref.id)
              const isExpanded = expandedRef === ref.id

              return (
                <article key={ref.id} className={`ref-card ${isExpanded ? 'expanded' : ''}`}>
                  <button className="ref-header" onClick={() => setExpandedRef(isExpanded ? null : ref.id)}>
                    <div className="ref-main">
                      <h3>{ref.name}</h3>
                      {ref.description && <p className="ref-desc">{ref.description}</p>}
                    </div>
                    <div className="ref-stats">
                      <span className="stat"><strong>{totalColors}</strong> colores</span>
                      <span className="stat"><strong>{totalStock}</strong> unidades</span>
                    </div>
                    <ChevronDown size={18} className={isExpanded ? 'rotated' : ''} />
                  </button>

                  <div className="ref-actions">
                    {editingRef?.id === ref.id ? (
                      <form className="ref-edit-form" onSubmit={handleUpdateRef}>
                        <input value={editRefName} onChange={e => setEditRefName(e.target.value)} autoFocus />
                        <input value={editRefDesc} onChange={e => setEditRefDesc(e.target.value)} placeholder="Descripción" />
                        <button type="submit" className="primary-button" style={{ padding: '6px 12px', fontSize: '11px' }}>Guardar</button>
                        <button type="button" className="cancel-button" style={{ padding: '6px 12px', fontSize: '11px' }} onClick={() => setEditingRef(null)}>Cancelar</button>
                      </form>
                    ) : (
                      <>
                        <button className="icon-btn" onClick={e => { e.stopPropagation(); openBulkEntry(ref) }} title="Entrada masiva"><Upload size={14} /></button>
                        <button className="icon-btn" onClick={e => { e.stopPropagation(); openSizesEditor(ref) }} title="Gestionar tallas"><Package size={14} /></button>
                        <button className="icon-btn" onClick={e => { e.stopPropagation(); setEditRefName(ref.name); setEditRefDesc(ref.description ?? ''); setEditingRef(ref) }} title="Editar"><Edit3 size={14} /></button>
                        <button className="icon-btn danger" onClick={e => { e.stopPropagation(); handleDeleteRef(ref) }} title="Eliminar"><Trash2 size={14} /></button>
                      </>
                    )}
                  </div>

                  {isExpanded && (
                    <div className="ref-expanded">
                      <div className="sizes-table-wrap">
                        {getTallasForRef(ref.id).map(size => {
                          const tallaData = tallas.find(t => t.size === size)
                          const sizeColors = tallaData?.colors ?? []
                          const total = tallaData?.total ?? 0
                          const scrollKey = `${ref.id}-${size}`
                          const scrollX = scrollPositions[scrollKey] || 0
                          const hasMore = sizeColors.length > 6

                          return (
                            <div key={size} className="size-row">
                              <div className="size-cell fixed">
                                <strong>{size}</strong>
                                <span className="size-total">{total} u</span>
                              </div>
                              <div className="colors-scroll" style={{ transform: `translateX(-${scrollX}px)` }}>
                                {sizeColors.map(({ color, stock, variantId }) => (
                                  <button
                                    key={variantId}
                                    className={`color-cell ${stock === 0 ? 'out' : stock < 5 ? 'low' : ''}`}
                                    onClick={() => handleMovement(variantId, 'entry', 1)}
                                    onContextMenu={e => { e.preventDefault(); handleMovement(variantId, 'exit', 1) }}
                                  >
                                    <span className="color-swatch" style={{ background: color.hex_code }} title={color.name} />
                                    <span className="color-name">{color.name}</span>
                                    <span className="color-qty">{stock}</span>
                                    <span className="color-actions">
                                      <button className="icon-btn micro" onClick={e => { e.stopPropagation(); showMovements(variantId) }} title="Historial"><History size={10} /></button>
                                      <button className="icon-btn micro danger" onClick={e => { e.stopPropagation(); handleRemoveColor(variantId) }} title="Quitar color"><Trash2 size={10} /></button>
                                    </span>
                                  </button>
                                ))}
                                <button className="color-cell add-color" onClick={() => {
                                  if (!colors.length) return window.alert('Primero registra colores en Configuración.')
                                  const usedColorIds = new Set<string>()
                                  tallas.forEach(t => t.colors.forEach(vc => usedColorIds.add(vc.color.id)))
                                  const available = colors.filter(c => !usedColorIds.has(c.id))
                                  if (!available.length) return window.alert('Todos los colores ya están en esta talla.')
                                  const colorId = window.prompt('ID del color a agregar:') || ''
                                  if (colorId) handleAddColor(ref.id, size, colorId)
                                }}>
                                  <Plus size={16} />
                                </button>
                              </div>
                              {hasMore && (
                                <>
                                  <button className="scroll-btn left" onClick={e => { e.stopPropagation(); scrollRow(ref.id, size, 'left') }} title="Desplazar izquierda"><ArrowLeft size={14} /></button>
                                  <button className="scroll-btn right" onClick={e => { e.stopPropagation(); scrollRow(ref.id, size, 'right') }} title="Desplazar derecha"><ArrowRight size={14} /></button>
                                </>
                              )}
                            </div>
                          )
                        })}
                      </div>
                      <div className="colors-total-row">
                        <div className="size-cell fixed"><strong>TOTAL</strong></div>
                        <div className="colors-scroll">
                          {tallas.flatMap(t => t.colors).reduce((acc, { color, stock }) => {
                            const existing = acc.find(a => a.color.id === color.id)
                            if (existing) existing.stock += stock
                            else acc.push({ color, stock })
                            return acc
                          }, [] as Array<{ color: ShirtColor; stock: number }>).map(({ color, stock }) => (
                            <div key={color.id} className="total-color-cell">
                              <span className="color-swatch" style={{ background: color.hex_code }} />
                              <span>{color.name}: <strong>{stock}</strong></span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </div>

      <div className="camisetas-colors-section">
        <h4>Colores registrados en este proyecto</h4>
        <div className="colors-grid">
          {colors.map(c => (
            <div key={c.id} className="color-chip-wrapper" style={{ borderColor: c.hex_code }}>
              <span className="swatch" style={{ background: c.hex_code }} />
              <span>{c.name}</span>
              <code>{c.hex_code}</code>
              <div className="color-chip-actions">
                <button className="icon-btn micro" onClick={() => openEditColor(c)} title="Editar"><Edit3 size={10} /></button>
                <button className="icon-btn micro danger" onClick={() => deleteColor(c)} title="Eliminar"><Trash2 size={10} /></button>
              </div>
            </div>
          ))}
          <button className="color-chip add" onClick={() => {
            const name = prompt('Nombre del color:')
            if (!name) return
            const hex = prompt('Código hex (ej: #3b82f6):', '#3b82f6')
            if (!hex) return
            createShirtColor(projectId, { name, hex_code: hex }).then(res => {
              if (res.data) setColors(prev => [...prev, res.data!])
            })
          }}>
            <Plus size={16} />
            <span>Nuevo color</span>
          </button>
        </div>
      </div>

      {/* Modal Entrada Masiva */}
      {bulkEntryRef && (
        <div className="modal-backdrop" onClick={() => { setBulkEntryRef(null); setBulkEntryData({}) }}>
          <div className="modal bulk-entry-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-heading">
              <h3>Entrada masiva: {bulkEntryRef.name}</h3>
              <button className="close-button" onClick={() => { setBulkEntryRef(null); setBulkEntryData({}) }}><X size={18} /></button>
            </div>
            <div className="bulk-entry-grid">
              <div className="bulk-header"><strong>Talla</strong></div>
              {bulkEntryRef && getRefData(bulkEntryRef.id).tallas.filter(t => t.colors.length > 0).map(t => (
                <div key={t.size} className="bulk-header"><strong>{t.size}</strong></div>
              ))}
              {bulkEntryRef && getRefData(bulkEntryRef.id).tallas[0]?.colors.map(({ color }) => (
                <div key={color.id} className="bulk-row">
                  <span className="bulk-color-name">
                    <span className="swatch" style={{ background: color.hex_code }} />
                    {color.name}
                  </span>
                  {getRefData(bulkEntryRef.id).tallas.filter(t => t.colors.some(c => c.color.id === color.id)).map(t => (
                    <input
                      key={t.size}
                      type="number"
                      min="0"
                      value={bulkEntryData[t.size]?.[color.id] ?? 0}
                      onChange={e => handleBulkEntryChange(t.size, color.id, Number(e.target.value) || 0)}
                      className="bulk-input"
                    />
                  ))}
                </div>
              ))}
            </div>
            <div className="modal-actions">
              <button className="cancel-button" onClick={() => { setBulkEntryRef(null); setBulkEntryData({}) }}>Cancelar</button>
              <button className="primary-button" onClick={submitBulkEntry}><CheckCircle size={14} /> Aplicar entrada</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Editar Color */}
      {editingColor && (
        <div className="modal-backdrop" onClick={() => setEditingColor(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-heading">
              <h3>Editar color: {editingColor.name}</h3>
              <button className="close-button" onClick={() => setEditingColor(null)}><X size={18} /></button>
            </div>
            <div style={{ display: 'grid', gap: 16 }}>
              <label>Nombre<input value={editColorName} onChange={e => setEditColorName(e.target.value)} /></label>
              <label>
                Código hex
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input value={editColorHex} onChange={e => setEditColorHex(e.target.value)} style={{ flex: 1 }} />
                  <div className="swatch" style={{ width: 40, height: 36, background: editColorHex, borderRadius: 6, border: '1px solid rgba(147,197,253,.2)' }} />
                </div>
              </label>
            </div>
            <div className="modal-actions">
              <button className="cancel-button" onClick={() => setEditingColor(null)}>Cancelar</button>
              <button className="primary-button" onClick={saveEditColor}><Save size={14} /> Guardar</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Gestionar Tallas */}
      {editingSizesRef && (
        <div className="modal-backdrop" onClick={() => setEditingSizesRef(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-heading">
              <h3>Gestionar tallas personalizadas</h3>
              <button className="close-button" onClick={() => setEditingSizesRef(null)}><X size={18} /></button>
            </div>
            <div style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  value={newSizeName}
                  onChange={e => setNewSizeName(e.target.value)}
                  placeholder="Nueva talla (ej: 4XL, TALLA ÚNICA)"
                  style={{ flex: 1 }}
                  onKeyDown={e => e.key === 'Enter' && addCustomSize()}
                />
                <button className="primary-button" onClick={addCustomSize}><Plus size={14} /> Agregar</button>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--muted)' }}>Tallas por defecto: {DEFAULT_TALLAS.join(', ')}</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {(customSizes[editingSizesRef] || []).map(size => (
                  <span key={size} className="size-tag" style={{ background: 'var(--green)', color: 'white', padding: '4px 10px', borderRadius: 16, fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    {size}
                    <button className="icon-btn micro" onClick={() => removeCustomSize(editingSizesRef, size)} style={{ padding: 0 }}><X size={10} /></button>
                  </span>
                ))}
              </div>
              {(customSizes[editingSizesRef] || []).length === 0 && <p style={{ fontSize: '12px', color: 'var(--muted)' }}>Sin tallas personalizadas.</p>}
            </div>
            <div className="modal-actions">
              <button className="cancel-button" onClick={() => setEditingSizesRef(null)}>Cerrar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
