/* Archivo legado temporalmente deshabilitado. La aplicación activa usa AppFixed.tsx. */
/*
import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  ArrowDownRight,
  ArrowUpRight,
  ArrowRight,
  Bell,
  BellRing,
  CalendarDays,
  ChevronDown,
  CircleHelp,
  CreditCard,
  Edit3,
  Filter,
  LayoutDashboard,
  LockKeyhole,
  MapPin,
  Mail,
  Package,
  Plus,
  ReceiptText,
  Search,
  Settings,
  Save,
  Sparkles,
  Trash2,
  TrendingUp,
  UserPlus,
  UserRound,
  WalletCards,
  X,
} from 'lucide-react'
import './App.css'
import { createAgendaEvent, createFinancialTransaction, createInventoryMovement, createProduct, createProject, createSaleTransaction, deleteFinancialTransaction, deleteSaleTransaction, deleteProject, deleteProduct as deleteProductRemote, updateProduct, getAgendaEvents, getFinancialTransactions, getInventoryMovements, getProducts, getProjects, resetPasswordForEmail, signInWithPassword, signOut, signUpWithPassword, supabase, updateProject } from './lib/supabase'

type View = 'Resumen' | 'Finanzas' | 'Inventario' | 'Agenda' | 'Configuración'
type PublicScreen = 'welcome' | 'login' | 'signup' | 'projects'
type TransactionType = 'income' | 'expense'
type Product = { id: string; name: string; sku: string; price: number }
type InventoryMovement = { id: number | string; productId: string; quantity: number; date: string }
type Transaction = { id: number | string; title: string; client: string; productId?: string | null; quantity: number; category: string; date: string; amount: number; type: TransactionType; account: string }
type BusinessSettings = { businessName: string; ownerName: string; email: string; phone: string; currency: string; timezone: string; weekStartsOn: string; reminders: boolean }
type Project = { id: string; name: string; detail: string; initials: string; color: 'green' | 'coral' }

const navigation: { label: View; icon: typeof LayoutDashboard }[] = [
  { label: 'Resumen', icon: LayoutDashboard },
  { label: 'Finanzas', icon: WalletCards },
  { label: 'Inventario', icon: Package },
  { label: 'Agenda', icon: CalendarDays },
]
const chartValues = [40, 54, 46, 68, 52, 78, 62, 88, 72, 96, 80, 100]
const currencyCodes: Record<string, string> = { 'USD - Dólar estadounidense': 'USD', 'ARS - Peso argentino': 'ARS', 'COP - Peso colombiano': 'COP', 'EUR - Euro': 'EUR' }
let activeCurrency = 'USD - Dólar estadounidense'
const formatMoney = (value: number) => { const code = currencyCodes[activeCurrency] ?? 'USD'; const decimals = code === 'COP' ? 0 : 2; return new Intl.NumberFormat(code === 'COP' ? 'es-CO' : 'es-AR', { style: 'currency', currency: code, minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value) }
const formatDate = (date: string) => new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: 'short' }).format(new Date(`${date}T12:00:00`))
const getTodayDateString = () => {
  const today = new Date()
  const year = today.getFullYear()
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
const formatLongDate = (value = new Date()) => {
  const formatted = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).format(value)
  return formatted.replace(/^./, (char) => char.toUpperCase())
}
const getRelativeDateLabel = (date: string) => {
  const today = new Date()
  const target = new Date(`${date}T12:00:00`)
  const normalizedToday = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const normalizedTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate())
  const diff = Math.round((normalizedToday.getTime() - normalizedTarget.getTime()) / 86400000)
  if (diff === 0) return 'Hoy'
  if (diff === 1) return 'Ayer'
  if (diff === -1) return 'Mañana'
  return formatDate(date)
}
export const getNetBalance = (totals: { income: number; expense: number }) => totals.income - totals.expense
const productName = (productId: string | null | undefined, catalog: Product[]) => productId ? catalog.find((product) => product.id === productId)?.name ?? 'Producto no encontrado' : 'Producto no encontrado'
const operationName = (transaction: Transaction) => `${transaction.title} · ${transaction.client}`
const initialSettings: BusinessSettings = { businessName: '', ownerName: '', email: '', phone: '', currency: 'USD - Dólar estadounidense', timezone: '', weekStartsOn: 'Lunes', reminders: false }
const storageKeys = { transactions: 'businessflow:transactions', products: 'businessflow:products', entries: 'businessflow:entries', exits: 'businessflow:exits', settings: 'businessflow:settings', agenda: 'businessflow:agenda', projects: 'businessflow:projects', selectedProject: 'businessflow:selectedProject' } as const
function loadLocal<T>(key: string, fallback: T): T { try { const value = window.localStorage.getItem(key); return value ? JSON.parse(value) as T : fallback } catch { return fallback } }

function App() {
  const [publicScreen, setPublicScreen] = useState<PublicScreen>('welcome')
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(() => loadLocal(storageKeys.selectedProject, null))
  const [authMessage, setAuthMessage] = useState('')
  const [activeView, setActiveView] = useState<View>('Resumen')
  const [period, setPeriod] = useState('Últimos 30 días')
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [entries, setEntries] = useState<InventoryMovement[]>([])
  const [exits, setExits] = useState<InventoryMovement[]>([])
  const [transactionFilter, setTransactionFilter] = useState<'all' | TransactionType>('all')
  const [categoryFilter, setCategoryFilter] = useState('Todas las categorías')
  const [search, setSearch] = useState('')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isProductModalOpen, setIsProductModalOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [settings, setSettings] = useState(() => loadLocal(storageKeys.settings, initialSettings))
  const [projects, setProjects] = useState<Project[]>([])
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  activeCurrency = settings.currency
  const activeProject = projects.find((project) => project.id === selectedProjectId)

  useEffect(() => {
    if (!supabase || !selectedProjectId) return
    getFinancialTransactions(selectedProjectId).then(({ data, error }) => {
      if (error) window.alert(error.message)
      else if (data) setTransactions(data.map((item) => ({ id: item.id, title: item.title, client: item.client, productId: item.product_id, quantity: item.quantity, category: item.category, date: item.transaction_date, amount: Number(item.amount), type: item.transaction_type, account: item.account })))
    })
  }, [selectedProjectId])

  useEffect(() => {
    if (selectedProjectId) window.localStorage.setItem(storageKeys.selectedProject, selectedProjectId)
    else window.localStorage.removeItem(storageKeys.selectedProject)
  }, [selectedProjectId])

  type MigrationPreview = { products: number; entries: number; exits: number; transactions: number; agenda: number; sampleProducts: string[] }
  const [isMigrationModalOpen, setIsMigrationModalOpen] = useState(false)
  const [migrationPreview, setMigrationPreview] = useState<MigrationPreview | null>(null)
  const [migrationProcessing, setMigrationProcessing] = useState(false)

  const generateMigrationPreview = () => {
    const localProducts = loadLocal(storageKeys.products, []) as Product[]
    const localEntries = loadLocal(storageKeys.entries, []) as InventoryMovement[]
    const localExits = loadLocal(storageKeys.exits, []) as InventoryMovement[]
    const localTransactions = loadLocal(storageKeys.transactions, []) as Transaction[]
    const localAgenda = loadLocal(storageKeys.agenda, []) as any[]
    setMigrationPreview({ products: localProducts.length, entries: localEntries.length, exits: localExits.length, transactions: localTransactions.length, agenda: localAgenda.length, sampleProducts: localProducts.slice(0, 6).map((p) => p.name) })
    setIsMigrationModalOpen(true)
  }

  const performMigration = async () => {
    if (!supabase || !selectedProjectId) { window.alert('Selecciona un proyecto y conecta Supabase antes de importar datos.'); return }
    setMigrationProcessing(true)
    try {
      const localProducts = loadLocal(storageKeys.products, []) as Product[]
      for (const p of localProducts) {
        await createProduct(selectedProjectId, { code: p.sku, name: p.name, sale_price: p.price })
      }
      const localEntries = loadLocal(storageKeys.entries, []) as InventoryMovement[]
      for (const e of localEntries) {
        await createInventoryMovement(selectedProjectId, { product_id: e.productId, movement_type: 'entry', quantity: e.quantity, movement_date: e.date })
      }
      const localExits = loadLocal(storageKeys.exits, []) as InventoryMovement[]
      for (const e of localExits) {
        await createInventoryMovement(selectedProjectId, { product_id: e.productId, movement_type: 'exit', quantity: e.quantity, movement_date: e.date })
      }
      const localTransactions = loadLocal(storageKeys.transactions, []) as Transaction[]
      for (const t of localTransactions) {
        await createFinancialTransaction(selectedProjectId, { title: t.title, client: t.client, product_id: t.productId ?? null, quantity: t.quantity, category: t.category, transaction_date: t.date, amount: t.amount, transaction_type: t.type, account: t.account })
      }
      const localAgenda = loadLocal(storageKeys.agenda, []) as any[]
      for (const a of localAgenda) {
        await createAgendaEvent(selectedProjectId, { title: a.title, client: a.client, event_date: a.date, event_time: a.time, duration: a.duration, event_type: a.type, location: a.location })
      }
      window.alert('Migración completada con éxito.')
      setIsMigrationModalOpen(false)
    } catch (err: any) { window.alert('Error durante la migración: ' + (err?.message ?? String(err))) }
    setMigrationProcessing(false)
  }

  useEffect(() => { window.localStorage.setItem(storageKeys.transactions, JSON.stringify(transactions)) }, [transactions])
  useEffect(() => { window.localStorage.setItem(storageKeys.products, JSON.stringify(products)) }, [products])
  useEffect(() => { window.localStorage.setItem(storageKeys.entries, JSON.stringify(entries)) }, [entries])
  useEffect(() => { window.localStorage.setItem(storageKeys.exits, JSON.stringify(exits)) }, [exits])
  useEffect(() => { window.localStorage.setItem(storageKeys.settings, JSON.stringify(settings)) }, [settings])
  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => { if (data.session) setIsAuthenticated(true) })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => setIsAuthenticated(Boolean(session)))
    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!supabase || !isAuthenticated) return
    getProjects().then(({ data, error }) => {
      if (error) {
        console.warn('Error cargando proyectos:', error.message)
        return
      }
      if (!data) return
      setProjects(data.map((project, index) => ({
        id: project.id,
        name: project.name,
        detail: index === 0 ? 'Proyecto principal' : 'Proyecto compartido',
        initials: project.name.split(' ').map((part: string) => part[0]).join('').slice(0, 2).toUpperCase(),
        color: index % 2 === 0 ? 'green' : 'coral',
      })))
    })
  }, [isAuthenticated])

  useEffect(() => {
    if (!supabase || !isAuthenticated || !selectedProjectId) return
    if (selectedProjectId.startsWith('local-')) {
      setSelectedProjectId(null)
      return
    }
    getProjects().then(({ data, error }) => {
      if (error) {
        console.warn('Error cargando proyectos:', error.message)
        return
      }
      const exists = data?.some((project) => project.id === selectedProjectId)
      if (!exists) setSelectedProjectId(null)
    })
  }, [isAuthenticated, selectedProjectId])

  const totals = useMemo(() => transactions.reduce((result, item) => ({ ...result, [item.type]: result[item.type] + item.amount }), { income: 0, expense: 0 }), [transactions])
  const filteredTransactions = useMemo(() => transactions.filter((item) => {
    const matchesType = transactionFilter === 'all' || item.type === transactionFilter
    const matchesCategory = categoryFilter === 'Todas las categorías' || item.category === categoryFilter
    const searchableText = `${item.title} ${item.client} ${productName(item.productId, products)} ${item.category}`.toLowerCase()
    const matchesSearch = searchableText.includes(search.toLowerCase())
    return matchesType && matchesCategory && matchesSearch
  }), [categoryFilter, products, search, transactionFilter, transactions])

  const deleteTransaction = async (id: number | string) => {
    if (supabase && selectedProjectId) {
      const { error } = await deleteFinancialTransaction(id)
      if (error) { window.alert(error.message); return }
    }
    setTransactions((current) => current.filter((item) => item.id !== id))
  }

  if (!isAuthenticated) {
    if (publicScreen === 'welcome') return <WelcomeScreen onStart={() => setPublicScreen('login')} />
    if (publicScreen === 'login') return <LoginScreen message={authMessage} onBack={() => setPublicScreen('welcome')} onSignup={() => { setAuthMessage(''); setPublicScreen('signup') }} onLogin={async (email, password) => { const result = await signInWithPassword(email, password); if (result.error) setAuthMessage(result.error.message); else setPublicScreen('projects') }} />
    if (publicScreen === 'signup') return <SignupScreen message={authMessage} onBack={() => { setAuthMessage(''); setPublicScreen('login') }} onSignup={async (name, email, password) => { const result = await signUpWithPassword(email, password, name); if (result.error) setAuthMessage(result.error.message); else { setAuthMessage('Cuenta creada. Revisa tu correo para confirmar el acceso.'); setPublicScreen('login') } }} />
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => { setSelectedProjectId(projectId); setIsAuthenticated(true) }} />
  }

  if (!selectedProjectId) {
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => setSelectedProjectId(projectId)} />
  }

  const addTransaction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const transactionType = form.get('type') as TransactionType
    const title = String(form.get('title')).trim()
    const date = String(form.get('date'))
    const quantity = Number(form.get('quantity'))
    const client = String(form.get('client'))
    if (!title || !date || !quantity || quantity <= 0) return

    if (transactionType === 'income') {
      const product = products.find((item) => item.id === form.get('productId'))
      if (!product) return
      const received = entries.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      const sold = exits.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      if (quantity > received - sold) { window.alert(`No hay stock suficiente. Disponible: ${received - sold} unidades.`); return }
      const movementDate = date
      if (supabase && selectedProjectId) {
        const { data, error } = await createInventoryMovement(selectedProjectId, { product_id: product.id, movement_type: 'exit', quantity, movement_date: movementDate })
        if (error || !data) { window.alert(error?.message ?? 'La venta no pudo registrar la salida de inventario.'); return }
        setExits((current) => [...current, { id: data.id, productId: data.product_id, quantity: data.quantity, date: data.movement_date }])
      } else {
        setExits((current) => [...current, { id: Date.now(), productId: product.id, quantity, date: movementDate }])
      }
      const amount = quantity * product.price
      const category = String(form.get('category'))
      const account = String(form.get('account'))
      const client = String(form.get('client'))
      if (supabase && selectedProjectId) {
        const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: product.id, quantity, category, transaction_date: date, amount, transaction_type: transactionType, account })
        if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
        setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
        setIsModalOpen(false)
        event.currentTarget.reset()
        return
      }
      setTransactions((current) => [{ id: Date.now(), title, client, productId: product.id, quantity, category, date, amount, type: transactionType, account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    const amount = Number(form.get('amount'))
    if (!amount || amount < 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: null, quantity, category: 'Gastos', transaction_date: date, amount, transaction_type: 'expense', account: 'Gastos' })
      if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
      setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    setTransactions((current) => [{ id: Date.now(), title, client, productId: null, quantity, category: 'Gastos', date, amount, type: 'expense', account: 'Gastos' }, ...current])
    setIsModalOpen(false)
    event.currentTarget.reset()
  }

  const addProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createProduct(selectedProjectId, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo guardar el producto.'); return }
      setProducts((current) => [...current, { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) }])
    } else setProducts((current) => [...current, { id: `${sku.toLowerCase()}-${Date.now()}`, name, sku, price }])
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  const applyProductEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0 || !editingProduct) return
    if (supabase && selectedProjectId) {
      const { data, error } = await updateProduct(editingProduct.id, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo actualizar el producto.'); return }
      setProducts((current) => current.map((p) => p.id === data.id ? { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) } : p))
    } else {
      setProducts((current) => current.map((p) => p.id === editingProduct.id ? { ...p, name, sku, price } : p))
    }
    setEditingProduct(null)
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  useEffect(() => {
    if (!selectedProjectId) {
      window.localStorage.removeItem(storageKeys.selectedProject)
      setTransactions([])
      setProducts([])
      setEntries([])
      setExits([])
      return
    }

    window.localStorage.setItem(storageKeys.selectedProject, selectedProjectId)

    if (!supabase) return

    Promise.all([getProducts(selectedProjectId), getInventoryMovements(selectedProjectId)]).then(([productResult, movementResult]) => {
      if (productResult.error) {
        window.alert(productResult.error.message)
      } else {
        setProducts(productResult.data?.map((product) => ({
          id: product.id,
          name: product.name,
          sku: product.code,
          price: Number(product.sale_price),
        })) ?? [])
      }

      if (movementResult.error) {
        window.alert(movementResult.error.message)
      } else {
        const movements = movementResult.data ?? []
        setEntries(movements.filter((movement) => movement.movement_type === 'entry').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
        setExits(movements.filter((movement) => movement.movement_type === 'exit').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
      }
    })
  }, [selectedProjectId])

  const totals = useMemo(() => transactions.reduce((result, item) => ({ ...result, [item.type]: result[item.type] + item.amount }), { income: 0, expense: 0 }), [transactions])
  const filteredTransactions = useMemo(() => transactions.filter((item) => {
    const matchesType = transactionFilter === 'all' || item.type === transactionFilter
    const matchesCategory = categoryFilter === 'Todas las categorías' || item.category === categoryFilter
    const searchableText = `${item.title} ${item.client} ${productName(item.productId, products)} ${item.category}`.toLowerCase()
    const matchesSearch = searchableText.includes(search.toLowerCase())
    return matchesType && matchesCategory && matchesSearch
  }), [categoryFilter, products, search, transactionFilter, transactions])

  const deleteTransaction = async (id: number | string) => {
    if (supabase && selectedProjectId) {
      const { error } = await deleteFinancialTransaction(id)
      if (error) { window.alert(error.message); return }
    }
    setTransactions((current) => current.filter((item) => item.id !== id))
  }

  if (!isAuthenticated) {
    if (publicScreen === 'welcome') return <WelcomeScreen onStart={() => setPublicScreen('login')} />
    if (publicScreen === 'login') return <LoginScreen message={authMessage} onBack={() => setPublicScreen('welcome')} onSignup={() => { setAuthMessage(''); setPublicScreen('signup') }} onLogin={async (email, password) => { const result = await signInWithPassword(email, password); if (result.error) setAuthMessage(result.error.message); else setPublicScreen('projects') }} />
    if (publicScreen === 'signup') return <SignupScreen message={authMessage} onBack={() => { setAuthMessage(''); setPublicScreen('login') }} onSignup={async (name, email, password) => { const result = await signUpWithPassword(email, password, name); if (result.error) setAuthMessage(result.error.message); else { setAuthMessage('Cuenta creada. Revisa tu correo para confirmar el acceso.'); setPublicScreen('login') } }} />
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => { setSelectedProjectId(projectId); setIsAuthenticated(true) }} />
  }

  if (!selectedProjectId) {
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => setSelectedProjectId(projectId)} />
  }

  const addTransaction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const transactionType = form.get('type') as TransactionType
    const title = String(form.get('title')).trim()
    const date = String(form.get('date'))
    const quantity = Number(form.get('quantity'))
    const client = String(form.get('client'))
    if (!title || !date || !quantity || quantity <= 0) return

    if (transactionType === 'income') {
      const product = products.find((item) => item.id === form.get('productId'))
      if (!product) return
      const received = entries.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      const sold = exits.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      if (quantity > received - sold) { window.alert(`No hay stock suficiente. Disponible: ${received - sold} unidades.`); return }
      const movementDate = date
      if (supabase && selectedProjectId) {
        const { data, error } = await createInventoryMovement(selectedProjectId, { product_id: product.id, movement_type: 'exit', quantity, movement_date: movementDate })
        if (error || !data) { window.alert(error?.message ?? 'La venta no pudo registrar la salida de inventario.'); return }
        setExits((current) => [...current, { id: data.id, productId: data.product_id, quantity: data.quantity, date: data.movement_date }])
      } else {
        setExits((current) => [...current, { id: Date.now(), productId: product.id, quantity, date: movementDate }])
      }
      const amount = quantity * product.price
      const category = String(form.get('category'))
      const account = String(form.get('account'))
      const client = String(form.get('client'))
      if (supabase && selectedProjectId) {
        const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: product.id, quantity, category, transaction_date: date, amount, transaction_type: transactionType, account })
        if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
        setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
        setIsModalOpen(false)
        event.currentTarget.reset()
        return
      }
      setTransactions((current) => [{ id: Date.now(), title, client, productId: product.id, quantity, category, date, amount, type: transactionType, account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    const amount = Number(form.get('amount'))
    if (!amount || amount < 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: null, quantity, category: 'Gastos', transaction_date: date, amount, transaction_type: 'expense', account: 'Gastos' })
      if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
      setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    setTransactions((current) => [{ id: Date.now(), title, client, productId: null, quantity, category: 'Gastos', date, amount, type: 'expense', account: 'Gastos' }, ...current])
    setIsModalOpen(false)
    event.currentTarget.reset()
  }

  const addProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createProduct(selectedProjectId, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo guardar el producto.'); return }
      setProducts((current) => [...current, { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) }])
    } else setProducts((current) => [...current, { id: `${sku.toLowerCase()}-${Date.now()}`, name, sku, price }])
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  const applyProductEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0 || !editingProduct) return
    if (supabase && selectedProjectId) {
      const { data, error } = await updateProduct(editingProduct.id, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo actualizar el producto.'); return }
      setProducts((current) => current.map((p) => p.id === data.id ? { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) } : p))
    } else {
      setProducts((current) => current.map((p) => p.id === editingProduct.id ? { ...p, name, sku, price } : p))
    }
    setEditingProduct(null)
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  useEffect(() => {
    if (!selectedProjectId) {
      window.localStorage.removeItem(storageKeys.selectedProject)
      setTransactions([])
      setProducts([])
      setEntries([])
      setExits([])
      return
    }

    window.localStorage.setItem(storageKeys.selectedProject, selectedProjectId)

    if (!supabase) return

    Promise.all([getProducts(selectedProjectId), getInventoryMovements(selectedProjectId)]).then(([productResult, movementResult]) => {
      if (productResult.error) {
        window.alert(productResult.error.message)
      } else {
        setProducts(productResult.data?.map((product) => ({
          id: product.id,
          name: product.name,
          sku: product.code,
          price: Number(product.sale_price),
        })) ?? [])
      }

      if (movementResult.error) {
        window.alert(movementResult.error.message)
      } else {
        const movements = movementResult.data ?? []
        setEntries(movements.filter((movement) => movement.movement_type === 'entry').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
        setExits(movements.filter((movement) => movement.movement_type === 'exit').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
      }
    })
  }, [selectedProjectId])

  const totals = useMemo(() => transactions.reduce((result, item) => ({ ...result, [item.type]: result[item.type] + item.amount }), { income: 0, expense: 0 }), [transactions])
  const filteredTransactions = useMemo(() => transactions.filter((item) => {
    const matchesType = transactionFilter === 'all' || item.type === transactionFilter
    const matchesCategory = categoryFilter === 'Todas las categorías' || item.category === categoryFilter
    const searchableText = `${item.title} ${item.client} ${productName(item.productId, products)} ${item.category}`.toLowerCase()
    const matchesSearch = searchableText.includes(search.toLowerCase())
    return matchesType && matchesCategory && matchesSearch
  }), [categoryFilter, products, search, transactionFilter, transactions])

  const deleteTransaction = async (id: number | string) => {
    if (supabase && selectedProjectId) {
      const { error } = await deleteFinancialTransaction(id)
      if (error) { window.alert(error.message); return }
    }
    setTransactions((current) => current.filter((item) => item.id !== id))
  }

  if (!isAuthenticated) {
    if (publicScreen === 'welcome') return <WelcomeScreen onStart={() => setPublicScreen('login')} />
    if (publicScreen === 'login') return <LoginScreen message={authMessage} onBack={() => setPublicScreen('welcome')} onSignup={() => { setAuthMessage(''); setPublicScreen('signup') }} onLogin={async (email, password) => { const result = await signInWithPassword(email, password); if (result.error) setAuthMessage(result.error.message); else setPublicScreen('projects') }} />
    if (publicScreen === 'signup') return <SignupScreen message={authMessage} onBack={() => { setAuthMessage(''); setPublicScreen('login') }} onSignup={async (name, email, password) => { const result = await signUpWithPassword(email, password, name); if (result.error) setAuthMessage(result.error.message); else { setAuthMessage('Cuenta creada. Revisa tu correo para confirmar el acceso.'); setPublicScreen('login') } }} />
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => { setSelectedProjectId(projectId); setIsAuthenticated(true) }} />
  }

  if (!selectedProjectId) {
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => setSelectedProjectId(projectId)} />
  }

  const addTransaction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const transactionType = form.get('type') as TransactionType
    const title = String(form.get('title')).trim()
    const date = String(form.get('date'))
    const quantity = Number(form.get('quantity'))
    const client = String(form.get('client'))
    if (!title || !date || !quantity || quantity <= 0) return

    if (transactionType === 'income') {
      const product = products.find((item) => item.id === form.get('productId'))
      if (!product) return
      const received = entries.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      const sold = exits.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      if (quantity > received - sold) { window.alert(`No hay stock suficiente. Disponible: ${received - sold} unidades.`); return }
      const movementDate = date
      if (supabase && selectedProjectId) {
        const { data, error } = await createInventoryMovement(selectedProjectId, { product_id: product.id, movement_type: 'exit', quantity, movement_date: movementDate })
        if (error || !data) { window.alert(error?.message ?? 'La venta no pudo registrar la salida de inventario.'); return }
        setExits((current) => [...current, { id: data.id, productId: data.product_id, quantity: data.quantity, date: data.movement_date }])
      } else {
        setExits((current) => [...current, { id: Date.now(), productId: product.id, quantity, date: movementDate }])
      }
      const amount = quantity * product.price
      const category = String(form.get('category'))
      const account = String(form.get('account'))
      const client = String(form.get('client'))
      if (supabase && selectedProjectId) {
        const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: product.id, quantity, category, transaction_date: date, amount, transaction_type: transactionType, account })
        if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
        setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
        setIsModalOpen(false)
        event.currentTarget.reset()
        return
      }
      setTransactions((current) => [{ id: Date.now(), title, client, productId: product.id, quantity, category, date, amount, type: transactionType, account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    const amount = Number(form.get('amount'))
    if (!amount || amount < 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: null, quantity, category: 'Gastos', transaction_date: date, amount, transaction_type: 'expense', account: 'Gastos' })
      if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
      setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    setTransactions((current) => [{ id: Date.now(), title, client, productId: null, quantity, category: 'Gastos', date, amount, type: 'expense', account: 'Gastos' }, ...current])
    setIsModalOpen(false)
    event.currentTarget.reset()
  }

  const addProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createProduct(selectedProjectId, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo guardar el producto.'); return }
      setProducts((current) => [...current, { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) }])
    } else setProducts((current) => [...current, { id: `${sku.toLowerCase()}-${Date.now()}`, name, sku, price }])
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  const applyProductEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0 || !editingProduct) return
    if (supabase && selectedProjectId) {
      const { data, error } = await updateProduct(editingProduct.id, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo actualizar el producto.'); return }
      setProducts((current) => current.map((p) => p.id === data.id ? { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) } : p))
    } else {
      setProducts((current) => current.map((p) => p.id === editingProduct.id ? { ...p, name, sku, price } : p))
    }
    setEditingProduct(null)
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  useEffect(() => {
    if (!selectedProjectId) {
      window.localStorage.removeItem(storageKeys.selectedProject)
      setTransactions([])
      setProducts([])
      setEntries([])
      setExits([])
      return
    }

    window.localStorage.setItem(storageKeys.selectedProject, selectedProjectId)

    if (!supabase) return

    Promise.all([getProducts(selectedProjectId), getInventoryMovements(selectedProjectId)]).then(([productResult, movementResult]) => {
      if (productResult.error) {
        window.alert(productResult.error.message)
      } else {
        setProducts(productResult.data?.map((product) => ({
          id: product.id,
          name: product.name,
          sku: product.code,
          price: Number(product.sale_price),
        })) ?? [])
      }

      if (movementResult.error) {
        window.alert(movementResult.error.message)
      } else {
        const movements = movementResult.data ?? []
        setEntries(movements.filter((movement) => movement.movement_type === 'entry').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
        setExits(movements.filter((movement) => movement.movement_type === 'exit').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
      }
    })
  }, [selectedProjectId])

  const totals = useMemo(() => transactions.reduce((result, item) => ({ ...result, [item.type]: result[item.type] + item.amount }), { income: 0, expense: 0 }), [transactions])
  const filteredTransactions = useMemo(() => transactions.filter((item) => {
    const matchesType = transactionFilter === 'all' || item.type === transactionFilter
    const matchesCategory = categoryFilter === 'Todas las categorías' || item.category === categoryFilter
    const searchableText = `${item.title} ${item.client} ${productName(item.productId, products)} ${item.category}`.toLowerCase()
    const matchesSearch = searchableText.includes(search.toLowerCase())
    return matchesType && matchesCategory && matchesSearch
  }), [categoryFilter, products, search, transactionFilter, transactions])

  const deleteTransaction = async (id: number | string) => {
    if (supabase && selectedProjectId) {
      const { error } = await deleteFinancialTransaction(id)
      if (error) { window.alert(error.message); return }
    }
    setTransactions((current) => current.filter((item) => item.id !== id))
  }

  if (!isAuthenticated) {
    if (publicScreen === 'welcome') return <WelcomeScreen onStart={() => setPublicScreen('login')} />
    if (publicScreen === 'login') return <LoginScreen message={authMessage} onBack={() => setPublicScreen('welcome')} onSignup={() => { setAuthMessage(''); setPublicScreen('signup') }} onLogin={async (email, password) => { const result = await signInWithPassword(email, password); if (result.error) setAuthMessage(result.error.message); else setPublicScreen('projects') }} />
    if (publicScreen === 'signup') return <SignupScreen message={authMessage} onBack={() => { setAuthMessage(''); setPublicScreen('login') }} onSignup={async (name, email, password) => { const result = await signUpWithPassword(email, password, name); if (result.error) setAuthMessage(result.error.message); else { setAuthMessage('Cuenta creada. Revisa tu correo para confirmar el acceso.'); setPublicScreen('login') } }} />
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => { setSelectedProjectId(projectId); setIsAuthenticated(true) }} />
  }

  if (!selectedProjectId) {
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => setSelectedProjectId(projectId)} />
  }

  const addTransaction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const transactionType = form.get('type') as TransactionType
    const title = String(form.get('title')).trim()
    const date = String(form.get('date'))
    const quantity = Number(form.get('quantity'))
    const client = String(form.get('client'))
    if (!title || !date || !quantity || quantity <= 0) return

    if (transactionType === 'income') {
      const product = products.find((item) => item.id === form.get('productId'))
      if (!product) return
      const received = entries.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      const sold = exits.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      if (quantity > received - sold) { window.alert(`No hay stock suficiente. Disponible: ${received - sold} unidades.`); return }
      const movementDate = date
      if (supabase && selectedProjectId) {
        const { data, error } = await createInventoryMovement(selectedProjectId, { product_id: product.id, movement_type: 'exit', quantity, movement_date: movementDate })
        if (error || !data) { window.alert(error?.message ?? 'La venta no pudo registrar la salida de inventario.'); return }
        setExits((current) => [...current, { id: data.id, productId: data.product_id, quantity: data.quantity, date: data.movement_date }])
      } else {
        setExits((current) => [...current, { id: Date.now(), productId: product.id, quantity, date: movementDate }])
      }
      const amount = quantity * product.price
      const category = String(form.get('category'))
      const account = String(form.get('account'))
      const client = String(form.get('client'))
      if (supabase && selectedProjectId) {
        const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: product.id, quantity, category, transaction_date: date, amount, transaction_type: transactionType, account })
        if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
        setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
        setIsModalOpen(false)
        event.currentTarget.reset()
        return
      }
      setTransactions((current) => [{ id: Date.now(), title, client, productId: product.id, quantity, category, date, amount, type: transactionType, account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    const amount = Number(form.get('amount'))
    if (!amount || amount < 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: null, quantity, category: 'Gastos', transaction_date: date, amount, transaction_type: 'expense', account: 'Gastos' })
      if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
      setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    setTransactions((current) => [{ id: Date.now(), title, client, productId: null, quantity, category: 'Gastos', date, amount, type: 'expense', account: 'Gastos' }, ...current])
    setIsModalOpen(false)
    event.currentTarget.reset()
  }

  const addProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createProduct(selectedProjectId, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo guardar el producto.'); return }
      setProducts((current) => [...current, { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) }])
    } else setProducts((current) => [...current, { id: `${sku.toLowerCase()}-${Date.now()}`, name, sku, price }])
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  const applyProductEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0 || !editingProduct) return
    if (supabase && selectedProjectId) {
      const { data, error } = await updateProduct(editingProduct.id, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo actualizar el producto.'); return }
      setProducts((current) => current.map((p) => p.id === data.id ? { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) } : p))
    } else {
      setProducts((current) => current.map((p) => p.id === editingProduct.id ? { ...p, name, sku, price } : p))
    }
    setEditingProduct(null)
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  useEffect(() => {
    if (!selectedProjectId) {
      window.localStorage.removeItem(storageKeys.selectedProject)
      setTransactions([])
      setProducts([])
      setEntries([])
      setExits([])
      return
    }

    window.localStorage.setItem(storageKeys.selectedProject, selectedProjectId)

    if (!supabase) return

    Promise.all([getProducts(selectedProjectId), getInventoryMovements(selectedProjectId)]).then(([productResult, movementResult]) => {
      if (productResult.error) {
        window.alert(productResult.error.message)
      } else {
        setProducts(productResult.data?.map((product) => ({
          id: product.id,
          name: product.name,
          sku: product.code,
          price: Number(product.sale_price),
        })) ?? [])
      }

      if (movementResult.error) {
        window.alert(movementResult.error.message)
      } else {
        const movements = movementResult.data ?? []
        setEntries(movements.filter((movement) => movement.movement_type === 'entry').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
        setExits(movements.filter((movement) => movement.movement_type === 'exit').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
      }
    })
  }, [selectedProjectId])

  const totals = useMemo(() => transactions.reduce((result, item) => ({ ...result, [item.type]: result[item.type] + item.amount }), { income: 0, expense: 0 }), [transactions])
  const filteredTransactions = useMemo(() => transactions.filter((item) => {
    const matchesType = transactionFilter === 'all' || item.type === transactionFilter
    const matchesCategory = categoryFilter === 'Todas las categorías' || item.category === categoryFilter
    const searchableText = `${item.title} ${item.client} ${productName(item.productId, products)} ${item.category}`.toLowerCase()
    const matchesSearch = searchableText.includes(search.toLowerCase())
    return matchesType && matchesCategory && matchesSearch
  }), [categoryFilter, products, search, transactionFilter, transactions])

  const deleteTransaction = async (id: number | string) => {
    if (supabase && selectedProjectId) {
      const { error } = await deleteFinancialTransaction(id)
      if (error) { window.alert(error.message); return }
    }
    setTransactions((current) => current.filter((item) => item.id !== id))
  }

  if (!isAuthenticated) {
    if (publicScreen === 'welcome') return <WelcomeScreen onStart={() => setPublicScreen('login')} />
    if (publicScreen === 'login') return <LoginScreen message={authMessage} onBack={() => setPublicScreen('welcome')} onSignup={() => { setAuthMessage(''); setPublicScreen('signup') }} onLogin={async (email, password) => { const result = await signInWithPassword(email, password); if (result.error) setAuthMessage(result.error.message); else setPublicScreen('projects') }} />
    if (publicScreen === 'signup') return <SignupScreen message={authMessage} onBack={() => { setAuthMessage(''); setPublicScreen('login') }} onSignup={async (name, email, password) => { const result = await signUpWithPassword(email, password, name); if (result.error) setAuthMessage(result.error.message); else { setAuthMessage('Cuenta creada. Revisa tu correo para confirmar el acceso.'); setPublicScreen('login') } }} />
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => { setSelectedProjectId(projectId); setIsAuthenticated(true) }} />
  }

  if (!selectedProjectId) {
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => setSelectedProjectId(projectId)} />
  }

  const addTransaction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const transactionType = form.get('type') as TransactionType
    const title = String(form.get('title')).trim()
    const date = String(form.get('date'))
    const quantity = Number(form.get('quantity'))
    const client = String(form.get('client'))
    if (!title || !date || !quantity || quantity <= 0) return

    if (transactionType === 'income') {
      const product = products.find((item) => item.id === form.get('productId'))
      if (!product) return
      const received = entries.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      const sold = exits.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      if (quantity > received - sold) { window.alert(`No hay stock suficiente. Disponible: ${received - sold} unidades.`); return }
      const movementDate = date
      if (supabase && selectedProjectId) {
        const { data, error } = await createInventoryMovement(selectedProjectId, { product_id: product.id, movement_type: 'exit', quantity, movement_date: movementDate })
        if (error || !data) { window.alert(error?.message ?? 'La venta no pudo registrar la salida de inventario.'); return }
        setExits((current) => [...current, { id: data.id, productId: data.product_id, quantity: data.quantity, date: data.movement_date }])
      } else {
        setExits((current) => [...current, { id: Date.now(), productId: product.id, quantity, date: movementDate }])
      }
      const amount = quantity * product.price
      const category = String(form.get('category'))
      const account = String(form.get('account'))
      const client = String(form.get('client'))
      if (supabase && selectedProjectId) {
        const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: product.id, quantity, category, transaction_date: date, amount, transaction_type: transactionType, account })
        if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
        setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
        setIsModalOpen(false)
        event.currentTarget.reset()
        return
      }
      setTransactions((current) => [{ id: Date.now(), title, client, productId: product.id, quantity, category, date, amount, type: transactionType, account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    const amount = Number(form.get('amount'))
    if (!amount || amount < 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: null, quantity, category: 'Gastos', transaction_date: date, amount, transaction_type: 'expense', account: 'Gastos' })
      if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
      setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    setTransactions((current) => [{ id: Date.now(), title, client, productId: null, quantity, category: 'Gastos', date, amount, type: 'expense', account: 'Gastos' }, ...current])
    setIsModalOpen(false)
    event.currentTarget.reset()
  }

  const addProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createProduct(selectedProjectId, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo guardar el producto.'); return }
      setProducts((current) => [...current, { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) }])
    } else setProducts((current) => [...current, { id: `${sku.toLowerCase()}-${Date.now()}`, name, sku, price }])
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  const applyProductEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0 || !editingProduct) return
    if (supabase && selectedProjectId) {
      const { data, error } = await updateProduct(editingProduct.id, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo actualizar el producto.'); return }
      setProducts((current) => current.map((p) => p.id === data.id ? { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) } : p))
    } else {
      setProducts((current) => current.map((p) => p.id === editingProduct.id ? { ...p, name, sku, price } : p))
    }
    setEditingProduct(null)
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  useEffect(() => {
    if (!selectedProjectId) {
      window.localStorage.removeItem(storageKeys.selectedProject)
      setTransactions([])
      setProducts([])
      setEntries([])
      setExits([])
      return
    }

    window.localStorage.setItem(storageKeys.selectedProject, selectedProjectId)

    if (!supabase) return

    Promise.all([getProducts(selectedProjectId), getInventoryMovements(selectedProjectId)]).then(([productResult, movementResult]) => {
      if (productResult.error) {
        window.alert(productResult.error.message)
      } else {
        setProducts(productResult.data?.map((product) => ({
          id: product.id,
          name: product.name,
          sku: product.code,
          price: Number(product.sale_price),
        })) ?? [])
      }

      if (movementResult.error) {
        window.alert(movementResult.error.message)
      } else {
        const movements = movementResult.data ?? []
        setEntries(movements.filter((movement) => movement.movement_type === 'entry').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
        setExits(movements.filter((movement) => movement.movement_type === 'exit').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
      }
    })
  }, [selectedProjectId])

  const totals = useMemo(() => transactions.reduce((result, item) => ({ ...result, [item.type]: result[item.type] + item.amount }), { income: 0, expense: 0 }), [transactions])
  const filteredTransactions = useMemo(() => transactions.filter((item) => {
    const matchesType = transactionFilter === 'all' || item.type === transactionFilter
    const matchesCategory = categoryFilter === 'Todas las categorías' || item.category === categoryFilter
    const searchableText = `${item.title} ${item.client} ${productName(item.productId, products)} ${item.category}`.toLowerCase()
    const matchesSearch = searchableText.includes(search.toLowerCase())
    return matchesType && matchesCategory && matchesSearch
  }), [categoryFilter, products, search, transactionFilter, transactions])

  const deleteTransaction = async (id: number | string) => {
    if (supabase && selectedProjectId) {
      const { error } = await deleteFinancialTransaction(id)
      if (error) { window.alert(error.message); return }
    }
    setTransactions((current) => current.filter((item) => item.id !== id))
  }

  if (!isAuthenticated) {
    if (publicScreen === 'welcome') return <WelcomeScreen onStart={() => setPublicScreen('login')} />
    if (publicScreen === 'login') return <LoginScreen message={authMessage} onBack={() => setPublicScreen('welcome')} onSignup={() => { setAuthMessage(''); setPublicScreen('signup') }} onLogin={async (email, password) => { const result = await signInWithPassword(email, password); if (result.error) setAuthMessage(result.error.message); else setPublicScreen('projects') }} />
    if (publicScreen === 'signup') return <SignupScreen message={authMessage} onBack={() => { setAuthMessage(''); setPublicScreen('login') }} onSignup={async (name, email, password) => { const result = await signUpWithPassword(email, password, name); if (result.error) setAuthMessage(result.error.message); else { setAuthMessage('Cuenta creada. Revisa tu correo para confirmar el acceso.'); setPublicScreen('login') } }} />
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => { setSelectedProjectId(projectId); setIsAuthenticated(true) }} />
  }

  if (!selectedProjectId) {
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => setSelectedProjectId(projectId)} />
  }

  const addTransaction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const transactionType = form.get('type') as TransactionType
    const title = String(form.get('title')).trim()
    const date = String(form.get('date'))
    const quantity = Number(form.get('quantity'))
    const client = String(form.get('client'))
    if (!title || !date || !quantity || quantity <= 0) return

    if (transactionType === 'income') {
      const product = products.find((item) => item.id === form.get('productId'))
      if (!product) return
      const received = entries.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      const sold = exits.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      if (quantity > received - sold) { window.alert(`No hay stock suficiente. Disponible: ${received - sold} unidades.`); return }
      const movementDate = date
      if (supabase && selectedProjectId) {
        const { data, error } = await createInventoryMovement(selectedProjectId, { product_id: product.id, movement_type: 'exit', quantity, movement_date: movementDate })
        if (error || !data) { window.alert(error?.message ?? 'La venta no pudo registrar la salida de inventario.'); return }
        setExits((current) => [...current, { id: data.id, productId: data.product_id, quantity: data.quantity, date: data.movement_date }])
      } else {
        setExits((current) => [...current, { id: Date.now(), productId: product.id, quantity, date: movementDate }])
      }
      const amount = quantity * product.price
      const category = String(form.get('category'))
      const account = String(form.get('account'))
      const client = String(form.get('client'))
      if (supabase && selectedProjectId) {
        const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: product.id, quantity, category, transaction_date: date, amount, transaction_type: transactionType, account })
        if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
        setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
        setIsModalOpen(false)
        event.currentTarget.reset()
        return
      }
      setTransactions((current) => [{ id: Date.now(), title, client, productId: product.id, quantity, category, date, amount, type: transactionType, account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    const amount = Number(form.get('amount'))
    if (!amount || amount < 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: null, quantity, category: 'Gastos', transaction_date: date, amount, transaction_type: 'expense', account: 'Gastos' })
      if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
      setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    setTransactions((current) => [{ id: Date.now(), title, client, productId: null, quantity, category: 'Gastos', date, amount, type: 'expense', account: 'Gastos' }, ...current])
    setIsModalOpen(false)
    event.currentTarget.reset()
  }

  const addProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createProduct(selectedProjectId, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo guardar el producto.'); return }
      setProducts((current) => [...current, { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) }])
    } else setProducts((current) => [...current, { id: `${sku.toLowerCase()}-${Date.now()}`, name, sku, price }])
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  const applyProductEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0 || !editingProduct) return
    if (supabase && selectedProjectId) {
      const { data, error } = await updateProduct(editingProduct.id, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo actualizar el producto.'); return }
      setProducts((current) => current.map((p) => p.id === data.id ? { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) } : p))
    } else {
      setProducts((current) => current.map((p) => p.id === editingProduct.id ? { ...p, name, sku, price } : p))
    }
    setEditingProduct(null)
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  useEffect(() => {
    if (!selectedProjectId) {
      window.localStorage.removeItem(storageKeys.selectedProject)
      setTransactions([])
      setProducts([])
      setEntries([])
      setExits([])
      return
    }

    window.localStorage.setItem(storageKeys.selectedProject, selectedProjectId)

    if (!supabase) return

    Promise.all([getProducts(selectedProjectId), getInventoryMovements(selectedProjectId)]).then(([productResult, movementResult]) => {
      if (productResult.error) {
        window.alert(productResult.error.message)
      } else {
        setProducts(productResult.data?.map((product) => ({
          id: product.id,
          name: product.name,
          sku: product.code,
          price: Number(product.sale_price),
        })) ?? [])
      }

      if (movementResult.error) {
        window.alert(movementResult.error.message)
      } else {
        const movements = movementResult.data ?? []
        setEntries(movements.filter((movement) => movement.movement_type === 'entry').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
        setExits(movements.filter((movement) => movement.movement_type === 'exit').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
      }
    })
  }, [selectedProjectId])

  const totals = useMemo(() => transactions.reduce((result, item) => ({ ...result, [item.type]: result[item.type] + item.amount }), { income: 0, expense: 0 }), [transactions])
  const filteredTransactions = useMemo(() => transactions.filter((item) => {
    const matchesType = transactionFilter === 'all' || item.type === transactionFilter
    const matchesCategory = categoryFilter === 'Todas las categorías' || item.category === categoryFilter
    const searchableText = `${item.title} ${item.client} ${productName(item.productId, products)} ${item.category}`.toLowerCase()
    const matchesSearch = searchableText.includes(search.toLowerCase())
    return matchesType && matchesCategory && matchesSearch
  }), [categoryFilter, products, search, transactionFilter, transactions])

  const deleteTransaction = async (id: number | string) => {
    if (supabase && selectedProjectId) {
      const { error } = await deleteFinancialTransaction(id)
      if (error) { window.alert(error.message); return }
    }
    setTransactions((current) => current.filter((item) => item.id !== id))
  }

  if (!isAuthenticated) {
    if (publicScreen === 'welcome') return <WelcomeScreen onStart={() => setPublicScreen('login')} />
    if (publicScreen === 'login') return <LoginScreen message={authMessage} onBack={() => setPublicScreen('welcome')} onSignup={() => { setAuthMessage(''); setPublicScreen('signup') }} onLogin={async (email, password) => { const result = await signInWithPassword(email, password); if (result.error) setAuthMessage(result.error.message); else setPublicScreen('projects') }} />
    if (publicScreen === 'signup') return <SignupScreen message={authMessage} onBack={() => { setAuthMessage(''); setPublicScreen('login') }} onSignup={async (name, email, password) => { const result = await signUpWithPassword(email, password, name); if (result.error) setAuthMessage(result.error.message); else { setAuthMessage('Cuenta creada. Revisa tu correo para confirmar el acceso.'); setPublicScreen('login') } }} />
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => { setSelectedProjectId(projectId); setIsAuthenticated(true) }} />
  }

  if (!selectedProjectId) {
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => setSelectedProjectId(projectId)} />
  }

  const addTransaction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const transactionType = form.get('type') as TransactionType
    const title = String(form.get('title')).trim()
    const date = String(form.get('date'))
    const quantity = Number(form.get('quantity'))
    const client = String(form.get('client'))
    if (!title || !date || !quantity || quantity <= 0) return

    if (transactionType === 'income') {
      const product = products.find((item) => item.id === form.get('productId'))
      if (!product) return
      const received = entries.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      const sold = exits.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      if (quantity > received - sold) { window.alert(`No hay stock suficiente. Disponible: ${received - sold} unidades.`); return }
      const movementDate = date
      if (supabase && selectedProjectId) {
        const { data, error } = await createInventoryMovement(selectedProjectId, { product_id: product.id, movement_type: 'exit', quantity, movement_date: movementDate })
        if (error || !data) { window.alert(error?.message ?? 'La venta no pudo registrar la salida de inventario.'); return }
        setExits((current) => [...current, { id: data.id, productId: data.product_id, quantity: data.quantity, date: data.movement_date }])
      } else {
        setExits((current) => [...current, { id: Date.now(), productId: product.id, quantity, date: movementDate }])
      }
      const amount = quantity * product.price
      const category = String(form.get('category'))
      const account = String(form.get('account'))
      const client = String(form.get('client'))
      if (supabase && selectedProjectId) {
        const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: product.id, quantity, category, transaction_date: date, amount, transaction_type: transactionType, account })
        if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
        setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
        setIsModalOpen(false)
        event.currentTarget.reset()
        return
      }
      setTransactions((current) => [{ id: Date.now(), title, client, productId: product.id, quantity, category, date, amount, type: transactionType, account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    const amount = Number(form.get('amount'))
    if (!amount || amount < 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: null, quantity, category: 'Gastos', transaction_date: date, amount, transaction_type: 'expense', account: 'Gastos' })
      if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
      setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    setTransactions((current) => [{ id: Date.now(), title, client, productId: null, quantity, category: 'Gastos', date, amount, type: 'expense', account: 'Gastos' }, ...current])
    setIsModalOpen(false)
    event.currentTarget.reset()
  }

  const addProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createProduct(selectedProjectId, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo guardar el producto.'); return }
      setProducts((current) => [...current, { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) }])
    } else setProducts((current) => [...current, { id: `${sku.toLowerCase()}-${Date.now()}`, name, sku, price }])
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  const applyProductEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0 || !editingProduct) return
    if (supabase && selectedProjectId) {
      const { data, error } = await updateProduct(editingProduct.id, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo actualizar el producto.'); return }
      setProducts((current) => current.map((p) => p.id === data.id ? { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) } : p))
    } else {
      setProducts((current) => current.map((p) => p.id === editingProduct.id ? { ...p, name, sku, price } : p))
    }
    setEditingProduct(null)
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  useEffect(() => {
    if (!selectedProjectId) {
      window.localStorage.removeItem(storageKeys.selectedProject)
      setTransactions([])
      setProducts([])
      setEntries([])
      setExits([])
      return
    }

    window.localStorage.setItem(storageKeys.selectedProject, selectedProjectId)

    if (!supabase) return

    Promise.all([getProducts(selectedProjectId), getInventoryMovements(selectedProjectId)]).then(([productResult, movementResult]) => {
      if (productResult.error) {
        window.alert(productResult.error.message)
      } else {
        setProducts(productResult.data?.map((product) => ({
          id: product.id,
          name: product.name,
          sku: product.code,
          price: Number(product.sale_price),
        })) ?? [])
      }

      if (movementResult.error) {
        window.alert(movementResult.error.message)
      } else {
        const movements = movementResult.data ?? []
        setEntries(movements.filter((movement) => movement.movement_type === 'entry').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
        setExits(movements.filter((movement) => movement.movement_type === 'exit').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
      }
    })
  }, [selectedProjectId])

  const totals = useMemo(() => transactions.reduce((result, item) => ({ ...result, [item.type]: result[item.type] + item.amount }), { income: 0, expense: 0 }), [transactions])
  const filteredTransactions = useMemo(() => transactions.filter((item) => {
    const matchesType = transactionFilter === 'all' || item.type === transactionFilter
    const matchesCategory = categoryFilter === 'Todas las categorías' || item.category === categoryFilter
    const searchableText = `${item.title} ${item.client} ${productName(item.productId, products)} ${item.category}`.toLowerCase()
    const matchesSearch = searchableText.includes(search.toLowerCase())
    return matchesType && matchesCategory && matchesSearch
  }), [categoryFilter, products, search, transactionFilter, transactions])

  const deleteTransaction = async (id: number | string) => {
    if (supabase && selectedProjectId) {
      const { error } = await deleteFinancialTransaction(id)
      if (error) { window.alert(error.message); return }
    }
    setTransactions((current) => current.filter((item) => item.id !== id))
  }

  if (!isAuthenticated) {
    if (publicScreen === 'welcome') return <WelcomeScreen onStart={() => setPublicScreen('login')} />
    if (publicScreen === 'login') return <LoginScreen message={authMessage} onBack={() => setPublicScreen('welcome')} onSignup={() => { setAuthMessage(''); setPublicScreen('signup') }} onLogin={async (email, password) => { const result = await signInWithPassword(email, password); if (result.error) setAuthMessage(result.error.message); else setPublicScreen('projects') }} />
    if (publicScreen === 'signup') return <SignupScreen message={authMessage} onBack={() => { setAuthMessage(''); setPublicScreen('login') }} onSignup={async (name, email, password) => { const result = await signUpWithPassword(email, password, name); if (result.error) setAuthMessage(result.error.message); else { setAuthMessage('Cuenta creada. Revisa tu correo para confirmar el acceso.'); setPublicScreen('login') } }} />
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => { setSelectedProjectId(projectId); setIsAuthenticated(true) }} />
  }

  if (!selectedProjectId) {
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => setSelectedProjectId(projectId)} />
  }

  const addTransaction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const transactionType = form.get('type') as TransactionType
    const title = String(form.get('title')).trim()
    const date = String(form.get('date'))
    const quantity = Number(form.get('quantity'))
    const client = String(form.get('client'))
    if (!title || !date || !quantity || quantity <= 0) return

    if (transactionType === 'income') {
      const product = products.find((item) => item.id === form.get('productId'))
      if (!product) return
      const received = entries.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      const sold = exits.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      if (quantity > received - sold) { window.alert(`No hay stock suficiente. Disponible: ${received - sold} unidades.`); return }
      const movementDate = date
      if (supabase && selectedProjectId) {
        const { data, error } = await createInventoryMovement(selectedProjectId, { product_id: product.id, movement_type: 'exit', quantity, movement_date: movementDate })
        if (error || !data) { window.alert(error?.message ?? 'La venta no pudo registrar la salida de inventario.'); return }
        setExits((current) => [...current, { id: data.id, productId: data.product_id, quantity: data.quantity, date: data.movement_date }])
      } else {
        setExits((current) => [...current, { id: Date.now(), productId: product.id, quantity, date: movementDate }])
      }
      const amount = quantity * product.price
      const category = String(form.get('category'))
      const account = String(form.get('account'))
      const client = String(form.get('client'))
      if (supabase && selectedProjectId) {
        const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: product.id, quantity, category, transaction_date: date, amount, transaction_type: transactionType, account })
        if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
        setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
        setIsModalOpen(false)
        event.currentTarget.reset()
        return
      }
      setTransactions((current) => [{ id: Date.now(), title, client, productId: product.id, quantity, category, date, amount, type: transactionType, account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    const amount = Number(form.get('amount'))
    if (!amount || amount < 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: null, quantity, category: 'Gastos', transaction_date: date, amount, transaction_type: 'expense', account: 'Gastos' })
      if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
      setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    setTransactions((current) => [{ id: Date.now(), title, client, productId: null, quantity, category: 'Gastos', date, amount, type: 'expense', account: 'Gastos' }, ...current])
    setIsModalOpen(false)
    event.currentTarget.reset()
  }

  const addProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createProduct(selectedProjectId, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo guardar el producto.'); return }
      setProducts((current) => [...current, { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) }])
    } else setProducts((current) => [...current, { id: `${sku.toLowerCase()}-${Date.now()}`, name, sku, price }])
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  const applyProductEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0 || !editingProduct) return
    if (supabase && selectedProjectId) {
      const { data, error } = await updateProduct(editingProduct.id, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo actualizar el producto.'); return }
      setProducts((current) => current.map((p) => p.id === data.id ? { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) } : p))
    } else {
      setProducts((current) => current.map((p) => p.id === editingProduct.id ? { ...p, name, sku, price } : p))
    }
    setEditingProduct(null)
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  useEffect(() => {
    if (!selectedProjectId) {
      window.localStorage.removeItem(storageKeys.selectedProject)
      setTransactions([])
      setProducts([])
      setEntries([])
      setExits([])
      return
    }

    window.localStorage.setItem(storageKeys.selectedProject, selectedProjectId)

    if (!supabase) return

    Promise.all([getProducts(selectedProjectId), getInventoryMovements(selectedProjectId)]).then(([productResult, movementResult]) => {
      if (productResult.error) {
        window.alert(productResult.error.message)
      } else {
        setProducts(productResult.data?.map((product) => ({
          id: product.id,
          name: product.name,
          sku: product.code,
          price: Number(product.sale_price),
        })) ?? [])
      }

      if (movementResult.error) {
        window.alert(movementResult.error.message)
      } else {
        const movements = movementResult.data ?? []
        setEntries(movements.filter((movement) => movement.movement_type === 'entry').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
        setExits(movements.filter((movement) => movement.movement_type === 'exit').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
      }
    })
  }, [selectedProjectId])

  const totals = useMemo(() => transactions.reduce((result, item) => ({ ...result, [item.type]: result[item.type] + item.amount }), { income: 0, expense: 0 }), [transactions])
  const filteredTransactions = useMemo(() => transactions.filter((item) => {
    const matchesType = transactionFilter === 'all' || item.type === transactionFilter
    const matchesCategory = categoryFilter === 'Todas las categorías' || item.category === categoryFilter
    const searchableText = `${item.title} ${item.client} ${productName(item.productId, products)} ${item.category}`.toLowerCase()
    const matchesSearch = searchableText.includes(search.toLowerCase())
    return matchesType && matchesCategory && matchesSearch
  }), [categoryFilter, products, search, transactionFilter, transactions])

  const deleteTransaction = async (id: number | string) => {
    if (supabase && selectedProjectId) {
      const { error } = await deleteFinancialTransaction(id)
      if (error) { window.alert(error.message); return }
    }
    setTransactions((current) => current.filter((item) => item.id !== id))
  }

  if (!isAuthenticated) {
    if (publicScreen === 'welcome') return <WelcomeScreen onStart={() => setPublicScreen('login')} />
    if (publicScreen === 'login') return <LoginScreen message={authMessage} onBack={() => setPublicScreen('welcome')} onSignup={() => { setAuthMessage(''); setPublicScreen('signup') }} onLogin={async (email, password) => { const result = await signInWithPassword(email, password); if (result.error) setAuthMessage(result.error.message); else setPublicScreen('projects') }} />
    if (publicScreen === 'signup') return <SignupScreen message={authMessage} onBack={() => { setAuthMessage(''); setPublicScreen('login') }} onSignup={async (name, email, password) => { const result = await signUpWithPassword(email, password, name); if (result.error) setAuthMessage(result.error.message); else { setAuthMessage('Cuenta creada. Revisa tu correo para confirmar el acceso.'); setPublicScreen('login') } }} />
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => { setSelectedProjectId(projectId); setIsAuthenticated(true) }} />
  }

  if (!selectedProjectId) {
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => setSelectedProjectId(projectId)} />
  }

  const addTransaction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const transactionType = form.get('type') as TransactionType
    const title = String(form.get('title')).trim()
    const date = String(form.get('date'))
    const quantity = Number(form.get('quantity'))
    const client = String(form.get('client'))
    if (!title || !date || !quantity || quantity <= 0) return

    if (transactionType === 'income') {
      const product = products.find((item) => item.id === form.get('productId'))
      if (!product) return
      const received = entries.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      const sold = exits.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      if (quantity > received - sold) { window.alert(`No hay stock suficiente. Disponible: ${received - sold} unidades.`); return }
      const movementDate = date
      if (supabase && selectedProjectId) {
        const { data, error } = await createInventoryMovement(selectedProjectId, { product_id: product.id, movement_type: 'exit', quantity, movement_date: movementDate })
        if (error || !data) { window.alert(error?.message ?? 'La venta no pudo registrar la salida de inventario.'); return }
        setExits((current) => [...current, { id: data.id, productId: data.product_id, quantity: data.quantity, date: data.movement_date }])
      } else {
        setExits((current) => [...current, { id: Date.now(), productId: product.id, quantity, date: movementDate }])
      }
      const amount = quantity * product.price
      const category = String(form.get('category'))
      const account = String(form.get('account'))
      const client = String(form.get('client'))
      if (supabase && selectedProjectId) {
        const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: product.id, quantity, category, transaction_date: date, amount, transaction_type: transactionType, account })
        if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
        setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
        setIsModalOpen(false)
        event.currentTarget.reset()
        return
      }
      setTransactions((current) => [{ id: Date.now(), title, client, productId: product.id, quantity, category, date, amount, type: transactionType, account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    const amount = Number(form.get('amount'))
    if (!amount || amount < 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: null, quantity, category: 'Gastos', transaction_date: date, amount, transaction_type: 'expense', account: 'Gastos' })
      if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
      setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    setTransactions((current) => [{ id: Date.now(), title, client, productId: null, quantity, category: 'Gastos', date, amount, type: 'expense', account: 'Gastos' }, ...current])
    setIsModalOpen(false)
    event.currentTarget.reset()
  }

  const addProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createProduct(selectedProjectId, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo guardar el producto.'); return }
      setProducts((current) => [...current, { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) }])
    } else setProducts((current) => [...current, { id: `${sku.toLowerCase()}-${Date.now()}`, name, sku, price }])
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  const applyProductEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0 || !editingProduct) return
    if (supabase && selectedProjectId) {
      const { data, error } = await updateProduct(editingProduct.id, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo actualizar el producto.'); return }
      setProducts((current) => current.map((p) => p.id === data.id ? { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) } : p))
    } else {
      setProducts((current) => current.map((p) => p.id === editingProduct.id ? { ...p, name, sku, price } : p))
    }
    setEditingProduct(null)
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  useEffect(() => {
    if (!selectedProjectId) {
      window.localStorage.removeItem(storageKeys.selectedProject)
      setTransactions([])
      setProducts([])
      setEntries([])
      setExits([])
      return
    }

    window.localStorage.setItem(storageKeys.selectedProject, selectedProjectId)

    if (!supabase) return

    Promise.all([getProducts(selectedProjectId), getInventoryMovements(selectedProjectId)]).then(([productResult, movementResult]) => {
      if (productResult.error) {
        window.alert(productResult.error.message)
      } else {
        setProducts(productResult.data?.map((product) => ({
          id: product.id,
          name: product.name,
          sku: product.code,
          price: Number(product.sale_price),
        })) ?? [])
      }

      if (movementResult.error) {
        window.alert(movementResult.error.message)
      } else {
        const movements = movementResult.data ?? []
        setEntries(movements.filter((movement) => movement.movement_type === 'entry').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
        setExits(movements.filter((movement) => movement.movement_type === 'exit').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
      }
    })
  }, [selectedProjectId])

  const totals = useMemo(() => transactions.reduce((result, item) => ({ ...result, [item.type]: result[item.type] + item.amount }), { income: 0, expense: 0 }), [transactions])
  const filteredTransactions = useMemo(() => transactions.filter((item) => {
    const matchesType = transactionFilter === 'all' || item.type === transactionFilter
    const matchesCategory = categoryFilter === 'Todas las categorías' || item.category === categoryFilter
    const searchableText = `${item.title} ${item.client} ${productName(item.productId, products)} ${item.category}`.toLowerCase()
    const matchesSearch = searchableText.includes(search.toLowerCase())
    return matchesType && matchesCategory && matchesSearch
  }), [categoryFilter, products, search, transactionFilter, transactions])

  const deleteTransaction = async (id: number | string) => {
    if (supabase && selectedProjectId) {
      const { error } = await deleteFinancialTransaction(id)
      if (error) { window.alert(error.message); return }
    }
    setTransactions((current) => current.filter((item) => item.id !== id))
  }

  if (!isAuthenticated) {
    if (publicScreen === 'welcome') return <WelcomeScreen onStart={() => setPublicScreen('login')} />
    if (publicScreen === 'login') return <LoginScreen message={authMessage} onBack={() => setPublicScreen('welcome')} onSignup={() => { setAuthMessage(''); setPublicScreen('signup') }} onLogin={async (email, password) => { const result = await signInWithPassword(email, password); if (result.error) setAuthMessage(result.error.message); else setPublicScreen('projects') }} />
    if (publicScreen === 'signup') return <SignupScreen message={authMessage} onBack={() => { setAuthMessage(''); setPublicScreen('login') }} onSignup={async (name, email, password) => { const result = await signUpWithPassword(email, password, name); if (result.error) setAuthMessage(result.error.message); else { setAuthMessage('Cuenta creada. Revisa tu correo para confirmar el acceso.'); setPublicScreen('login') } }} />
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => { setSelectedProjectId(projectId); setIsAuthenticated(true) }} />
  }

  if (!selectedProjectId) {
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => setSelectedProjectId(projectId)} />
  }

  const addTransaction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const transactionType = form.get('type') as TransactionType
    const title = String(form.get('title')).trim()
    const date = String(form.get('date'))
    const quantity = Number(form.get('quantity'))
    const client = String(form.get('client'))
    if (!title || !date || !quantity || quantity <= 0) return

    if (transactionType === 'income') {
      const product = products.find((item) => item.id === form.get('productId'))
      if (!product) return
      const received = entries.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      const sold = exits.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      if (quantity > received - sold) { window.alert(`No hay stock suficiente. Disponible: ${received - sold} unidades.`); return }
      const movementDate = date
      if (supabase && selectedProjectId) {
        const { data, error } = await createInventoryMovement(selectedProjectId, { product_id: product.id, movement_type: 'exit', quantity, movement_date: movementDate })
        if (error || !data) { window.alert(error?.message ?? 'La venta no pudo registrar la salida de inventario.'); return }
        setExits((current) => [...current, { id: data.id, productId: data.product_id, quantity: data.quantity, date: data.movement_date }])
      } else {
        setExits((current) => [...current, { id: Date.now(), productId: product.id, quantity, date: movementDate }])
      }
      const amount = quantity * product.price
      const category = String(form.get('category'))
      const account = String(form.get('account'))
      const client = String(form.get('client'))
      if (supabase && selectedProjectId) {
        const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: product.id, quantity, category, transaction_date: date, amount, transaction_type: transactionType, account })
        if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
        setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
        setIsModalOpen(false)
        event.currentTarget.reset()
        return
      }
      setTransactions((current) => [{ id: Date.now(), title, client, productId: product.id, quantity, category, date, amount, type: transactionType, account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    const amount = Number(form.get('amount'))
    if (!amount || amount < 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: null, quantity, category: 'Gastos', transaction_date: date, amount, transaction_type: 'expense', account: 'Gastos' })
      if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
      setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    setTransactions((current) => [{ id: Date.now(), title, client, productId: null, quantity, category: 'Gastos', date, amount, type: 'expense', account: 'Gastos' }, ...current])
    setIsModalOpen(false)
    event.currentTarget.reset()
  }

  const addProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createProduct(selectedProjectId, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo guardar el producto.'); return }
      setProducts((current) => [...current, { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) }])
    } else setProducts((current) => [...current, { id: `${sku.toLowerCase()}-${Date.now()}`, name, sku, price }])
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  const applyProductEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0 || !editingProduct) return
    if (supabase && selectedProjectId) {
      const { data, error } = await updateProduct(editingProduct.id, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo actualizar el producto.'); return }
      setProducts((current) => current.map((p) => p.id === data.id ? { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) } : p))
    } else {
      setProducts((current) => current.map((p) => p.id === editingProduct.id ? { ...p, name, sku, price } : p))
    }
    setEditingProduct(null)
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  useEffect(() => {
    if (!selectedProjectId) {
      window.localStorage.removeItem(storageKeys.selectedProject)
      setTransactions([])
      setProducts([])
      setEntries([])
      setExits([])
      return
    }

    window.localStorage.setItem(storageKeys.selectedProject, selectedProjectId)

    if (!supabase) return

    Promise.all([getProducts(selectedProjectId), getInventoryMovements(selectedProjectId)]).then(([productResult, movementResult]) => {
      if (productResult.error) {
        window.alert(productResult.error.message)
      } else {
        setProducts(productResult.data?.map((product) => ({
          id: product.id,
          name: product.name,
          sku: product.code,
          price: Number(product.sale_price),
        })) ?? [])
      }

      if (movementResult.error) {
        window.alert(movementResult.error.message)
      } else {
        const movements = movementResult.data ?? []
        setEntries(movements.filter((movement) => movement.movement_type === 'entry').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
        setExits(movements.filter((movement) => movement.movement_type === 'exit').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
      }
    })
  }, [selectedProjectId])

  const totals = useMemo(() => transactions.reduce((result, item) => ({ ...result, [item.type]: result[item.type] + item.amount }), { income: 0, expense: 0 }), [transactions])
  const filteredTransactions = useMemo(() => transactions.filter((item) => {
    const matchesType = transactionFilter === 'all' || item.type === transactionFilter
    const matchesCategory = categoryFilter === 'Todas las categorías' || item.category === categoryFilter
    const searchableText = `${item.title} ${item.client} ${productName(item.productId, products)} ${item.category}`.toLowerCase()
    const matchesSearch = searchableText.includes(search.toLowerCase())
    return matchesType && matchesCategory && matchesSearch
  }), [categoryFilter, products, search, transactionFilter, transactions])

  const deleteTransaction = async (id: number | string) => {
    if (supabase && selectedProjectId) {
      const { error } = await deleteFinancialTransaction(id)
      if (error) { window.alert(error.message); return }
    }
    setTransactions((current) => current.filter((item) => item.id !== id))
  }

  if (!isAuthenticated) {
    if (publicScreen === 'welcome') return <WelcomeScreen onStart={() => setPublicScreen('login')} />
    if (publicScreen === 'login') return <LoginScreen message={authMessage} onBack={() => setPublicScreen('welcome')} onSignup={() => { setAuthMessage(''); setPublicScreen('signup') }} onLogin={async (email, password) => { const result = await signInWithPassword(email, password); if (result.error) setAuthMessage(result.error.message); else setPublicScreen('projects') }} />
    if (publicScreen === 'signup') return <SignupScreen message={authMessage} onBack={() => { setAuthMessage(''); setPublicScreen('login') }} onSignup={async (name, email, password) => { const result = await signUpWithPassword(email, password, name); if (result.error) setAuthMessage(result.error.message); else { setAuthMessage('Cuenta creada. Revisa tu correo para confirmar el acceso.'); setPublicScreen('login') } }} />
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => { setSelectedProjectId(projectId); setIsAuthenticated(true) }} />
  }

  if (!selectedProjectId) {
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => setSelectedProjectId(projectId)} />
  }

  const addTransaction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const transactionType = form.get('type') as TransactionType
    const title = String(form.get('title')).trim()
    const date = String(form.get('date'))
    const quantity = Number(form.get('quantity'))
    const client = String(form.get('client'))
    if (!title || !date || !quantity || quantity <= 0) return

    if (transactionType === 'income') {
      const product = products.find((item) => item.id === form.get('productId'))
      if (!product) return
      const received = entries.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      const sold = exits.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      if (quantity > received - sold) { window.alert(`No hay stock suficiente. Disponible: ${received - sold} unidades.`); return }
      const movementDate = date
      if (supabase && selectedProjectId) {
        const { data, error } = await createInventoryMovement(selectedProjectId, { product_id: product.id, movement_type: 'exit', quantity, movement_date: movementDate })
        if (error || !data) { window.alert(error?.message ?? 'La venta no pudo registrar la salida de inventario.'); return }
        setExits((current) => [...current, { id: data.id, productId: data.product_id, quantity: data.quantity, date: data.movement_date }])
      } else {
        setExits((current) => [...current, { id: Date.now(), productId: product.id, quantity, date: movementDate }])
      }
      const amount = quantity * product.price
      const category = String(form.get('category'))
      const account = String(form.get('account'))
      const client = String(form.get('client'))
      if (supabase && selectedProjectId) {
        const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: product.id, quantity, category, transaction_date: date, amount, transaction_type: transactionType, account })
        if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
        setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
        setIsModalOpen(false)
        event.currentTarget.reset()
        return
      }
      setTransactions((current) => [{ id: Date.now(), title, client, productId: product.id, quantity, category, date, amount, type: transactionType, account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    const amount = Number(form.get('amount'))
    if (!amount || amount < 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: null, quantity, category: 'Gastos', transaction_date: date, amount, transaction_type: 'expense', account: 'Gastos' })
      if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
      setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    setTransactions((current) => [{ id: Date.now(), title, client, productId: null, quantity, category: 'Gastos', date, amount, type: 'expense', account: 'Gastos' }, ...current])
    setIsModalOpen(false)
    event.currentTarget.reset()
  }

  const addProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createProduct(selectedProjectId, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo guardar el producto.'); return }
      setProducts((current) => [...current, { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) }])
    } else setProducts((current) => [...current, { id: `${sku.toLowerCase()}-${Date.now()}`, name, sku, price }])
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  const applyProductEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0 || !editingProduct) return
    if (supabase && selectedProjectId) {
      const { data, error } = await updateProduct(editingProduct.id, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo actualizar el producto.'); return }
      setProducts((current) => current.map((p) => p.id === data.id ? { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) } : p))
    } else {
      setProducts((current) => current.map((p) => p.id === editingProduct.id ? { ...p, name, sku, price } : p))
    }
    setEditingProduct(null)
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  useEffect(() => {
    if (!selectedProjectId) {
      window.localStorage.removeItem(storageKeys.selectedProject)
      setTransactions([])
      setProducts([])
      setEntries([])
      setExits([])
      return
    }

    window.localStorage.setItem(storageKeys.selectedProject, selectedProjectId)

    if (!supabase) return

    Promise.all([getProducts(selectedProjectId), getInventoryMovements(selectedProjectId)]).then(([productResult, movementResult]) => {
      if (productResult.error) {
        window.alert(productResult.error.message)
      } else {
        setProducts(productResult.data?.map((product) => ({
          id: product.id,
          name: product.name,
          sku: product.code,
          price: Number(product.sale_price),
        })) ?? [])
      }

      if (movementResult.error) {
        window.alert(movementResult.error.message)
      } else {
        const movements = movementResult.data ?? []
        setEntries(movements.filter((movement) => movement.movement_type === 'entry').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
        setExits(movements.filter((movement) => movement.movement_type === 'exit').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
      }
    })
  }, [selectedProjectId])

  const totals = useMemo(() => transactions.reduce((result, item) => ({ ...result, [item.type]: result[item.type] + item.amount }), { income: 0, expense: 0 }), [transactions])
  const filteredTransactions = useMemo(() => transactions.filter((item) => {
    const matchesType = transactionFilter === 'all' || item.type === transactionFilter
    const matchesCategory = categoryFilter === 'Todas las categorías' || item.category === categoryFilter
    const searchableText = `${item.title} ${item.client} ${productName(item.productId, products)} ${item.category}`.toLowerCase()
    const matchesSearch = searchableText.includes(search.toLowerCase())
    return matchesType && matchesCategory && matchesSearch
  }), [categoryFilter, products, search, transactionFilter, transactions])

  const deleteTransaction = async (id: number | string) => {
    if (supabase && selectedProjectId) {
      const { error } = await deleteFinancialTransaction(id)
      if (error) { window.alert(error.message); return }
    }
    setTransactions((current) => current.filter((item) => item.id !== id))
  }

  if (!isAuthenticated) {
    if (publicScreen === 'welcome') return <WelcomeScreen onStart={() => setPublicScreen('login')} />
    if (publicScreen === 'login') return <LoginScreen message={authMessage} onBack={() => setPublicScreen('welcome')} onSignup={() => { setAuthMessage(''); setPublicScreen('signup') }} onLogin={async (email, password) => { const result = await signInWithPassword(email, password); if (result.error) setAuthMessage(result.error.message); else setPublicScreen('projects') }} />
    if (publicScreen === 'signup') return <SignupScreen message={authMessage} onBack={() => { setAuthMessage(''); setPublicScreen('login') }} onSignup={async (name, email, password) => { const result = await signUpWithPassword(email, password, name); if (result.error) setAuthMessage(result.error.message); else { setAuthMessage('Cuenta creada. Revisa tu correo para confirmar el acceso.'); setPublicScreen('login') } }} />
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => { setSelectedProjectId(projectId); setIsAuthenticated(true) }} />
  }

  if (!selectedProjectId) {
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => setSelectedProjectId(projectId)} />
  }

  const addTransaction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const transactionType = form.get('type') as TransactionType
    const title = String(form.get('title')).trim()
    const date = String(form.get('date'))
    const quantity = Number(form.get('quantity'))
    const client = String(form.get('client'))
    if (!title || !date || !quantity || quantity <= 0) return

    if (transactionType === 'income') {
      const product = products.find((item) => item.id === form.get('productId'))
      if (!product) return
      const received = entries.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      const sold = exits.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      if (quantity > received - sold) { window.alert(`No hay stock suficiente. Disponible: ${received - sold} unidades.`); return }
      const movementDate = date
      if (supabase && selectedProjectId) {
        const { data, error } = await createInventoryMovement(selectedProjectId, { product_id: product.id, movement_type: 'exit', quantity, movement_date: movementDate })
        if (error || !data) { window.alert(error?.message ?? 'La venta no pudo registrar la salida de inventario.'); return }
        setExits((current) => [...current, { id: data.id, productId: data.product_id, quantity: data.quantity, date: data.movement_date }])
      } else {
        setExits((current) => [...current, { id: Date.now(), productId: product.id, quantity, date: movementDate }])
      }
      const amount = quantity * product.price
      const category = String(form.get('category'))
      const account = String(form.get('account'))
      const client = String(form.get('client'))
      if (supabase && selectedProjectId) {
        const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: product.id, quantity, category, transaction_date: date, amount, transaction_type: transactionType, account })
        if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
        setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
        setIsModalOpen(false)
        event.currentTarget.reset()
        return
      }
      setTransactions((current) => [{ id: Date.now(), title, client, productId: product.id, quantity, category, date, amount, type: transactionType, account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    const amount = Number(form.get('amount'))
    if (!amount || amount < 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: null, quantity, category: 'Gastos', transaction_date: date, amount, transaction_type: 'expense', account: 'Gastos' })
      if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
      setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    setTransactions((current) => [{ id: Date.now(), title, client, productId: null, quantity, category: 'Gastos', date, amount, type: 'expense', account: 'Gastos' }, ...current])
    setIsModalOpen(false)
    event.currentTarget.reset()
  }

  const addProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createProduct(selectedProjectId, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo guardar el producto.'); return }
      setProducts((current) => [...current, { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) }])
    } else setProducts((current) => [...current, { id: `${sku.toLowerCase()}-${Date.now()}`, name, sku, price }])
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  const applyProductEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0 || !editingProduct) return
    if (supabase && selectedProjectId) {
      const { data, error } = await updateProduct(editingProduct.id, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo actualizar el producto.'); return }
      setProducts((current) => current.map((p) => p.id === data.id ? { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) } : p))
    } else {
      setProducts((current) => current.map((p) => p.id === editingProduct.id ? { ...p, name, sku, price } : p))
    }
    setEditingProduct(null)
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  useEffect(() => {
    if (!selectedProjectId) {
      window.localStorage.removeItem(storageKeys.selectedProject)
      setTransactions([])
      setProducts([])
      setEntries([])
      setExits([])
      return
    }

    window.localStorage.setItem(storageKeys.selectedProject, selectedProjectId)

    if (!supabase) return

    Promise.all([getProducts(selectedProjectId), getInventoryMovements(selectedProjectId)]).then(([productResult, movementResult]) => {
      if (productResult.error) {
        window.alert(productResult.error.message)
      } else {
        setProducts(productResult.data?.map((product) => ({
          id: product.id,
          name: product.name,
          sku: product.code,
          price: Number(product.sale_price),
        })) ?? [])
      }

      if (movementResult.error) {
        window.alert(movementResult.error.message)
      } else {
        const movements = movementResult.data ?? []
        setEntries(movements.filter((movement) => movement.movement_type === 'entry').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
        setExits(movements.filter((movement) => movement.movement_type === 'exit').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
      }
    })
  }, [selectedProjectId])

  const totals = useMemo(() => transactions.reduce((result, item) => ({ ...result, [item.type]: result[item.type] + item.amount }), { income: 0, expense: 0 }), [transactions])
  const filteredTransactions = useMemo(() => transactions.filter((item) => {
    const matchesType = transactionFilter === 'all' || item.type === transactionFilter
    const matchesCategory = categoryFilter === 'Todas las categorías' || item.category === categoryFilter
    const searchableText = `${item.title} ${item.client} ${productName(item.productId, products)} ${item.category}`.toLowerCase()
    const matchesSearch = searchableText.includes(search.toLowerCase())
    return matchesType && matchesCategory && matchesSearch
  }), [categoryFilter, products, search, transactionFilter, transactions])

  const deleteTransaction = async (id: number | string) => {
    if (supabase && selectedProjectId) {
      const { error } = await deleteFinancialTransaction(id)
      if (error) { window.alert(error.message); return }
    }
    setTransactions((current) => current.filter((item) => item.id !== id))
  }

  if (!isAuthenticated) {
    if (publicScreen === 'welcome') return <WelcomeScreen onStart={() => setPublicScreen('login')} />
    if (publicScreen === 'login') return <LoginScreen message={authMessage} onBack={() => setPublicScreen('welcome')} onSignup={() => { setAuthMessage(''); setPublicScreen('signup') }} onLogin={async (email, password) => { const result = await signInWithPassword(email, password); if (result.error) setAuthMessage(result.error.message); else setPublicScreen('projects') }} />
    if (publicScreen === 'signup') return <SignupScreen message={authMessage} onBack={() => { setAuthMessage(''); setPublicScreen('login') }} onSignup={async (name, email, password) => { const result = await signUpWithPassword(email, password, name); if (result.error) setAuthMessage(result.error.message); else { setAuthMessage('Cuenta creada. Revisa tu correo para confirmar el acceso.'); setPublicScreen('login') } }} />
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => { setSelectedProjectId(projectId); setIsAuthenticated(true) }} />
  }

  if (!selectedProjectId) {
    return <ProjectScreen onBack={() => setPublicScreen('login')} onSelect={(projectId) => setSelectedProjectId(projectId)} />
  }

  const addTransaction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const transactionType = form.get('type') as TransactionType
    const title = String(form.get('title')).trim()
    const date = String(form.get('date'))
    const quantity = Number(form.get('quantity'))
    const client = String(form.get('client'))
    if (!title || !date || !quantity || quantity <= 0) return

    if (transactionType === 'income') {
      const product = products.find((item) => item.id === form.get('productId'))
      if (!product) return
      const received = entries.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      const sold = exits.filter((item) => item.productId === product.id).reduce((total, item) => total + item.quantity, 0)
      if (quantity > received - sold) { window.alert(`No hay stock suficiente. Disponible: ${received - sold} unidades.`); return }
      const movementDate = date
      if (supabase && selectedProjectId) {
        const { data, error } = await createInventoryMovement(selectedProjectId, { product_id: product.id, movement_type: 'exit', quantity, movement_date: movementDate })
        if (error || !data) { window.alert(error?.message ?? 'La venta no pudo registrar la salida de inventario.'); return }
        setExits((current) => [...current, { id: data.id, productId: data.product_id, quantity: data.quantity, date: data.movement_date }])
      } else {
        setExits((current) => [...current, { id: Date.now(), productId: product.id, quantity, date: movementDate }])
      }
      const amount = quantity * product.price
      const category = String(form.get('category'))
      const account = String(form.get('account'))
      const client = String(form.get('client'))
      if (supabase && selectedProjectId) {
        const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: product.id, quantity, category, transaction_date: date, amount, transaction_type: transactionType, account })
        if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
        setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
        setIsModalOpen(false)
        event.currentTarget.reset()
        return
      }
      setTransactions((current) => [{ id: Date.now(), title, client, productId: product.id, quantity, category, date, amount, type: transactionType, account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    const amount = Number(form.get('amount'))
    if (!amount || amount < 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createFinancialTransaction(selectedProjectId, { title, client, product_id: null, quantity, category: 'Gastos', transaction_date: date, amount, transaction_type: 'expense', account: 'Gastos' })
      if (error || !data) { window.alert(error?.message ?? 'La operación no pudo guardarse.'); return }
      setTransactions((current) => [{ id: data.id, title: data.title, client: data.client, productId: data.product_id, quantity: data.quantity, category: data.category, date: data.transaction_date, amount: Number(data.amount), type: data.transaction_type, account: data.account }, ...current])
      setIsModalOpen(false)
      event.currentTarget.reset()
      return
    }

    setTransactions((current) => [{ id: Date.now(), title, client, productId: null, quantity, category: 'Gastos', date, amount, type: 'expense', account: 'Gastos' }, ...current])
    setIsModalOpen(false)
    event.currentTarget.reset()
  }

  const addProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0) return
    if (supabase && selectedProjectId) {
      const { data, error } = await createProduct(selectedProjectId, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo guardar el producto.'); return }
      setProducts((current) => [...current, { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) }])
    } else setProducts((current) => [...current, { id: `${sku.toLowerCase()}-${Date.now()}`, name, sku, price }])
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  const applyProductEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name')).trim()
    const sku = String(form.get('sku')).trim()
    const price = Number(form.get('price'))
    if (!name || !sku || !price || price <= 0 || !editingProduct) return
    if (supabase && selectedProjectId) {
      const { data, error } = await updateProduct(editingProduct.id, { code: sku, name, sale_price: price })
      if (error || !data) { window.alert(error?.message ?? 'No se pudo actualizar el producto.'); return }
      setProducts((current) => current.map((p) => p.id === data.id ? { id: data.id, name: data.name, sku: data.code, price: Number(data.sale_price) } : p))
    } else {
      setProducts((current) => current.map((p) => p.id === editingProduct.id ? { ...p, name, sku, price } : p))
    }
    setEditingProduct(null)
    setIsProductModalOpen(false)
    event.currentTarget.reset()
  }

  useEffect(() => {
    if (!selectedProjectId) {
      window.localStorage.removeItem(storageKeys.selectedProject)
      setTransactions([])
      setProducts([])
      setEntries([])
      setExits([])
      return
    }

    window.localStorage.setItem(storageKeys.selectedProject, selectedProjectId)

    if (!supabase) return

    Promise.all([getProducts(selectedProjectId), getInventoryMovements(selectedProjectId)]).then(([productResult, movementResult]) => {
      if (productResult.error) {
        window.alert(productResult.error.message)
      } else {
        setProducts(productResult.data?.map((product) => ({
          id: product.id,
          name: product.name,
          sku: product.code,
          price: Number(product.sale_price),
        })) ?? [])
      }

      if (movementResult.error) {
        window.alert(movementResult.error.message)
      } else {
        const movements = movementResult.data ?? []
        setEntries(movements.filter((movement) => movement.movement_type === 'entry').map((movement) => ({
          id: movement.id,
          productId: movement.product_id,
          quantity: movement.quantity,
          date: movement.movement_date,
        })))
        setExits(movements.filter((movement) => movement.movement_type === 'exit').map((movement)