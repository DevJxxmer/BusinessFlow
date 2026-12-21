import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowRight, ArrowUpRight, Bell, CalendarDays, Check, ChevronDown, CircleDollarSign,
  CircleHelp, CreditCard, Edit3, LayoutDashboard, LockKeyhole, Mail,
  MapPin, Package, PackageMinus, PackagePlus, Pipette, Plus, ReceiptText, Search, Settings, Save, Sparkles, Star, SwatchBook, Tag, Trash2,
  TrendingUp, UserPlus, UserRound, WalletCards, X,
} from 'lucide-react'
import { CamisetasPage } from './components/SpecialInventory/CamisetasPage'
import { TransactionModal } from './components/TransactionModal'
import {
  createAgendaEvent, createFinancialTransaction, createInventoryMovement,
  archiveCatalogProduct, createCompoundSaleTransaction, createProject, createSaleTransaction, createShirtSaleTransaction, deleteFinancialTransaction,
  deleteSaleTransaction, deleteProject, getAgendaEvents,
  getFinancialTransactions, getInventoryMovements, getProducts, getProjects,
  getUserSettings, migrateLocalData, resetPasswordForEmail, saveCatalogProduct, saveUserSettings,
  signInWithPassword, signOut,
  signUpWithPassword, supabase, updateProject,
  type CatalogProductRow, type FinancialTransactionRow, type InventoryMovementRow,
} from './lib/supabase'

type View = 'Resumen' | 'Finanzas' | 'Inventario' | 'Agenda' | 'Configuración'
type PublicScreen = 'welcome' | 'login' | 'signup' | 'projects'
type TransactionType = 'income' | 'expense'
type ProductVariant = { id: string; color: string; price: number; sku: string }
type Product = { id: string; name: string; sku: string; price: number; hasVariants?: boolean; variantType?: 'color' | null; variants?: ProductVariant[] }
type ProductDraft = Omit<Product, 'id'>
type Movement = { id: string | number; productId: string; quantity: number; date: string; variantId?: string | null; productLabel?: string }

function catalogProducts(rows: CatalogProductRow[]): Product[] {
  const children = new Map<string, ProductVariant[]>()
  const variants = rows.filter((row) => row.parent_product_id)
    .sort((a, b) => (a.variant_position ?? 0) - (b.variant_position ?? 0))
  for (const row of variants) {
    if (!row.parent_product_id || !row.variant_color) continue
    const list = children.get(row.parent_product_id) ?? []
    list.push({ id: row.id, color: row.variant_color, price: Number(row.sale_price), sku: row.code })
    children.set(row.parent_product_id, list)
  }
  return rows.filter((row) => !row.parent_product_id).map((row) => {
    const variants = children.get(row.id) ?? []
    return { id: row.id, name: row.name, sku: row.code, price: Number(row.sale_price), hasVariants: variants.length > 0, variantType: variants.length ? 'color' : null, variants }
  })
}

function referenceLabels(products: Product[]) {
  const labels = new Map<string, string>()
  for (const product of products) {
    labels.set(product.id, product.name)
    for (const variant of product.variants ?? []) labels.set(variant.id, `${product.name} (${variant.color})`)
  }
  return labels
}

function preserveMovementLabels(movements: Movement[], product: Product) {
  const labels = referenceLabels([product])
  return movements.map((movement) => {
    const productLabel = labels.get(movement.productId)
    return productLabel ? { ...movement, productLabel } : movement
  })
}

function inventoryMovementShape(row: InventoryMovementRow): Movement {
  const productLabel = row.product?.variant_color ? `${row.product.name} (${row.product.variant_color})` : row.product?.name
  return { id: row.id, productId: row.product_id, quantity: row.quantity, date: row.movement_date, productLabel }
}
type Transaction = { id: string | number; title: string; client: string; productId?: string | null; shirtVariantId?: string | null; quantity: number; category: string; date: string; amount: number; type: TransactionType; account: string; saleType?: 'individual' | 'compound'; items?: { productId: string; name: string; sku: string; quantity: number; price: number }[]; compoundItems?: { productId: string; variantId?: string | null; variantColor?: string | null; name: string; sku: string; quantity: number; price: number }[] }

function financialTransactionShape(row: FinancialTransactionRow): Transaction {
  return { id: row.id, title: row.title, client: row.client, productId: row.product_id, shirtVariantId: row.shirt_variant_id, quantity: row.quantity, category: row.category, date: row.transaction_date, amount: Number(row.amount), type: row.transaction_type, account: row.account }
}
type AgendaEvent = { id: string | number; title: string; client: string; date: string; time: string; duration: string; type: 'reunion' | 'tarea' | 'recordatorio'; location: string; status: 'confirmada' | 'pendiente' }
type Project = { id: string; name: string; detail: string; initials: string; color: 'green' | 'coral' }
type SpecialInventory = { id: string; name: string }
type Settings = { businessName: string; ownerName: string; email: string; phone: string; currency: string; timezone: string; weekStartsOn: string; reminders: boolean; specialInventories: SpecialInventory[] }

const storageKeys = {
  selectedProject: 'businessflow:selectedProject', transactions: 'businessflow:transactions',
  products: 'businessflow:products', entries: 'businessflow:entries', exits: 'businessflow:exits',
  settings: 'businessflow:settings', agenda: 'businessflow:agenda',
} as const

const initialSettings: Settings = { businessName: '', ownerName: '', email: '', phone: '', currency: 'USD - Dólar estadounidense', timezone: 'GMT-3 · Buenos Aires', weekStartsOn: 'Lunes', reminders: true, specialInventories: [] }
const currencyCodes: Record<string, string> = { 'USD - Dólar estadounidense': 'USD', 'ARS - Peso argentino': 'ARS', 'COP - Peso colombiano': 'COP', 'EUR - Euro': 'EUR' }

function loadLocal<T>(key: string, fallback: T): T {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as T : fallback } catch { return fallback }
}

function saveLocal<T>(key: string, value: T) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* The app remains usable in memory if storage is unavailable. */ }
}

function userSettingsKey(ownerId: string) {
  return `${storageKeys.settings}:${ownerId}`
}

// Los inventarios especiales antiguos se guardaban como strings (solo existía 'camisetas'); se convierten al formato actual.
function normalizeSpecialInventories(value: unknown): SpecialInventory[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => typeof item === 'string' ? { id: item, name: item === 'camisetas' ? 'Camisetas' : item } : (item as SpecialInventory))
    .filter((item) => Boolean(item) && typeof item.id === 'string' && typeof item.name === 'string')
}

function normalizeSettings(value: unknown): Settings {
  if (!value || typeof value !== 'object') return initialSettings
  return { ...initialSettings, ...(value as Partial<Settings>), specialInventories: normalizeSpecialInventories((value as Settings).specialInventories) }
}

// Mensaje accionable cuando faltan funciones RPC en la base de datos (schema.sql incompleto).
function friendlyDbError(message: string) {
  return message.includes('PGRST202') || message.includes('Could not find the function')
    ? 'Falta una función en la base de datos. Abre el SQL Editor de Supabase, ejecuta el archivo supabase/schema.sql completo y vuelve a intentarlo.'
    : message
}

function catalogWriteError(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error && typeof (error as { message: unknown }).message === 'string') {
    const message = (error as { message: string }).message
    if (/duplicate|unique/i.test(message)) return 'El código SKU o uno de los colores ya existe en este proyecto.'
    return message
  }
  return 'No se pudo guardar el producto.'
}

function today() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: 'short' }).format(new Date(`${value}T12:00:00`))
}

function formatLongDate(value = new Date()) {
  return new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).format(value)
}

function formatMoney(value: number, settings: Settings) {
  const code = currencyCodes[settings.currency] ?? 'USD'
  const decimals = code === 'COP' ? 0 : 2
  return new Intl.NumberFormat(code === 'COP' ? 'es-CO' : 'es-AR', { style: 'currency', currency: code, minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value)
}

function projectShape(project: { id: string; name: string }, index: number): Project {
  return { id: project.id, name: project.name, detail: index === 0 ? 'Proyecto principal' : 'Proyecto compartido', initials: project.name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase(), color: index % 2 === 0 ? 'green' : 'coral' }
}

function App() {
  const [publicScreen, setPublicScreen] = useState<PublicScreen>('welcome')
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [accountId, setAccountId] = useState<string | null>(null)
  const settingsOwnerRef = useRef<string | null>(null)
  const [authMessage, setAuthMessage] = useState('')
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(() => loadLocal<string | null>(storageKeys.selectedProject, null))
  const [projects, setProjects] = useState<Project[]>([])
  const [activeView, setActiveView] = useState<View>('Resumen')
  const [settings, setSettings] = useState<Settings>(() => normalizeSettings(loadLocal<unknown>(storageKeys.settings, initialSettings)))
  const [transactions, setTransactions] = useState<Transaction[]>(() => loadLocal(storageKeys.transactions, []))
  const [products, setProducts] = useState<Product[]>(() => loadLocal(storageKeys.products, []))
  const [entries, setEntries] = useState<Movement[]>(() => loadLocal(storageKeys.entries, []))
  const [exits, setExits] = useState<Movement[]>(() => loadLocal(storageKeys.exits, []))
  const [isTransactionModalOpen, setTransactionModalOpen] = useState(false)
  const [isProductModalOpen, setProductModalOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [editingVariant, setEditingVariant] = useState<ProductVariant | null>(null)
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [specialMenuOpen, setSpecialMenuOpen] = useState(false)
  const [activeSpecialId, setActiveSpecialId] = useState<string | null>(null)

  const activeProject = projects.find((project) => project.id === selectedProjectId)
  const hasCamisetas = Array.isArray(settings.specialInventories) && settings.specialInventories.some((item) => item.id === 'camisetas')
  const activeSpecial = activeSpecialId ? settings.specialInventories.find((item) => item.id === activeSpecialId) ?? null : null
  // Cualquier inventario especial activo se muestra con la misma interfaz (tipo camisetas).
  // Cada cuenta guarda sus ajustes por separado; sin sesión real (modo demo) se usa una clave local.
  const settingsOwnerId = accountId ?? 'demo-local'

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setIsAuthenticated(Boolean(data.session))
      setAccountId(data.session?.user.id ?? null)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsAuthenticated(Boolean(session))
      setAccountId(session?.user.id ?? null)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!supabase || !isAuthenticated) return
    getProjects().then(({ data, error }) => {
      if (error) { setAuthMessage(error.message); return }
      setProjects((data ?? []).map(projectShape))
    })
  }, [isAuthenticated])

  useEffect(() => {
    if (selectedProjectId) saveLocal(storageKeys.selectedProject, selectedProjectId)
    else localStorage.removeItem(storageKeys.selectedProject)
  }, [selectedProjectId])

  useEffect(() => {
    if (!supabase || !selectedProjectId) return
    let cancelled = false
    Promise.all([getFinancialTransactions(selectedProjectId), getProducts(selectedProjectId), getInventoryMovements(selectedProjectId)]).then(([finance, catalog, movements]) => {
      if (cancelled) return
      if (finance.error) setAuthMessage(finance.error.message)
      else setTransactions((finance.data ?? []).map(financialTransactionShape))
      if (catalog.error) setAuthMessage(catalog.error.message)
      else setProducts(catalogProducts(catalog.data ?? []))
      if (movements.error) setAuthMessage(movements.error.message)
      else {
        const all = movements.data ?? []
        setEntries(all.filter((item) => item.movement_type === 'entry').map(inventoryMovementShape))
        setExits(all.filter((item) => item.movement_type === 'exit').map(inventoryMovementShape))
      }
    })
    return () => { cancelled = true }
  }, [selectedProjectId])

  useEffect(() => saveLocal(storageKeys.transactions, transactions), [transactions])
  useEffect(() => saveLocal(storageKeys.products, products), [products])
  useEffect(() => saveLocal(storageKeys.entries, entries), [entries])
  useEffect(() => saveLocal(storageKeys.exits, exits), [exits])
  // Al iniciar sesión se aplican los ajustes guardados de esa cuenta (local por usuario y, si hay Supabase, en la nube).
  useEffect(() => {
    const key = userSettingsKey(settingsOwnerId)
    const ownRaw = localStorage.getItem(key)
    const legacyRaw = ownRaw ?? localStorage.getItem(storageKeys.settings)
    settingsOwnerRef.current = settingsOwnerId
    if (ownRaw || legacyRaw) {
      try {
        const loaded = normalizeSettings(JSON.parse((ownRaw ?? legacyRaw) as string))
        setSettings(loaded)
        if (!ownRaw) saveLocal(key, loaded)
      } catch { setSettings(initialSettings) }
    } else {
      setSettings(initialSettings)
    }
    if (!supabase || !accountId) return
    let cancelled = false
    getUserSettings(accountId).then(({ data, error }) => {
      if (cancelled || error || !data) return
      const remoteSettings = normalizeSettings(data.settings)
      settingsOwnerRef.current = settingsOwnerId
      setSettings(remoteSettings)
      saveLocal(key, remoteSettings)
    })
    return () => { cancelled = true }
    // Solo se recarga al cambiar de cuenta; los cambios posteriores se guardan, no se vuelven a cargar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsOwnerId])

  useEffect(() => {
    if (settingsOwnerRef.current === settingsOwnerId) saveLocal(userSettingsKey(settingsOwnerId), settings)
  }, [settings, settingsOwnerId])

  // Respaldo permanente en Supabase (con debounce) cuando hay sesión real.
  useEffect(() => {
    if (!supabase || !accountId || settingsOwnerRef.current !== settingsOwnerId) return
    const ownerId = accountId
    const ownerKey = settingsOwnerId
    const snapshot = settings
    const timer = window.setTimeout(() => {
      if (settingsOwnerRef.current !== ownerKey) return
      void saveUserSettings(ownerId, snapshot).then(({ error }) => {
        if (error) console.warn('No se pudieron guardar los ajustes en Supabase:', error.message)
      })
    }, 600)
    return () => window.clearTimeout(timer)
  }, [settings, accountId, settingsOwnerId])

  useEffect(() => {
    const finePointer = window.matchMedia('(hover: hover)').matches
    if (!finePointer) return
    const root = document.documentElement
    let raf = 0
    let targetX = window.innerWidth / 2
    let targetY = window.innerHeight / 2
    let currentX = targetX
    let currentY = targetY
    const tick = () => {
      currentX += (targetX - currentX) * 0.22
      currentY += (targetY - currentY) * 0.22
      root.style.setProperty('--cursor-x', `${currentX}px`)
      root.style.setProperty('--cursor-y', `${currentY}px`)
      if (Math.abs(targetX - currentX) > 0.5 || Math.abs(targetY - currentY) > 0.5) {
        raf = requestAnimationFrame(tick)
      } else {
        raf = 0
      }
    }
    const onPointerMove = (event: PointerEvent) => {
      targetX = event.clientX
      targetY = event.clientY
      if (!raf) raf = requestAnimationFrame(tick)
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])

  const totals = useMemo(() => transactions.reduce((result, item) => ({ ...result, [item.type]: result[item.type] + item.amount }), { income: 0, expense: 0 }), [transactions])

  const saveSettings = async (nextSettings: Settings): Promise<string | null> => {
    settingsOwnerRef.current = settingsOwnerId
    setSettings(nextSettings)
    saveLocal(userSettingsKey(settingsOwnerId), nextSettings)
    if (supabase && accountId) {
      const { error } = await saveUserSettings(accountId, nextSettings)
      if (error) return `No se pudo guardar en la nube: ${error.message}. Tus ajustes quedaron guardados en este dispositivo.`
    }
    return null
  }

  // Abre una vista normal (y desactiva cualquier inventario especial activo).
  const openView = (label: View) => {
    setActiveSpecialId(null)
    setActiveView(label)
  }

  // Crea (o abre, si ya existe) un inventario especial y navega a su categoría.
  const createSpecialInventory = async (name: string, id?: string) => {
    console.log('createSpecialInventory called with:', name, id);
    const trimmed = name.trim()
    if (!trimmed) return
    setSpecialMenuOpen(false)
    // Si se pasa un id específico y ya existe ese inventario, abrirlo en lugar de duplicarlo.
    if (id) {
      const existing = settings.specialInventories.find((item) => item.id === id)
      if (existing) { setActiveSpecialId(id); return }
    }
    const newItem: SpecialInventory = { id: id ?? `special-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, name: trimmed }
    console.log('Adding new item:', newItem);
    const error = await saveSettings({ ...settings, specialInventories: [...settings.specialInventories, newItem] })
    console.log('Error from saveSettings:', error);
    if (error) { window.alert(error); return }
    setActiveSpecialId(newItem.id)
  }

  // Renombra un inventario especial (el nombre se guarda en la cuenta del usuario).
  const renameSpecialInventory = async (id: string, name: string) => {
    const trimmed = name.trim()
    if (!trimmed) return
    const error = await saveSettings({ ...settings, specialInventories: settings.specialInventories.map((item) => item.id === id ? { ...item, name: trimmed } : item) })
    if (error) window.alert(error)
  }

  if (!isAuthenticated) {
    if (publicScreen === 'welcome') return <WelcomeScreen onStart={() => setPublicScreen('login')} onSignup={() => { setAuthMessage(''); setPublicScreen('signup') }} />
    if (publicScreen === 'login') return <><div className="app-cursor-glow" aria-hidden="true" /><LoginScreen message={authMessage} onBack={() => setPublicScreen('welcome')} onSignup={() => { setAuthMessage(''); setPublicScreen('signup') }} onForgot={async (email) => { const result = await resetPasswordForEmail(email); setAuthMessage(result.error ? result.error.message : 'Revisa tu correo para restablecer la contraseña.') }} onLogin={async (email, password) => { const result = await signInWithPassword(email, password); if (result.error) setAuthMessage(result.error?.message?.includes('{}') ? 'Error de conexión. Inténtalo de nuevo.' : result.error.message); else setPublicScreen('projects') }} /></>
    if (publicScreen === 'signup') return <><div className="app-cursor-glow" aria-hidden="true" /><SignupScreen message={authMessage} onBack={() => setPublicScreen('login')} onSignup={async (name, email, password) => { const result = await signUpWithPassword(email, password, name); if (result.error) { setAuthMessage(result.error?.message?.includes('{}') ? 'Error de conexión. Inténtalo de nuevo.' : result.error.message); return } if (result.data?.session) { setAuthMessage(''); setPublicScreen('projects') } else { setAuthMessage('Cuenta creada. Revisa tu correo para confirmar el acceso.'); setPublicScreen('login') } }} /></>
    return <><div className="app-cursor-glow" aria-hidden="true" /><ProjectScreen projects={projects} message={authMessage} onBack={() => setPublicScreen('login')} onSelect={(projectId) => { setSelectedProjectId(projectId); setIsAuthenticated(true) }} onCreate={async (name) => { const user = supabase ? await supabase.auth.getUser() : { data: { user: null } }; if (!user.data.user) return 'Sesión no encontrada'; const result = await createProject(name, user.data.user.id); if (result.error || !result.data) return result.error?.message ?? 'No se pudo crear el proyecto'; const project = projectShape(result.data, projects.length); setProjects((current) => [...current, project]); setSelectedProjectId(project.id); return null }} onRename={async (project, name) => { const result = await updateProject(project.id, name); if (result.error) return result.error.message; setProjects((current) => current.map((item) => item.id === project.id ? { ...item, name, initials: name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase() } : item)); return null }} onDelete={async (project) => { if (projects.length <= 1) return 'Debe existir al menos un proyecto'; const result = await deleteProject(project.id); if (result.error) return result.error.message; setProjects((current) => current.filter((item) => item.id !== project.id)); if (selectedProjectId === project.id) setSelectedProjectId(null); return null }} /></>
  }

  if (!selectedProjectId) return <><div className="app-cursor-glow" aria-hidden="true" /><ProjectScreen projects={projects} message={authMessage} onBack={() => { setIsAuthenticated(false); setPublicScreen('login') }} onSelect={setSelectedProjectId} onCreate={async (name) => { const user = supabase ? await supabase.auth.getUser() : { data: { user: null } }; if (!user.data.user) return 'Sesión no encontrada'; const result = await createProject(name, user.data.user.id); if (result.error || !result.data) return result.error?.message ?? 'No se pudo crear el proyecto'; const project = projectShape(result.data, projects.length); setProjects((current) => [...current, project]); setSelectedProjectId(project.id); return null }} onRename={async (project, name) => { const result = await updateProject(project.id, name); if (result.error) return result.error.message; setProjects((current) => current.map((item) => item.id === project.id ? { ...item, name, initials: name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase() } : item)); return null }} onDelete={async (project) => { if (projects.length <= 1) return 'Debe existir al menos un proyecto'; const result = await deleteProject(project.id); if (result.error) return result.error.message; setProjects((current) => current.filter((item) => item.id !== project.id)); return null }} /></>

  const addTransaction = async (form: FormData): Promise<string | null> => {
    const mode = String(form.get('mode') ?? '')
    const title = String(form.get('title') ?? '').trim()
    const client = String(form.get('client') ?? '').trim()
    const quantity = Number(form.get('quantity'))
    const date = String(form.get('date') ?? '')
    const account = String(form.get('account') || 'Efectivo')
    const amount = Number(form.get('amount'))
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 2147483647 || !date) return 'Indica una cantidad entera válida y una fecha.'
    if (mode !== 'income' && (!Number.isFinite(amount) || amount <= 0)) return 'Ingresa un monto válido.'
    if (mode !== 'expense' && !client) return 'Ingresa el nombre del cliente.'

    if (mode === 'specialIncome') {
      const variantId = String(form.get('variantId') ?? '')
      if (!variantId) return 'Selecciona una variante de camiseta.'
      if (!supabase) return 'El inventario especial requiere una conexión con Supabase.'
      const { data, error } = await createShirtSaleTransaction(selectedProjectId, {
        variant_id: variantId, client, quantity, transaction_date: date, amount, account,
      })
      if (error || !data) {
        if (error && (('code' in error && error.code === 'PGRST202') || error.message.includes('Could not find the function'))) {
          return 'Para activar el ingreso especial, aplica en Supabase la migración 20261221_shirt_sale_transactions.sql.'
        }
        return error?.message ?? 'No se pudo confirmar la venta especial.'
      }
      setTransactions((current) => [financialTransactionShape(data), ...current])
    } else if (mode === 'income') {
      const compoundRaw = String(form.get('compoundItems') ?? '[]')
      let compoundItems: { productId: string; variantId?: string | null; variantColor?: string | null; name: string; sku: string; quantity: number; price: number }[] = []
      try { compoundItems = JSON.parse(compoundRaw) } catch { compoundItems = [] }
      const category = String(form.get('category') || 'Ventas')

      const stockCheck = (productId: string, variantId: string | null | undefined, _qty: number) => {
        const checkId = variantId ?? productId
        const unitsForProduct = (movements: Movement[]) => movements.reduce((sum, item) => sum + (item.productId === checkId ? item.quantity : 0), 0)
        return unitsForProduct(entries) - unitsForProduct(exits)
      }

      if (compoundItems.length > 0) {
        // Venta con uno o más productos (compuesta si son 2+, individual si es 1).
        for (const item of compoundItems) {
          const product = products.find((p) => p.id === item.productId)
          if (!product) return 'Selecciona productos válidos para la venta.'
          if (item.quantity > stockCheck(item.productId, item.variantId, item.quantity)) {
            return `Stock insuficiente para ${product.name}. Disponible: ${stockCheck(item.productId, item.variantId, item.quantity)} unidades.`
          }
        }
        const total = compoundItems.reduce((sum, item) => sum + item.quantity * item.price, 0)
        if (!Number.isFinite(total) || total <= 0) return 'Ingresa un monto válido.'
        const isCompound = compoundItems.length >= 2
        const title = isCompound ? 'Venta compuesta' : `${compoundItems[0].name} × ${compoundItems[0].quantity}`
        if (supabase) {
          const { data, error } = await createCompoundSaleTransaction(selectedProjectId, {
            client, category, transaction_date: date, amount: total, account,
            items: compoundItems.map((item) => ({ productId: item.productId, variantId: item.variantId ?? null, variantColor: item.variantColor ?? null, quantity: item.quantity, unitPrice: item.price, subtotal: item.quantity * item.price })),
          })
          if (error || !data) return error ? friendlyDbError(error.message) : 'No se pudo confirmar el ingreso.'
          const tx: Transaction = {
            id: data.id, title, client, productId: null, quantity: data.quantity,
            category, date, amount: Number(data.amount), type: 'income', account,
            saleType: isCompound ? 'compound' : 'individual',
            compoundItems: compoundItems.map((item) => ({ ...item, price: Number(item.price.toFixed(2)) })),
          }
          setTransactions((current) => [tx, ...current])
          for (const item of compoundItems) {
            setExits((current) => [...current, { id: `exit-${Date.now()}-${item.productId}-${item.variantId ?? ''}`, productId: item.productId, variantId: item.variantId ?? null, quantity: item.quantity, date }])
          }
        } else {
          const id = `tx-${Date.now()}`
          const tx: Transaction = { id, title, client, productId: null, quantity: compoundItems.reduce((s, i) => s + i.quantity, 0), category, date, amount: total, type: 'income', account, saleType: isCompound ? 'compound' : 'individual', compoundItems }
          setTransactions((current) => [tx, ...current])
          for (const item of compoundItems) {
            setExits((current) => [...current, { id: `exit-${id}-${item.productId}-${item.variantId ?? ''}`, productId: item.productId, variantId: item.variantId ?? null, quantity: item.quantity, date }])
          }
        }
      } else {
        // Venta individual: comportamiento actual (sin ítems en el modal).
        const product = products.find((item) => item.id === form.get('productId'))
        if (!product) return 'Selecciona un producto válido.'
        const available = stockCheck(product.id, null, quantity)
        if (quantity > available) return `Stock insuficiente. Disponible: ${available} unidades.`
        const saleAmount = quantity * product.price
        const saleTitle = `${product.name} × ${quantity}`
        if (supabase) {
          const { data, error } = await createSaleTransaction(selectedProjectId, { title: saleTitle, client, product_id: product.id, quantity, category, transaction_date: date, amount: saleAmount, account })
          if (error || !data) return error ? friendlyDbError(error.message) : 'No se pudo confirmar el ingreso.'
          const sale = data as { transaction: Omit<Transaction, 'type'>; movement: Movement }
          setTransactions((current) => [{ ...sale.transaction, type: 'income', amount: Number(sale.transaction.amount), saleType: 'individual' }, ...current])
          setExits((current) => [...current, sale.movement])
        } else {
          setExits((current) => [...current, { id: `exit-${Date.now()}`, productId: product.id, quantity, date }])
          setTransactions((current) => [{ id: `tx-${Date.now()}`, title: saleTitle, client, productId: product.id, quantity, category, date, amount: saleAmount, type: 'income', account, saleType: 'individual' }, ...current])
        }
      }
    } else if (mode === 'simpleIncome') {
      const compoundRaw = String(form.get('compoundItems') ?? '[]')
      let compoundItems: { productId: string; variantId?: string | null; variantColor?: string | null; name: string; sku: string; quantity: number; price: number }[] = []
      try { compoundItems = JSON.parse(compoundRaw) } catch { compoundItems = [] }
      const category = String(form.get('category') || 'Ventas')
      const saleAmount = amount
      if (!Number.isFinite(saleAmount) || saleAmount <= 0) return 'Ingresa un monto final válido.'

      const stockCheck = (productId: string, variantId?: string | null) => {
        const checkId = variantId ?? productId
        const unitsForProduct = (movements: Movement[]) => movements.reduce((sum, item) => sum + (item.productId === checkId ? item.quantity : 0), 0)
        return unitsForProduct(entries) - unitsForProduct(exits)
      }

      // Si no hay compoundItems, usar el camino tradicional (un producto desde productId/quantity del form)
      if (compoundItems.length === 0) {
        const product = products.find((item) => item.id === form.get('productId'))
        if (!product) return 'Selecciona un producto válido.'
        const available = stockCheck(product.id, null)
        if (quantity > available) return `Stock insuficiente. Disponible: ${available} unidades.`
        const saleTitle = `${product.name} × ${quantity}`
        if (supabase) {
          const { data, error } = await createSaleTransaction(selectedProjectId, { title: saleTitle, client, product_id: product.id, quantity, category, transaction_date: date, amount: saleAmount, account })
          if (error || !data) return error ? friendlyDbError(error.message) : 'No se pudo confirmar el ingreso.'
          const sale = data as { transaction: Omit<Transaction, 'type'>; movement: Movement }
          setTransactions((current) => [{ ...sale.transaction, type: 'income', amount: Number(sale.transaction.amount), saleType: 'individual' }, ...current])
          setExits((current) => [...current, sale.movement])
        } else {
          setExits((current) => [...current, { id: `exit-${Date.now()}`, productId: product.id, quantity, date }])
          setTransactions((current) => [{ id: `tx-${Date.now()}`, title: saleTitle, client, productId: product.id, quantity, category, date, amount: saleAmount, type: 'income', account, saleType: 'individual' }, ...current])
        }
        return null
      }

      // Validar stock para cada producto en compoundItems
      for (const item of compoundItems) {
        const product = products.find((p) => p.id === item.productId)
        if (!product) return 'Selecciona productos válidos para el ingreso simple.'
        if (item.quantity > stockCheck(item.productId, item.variantId ?? null)) {
          return `Stock insuficiente para ${product.name}. Disponible: ${stockCheck(item.productId, item.variantId ?? null)} unidades.`
        }
      }

      if (compoundItems.length >= 2) {
        // Venta compuesta simple: una sola operación con monto manual y múltiples productos.
        const id = `tx-${Date.now()}`
        const tx: Transaction = {
          id, title: 'Venta compuesta', client, productId: null,
          quantity: compoundItems.reduce((s, i) => s + i.quantity, 0), category, date, amount: saleAmount,
          type: 'income', account, saleType: 'compound',
          compoundItems: compoundItems.map((item) => ({ ...item, price: Number(item.price.toFixed(2)) })),
        }
        setTransactions((current) => [tx, ...current])
        for (const item of compoundItems) {
          setExits((current) => [...current, { id: `exit-${id}-${item.productId}-${item.variantId ?? ''}`, productId: item.productId, variantId: item.variantId ?? null, quantity: item.quantity, date }])
        }
      } else {
        // Ingreso simple individual: un producto desde compoundItems, monto manual.
        const item = compoundItems[0]
        const product = products.find((p) => p.id === item.productId)
        if (!product) return 'Selecciona un producto válido.'
        const saleTitle = `${product.name} × ${item.quantity}`
        setExits((current) => [...current, { id: `exit-${Date.now()}`, productId: product.id, quantity: item.quantity, date }])
        setTransactions((current) => [{
          id: `tx-${Date.now()}`, title: saleTitle, client, productId: product.id,
          quantity: item.quantity, category, date, amount: saleAmount, type: 'income', account,
          saleType: 'individual', items: [{ productId: product.id, name: product.name, sku: product.sku, quantity: item.quantity, price: item.price }],
        }, ...current])
      }
    } else if (mode === 'expense') {
      if (!title) return 'Ingresa una descripción del gasto.'
      const category = String(form.get('category') || 'Gastos')
      if (supabase) {
        const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client: client || 'Sin proveedor', product_id: null, quantity, category, transaction_date: date, amount, transaction_type: 'expense', account })
        if (error || !data) return error?.message ?? 'No se pudo guardar el gasto.'
        setTransactions((current) => [financialTransactionShape(data), ...current])
      } else {
        setTransactions((current) => [{ id: `tx-${Date.now()}`, title, client: client || 'Sin proveedor', productId: null, quantity, category, date, amount, type: 'expense', account }, ...current])
      }
    } else return 'Selecciona un tipo de operación válido.'
    return null
  }

  const refreshData = async () => {
    if (!supabase || !selectedProjectId) return
    const [finance, catalog, movements] = await Promise.all([getFinancialTransactions(selectedProjectId), getProducts(selectedProjectId), getInventoryMovements(selectedProjectId)])
    setTransactions((finance.data ?? []).map(financialTransactionShape))
    if (!catalog.error) setProducts(catalogProducts(catalog.data ?? []))
    if (!movements.error) {
      const all = movements.data ?? []
      setEntries(all.filter((item) => item.movement_type === 'entry').map(inventoryMovementShape))
      setExits(all.filter((item) => item.movement_type === 'exit').map(inventoryMovementShape))
    }
  }

  const deleteTransaction = async (transaction: Transaction) => {
    const confirmation = transaction.shirtVariantId
      ? '¿Eliminar esta venta especial? Se devolverán las unidades al inventario de camisetas.'
      : '¿Eliminar esta operación? Esta acción no se puede deshacer.'
    if (!window.confirm(confirmation)) return
    if (supabase && selectedProjectId) {
      const result = transaction.type === 'income' ? await deleteSaleTransaction(transaction.id) : await deleteFinancialTransaction(transaction.id)
      if (result.error) { window.alert(friendlyDbError(result.error.message)); return }
    }
    setTransactions((current) => current.filter((item) => item.id !== transaction.id))
    if (transaction.type === 'income' && !supabase) await refreshData()
  }

  const readDraft = (event: FormEvent<HTMLFormElement>): ProductDraft => {
    const form = new FormData(event.currentTarget)
    let variants: ProductVariant[] = []
    try { variants = JSON.parse(String(form.get('variants') || '[]')) } catch { variants = [] }
    return {
      name: String(form.get('name')).trim(),
      sku: String(form.get('sku')).trim(),
      price: Number(form.get('price')),
      variants,
    }
  }

  const addProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const error = await saveProduct(readDraft(event), null)
    if (error) { window.alert(error); return }
    closeProductModal()
  }

  const editProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!editingProduct) return
    const error = await saveProduct(readDraft(event), editingProduct)
    if (error) { window.alert(error); return }
    closeProductModal()
  }

  const closeProductModal = () => {
    setProductModalOpen(false)
    setEditingProduct(null)
    setEditingVariant(null)
  }

  const rememberMovementLabels = (product: Product) => {
    setEntries((current) => preserveMovementLabels(current, product))
    setExits((current) => preserveMovementLabels(current, product))
  }

  const saveProduct = async (draft: ProductDraft, original: Product | null): Promise<string | null> => {
    const variants = (draft.variants ?? []).map((variant, index) => ({ ...variant, sku: `${draft.sku}.${index + 1}` }))
    const nextCodes = new Set([draft.sku, ...variants.map((variant) => variant.sku)])
    if (products.some((item) => item.id !== original?.id && [item.sku, ...(item.variants ?? []).map((variant) => variant.sku)].some((sku) => nextCodes.has(sku)))) {
      return 'Ya existe un producto o una variante con uno de esos códigos SKU.'
    }

    let saved: Product
    if (supabase) {
      if (!selectedProjectId) return 'Selecciona un proyecto para guardar el producto.'
      const existingIds = new Set(original?.variants?.map((variant) => variant.id))
      const { data, error } = await saveCatalogProduct(selectedProjectId, original?.id ?? null, {
        code: draft.sku, name: draft.name, sale_price: draft.price,
        variants: variants.map(({ id, color, price }) => ({ id: existingIds.has(id) ? id : null, color, price })),
      })
      if (error) return catalogWriteError(error)
      const [product] = catalogProducts(data ?? [])
      if (!product) return 'No se pudo guardar el producto.'
      saved = product
    } else {
      saved = { ...draft, id: original?.id ?? `local-${crypto.randomUUID()}`, variants, hasVariants: variants.length > 0, variantType: variants.length ? 'color' : null }
    }

    if (original) rememberMovementLabels(original)
    setProducts((current) => original ? current.map((item) => item.id === original.id ? saved : item) : [...current, saved])
    return null
  }

  const removeProduct = async (product: Product) => {
    if (!window.confirm(`¿Eliminar el producto "${product.name}" y todas sus variantes? Los movimientos históricos se conservarán.`)) return
    if (supabase) {
      if (!selectedProjectId) { window.alert('Selecciona un proyecto para eliminar el producto.'); return }
      const { error } = await archiveCatalogProduct(selectedProjectId, product.id)
      if (error) { window.alert(catalogWriteError(error)); return }
    }
    rememberMovementLabels(product)
    setProducts((current) => current.filter((item) => item.id !== product.id))
  }

  const migrate = async () => {
    if (!supabase || !selectedProjectId) { window.alert('Conecta Supabase y selecciona un proyecto primero.'); return }
    if (!window.confirm('La importación agregará los datos locales al proyecto seleccionado. ¿Continuar?')) return
    const result = await migrateLocalData(selectedProjectId, {
      products: loadLocal<Product[]>(storageKeys.products, []),
      entries: loadLocal<Movement[]>(storageKeys.entries, []),
      exits: loadLocal<Movement[]>(storageKeys.exits, []),
      transactions: loadLocal<Transaction[]>(storageKeys.transactions, []).filter((item) => !item.shirtVariantId),
      agenda: loadLocal<AgendaEvent[]>(storageKeys.agenda, []),
    })
    if (result.error) { window.alert(friendlyDbError(result.error.message)); return }
    await refreshData()
    window.alert('Migración completada sin afectar los datos originales locales.')
  }

  return <div className="app-shell"><div className="app-cursor-glow" aria-hidden="true" />
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark">b</span><span>business<span className="brand-accent">flow</span></span></div>
      <div className="workspace-menu-wrap">
        <button className="workspace-switcher" onClick={() => { setWorkspaceMenuOpen((value) => !value); setProfileMenuOpen(false) }} aria-expanded={workspaceMenuOpen}>
          <span className={`workspace-dot ${activeProject?.color ?? 'green'}`}>{activeProject?.initials ?? 'BF'}</span>
          <span className="workspace-name">{activeProject?.name ?? 'Mi negocio'}<small>{activeProject?.detail ?? 'Proyecto activo'}</small></span><ChevronDown size={15} />
        </button>
        {workspaceMenuOpen && <div className="popover workspace-popover"><span className="popover-label">TUS PROYECTOS</span>{projects.map((project) => <button key={project.id} className={`popover-option ${project.id === selectedProjectId ? 'selected' : ''}`} onClick={() => { setSelectedProjectId(project.id); setWorkspaceMenuOpen(false) }}><span className={`workspace-dot ${project.color}`}>{project.initials}</span><span><strong>{project.name}</strong><small>{project.detail}</small></span></button>)}<button className="popover-create" onClick={() => { setWorkspaceMenuOpen(false); openView('Configuración') }}><Plus size={14} /> Administrar proyectos</button></div>}
      </div>
      <nav aria-label="Navegación principal"><span className="nav-label">Espacio de trabajo</span>{([{ label: 'Resumen', icon: LayoutDashboard }, { label: 'Finanzas', icon: WalletCards }, { label: 'Inventario', icon: Package }, { label: 'Agenda', icon: CalendarDays }] as const).map(({ label, icon: Icon }) => <Fragment key={label}>{label === 'Inventario' ? <div className={`nav-item nav-item-group ${activeView === label && !activeSpecialId ? 'active' : ''}`}><button className="nav-main-button" onClick={() => openView(label)}><Icon size={18} /><span>{label}</span></button><button className="nav-plus-button" aria-label="Agregar inventario especial" title="Agregar inventario especial" aria-expanded={specialMenuOpen} onClick={() => { setSpecialMenuOpen((value) => !value) }}><Plus size={14} /></button>{specialMenuOpen && <div className="popover specials-popover"><span className="popover-label">AGREGAR INVENTARIOS ESPECIALES</span><button className="popover-option specials-option" onClick={() => { void createSpecialInventory('Inventario Especial Para Camisetas', 'camisetas') }}><span className="specials-icon"><Star size={14} /></span><span><strong>Inventario Especial Para Camisetas</strong><small>{hasCamisetas ? 'Agregado · abrir categoría' : 'Agrega esta categoría'}</small></span></button><form className="specials-form" onSubmit={(event) => { event.preventDefault(); const input = event.currentTarget.elements.namedItem('name'); if (!(input instanceof HTMLInputElement) || !input.value.trim()) return; const value = input.value; input.value = ''; void createSpecialInventory(value) }}><input name="name" placeholder="Nombre del inventario especial..." maxLength={40} aria-label="Nombre del inventario especial" required /><button className="primary-button" type="submit"><Plus size={13} /> Crear</button></form></div>}</div> : <button className={`nav-item ${activeView === label && !activeSpecialId ? 'active' : ''}`} onClick={() => openView(label)}><Icon size={18} /><span>{label}</span></button>}{label === 'Inventario' && settings.specialInventories.map((item) => <button key={item.id} className={`nav-item nav-sub-item ${activeSpecialId === item.id ? 'active' : ''}`} onClick={() => setActiveSpecialId(item.id)}><Star size={15} /><span>{item.name}</span></button>)}</Fragment>)}<span className="nav-label nav-label-lower">Cuenta</span><button className={`nav-item ${activeView === 'Configuración' && !activeSpecialId ? 'active' : ''}`} onClick={() => openView('Configuración')}><Settings size={18} /><span>Configuración</span></button></nav>
      <div className="sidebar-bottom"><div className="help-link"><CircleHelp size={17} /><span>Centro de ayuda</span></div><div className="user-card"><span className="avatar">US</span><span><strong>Mi cuenta</strong><small>Administrador</small></span></div></div>
    </aside>
    <main className="main-content">
      <header className="topbar"><div className="breadcrumb"><span>Espacio de trabajo</span><span>/</span><strong>{activeSpecial?.name ?? activeView}</strong></div><div className="top-actions"><button className="icon-button" aria-label="Notificaciones"><Bell size={19} /></button><div className="profile-menu-wrap"><button className="profile-button" onClick={() => { setProfileMenuOpen((value) => !value); setWorkspaceMenuOpen(false) }} aria-expanded={profileMenuOpen}><span className="avatar avatar-small">BF</span><ChevronDown size={15} /></button>{profileMenuOpen && <div className="popover profile-popover"><button className="popover-action" onClick={() => { openView('Configuración'); setProfileMenuOpen(false) }}><Settings size={15} /> Configuración</button><button className="popover-action danger" onClick={async () => { await signOut(); settingsOwnerRef.current = null; setAccountId(null); setSelectedProjectId(null); setIsAuthenticated(false); setPublicScreen('login'); setProfileMenuOpen(false) }}>Cerrar sesión</button></div>}</div></div></header>
      <div className="page-content" data-view={activeView}>
        <div className="view-enter" key={activeSpecial?.id ?? activeView} role="tabpanel" aria-label={activeSpecial?.name ?? activeView}>
          {activeSpecial ? (
            <CamisetasPage projectId={selectedProjectId!} name={activeSpecial.name} inventoryId={activeSpecial.id} onRename={renameSpecialInventory} />
          ) : null}
          {!activeSpecial && activeView === 'Resumen' && <Dashboard totals={totals} transactions={transactions} products={products} entries={entries} exits={exits} settings={settings} onNew={() => setTransactionModalOpen(true)} onView={openView} />}
          {!activeSpecial && activeView === 'Finanzas' && <FinancePage transactions={transactions} products={products} totals={totals} settings={settings} onNew={() => setTransactionModalOpen(true)} onDelete={deleteTransaction} />}
          {!activeSpecial && activeView === 'Inventario' && <InventoryPage projectId={selectedProjectId} products={products} entries={entries} exits={exits} setEntries={setEntries} setExits={setExits} settings={settings} onAddProduct={() => { setEditingProduct(null); setEditingVariant(null); setProductModalOpen(true) }} onEditProduct={(product) => { setEditingVariant(null); setEditingProduct(product); setProductModalOpen(true) }} onDeleteProduct={removeProduct} />}
          {!activeSpecial && activeView === 'Agenda' && <AgendaPage projectId={selectedProjectId} />}
          {!activeSpecial && activeView === 'Configuración' && <SettingsPage settings={settings} onMigrate={migrate} onSaveSettings={saveSettings} />}
        </div>
      </div>
    </main>
    {isTransactionModalOpen && <TransactionModal key={selectedProjectId} projectId={selectedProjectId} products={products} defaultDate={today()} formatAmount={(amount) => formatMoney(amount, settings)} onClose={() => setTransactionModalOpen(false)} onSubmit={addTransaction} />}
    {isProductModalOpen && <ProductModal product={editingProduct} editingVariant={editingVariant} settings={settings} onClose={closeProductModal} onSubmit={editingProduct ? editProduct : addProduct} />}
  </div>
}

function useLandingEffects<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)

  useEffect(() => {
    const root = ref.current
    if (!root) return

    // Animación de aparición al hacer scroll (la raíz es la ventana: único scroll)
    const targets = root.querySelectorAll<HTMLElement>('[data-reveal]')
    let observer: IntersectionObserver | null = null
    if (typeof IntersectionObserver !== 'undefined' && targets.length > 0) {
      observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible')
            observer?.unobserve(entry.target)
          }
        }
      }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' })
      targets.forEach((el) => observer?.observe(el))
    } else {
      targets.forEach((el) => el.classList.add('is-visible'))
    }

    // Resplandor que sigue al cursor, con interpolación suave por rAF
    let raf = 0
    let targetX = window.innerWidth / 2
    let targetY = window.innerHeight / 2
    let currentX = targetX
    let currentY = targetY
    const tick = () => {
      currentX += (targetX - currentX) * 0.22
      currentY += (targetY - currentY) * 0.22
      root.style.setProperty('--cursor-x', `${currentX}px`)
      root.style.setProperty('--cursor-y', `${currentY}px`)
      if (Math.abs(targetX - currentX) > 0.5 || Math.abs(targetY - currentY) > 0.5) {
        raf = requestAnimationFrame(tick)
      } else {
        raf = 0
      }
    }
    const onPointerMove = (event: PointerEvent) => {
      targetX = event.clientX
      targetY = event.clientY
      if (!raf) raf = requestAnimationFrame(tick)
    }
    const finePointer = window.matchMedia('(hover: hover)').matches
    if (finePointer) window.addEventListener('pointermove', onPointerMove, { passive: true })

    return () => {
      observer?.disconnect()
      window.removeEventListener('pointermove', onPointerMove)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])

  return ref
}

function WelcomeScreen({ onStart, onSignup }: { onStart: () => void; onSignup: () => void }) {
  const mainRef = useLandingEffects<HTMLElement>()
  return (
    <main ref={mainRef} className="public-screen welcome-screen">
      <div className="cursor-glow" aria-hidden="true" />
      <header className="public-nav">
        <div className="brand public-brand"><span className="brand-mark">b</span><span>business<span className="brand-accent">flow</span></span></div>
        <div className="public-nav-actions">
          <button className="public-login-link" onClick={onStart}>Iniciar sesión <ArrowRight size={16} /></button>
          <button className="hero-secondary-cta" onClick={onSignup}>Crear cuenta gratis</button>
        </div>
      </header>

      <section className="welcome-content">
        <div className="welcome-copy">
          <p className="eyebrow">GESTIÓN CLARA PARA NEGOCIOS EN CRECIMIENTO</p>
          <h1>Tu negocio,<br /><em>en movimiento.</em></h1>
          <p>Una forma más simple de tener tus finanzas, inventario y agenda en un solo lugar.</p>
          <div className="welcome-actions">
            <button className="primary-button welcome-cta" onClick={onStart}>Comenzar ahora <ArrowRight size={17} /></button>
            <button className="hero-ghost-cta" onClick={onSignup}>Crear cuenta gratis</button>
          </div>
          <div className="welcome-proof">
            <div className="proof-avatars" aria-hidden="true"><i>MG</i><i>PR</i><i>LT</i></div>
            <p><strong>Negocios reales ya lo usan</strong><br />Sin tarjeta, sin complicaciones.</p>
          </div>
        </div>

        <div className="welcome-visual" aria-hidden="true">
          <div className="visual-orbit orbit-one" />
          <div className="visual-orbit orbit-two" />
          <div className="visual-board">
            <div className="visual-board-top"><span>Resumen del negocio</span><span className="visual-dots">•••</span></div>
            <div className="visual-balance">
              <small>Saldo disponible</small>
              <strong>$ 24.680,50</strong>
              <span><ArrowUpRight size={13} /> 12,8% este mes</span>
            </div>
            <div className="visual-chart">
              {[42, 56, 45, 70, 61, 84, 68, 94].map((height, index) => <i key={index} style={{ height: `${height}%` }} />)}
            </div>
            <div className="visual-lines"><span /><span /><span /></div>
          </div>
          <div className="floating-note note-income">
            <span><TrendingUp size={15} /></span>
            <div><small>Ingresos del mes</small><strong>$ 48.920</strong></div>
          </div>
          <div className="floating-note note-agenda">
            <span><CalendarDays size={15} /></span>
            <div><small>Próximo evento</small><strong>Reunión · 10:30</strong></div>
          </div>
        </div>
      </section>

      <section className="welcome-info" data-reveal>
        <div className="welcome-section-intro">
          <p className="eyebrow">TODO EN UN SOLO LUGAR</p>
          <h2>Finanzas, inventario y agenda, <em>sin hojas de cálculo.</em></h2>
          <p>Deja atrás las planillas sueltas. BusinessFlow reúne la operación de tu negocio en un panel claro, rápido y pensado para el día a día.</p>
        </div>
        <div className="feature-grid">
          <article className="feature-item" data-reveal>
            <span className="feature-icon"><WalletCards size={18} /></span>
            <h3>Finanzas claras</h3>
            <p>Ingresos, gastos y balance neto en tiempo real, con filtros por categoría y período.</p>
          </article>
          <article className="feature-item" data-reveal>
            <span className="feature-icon"><Package size={18} /></span>
            <h3>Inventario bajo control</h3>
            <p>Productos, entradas y salidas: sabes exactamente qué tienes y qué está por agotarse.</p>
          </article>
          <article className="feature-item" data-reveal>
            <span className="feature-icon"><CalendarDays size={18} /></span>
            <h3>Agenda ordenada</h3>
            <p>Reuniones, tareas y recordatorios en un solo calendario, sin perder ningún compromiso.</p>
          </article>
        </div>
      </section>

      <section className="welcome-process" data-reveal>
        <div className="welcome-section-intro">
          <p className="eyebrow">CÓMO EMPEZAR</p>
          <h2>Listo en <em>tres pasos.</em></h2>
          <p>Sin instalaciones complicadas ni tarjetas de crédito. Crea tu cuenta y empieza a registrar en minutos.</p>
        </div>
        <div className="process-steps">
          <div data-reveal><span>01</span><strong>Crea tu cuenta</strong><p>Regístrate gratis y confirma tu correo en segundos.</p></div>
          <div data-reveal><span>02</span><strong>Crea tu negocio</strong><p>Configura tu espacio de trabajo y tus datos básicos.</p></div>
          <div data-reveal><span>03</span><strong>Registra y crece</strong><p>Carga productos y operaciones: tu panel se actualiza solo.</p></div>
        </div>
      </section>

      <section className="welcome-final" data-reveal>
        <div>
          <p className="eyebrow">EMPIEZA HOY</p>
          <h2>Tu negocio, <em>en movimiento.</em></h2>
          <p className="subheading">Crea tu cuenta gratis y ordena tus finanzas, tu inventario y tu agenda en un solo lugar.</p>
        </div>
        <button className="primary-button welcome-cta" onClick={onStart}>Comenzar ahora <ArrowRight size={17} /></button>
      </section>

      <footer className="welcome-footer" data-reveal>
        <span>© 2025 BusinessFlow</span>
        <span>Finanzas · Inventario · Agenda</span>
        <span>Hecho para negocios en crecimiento</span>
      </footer>
    </main>
  )
}

function LoginScreen({ message, onBack, onSignup, onForgot, onLogin }: { message: string; onBack: () => void; onSignup: () => void; onForgot: (email: string) => Promise<void>; onLogin: (email: string, password: string) => Promise<void> }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  return <main className="public-screen auth-screen view-enter"><button className="back-link" onClick={onBack}>← Volver al inicio</button><section className="auth-card"><div className="brand public-brand"><span className="brand-mark">b</span><span>business<span className="brand-accent">flow</span></span></div><div className="auth-heading"><p className="eyebrow">BIENVENIDO DE NUEVO</p><h1>Inicia sesión</h1></div>{message && <p className="auth-message">{message}</p>}<form onSubmit={async (event) => { event.preventDefault(); setLoading(true); await onLogin(email, password); setLoading(false) }}><label>Correo electrónico<div className="input-with-icon"><Mail size={16} /><input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="tu@empresa.com" /></div></label><label>Contraseña<div className="input-with-icon"><LockKeyhole size={16} /><input type="password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Tu contraseña" /></div></label><button className="primary-button auth-submit" type="submit" disabled={loading}>{loading ? 'Ingresando...' : 'Iniciar sesión'} <ArrowRight size={16} /></button></form><button className="forgot-link" onClick={() => email ? void onForgot(email) : setPassword('')}>¿Olvidaste tu contraseña?</button><p className="signup-prompt">¿Aún no tienes una cuenta? <button type="button" onClick={onSignup}>Crear cuenta</button></p></section></main>
}

function SignupScreen({ message, onBack, onSignup }: { message: string; onBack: () => void; onSignup: (name: string, email: string, password: string) => Promise<void> }) {
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [confirmation, setConfirmation] = useState('')
  return <main className="public-screen auth-screen view-enter"><button className="back-link" onClick={onBack}>← Volver al inicio de sesión</button><section className="auth-card signup-card"><div className="brand public-brand"><span className="brand-mark">b</span><span>business<span className="brand-accent">flow</span></span></div><div className="auth-heading"><p className="eyebrow">EMPIEZA A ORGANIZARTE</p><h1>Crea tu cuenta</h1></div>{message && <p className="auth-message">{message}</p>}<form onSubmit={(event) => { event.preventDefault(); if (password === confirmation) void onSignup(name, email, password) }}><label>Nombre completo<div className="input-with-icon"><UserRound size={16} /><input required value={name} onChange={(event) => setName(event.target.value)} /></div></label><label>Correo electrónico<div className="input-with-icon"><Mail size={16} /><input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></div></label><div className="form-row"><label>Contraseña<div className="input-with-icon"><LockKeyhole size={16} /><input type="password" required minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} /></div></label><label>Confirmar contraseña<div className="input-with-icon"><LockKeyhole size={16} /><input type="password" required minLength={6} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></div></label></div>{confirmation && password !== confirmation && <p className="form-error">Las contraseñas no coinciden.</p>}<button className="primary-button auth-submit" type="submit"><UserPlus size={16} /> Crear cuenta</button></form></section></main>
}

function ProjectScreen({ projects, message, onBack, onSelect, onCreate, onRename, onDelete }: { projects: Project[]; message: string; onBack: () => void; onSelect: (id: string) => void; onCreate: (name: string) => Promise<string | null>; onRename: (project: Project, name: string) => Promise<string | null>; onDelete: (project: Project) => Promise<string | null> }) {
  const [creating, setCreating] = useState(false); const [managing, setManaging] = useState(false); const [name, setName] = useState(''); const [error, setError] = useState(message)
  return <main className="public-screen project-screen view-enter"><div className="project-topbar"><div className="brand public-brand"><span className="brand-mark">b</span><span>business<span className="brand-accent">flow</span></span></div><button className="back-link" onClick={onBack}>Cerrar sesión</button></div><section className="project-content"><div className="project-heading-row"><div><p className="eyebrow">TU ESPACIO DE TRABAJO</p><h1>{managing ? 'Administrar negocios' : 'Elige un proyecto'}</h1></div><button className="manage-projects-button" onClick={() => setManaging((value) => !value)}>{managing ? 'Volver a elegir' : 'Administrar negocios'}</button></div>{error && <p className="auth-message">{error}</p>}<div className="project-list">{projects.map((project) => managing ? <div className="project-card managed" key={project.id}><span className={`project-icon ${project.color}`}>{project.initials}</span><span><strong>{project.name}</strong><small>{project.detail}</small></span><button className="project-action" onClick={async () => { const nextName = window.prompt('Nuevo nombre', project.name)?.trim(); if (nextName && nextName !== project.name) setError(await onRename(project, nextName) ?? '') }}>Renombrar</button><button className="project-action danger" onClick={async () => { if (window.confirm(`¿Eliminar "${project.name}"?`)) setError(await onDelete(project) ?? '') }}>Eliminar</button></div> : <button className="project-card" key={project.id} onClick={() => onSelect(project.id)}><span className={`project-icon ${project.color}`}>{project.initials}</span><span><strong>{project.name}</strong><small>{project.detail}</small></span><ArrowRight size={18} /></button>)}{creating ? <form className="new-project-form" onSubmit={async (event) => { event.preventDefault(); const result = await onCreate(name); setError(result ?? '') ; if (!result) setCreating(false) }}><label>Nombre del negocio<input autoFocus required value={name} onChange={(event) => setName(event.target.value)} /></label><div><button type="button" className="cancel-button" onClick={() => setCreating(false)}>Cancelar</button><button type="submit" className="primary-button">Crear proyecto</button></div></form> : <button className="project-card create-project-card" onClick={() => setCreating(true)}><span className="project-icon"><Plus size={18} /></span><span><strong>Crear nuevo negocio</strong><small>Añadir un proyecto</small></span><Plus size={18} /></button>}</div></section></main>
}

type CashRange = '3m' | '6m' | 'monthStats'
const cashRangeLabels: Record<CashRange, string> = { '3m': 'Últimos 3 meses', '6m': 'Últimos 6 meses', 'monthStats': 'Estadística por mes' }

function Dashboard({ totals, transactions, products, entries, exits, settings, onNew, onView }: { totals: { income: number; expense: number }; transactions: Transaction[]; products: Product[]; entries: Movement[]; exits: Movement[]; settings: Settings; onNew: () => void; onView: (view: View) => void }) {
  const balance = totals.income - totals.expense
  const [cashRange, setCashRange] = useState<CashRange>('monthStats')
  const [hoveredBucketKey, setHoveredBucketKey] = useState<string | null>(null)
  const currentDate = new Date()
  const currentMonthKey = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}`
  const currentMonthLabel = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(currentDate)
  const monthTotals = useMemo(() => transactions.filter((item) => item.date.startsWith(currentMonthKey)).reduce((result, item) => ({ ...result, [item.type]: result[item.type] + item.amount }), { income: 0, expense: 0 }), [transactions, currentMonthKey])
  const cash = useMemo(() => {
    const end = new Date(); end.setHours(23, 59, 59, 999)
    const addDays = (date: Date, days: number) => { const next = new Date(date); next.setDate(next.getDate() + days); return next }
    const defs: { start: Date; end: Date; label: string; tooltipDate: string }[] = []
    const dayLabel = (date: Date) => new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: 'short' }).format(date)
    const fullDayLabel = (date: Date) => new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }).format(date)
    if (cashRange === '3m' || cashRange === '6m') {
      const weeks = cashRange === '3m' ? 13 : 26
      const base = addDays(end, -(weeks * 7 - 1)); base.setHours(0, 0, 0, 0)
      for (let index = 0; index < weeks; index += 1) {
        const start = addDays(base, index * 7)
        const bucketEnd = addDays(start, 7)
        defs.push({ start, end: bucketEnd, label: dayLabel(start), tooltipDate: `${fullDayLabel(start)} – ${fullDayLabel(addDays(bucketEnd, -1))}` })
      }
    } else {
      // Estadística por mes: una barra por cada mes (enero a diciembre del año actual).
      const shortMonths = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
      const longMonths = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
      for (let monthIndex = 0; monthIndex < 12; monthIndex += 1) {
        const start = new Date(end.getFullYear(), monthIndex, 1)
        defs.push({ start, end: new Date(end.getFullYear(), monthIndex + 1, 1), label: shortMonths[monthIndex], tooltipDate: `${longMonths[monthIndex]} ${end.getFullYear()}` })
      }
    }
    const buckets = defs.map((def) => ({ ...def, key: `${def.start.getFullYear()}-${def.start.getMonth()}-${def.start.getDate()}`, income: 0, expense: 0, net: 0 }))
    for (const item of transactions) {
      const date = new Date(`${item.date}T12:00:00`)
      const bucket = buckets.find((entry) => date >= entry.start && date < entry.end)
      if (!bucket) continue
      if (item.type === 'income') bucket.income += item.amount
      else bucket.expense += item.amount
      bucket.net = bucket.income - bucket.expense
    }
    return { buckets, income: buckets.reduce((sum, bucket) => sum + bucket.income, 0), expense: buckets.reduce((sum, bucket) => sum + bucket.expense, 0) }
  }, [transactions, cashRange])
  const cashNet = cash.income - cash.expense
  const cashMax = Math.max(1, ...cash.buckets.flatMap((bucket) => [bucket.income, bucket.expense]))
  const cashTotalMax = Math.max(1, ...cash.buckets.map((bucket) => bucket.income + bucket.expense))
  const axisStep = cashRange === 'monthStats' ? 1 : Math.ceil(cash.buckets.length / 8)
  const hoveredBucketIndex = cash.buckets.findIndex((bucket) => bucket.key === hoveredBucketKey)
  const hoveredBucket = hoveredBucketIndex >= 0 ? cash.buckets[hoveredBucketIndex] : null
  return <><section className="welcome-row"><div><p className="eyebrow">{formatLongDate().toUpperCase()}</p><h1>Buenos días</h1><p className="subheading">Aquí tienes el estado real de tu negocio.</p></div><button className="primary-button" onClick={onNew}><Plus size={18} /> Nueva operación</button></section><section className="metric-grid"><article className="metric-card featured"><div className="metric-top"><span>Saldo disponible</span><WalletCards size={19} /></div><strong>{formatMoney(balance, settings)}</strong></article><article className="metric-card"><div className="metric-top"><span>Ingresos del mes</span><TrendingUp size={18} /></div><strong className="amount-income">{formatMoney(monthTotals.income, settings)}</strong><span className="metric-period">{currentMonthLabel}</span></article><article className="metric-card"><div className="metric-top"><span>Gastos del mes</span><CreditCard size={18} /></div><strong className="amount-expense">{formatMoney(monthTotals.expense, settings)}</strong><span className="metric-period">{currentMonthLabel}</span></article></section><div className="content-grid"><section className="panel"><div className="panel-heading cashflow-heading"><div><h2>Flujo de caja</h2><p>{cashRangeLabels[cashRange]} · {cashRange === 'monthStats' ? 'una barra por mes del año actual' : 'datos reales registrados'}</p></div><label className="cashflow-range"><span>Ver</span><select value={cashRange} onChange={(event) => { setCashRange(event.target.value as CashRange); setHoveredBucketKey(null) }} aria-label="Rango de fechas del flujo de caja"><option value="3m">Últimos 3 meses</option><option value="6m">Últimos 6 meses</option><option value="monthStats">Estadística por mes</option></select></label></div><div className="chart-legend cashflow-legend"><span><i className="legend-dot income-dot" /> Ingresos</span><span><i className="legend-dot expense-dot" /> Gastos</span><span className="cashflow-net-label">Neto del período: <strong className={cashNet >= 0 ? 'cashflow-net-positive' : 'cashflow-net-negative'}>{cashNet < 0 ? '-' : '+'}{formatMoney(Math.abs(cashNet), settings)}</strong></span></div><div className="chart cashflow-chart"><div className="chart-area" onMouseLeave={() => setHoveredBucketKey(null)}><div className="bars cashflow-bars">{cash.buckets.map((bucket) => { const total = bucket.income + bucket.expense; return <div className={`bar-group ${bucket.key === hoveredBucketKey ? 'active' : ''}`} key={bucket.key} onMouseEnter={() => setHoveredBucketKey(bucket.key)} aria-label={`${bucket.tooltipDate}: ingresos ${formatMoney(bucket.income, settings)}, gastos ${formatMoney(bucket.expense, settings)}`}>{cashRange === 'monthStats' ? <div className="bar month-bar" style={{ height: `${Math.max(2, (total / cashTotalMax) * 100)}%` }}><span className="month-segment expense-seg" style={{ height: `${total ? (bucket.expense / total) * 100 : 0}%` }} /><span className="month-segment income-seg" style={{ height: `${total ? (bucket.income / total) * 100 : 0}%` }} /></div> : <><div className="bar income-bar" style={{ height: `${Math.max(2, (bucket.income / cashMax) * 100)}%` }} /><div className="bar expense-bar" style={{ height: `${Math.max(2, (bucket.expense / cashMax) * 100)}%` }} /></>}</div> })}</div><div className="x-axis cashflow-axis">{cash.buckets.map((bucket, index) => <span key={bucket.key}>{index % axisStep === 0 ? bucket.label : ''}</span>)}</div>{hoveredBucket && <div className="cashflow-tooltip" role="tooltip" style={{ left: `clamp(104px, ${((hoveredBucketIndex + 0.5) / cash.buckets.length) * 100}%, calc(100% - 104px))` }}><strong>{hoveredBucket.tooltipDate}</strong><span className="cashflow-tooltip-row"><span className="cashflow-tooltip-label"><i className="legend-dot income-dot" />Ingresos</span><b className="cashflow-income">+{formatMoney(hoveredBucket.income, settings)}</b></span><span className="cashflow-tooltip-row"><span className="cashflow-tooltip-label"><i className="legend-dot expense-dot" />Gastos</span><b className="cashflow-expense">-{formatMoney(hoveredBucket.expense, settings)}</b></span><span className="cashflow-tooltip-row cashflow-tooltip-net"><span>Neto</span><b className={hoveredBucket.net >= 0 ? 'cashflow-net-positive' : 'cashflow-net-negative'}>{hoveredBucket.net < 0 ? '-' : '+'}{formatMoney(Math.abs(hoveredBucket.net), settings)}</b></span></div>}</div></div>{cash.income === 0 && cash.expense === 0 && <p className="cashflow-empty">Todavía no hay movimientos registrados en este período.</p>}<div className="cashflow-table-wrap"><table className="cashflow-table"><thead><tr><th>Período</th><th className="align-right">Ingresos</th><th className="align-right">Gastos</th><th className="align-right">Neto</th></tr></thead><tbody>{cash.buckets.map((bucket) => <tr key={bucket.key}><td>{bucket.tooltipDate}</td><td className="align-right cashflow-income">+{formatMoney(bucket.income, settings)}</td><td className="align-right cashflow-expense">-{formatMoney(bucket.expense, settings)}</td><td className={`align-right ${bucket.net >= 0 ? 'cashflow-net-positive' : 'cashflow-net-negative'}`}><strong>{bucket.net < 0 ? '-' : '+'}{formatMoney(Math.abs(bucket.net), settings)}</strong></td></tr>)}</tbody><tfoot><tr><td><strong>Total del período</strong></td><td className="align-right cashflow-income">+{formatMoney(cash.income, settings)}</td><td className="align-right cashflow-expense">-{formatMoney(cash.expense, settings)}</td><td className={`align-right ${cashNet >= 0 ? 'cashflow-net-positive' : 'cashflow-net-negative'}`}>{cashNet < 0 ? '-' : '+'}{formatMoney(Math.abs(cashNet), settings)}</td></tr></tfoot></table></div></section><section className="panel"><div className="panel-heading"><div><h2>Actividad reciente</h2></div><button className="text-button" onClick={() => onView('Finanzas')}>Ver todo</button></div><div className="transaction-list">{transactions.slice(0, 5).map((item) => <div className="transaction" key={item.id}><span className={`transaction-icon ${item.type}`}><ReceiptText size={16} /></span><div className="transaction-detail"><strong>{item.title} · {item.client}</strong><span>{formatDate(item.date)}</span></div><strong className={item.type === 'income' ? 'amount-income' : 'amount-expense'}>{item.type === 'income' ? '+' : '-'} {formatMoney(item.amount, settings)}</strong></div>)}{transactions.length === 0 && <div className="no-results"><ReceiptText size={20} /><strong>No hay movimientos</strong></div>}</div></section></div><section className="bottom-grid"><div className="insight-card"><Sparkles size={20} /><div><h2>{balance >= 0 ? 'Tu negocio tiene balance positivo' : 'Revisa tus gastos'}</h2><p>Los datos mostrados corresponden a los registros reales guardados en este proyecto.</p></div></div><div className="goal-card"><div className="goal-header"><div><h2>Inventario activo</h2><p>{products.length} productos · {entries.length} entradas · {exits.length} salidas</p></div></div></div></section></>
}

function FinancePage({ transactions, products, totals, settings, onNew, onDelete }: { transactions: Transaction[]; products: Product[]; totals: { income: number; expense: number }; settings: Settings; onNew: () => void; onDelete: (transaction: Transaction) => Promise<void> }) {
  const [search, setSearch] = useState(''); const [filter, setFilter] = useState<'all' | TransactionType>('all'); const [category, setCategory] = useState('Todas las categorías'); const [expandedCompound, setExpandedCompound] = useState<Set<string>>(() => new Set())
  const toggleCompound = (id: string | number) => setExpandedCompound((current) => { const next = new Set(current); if (next.has(String(id))) next.delete(String(id)); else next.add(String(id)); return next })
  const isExpanded = (id: string | number) => expandedCompound.has(String(id))
  const visible = transactions.filter((item) => (filter === 'all' || item.type === filter) && (category === 'Todas las categorías' || item.category === category) && `${item.title} ${item.client} ${item.category}`.toLowerCase().includes(search.toLowerCase()))
  return <><section className="welcome-row finance-heading"><div><p className="eyebrow">CONTROL FINANCIERO</p><h1>Finanzas</h1><p className="subheading">Administra ingresos y gastos reales.</p></div><button className="primary-button" onClick={onNew}><Plus size={18} /> Nueva operación</button></section><section className="finance-summary"><div><span>Ingresos</span><strong className="summary-income">{formatMoney(totals.income, settings)}</strong></div><div><span>Gastos</span><strong className="summary-expense">{formatMoney(totals.expense, settings)}</strong></div><div><span>Balance neto</span><strong>{formatMoney(totals.income - totals.expense, settings)}</strong></div></section><section className="panel finance-table-panel"><div className="panel-heading"><div><h2>Movimientos</h2><p>{visible.length} operaciones encontradas</p></div></div><div className="finance-toolbar"><label className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar..." /></label><div className="filter-tabs"><button className={filter === 'all' ? 'selected' : ''} onClick={() => setFilter('all')}>Todos</button><button className={filter === 'income' ? 'selected' : ''} onClick={() => setFilter('income')}>Ingresos</button><button className={filter === 'expense' ? 'selected' : ''} onClick={() => setFilter('expense')}>Gastos</button></div><select value={category} onChange={(event) => setCategory(event.target.value)}><option>Todas las categorías</option><option>Ventas</option><option>Compras</option><option>Servicios</option><option>Marketing</option><option>Gastos</option></select></div><div className="finance-table-wrap"><table className="finance-table"><thead><tr><th>Operación</th><th>Cliente / Proveedor</th><th>Producto y cantidad</th><th>Categoría</th><th>Cuenta</th><th>Fecha</th><th>Tipo</th><th className="align-right">Monto</th><th /></tr></thead><tbody>{visible.map((item) => {
    const isCompound = item.saleType === 'compound' || (item.compoundItems && item.compoundItems.length > 0)
    const items = (item.compoundItems ?? item.items ?? []) as { productId: string; variantId?: string | null; variantColor?: string | null; name: string; sku: string; quantity: number; price: number }[]
    const product = item.productId ? products.find((entry) => entry.id === item.productId) : undefined
    const isManualIncome = item.type === 'income' && !!product && Math.abs(item.amount - item.quantity * product.price) > 0.005
    return <><tr key={item.id}><td data-label="Operación">{isCompound ? <span className="operation-compound">Venta compuesta</span> : <strong>{item.title}</strong>}</td><td data-label="Cliente / Proveedor">{item.client}</td><td data-label="Producto">{isCompound ? <button type="button" className="info-button" onClick={(event) => { event.stopPropagation(); toggleCompound(item.id) }} aria-label="Ver detalles de la venta compuesta" aria-expanded={isExpanded(item.id)} title="Ver detalles de la venta compuesta"><CircleDollarSign size={14} /><span className="visually-hidden">Detalle de venta compuesta</span></button> : product ? <><strong>{product.name}</strong><div className="table-secondary">{item.quantity} × {formatMoney(product.price, settings)}{isManualIncome ? ' · monto manual' : ''}</div></> : item.shirtVariantId ? <span className="table-secondary">{item.quantity} ud. de camisetas</span> : item.type === 'income' ? <span className="table-secondary">Sin producto asociado</span> : <span className="table-secondary">No aplica</span>}</td><td data-label="Categoría"><span className="category-pill">{item.category}</span></td><td data-label="Cuenta"><span className="account-pill">{item.account}</span></td><td data-label="Fecha">{formatDate(item.date)}</td><td data-label="Tipo"><span className={`type-pill ${item.type}`}>{isCompound ? 'Ingreso' : item.shirtVariantId ? 'Ingreso especial' : item.type === 'income' ? 'Ingreso' : 'Gasto'}</span></td><td data-label="Monto" className={`align-right table-amount ${item.type}`}><strong>{item.type === 'income' ? '+' : '-'} {formatMoney(item.amount, settings)}</strong></td><td><button className="delete-product-button" aria-label="Eliminar operación" onClick={() => void onDelete(item)}><Trash2 size={14} /></button></td></tr>{isCompound && isExpanded(item.id) && <tr key={`${item.id}-detail`}><td colSpan={9}><div className="compound-detail"><table className="compound-table"><thead><tr><th>Producto</th><th>SKU</th><th className="align-right">Cant.</th><th className="align-right">Precio unit.</th><th className="align-right">Subtotal</th></tr></thead><tbody>{items.map((saleItem) => <tr key={saleItem.productId + '-' + (saleItem.variantId ?? '') + '-' + saleItem.quantity}><td>{saleItem.name}{saleItem.variantColor ? ` · ${saleItem.variantColor}` : ''}</td><td>{saleItem.sku}</td><td className="align-right">{saleItem.quantity}</td><td className="align-right">{formatMoney(saleItem.price, settings)}</td><td className="align-right">{formatMoney(saleItem.quantity * saleItem.price, settings)}</td></tr>)}<tr className="compound-total"><td colSpan={4} className="align-right">Total</td><td className="align-right"><strong>{formatMoney(items.reduce((sum, i) => sum + i.quantity * i.price, 0), settings)}</strong></td></tr></tbody></table></div></td></tr>}</>} )}</tbody></table>{visible.length === 0 && <div className="no-results"><ReceiptText size={23} /><strong>No hay movimientos</strong><span>Registra una operación para comenzar.</span></div>}</div></section></>
}

function InventoryPage({ projectId, products, entries, exits, setEntries, setExits, settings, onAddProduct, onEditProduct, onDeleteProduct }: { projectId: string | null; products: Product[]; entries: Movement[]; exits: Movement[]; setEntries: (value: Movement[]) => void; setExits: (value: Movement[]) => void; settings: Settings; onAddProduct: () => void; onEditProduct: (product: Product) => void; onDeleteProduct: (product: Product) => Promise<void> }) {
  const [tab, setTab] = useState<'products' | 'entries' | 'exits' | 'stock'>('products'); const [search, setSearch] = useState(''); const [movementModal, setMovementModal] = useState<'entry' | 'exit' | null>(null); const [movementChoiceOpen, setMovementChoiceOpen] = useState(false); const [movementOrder, setMovementOrder] = useState<'fecha-desc' | 'fecha-asc' | 'cantidad-desc' | 'cantidad-asc' | 'producto-asc'>('fecha-desc')
  const visible = products.filter((product) => `${product.name} ${product.sku}`.toLowerCase().includes(search.toLowerCase())).sort((a, b) => a.sku.localeCompare(b.sku, undefined, { numeric: true, sensitivity: 'base' }))
  const stockFor = (id: string) => entries.filter((item) => item.productId === id).reduce((sum, item) => sum + item.quantity, 0) - exits.filter((item) => item.productId === id).reduce((sum, item) => sum + item.quantity, 0)
  const addMovement = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = new FormData(event.currentTarget); const productId = String(form.get('productId')); const quantity = Number(form.get('quantity')); const date = String(form.get('date'))
    if (!movementModal || !productId || quantity <= 0) return
    if (movementModal === 'exit' && quantity > stockFor(productId)) { window.alert('No hay stock suficiente.'); return }
    if (supabase && projectId) {
      const result = await createInventoryMovement(projectId, { product_id: productId, movement_type: movementModal, quantity, movement_date: date })
      if (result.error || !result.data) { window.alert(result.error?.message ?? 'No se pudo registrar el movimiento.'); return }
      const movement = { id: result.data.id, productId: result.data.product_id, quantity: result.data.quantity, date: result.data.movement_date }
      movementModal === 'entry' ? setEntries([...entries, movement]) : setExits([...exits, movement])
    } else {
      const movement = { id: `${movementModal}-${Date.now()}`, productId, quantity, date }
      movementModal === 'entry' ? setEntries([...entries, movement]) : setExits([...exits, movement])
    }
    setMovementModal(null)
  }
  return <><section className="welcome-row finance-heading"><div><p className="eyebrow">CONTROL DE INVENTARIO</p><h1>Inventario</h1><p className="subheading">Organiza productos y existencias reales.</p></div><button className="primary-button" onClick={() => tab === 'products' ? onAddProduct() : setMovementChoiceOpen(true)}><Plus size={18} /> {tab === 'products' ? 'Añadir producto' : 'Registrar movimiento'}</button></section><div className="inventory-tabs"><button className={tab === 'products' ? 'selected' : ''} onClick={() => setTab('products')}>Productos</button><button className={tab === 'entries' ? 'selected' : ''} onClick={() => setTab('entries')}>Entradas</button><button className={tab === 'exits' ? 'selected' : ''} onClick={() => setTab('exits')}>Salidas</button><button className={tab === 'stock' ? 'selected' : ''} onClick={() => setTab('stock')}>Stock</button></div>{tab === 'products' ? <section className="panel inventory-panel"><div className="panel-heading"><div><h2>Productos</h2><p>{visible.length} productos encontrados</p></div><label className="search-field inventory-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nombre o código" /></label></div><div className="product-grid">{visible.map((product) => {
            const stock = stockFor(product.id);
            const variants = product.variants ?? [];
            const hasVariants = product.hasVariants && variants.length > 0;
            const totalVariantStock = hasVariants
              ? variants.reduce((sum, variant) => sum + stockFor(variant.id), 0)
              : stock;
            return (
              <article className="product-card" key={product.id}>
                {hasVariants ? (
                  <>
                    <div className="product-card-top"><span className="product-avatar"><Package size={18} /></span><div><button className="edit-product-button" aria-label="Editar producto" onClick={() => onEditProduct(product)}><Edit3 size={14} /></button><button className="delete-product-button" aria-label="Eliminar producto" onClick={() => void onDeleteProduct(product)}><Trash2 size={14} /></button></div></div><h3>{product.name}</h3><p>{product.sku}</p><span className={`stock-note ${totalVariantStock < 0 ? 'stock-note-negative' : totalVariantStock === 0 ? 'stock-note-empty' : 'stock-note-ok'}`}>{totalVariantStock} unidades en stock</span>
                  </>
                ) : (
                  <>
                    <div className="product-card-top"><span className="product-avatar"><Package size={18} /></span><div><button className="edit-product-button" aria-label="Editar producto" onClick={() => onEditProduct(product)}><Edit3 size={14} /></button><button className="delete-product-button" aria-label="Eliminar producto" onClick={() => void onDeleteProduct(product)}><Trash2 size={14} /></button></div></div><h3>{product.name}</h3><p>{product.sku}</p><strong>{formatMoney(product.price, settings)}</strong><span className={`stock-note ${stock < 0 ? 'stock-note-negative' : stock === 0 ? 'stock-note-empty' : 'stock-note-ok'}`}>{stock} unidades en stock</span>
                  </>
                )}
              </article>
            );
          })}</div></section> : tab === 'stock' ? <StockTable products={products} entries={entries} exits={exits} /> : (() => {
  const movements = tab === 'entries' ? entries : exits
  const orderedMovements = movements.slice().sort((a, b) => {
    if (movementOrder === 'fecha-desc') return new Date(b.date).getTime() - new Date(a.date).getTime()
    if (movementOrder === 'fecha-asc') return new Date(a.date).getTime() - new Date(b.date).getTime()
    if (movementOrder === 'cantidad-desc') return b.quantity - a.quantity
    if (movementOrder === 'cantidad-asc') return a.quantity - b.quantity
    const nameA = (a.productLabel ?? products.find((product) => product.id === a.productId)?.name ?? '').toLowerCase()
    const nameB = (b.productLabel ?? products.find((product) => product.id === b.productId)?.name ?? '').toLowerCase()
    return nameA.localeCompare(nameB)
  })
  return (
    <section className="panel inventory-table-panel"><div className="panel-heading"><div><h2>{tab === 'entries' ? 'Entradas' : 'Salidas'}</h2></div><label className="order-select"><span>Ordenar por</span><select value={movementOrder} onChange={(event) => setMovementOrder(event.target.value as any)} aria-label="Ordenar movimientos"><option value="fecha-desc">Más reciente primero</option><option value="fecha-asc">Más antiguo primero</option><option value="cantidad-desc">Mayor cantidad primero</option><option value="cantidad-asc">Menor cantidad primero</option><option value="producto-asc">Por producto A-Z</option></select></label></div><div className="finance-table-wrap"><table><thead><tr><th>Producto</th><th>Cantidad</th><th>Fecha</th></tr></thead><tbody>{orderedMovements.map((movement) => <tr key={movement.id}><td>{movement.productLabel ?? products.find((product) => product.id === movement.productId)?.name ?? 'Producto no encontrado'}</td><td>{movement.quantity}</td><td>{formatDate(movement.date)}</td></tr>)}</tbody></table></div></section>
  )
})()}{movementChoiceOpen && <MovementChoiceModal onClose={() => setMovementChoiceOpen(false)} onSelect={(type) => { setMovementChoiceOpen(false); setMovementModal(type) }} />}{movementModal && <MovementModal type={movementModal} products={products} onClose={() => setMovementModal(null)} onSubmit={addMovement} />}</>
}

export function StockTable({ products, entries, exits }: { products: Product[]; entries: Movement[]; exits: Movement[] }) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set())
  const quantities = new Map<string, { incoming: number; outgoing: number }>()
  const empty = { incoming: 0, outgoing: 0 }
  for (const [movements, direction] of [[entries, 'incoming'], [exits, 'outgoing']] as const) {
    for (const { productId, quantity } of movements) {
      const totals = quantities.get(productId) ?? { ...empty }
      totals[direction] += quantity
      quantities.set(productId, totals)
    }
  }

  const toggle = (id: string) => setExpandedIds((current) => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

  return (
    <section className="panel inventory-table-panel">
      <div className="panel-heading"><h2>Stock actual</h2></div>
      <div className="finance-table-wrap">
        <table className="inventory-stock-table" aria-label="Stock actual">
          <thead>
            <tr>
              <th scope="col">Código SKU</th>
              <th scope="col">Producto</th>
              <th scope="col" className="align-right">Entradas</th>
              <th scope="col" className="align-right">Salidas</th>
              <th scope="col" className="align-right">Stock actual</th>
            </tr>
          </thead>
          <tbody>
            {[...products].sort((a, b) => a.sku.localeCompare(b.sku, undefined, { numeric: true, sensitivity: 'base' })).map((product) => {
              const variants = (product.hasVariants ? product.variants ?? [] : []).map((variant) => ({
                ...variant, ...(quantities.get(variant.id) ?? empty),
              }))
              const expanded = expandedIds.has(product.id)
              const totals = variants.length
                ? variants.reduce((sum, variant) => ({ incoming: sum.incoming + variant.incoming, outgoing: sum.outgoing + variant.outgoing }), empty)
                : quantities.get(product.id) ?? empty
              return (
                <Fragment key={product.id}>
                  <tr>
                    <td>
                      <div className="inventory-stock-code">
                        {variants.length > 0 ? (
                          <button type="button" className="inventory-stock-toggle" aria-label={`Variantes de ${product.name}`} aria-expanded={expanded} onClick={() => toggle(product.id)}>
                            <ChevronDown size={16} aria-hidden="true" />
                          </button>
                        ) : <span className="inventory-stock-spacer" aria-hidden="true" />}
                        {product.sku}
                      </div>
                    </td>
                    <td><strong>{product.name}</strong></td>
                    <StockQuantityCells {...totals} />
                  </tr>
                  {expanded && variants.map((variant) => (
                    <tr className="inventory-stock-variant" key={variant.id}>
                      <td><div className="inventory-stock-code"><span className="inventory-stock-branch" aria-hidden="true" />{variant.sku}</div></td>
                      <td>{product.name} <span className="inventory-stock-color">· {variant.color}</span></td>
                      <StockQuantityCells incoming={variant.incoming} outgoing={variant.outgoing} />
                    </tr>
                  ))}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function StockQuantityCells({ incoming, outgoing }: { incoming: number; outgoing: number }) {
  const stock = incoming - outgoing
  return <>
    <td className="align-right">{incoming}</td>
    <td className="align-right">{outgoing}</td>
    <td className={`align-right stock-value ${stock < 0 ? 'stock-negative' : stock === 0 ? 'stock-empty' : ''}`}><strong>{stock}</strong></td>
  </>
}

function AgendaPage({ projectId }: { projectId: string | null }) {
  const [events, setEvents] = useState<AgendaEvent[]>(() => loadLocal(storageKeys.agenda, [])); const [selectedDate, setSelectedDate] = useState(today()); const [modalOpen, setModalOpen] = useState(false)
  useEffect(() => saveLocal(storageKeys.agenda, events), [events])
  useEffect(() => { if (!supabase || !projectId) return; getAgendaEvents(projectId).then(({ data, error }) => { if (!error) setEvents((data ?? []).map((item) => ({ id: item.id, title: item.title, client: item.client, date: item.event_date, time: item.event_time.slice(0, 5), duration: item.duration, type: item.event_type, location: item.location, status: item.status }))) }) }, [projectId])
  const selectedEvents = events.filter((event) => event.date === selectedDate).sort((a, b) => a.time.localeCompare(b.time))
  const addEvent = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = new FormData(event.currentTarget); const newEvent = { title: String(form.get('title')).trim(), client: String(form.get('client')).trim(), date: String(form.get('date')), time: String(form.get('time')), duration: String(form.get('duration')), type: form.get('type') as AgendaEvent['type'], location: String(form.get('location')).trim(), status: 'pendiente' as const }
    if (!newEvent.title || !newEvent.client || !newEvent.location) return
    if (supabase && projectId) { const result = await createAgendaEvent(projectId, { title: newEvent.title, client: newEvent.client, event_date: newEvent.date, event_time: newEvent.time, duration: newEvent.duration, event_type: newEvent.type, location: newEvent.location }); if (result.error || !result.data) { window.alert(result.error?.message ?? 'No se pudo guardar la actividad.'); return }; setEvents((current) => [...current, { id: result.data.id, title: result.data.title, client: result.data.client, date: result.data.event_date, time: result.data.event_time.slice(0, 5), duration: result.data.duration, type: result.data.event_type, location: result.data.location, status: result.data.status }]) } else setEvents((current) => [...current, { id: `event-${Date.now()}`, ...newEvent }])
    setModalOpen(false)
  }
  return <><section className="welcome-row finance-heading"><div><p className="eyebrow">ORGANIZACIÓN DEL NEGOCIO</p><h1>Agenda</h1><p className="subheading">Coordina reuniones, tareas y recordatorios.</p></div><button className="primary-button" onClick={() => setModalOpen(true)}><Plus size={18} /> Nueva actividad</button></section><div className="agenda-toolbar"><input className="agenda-date-input" type="date" value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} /></div><section className="panel day-agenda"><div className="panel-heading"><div><h2>{formatLongDate(new Date(`${selectedDate}T12:00:00`))}</h2><p>{selectedEvents.length} actividades programadas</p></div></div><div className="timeline">{selectedEvents.map((event) => <article className={`agenda-event ${event.type}`} key={event.id}><div className="event-time"><strong>{event.time}</strong><span>{event.duration}</span></div><div className="event-line" /><div className="event-content"><div className="event-title-row"><div><h3>{event.title}</h3><p>{event.client}</p></div><span className={`event-status ${event.status}`}>{event.status}</span></div><div className="event-meta"><span><MapPin size={13} /> {event.location}</span></div></div></article>)}{selectedEvents.length === 0 && <div className="no-results"><CalendarDays size={23} /><strong>Día libre</strong><span>No hay actividades para esta fecha.</span></div>}</div></section>{modalOpen && <AgendaModal onClose={() => setModalOpen(false)} onSubmit={addEvent} />}</>
}

function AgendaModal({ onClose, onSubmit }: { onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="modal" role="dialog" aria-modal="true"><div className="modal-heading"><div><p className="eyebrow">AGENDA</p><h2>Nueva actividad</h2></div><button className="close-button" onClick={onClose} aria-label="Cerrar"><X size={18} /></button></div><form onSubmit={onSubmit}><label>Título<input name="title" required /></label><div className="form-row"><label>Cliente o contacto<input name="client" required /></label><label>Tipo<select name="type" defaultValue="reunion"><option value="reunion">Reunión</option><option value="tarea">Tarea</option><option value="recordatorio">Recordatorio</option></select></label></div><div className="form-row"><label>Fecha<input name="date" type="date" defaultValue={today()} required /></label><label>Hora<input name="time" type="time" defaultValue="09:00" required /></label></div><div className="form-row"><label>Duración<select name="duration" defaultValue="30 min"><option>15 min</option><option>30 min</option><option>45 min</option><option>60 min</option></select></label><label>Lugar<input name="location" required /></label></div><div className="modal-actions"><button type="button" className="cancel-button" onClick={onClose}>Cancelar</button><button type="submit" className="primary-button">Guardar actividad</button></div></form></section></div>
}

function SettingsPage({ settings, onMigrate, onSaveSettings }: { settings: Settings; onMigrate: () => Promise<void>; onSaveSettings: (settings: Settings) => Promise<string | null> }) {
  const [draft, setDraft] = useState(settings); const [saved, setSaved] = useState(false); const [saving, setSaving] = useState(false); const [saveMessage, setSaveMessage] = useState('')
  useEffect(() => { setDraft(settings) }, [settings])
  const update = (field: keyof Settings, value: string | boolean) => setDraft((current) => ({ ...current, [field]: value }))
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setSaved(false); setSaveMessage(''); setSaving(true)
    const error = await onSaveSettings(draft)
    setSaving(false)
    if (error) { setSaveMessage(error); return }
    setSaved(true); window.setTimeout(() => setSaved(false), 2600)
  }
  return <><section className="welcome-row settings-heading"><div><p className="eyebrow">PREFERENCIAS DEL ESPACIO</p><h1>Configuración</h1><p className="subheading">Personaliza la información de tu negocio.</p></div></section><form className="settings-layout" onSubmit={save}><div className="settings-main"><section className="panel settings-section"><div className="settings-section-heading"><h2>Información del negocio</h2></div><div className="settings-form-grid"><label>Nombre del negocio<input value={draft.businessName} onChange={(event) => update('businessName', event.target.value)} /></label><label>Responsable<input value={draft.ownerName} onChange={(event) => update('ownerName', event.target.value)} /></label><label>Correo<input type="email" value={draft.email} onChange={(event) => update('email', event.target.value)} /></label><label>Teléfono<input value={draft.phone} onChange={(event) => update('phone', event.target.value)} /></label></div></section><section className="panel settings-section"><div className="settings-section-heading"><h2>Preferencias regionales</h2></div><div className="settings-form-grid"><label>Moneda<select value={draft.currency} onChange={(event) => update('currency', event.target.value)}><option>USD - Dólar estadounidense</option><option>ARS - Peso argentino</option><option>COP - Peso colombiano</option><option>EUR - Euro</option></select></label><label>Zona horaria<select value={draft.timezone} onChange={(event) => update('timezone', event.target.value)}><option>GMT-3 · Buenos Aires</option><option>GMT-5 · Bogotá</option><option>GMT-4 · Caracas</option><option>GMT-4 · Santiago</option></select></label></div></section></div><aside className="settings-side"><section className="panel settings-section"><h2>Migración segura</h2><p>Importa una copia de los datos locales sin borrarlos.</p><button type="button" className="primary-button" onClick={() => void onMigrate()}>Importar datos locales</button></section><section className="panel settings-section"><div className="switch-row"><span><strong>Recordatorios</strong><small>Mostrar avisos de agenda</small></span><label><input type="checkbox" checked={draft.reminders} onChange={(event) => update('reminders', event.target.checked)} /><i /></label></div></section><button type="submit" className="primary-button" disabled={saving}><Save size={17} /> {saving ? 'Guardando…' : 'Guardar cambios'}</button>{saved && <p className="auth-message">Configuración guardada para tu cuenta. Se aplicará cada vez que inicies sesión.</p>}{saveMessage && <p className="auth-message settings-save-message">{saveMessage}</p>}</aside></form></>
}

function ProductModal({ product, editingVariant, settings, onClose, onSubmit }: { product: Product | null; editingVariant: ProductVariant | null; settings: Settings; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  const [variants, setVariants] = useState<ProductVariant[]>(product?.variants ?? [])
  const [variantMenuOpen, setVariantMenuOpen] = useState(false)
  const [variantMode, setVariantMode] = useState(!!product?.hasVariants || editingVariant !== null)
  const [colorName, setColorName] = useState('')
  const [colorPrice, setColorPrice] = useState('')
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const baseSku = product?.sku ?? ''

  useEffect(() => {
    if (editingVariant) {
      const index = variants.findIndex((item) => item.id === editingVariant.id)
      setColorName(editingVariant.color)
      setColorPrice(String(editingVariant.price))
      setVariantMode(true)
      setEditingIndex(index >= 0 ? index : null)
    } else if (!product) {
      setColorName('')
      setColorPrice('')
      setEditingIndex(null)
    }
  }, [product, editingVariant, variants])

  const addVariant = () => {
    const name = colorName.trim()
    const price = Number(colorPrice)
    if (!name || price <= 0) { window.alert('Ingresa un nombre de color y un precio válido.'); return }
    const next = { id: `variant-${Date.now()}`, color: name, price, sku: `${baseSku}.${variants.length + 1}` }
    if (editingIndex != null && editingIndex < variants.length) {
      const nextVariants = [...variants]
      nextVariants[editingIndex] = next
      setVariants(nextVariants.map((v, i) => ({ ...v, sku: `${baseSku}.${i + 1}` })))
      setEditingIndex(null)
    } else {
      setVariants([...variants, next])
    }
    setColorName('')
    setColorPrice('')
  }

  const removeVariant = (index: number) => {
    const next = variants.filter((_, i) => i !== index)
    setVariants(next.map((v, i) => ({ ...v, sku: `${baseSku}.${i + 1}` })))
    if (editingIndex != null && editingIndex >= index) setEditingIndex(null)
  }

  const editVariant = (index: number) => {
    const variant = variants[index]
    setColorName(variant.color)
    setColorPrice(String(variant.price))
    setEditingIndex(index)
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal" role="dialog" aria-modal="true">
        <div className="modal-heading">
          <div><p className="eyebrow">CATÁLOGO</p><h2>{product ? 'Editar producto' : 'Agregar producto'}</h2></div>
          <button className="close-button" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <form onSubmit={onSubmit}>
          <label>Nombre del producto<input name="name" required defaultValue={product?.name ?? ''} /></label>
          <div className="form-row">
            <label>SKU<input name="sku" required defaultValue={product?.sku ?? ''} /></label>
            <label>Precio por unidad<input name="price" type="number" min="0.01" step="0.01" disabled={variantMode} defaultValue={product?.price ?? ''} /></label>
          </div>
          <section className="variants-section">
            {/* Botón desplegable llamado "Variante" */}
            <button type="button" onClick={() => setVariantMenuOpen(!variantMenuOpen)} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 14px', border: '1px solid rgba(147,197,253,.22)', borderRadius: 10, background: 'rgba(147,197,253,.06)', color: '#eaf3ff', fontSize: 13, fontWeight: 600, textAlign: 'left', cursor: 'pointer' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Tag size={13} style={{ color: '#38bdf8' }} />
                <span>Variante</span>
              </div>
              <ChevronDown size={13} style={{ color: '#9db4d4', transform: variantMenuOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform .2s ease' }} />
            </button>

            {variantMenuOpen && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '10px 14px 14px 14px', borderTop: '1px solid rgba(147,197,253,.14)', marginTop: 8 }}>
                {/* Opción con casilla llamada "Color" — ícono a la izquierda, texto al centro, casilla a la derecha */}
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', border: '1px solid rgba(147,197,253,.18)', borderRadius: 10, background: 'rgba(147,197,253,.06)', cursor: 'pointer', width: '100%' }} onClick={(event) => { event.preventDefault(); setVariantMode(!variantMode); }}>
                  <span className="product-color-icon" aria-hidden="true"><Pipette size={15} /></span>
                  <span style={{ fontSize: 13, color: '#eaf3ff', fontWeight: 600, flex: 1 }}>Color</span>
                  <div className="custom-checkbox" style={{ flexShrink: 0 }}>
                    <input type="checkbox" checked={variantMode} onChange={() => setVariantMode(!variantMode)} style={{ position: 'absolute', opacity: 0, width: 0, height: 0 }} />
                    <span className="custom-checkbox-mark" style={{ width: 20, height: 20, borderRadius: 6, border: `2px solid ${variantMode ? '#38bdf8' : 'rgba(147,197,253,.45)' }}`, background: variantMode ? '#38bdf8' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all .2s ease' }}>
                      {variantMode && <span style={{ color: '#fff', fontWeight: 800, fontSize: 12 }}>✓</span>}
                    </span>
                  </div>
                </label>

                {variantMode && (
                  <>
                    {/* Campos de nombre y precio al activar */}
                    <div className="form-row" style={{ gap: 10 }}>
                      <label style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <span style={{ fontSize: 11, color: '#9db4d4', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.4px' }}>Nombre del color</span>
                        <input name="colorName" value={colorName} onChange={(event) => setColorName(event.target.value)} style={{ height: 36, border: '1px solid rgba(147,197,253,.22)', borderRadius: 8, outline: 0, padding: '0 11px', color: '#eaf3ff', background: 'rgba(10,25,56,.6)', fontSize: 12 }} />
                      </label>
                      <label style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <span style={{ fontSize: 11, color: '#9db4d4', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.4px' }}>Precio</span>
                        <input name="colorPrice" type="number" min="0.01" step="0.01" value={colorPrice} onChange={(event) => setColorPrice(event.target.value)} style={{ height: 36, border: '1px solid rgba(147,197,253,.22)', borderRadius: 8, outline: 0, padding: '0 11px', color: '#eaf3ff', background: 'rgba(10,25,56,.6)', fontSize: 12 }} />
                      </label>
                      <button type="button" className="primary-button" onClick={addVariant} style={{ height: 36, padding: '0 18px', fontSize: 12, fontWeight: 600, background: 'linear-gradient(135deg,#2563eb,#1d4ed8)', boxShadow: '0 8px 24px rgba(37,99,235,.35)' }}>{editingIndex != null ? 'Guardar cambios' : 'Guardar color'}</button>
                    </div>

                    {variants.length > 0 && (
                      <div className="product-color-panel">
                        <table className="product-color-table">
                          <caption>Colores guardados</caption>
                          <thead>
                            <tr>
                              <th scope="col">Color</th>
                              <th scope="col" className="product-color-price">Precio</th>
                              <th scope="col" className="product-color-actions">Acciones</th>
                            </tr>
                          </thead>
                          <tbody>
                            {variants.map((variant, index) => (
                              <tr key={variant.id}>
                                <td>
                                  <span className="product-color-name">
                                    <span className="product-color-icon" aria-hidden="true"><SwatchBook size={14} /></span>
                                    <span>{variant.color}</span>
                                  </span>
                                </td>
                                <td className="product-color-price">{formatMoney(variant.price, settings)}</td>
                                <td className="product-color-actions">
                                  <button type="button" className="product-color-edit" onClick={() => editVariant(index)} aria-label={`Editar color ${variant.color}`} title={`Editar color ${variant.color}`}>
                                    <Edit3 size={14} aria-hidden="true" />
                                  </button>
                                  <button type="button" className="product-color-remove" onClick={() => removeVariant(index)} aria-label={`Eliminar color ${variant.color}`} title={`Eliminar color ${variant.color}`}>
                                    <Trash2 size={15} aria-hidden="true" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
          <input type="hidden" name="hasVariants" value={variantMode ? '1' : '0'} />
          <input type="hidden" name="variantType" value={variantMode ? 'color' : ''} />
          <input type="hidden" name="variants" value={JSON.stringify(variants)} />
          <div className="modal-actions"><button type="button" className="cancel-button" onClick={onClose}>Cancelar</button><button type="submit" className="primary-button">Guardar producto</button></div>
        </form>
      </section>
    </div>
  )
}

function MovementChoiceModal({ onClose, onSelect }: { onClose: () => void; onSelect: (type: 'entry' | 'exit') => void }) {
  // Portal al body: el backdrop fixed queda anclado al viewport y no se desplaza con el scroll de la lista.
  return createPortal(<div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="modal movement-choice-modal" role="dialog" aria-modal="true" aria-labelledby="movement-choice-title"><div className="modal-heading"><div><p className="eyebrow">INVENTARIO</p><h2 id="movement-choice-title">Registrar movimiento</h2></div><button className="close-button" onClick={onClose} aria-label="Cerrar"><X size={18} /></button></div><div className="movement-choice-options"><button type="button" className="movement-choice-option entry" onClick={() => onSelect('entry')}><PackagePlus size={22} /><span><strong>Registrar Entrada</strong><small>Suma unidades al stock</small></span></button><button type="button" className="movement-choice-option exit" onClick={() => onSelect('exit')}><PackageMinus size={22} /><span><strong>Registrar Salida</strong><small>Resta unidades del stock</small></span></button></div><div className="modal-actions"><button type="button" className="cancel-button" onClick={onClose}>Cancelar</button></div></section></div>, document.body)
}

function ProductSelector({ options, value, onChange }: { options: { id: string; label: string }[]; value: string | undefined; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const selected = options.find((o) => o.id === value)
  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [])
  return (
    <div className="product-selector" ref={containerRef} onClick={(event) => event.stopPropagation()}>
      <button
        type="button"
        className={`product-selector-trigger ${open ? 'open' : ''}`}
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Seleccionar producto"
      >
        <span className="product-selector-value">{selected ? selected.label : 'Seleccionar producto'}</span>
        <ChevronDown size={14} className="product-selector-arrow" />
      </button>
      {open && (
        <ul className="product-selector-list" role="listbox">
          {options.map((option) => (
            <li
              key={option.id}
              role="option"
              className={`product-selector-option ${option.id === value ? 'selected' : ''}`}
              onClick={() => { onChange(option.id); setOpen(false) }}
              aria-selected={option.id === value}
            >
              {option.label}
              {option.id === value && <Check size={14} className="product-selector-check" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function MovementModal({ type, products, onClose, onSubmit }: { type: 'entry' | 'exit'; products: Product[]; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  // Portal al body: el backdrop fixed queda anclado al viewport y no se desplaza con el scroll de la lista.
  const options = products.flatMap((product) => {
    if (product.hasVariants && product.variants?.length) {
      return product.variants.map((variant) => ({ id: variant.id, label: `${variant.sku} - ${product.name}${variant.color ? ` (${variant.color})` : ''}` }))
    }
    return [{ id: product.id, label: `${product.sku} - ${product.name}` }]
  }).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))
  const [selectedProductId, setSelectedProductId] = useState<string>(options[0]?.id ?? '')
  return createPortal(<div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="modal" role="dialog" aria-modal="true"><div className="modal-heading"><div><p className="eyebrow">INVENTARIO</p><h2>Registrar {type === 'entry' ? 'Entrada' : 'Salida'}</h2></div><button className="close-button" onClick={onClose} aria-label="Cerrar"><X size={18} /></button></div><form onSubmit={onSubmit}><label>Producto<div className="product-selector-wrap"><ProductSelector options={options} value={selectedProductId} onChange={setSelectedProductId} /><input type="hidden" name="productId" value={selectedProductId} /></div></label><div className="form-row"><label>Cantidad<input name="quantity" type="number" min="1" required /></label><label>Fecha<input name="date" type="date" defaultValue={today()} required /></label></div><div className="modal-actions"><button type="button" className="cancel-button" onClick={onClose}>Cancelar</button><button type="submit" className="primary-button">Registrar {type === 'entry' ? 'Entrada' : 'Salida'}</button></div></form></section></div>, document.body)
}

export default App
