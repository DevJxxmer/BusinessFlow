import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null

export async function signInWithPassword(email: string, password: string) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.auth.signInWithPassword({ email, password })
}

export async function signUpWithPassword(email: string, password: string, fullName: string) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.auth.signUp({ email, password, options: { data: { full_name: fullName } } })
}

export async function signOut() {
  if (!supabase) return { error: null }
  return supabase.auth.signOut()
}

export async function getProjects() {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('projects').select('id, name, created_at').order('created_at', { ascending: true })
}

export async function createProject(name: string, ownerId: string) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  const { data: project, error } = await supabase.from('projects').insert({ name, owner_id: ownerId }).select('id, name, created_at').single()
  if (error || !project) return { data: null, error: error ?? new Error('No se pudo crear el proyecto') }
  const membership = await supabase.from('project_members').insert({ project_id: project.id, user_id: ownerId, role: 'owner' })
  if (membership.error) return { data: null, error: membership.error }
  return { data: project, error: null }
}

export async function updateProject(id: string, name: string) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('projects').update({ name }).eq('id', id).select('id, name, created_at').single()
}

export async function deleteProject(id: string) {
  if (!supabase) return { error: new Error('Supabase no está configurado') }
  const { error } = await supabase.from('projects').delete().eq('id', id)
  return { error }
}

export type CatalogProductRow = {
  id: string
  code: string
  name: string
  sale_price: number
  parent_product_id?: string | null
  variant_color?: string | null
  variant_position?: number | null
}

export async function getProducts(projectId: string) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('products').select('*').eq('project_id', projectId).eq('active', true)
    .order('created_at', { ascending: true }).returns<CatalogProductRow[]>()
}

export async function saveCatalogProduct(projectId: string, productId: string | null, product: {
  code: string
  name: string
  sale_price: number
  variants: { id: string | null; color: string; price: number }[]
}) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  const { data, error } = await supabase.rpc('save_catalog_product', {
    p_project_id: projectId, p_product_id: productId, p_code: product.code,
    p_name: product.name, p_sale_price: product.sale_price, p_variants: product.variants,
  }).returns<CatalogProductRow[]>()
  return { data: data as CatalogProductRow[] | null, error }
}

export async function archiveCatalogProduct(projectId: string, productId: string) {
  if (!supabase) return { error: new Error('Supabase no está configurado') }
  return supabase.rpc('archive_catalog_product', { p_project_id: projectId, p_product_id: productId })
}

export async function createProduct(projectId: string, product: { code: string; name: string; sale_price: number }) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('products').insert({ project_id: projectId, ...product }).select('id, code, name, sale_price, active').single()
}

export async function updateProduct(id: string, updates: { code?: string; name?: string; sale_price?: number; active?: boolean }) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('products').update(updates).eq('id', id).select('id, code, name, sale_price, active').single()
}

export async function deleteProduct(id: string) {
  if (!supabase) return { error: new Error('Supabase no está configurado') }
  const { error } = await supabase.from('products').update({ active: false }).eq('id', id)
  return { error }
}

export type InventoryMovementRow = {
  id: string
  product_id: string
  movement_type: 'entry' | 'exit'
  quantity: number
  movement_date: string
  product?: Pick<CatalogProductRow, 'name' | 'variant_color'> | null
}

export async function getInventoryMovements(projectId: string) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('inventory_movements').select('id, product_id, movement_type, quantity, movement_date, product:products(*)')
    .eq('project_id', projectId).order('movement_date', { ascending: true }).returns<InventoryMovementRow[]>()
}

export async function createInventoryMovement(projectId: string, movement: { product_id: string; movement_type: 'entry' | 'exit'; quantity: number; movement_date: string }) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('inventory_movements').insert({ project_id: projectId, ...movement }).select('id, product_id, movement_type, quantity, movement_date').single()
}

export type InvoiceLine = { productId: string; variantColor?: string | null; name: string; sku: string; quantity: number; price: number }

type SaleItemRow = {
  id: string
  product_id: string | null
  variant_color: string | null
  quantity: number
  unit_price: number
  product: { name: string; code: string } | null
}

export type FinancialTransactionRow = {
  sale_items?: SaleItemRow[]
  id: string
  title: string
  client: string
  product_id: string | null
  shirt_variant_id?: string | null
  quantity: number
  category: string
  transaction_date: string
  amount: number
  transaction_type: 'income' | 'expense'
  account: string
}

export async function getFinancialTransactions(projectId: string) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('financial_transactions')
    .select('*, sale_items(id, product_id, variant_color, quantity, unit_price, product:products(name, code))')
    .eq('project_id', projectId)
    .order('transaction_date', { ascending: false }).returns<FinancialTransactionRow[]>()
}

export async function createShirtSaleTransaction(projectId: string, sale: {
  variant_id: string
  client: string
  quantity: number
  transaction_date: string
  amount: number
  account: string
}) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  const { data, error } = await supabase.rpc('create_shirt_sale_transaction', {
    p_project_id: projectId,
    p_variant_id: sale.variant_id,
    p_client: sale.client,
    p_quantity: sale.quantity,
    p_transaction_date: sale.transaction_date,
    p_amount: sale.amount,
    p_account: sale.account,
  })
  return { data: data as FinancialTransactionRow | null, error }
}

export async function createCompoundShirtSaleTransaction(projectId: string, sale: {
  client: string
  transaction_date: string
  account: string
  items: { variantId: string; quantity: number; amount: number }[]
}) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  const { data, error } = await supabase.rpc('create_compound_shirt_sale_transaction', {
    p_project_id: projectId,
    p_client: sale.client,
    p_transaction_date: sale.transaction_date,
    p_account: sale.account,
    p_items: sale.items.map((item) => ({
      variant_id: item.variantId,
      quantity: item.quantity,
      amount: item.amount,
    })),
  })
  return { data: data as { sales: FinancialTransactionRow[]; count: number } | null, error }
}

export async function deleteFinancialTransaction(id: number | string) {
  if (!supabase) return { error: new Error('Supabase no está configurado') }
  const { error } = await supabase.from('financial_transactions').delete().eq('id', id)
  return { error }
}

export async function createFinancialTransaction(projectId: string, transaction: { title: string; client: string; product_id: string | null; quantity: number; category: string; transaction_date: string; amount: number; transaction_type: 'income' | 'expense'; account: string }) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('financial_transactions').insert({ project_id: projectId, ...transaction }).select('id, title, client, product_id, quantity, category, transaction_date, amount, transaction_type, account').single()
}

export async function getAgendaEvents(projectId: string) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('agenda_events').select('id, title, client, event_date, event_time, duration, event_type, location, status').eq('project_id', projectId).order('event_date', { ascending: true }).order('event_time', { ascending: true })
}

export async function createAgendaEvent(projectId: string, event: { title: string; client: string; event_date: string; event_time: string; duration: string; event_type: 'reunion' | 'tarea' | 'recordatorio'; location: string }) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('agenda_events').insert({ project_id: projectId, ...event }).select('id, title, client, event_date, event_time, duration, event_type, location, status').single()
}

export type UserSettingsData = {
  businessName: string
  ownerName: string
  email: string
  phone: string
  currency: string
  timezone: string
  weekStartsOn: string
  reminders: boolean
  specialInventories: Array<{ id: string; name: string }>
}

export async function getUserSettings(userId: string) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('user_settings').select('settings').eq('user_id', userId).maybeSingle()
}

export async function saveUserSettings(userId: string, settings: UserSettingsData) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('user_settings').upsert(
    { user_id: userId, settings, updated_at: new Date().toISOString() },
    { onConflict: 'user_id' },
  ).select('settings').single()
}

export async function resetPasswordForEmail(email: string) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.auth.resetPasswordForEmail(email)
}

export type SaleItem = {
  id: string
  productId: string | null
  variantColor: string | null
  quantity: number
  unitPrice: number
  subtotal: number
}

export async function createCompoundSaleTransaction(projectId: string, sale: {
  client: string
  category: string
  transaction_date: string
  amount: number
  account: string
  items: { productId: string; variantColor?: string | null; quantity: number; unitPrice: number; subtotal: number }[]
}) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  const { data, error } = await supabase.rpc('create_compound_sale_transaction', {
    target_project_id: projectId,
    p_client: sale.client,
    p_category: sale.category,
    p_transaction_date: sale.transaction_date,
    p_amount: sale.amount,
    p_account: sale.account,
    p_items: sale.items.map((item) => ({
      product_id: item.productId,
      variant_color: item.variantColor ?? null,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      subtotal: item.subtotal,
    })),
  })
  return { data: data as { id: string; title: string; client: string; productId: string | null; quantity: number; category: string; date: string; amount: number; account: string; saleType: 'individual' | 'compound'; movements?: { id: string; productId: string; quantity: number; date: string }[] } | null, error }
}

export async function getSaleItems(transactionId: string) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  const { data, error } = await supabase.rpc('get_sale_items', { target_transaction_id: transactionId })
  return { data: (data as SaleItem[] | null) ?? [], error }
}

export async function createSaleTransaction(projectId: string, transaction: {
  title: string
  client: string
  product_id: string
  quantity: number
  category: string
  transaction_date: string
  amount: number
  account: string
}) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.rpc('create_sale_transaction', {
    target_project_id: projectId,
    p_title: transaction.title,
    p_client: transaction.client,
    p_product_id: transaction.product_id,
    p_quantity: transaction.quantity,
    p_category: transaction.category,
    p_transaction_date: transaction.transaction_date,
    p_amount: transaction.amount,
    p_account: transaction.account,
  })
}

export async function deleteSaleTransaction(id: number | string) {
  if (!supabase) return { error: new Error('Supabase no está configurado') }
  return supabase.rpc('delete_sale_transaction', { target_transaction_id: id })
}

export async function migrateLocalData(projectId: string, payload: {
  products: Array<{ id: string; name: string; sku: string; price: number }>
  entries: Array<{ id: string | number; productId: string; quantity: number; date: string }>
  exits: Array<{ id: string | number; productId: string; quantity: number; date: string }>
  transactions: Array<{ id: string | number; title: string; client: string; productId?: string | null; quantity: number; category: string; date: string; amount: number; type: 'income' | 'expense'; account: string }>
  agenda: Array<{ id: string | number; title: string; client: string; date: string; time: string; duration: string; type: 'reunion' | 'tarea' | 'recordatorio'; location: string; status: 'confirmada' | 'pendiente' }>
}) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.rpc('migrate_local_data', { target_project_id: projectId, p_payload: payload })
}

// ===== CAMISETAS (Inventario Especial) =====

export type ShirtReference = {
  id: string
  project_id: string
  name: string
  description: string | null
  created_at: string
}

export type ShirtColor = {
  id: string
  project_id: string
  name: string
  hex_code: string
  created_at: string
}

export type ShirtVariant = {
  id: string
  reference_id: string
  color_id: string
  size: string
  stock: number
  updated_at: string
  // Joined data
  color?: ShirtColor
}

export type ShirtMovement = {
  id: string
  variant_id: string
  type: 'entry' | 'exit' | 'adjustment'
  quantity: number
  reason: string | null
  created_at: string
}

export async function getShirtReferences(projectId: string) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('shirt_references').select('*').eq('project_id', projectId).order('created_at', { ascending: true })
}

export async function createShirtReference(projectId: string, reference: { name: string; description?: string }) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('shirt_references').insert({ project_id: projectId, ...reference }).select('*').single()
}

export async function updateShirtReference(id: string, updates: { name?: string; description?: string }) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('shirt_references').update(updates).eq('id', id).select('*').single()
}

export async function deleteShirtReference(id: string) {
  if (!supabase) return { error: new Error('Supabase no está configurado') }
  const { error } = await supabase.from('shirt_references').delete().eq('id', id)
  return { error }
}

export async function getShirtColors(projectId: string) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('shirt_colors').select('*').eq('project_id', projectId).order('created_at', { ascending: true })
}

export async function createShirtColor(projectId: string, color: { name: string; hex_code: string }) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('shirt_colors').insert({ project_id: projectId, ...color }).select('*').single()
}

export async function updateShirtColor(id: string, updates: { name?: string; hex_code?: string }) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('shirt_colors').update(updates).eq('id', id).select('*').single()
}

export async function deleteShirtColor(id: string) {
  if (!supabase) return { error: new Error('Supabase no está configurado') }
  const { error } = await supabase.from('shirt_colors').delete().eq('id', id)
  return { error }
}

export type ShirtSize = { reference_id: string; name: string; position: number }

export async function getShirtSizes(referenceIds: string[]) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  if (!referenceIds.length) return { data: [], error: null }
  return supabase.from('shirt_sizes').select('reference_id, name, position').in('reference_id', referenceIds).returns<ShirtSize[]>()
}

export async function importShirtSizes(sizes: Array<Pick<ShirtSize, 'reference_id' | 'name'>>) {
  if (!supabase) return { error: new Error('Supabase no está configurado') }
  return supabase.from('shirt_sizes').upsert(sizes, { onConflict: 'reference_id,name', ignoreDuplicates: true })
}

export async function saveShirtSize(referenceId: string, name: string, previousName?: string) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  const table = supabase.from('shirt_sizes')
  const query = previousName
    ? table.update({ name }).eq('reference_id', referenceId).eq('name', previousName)
    : table.insert({ reference_id: referenceId, name })
  return query.select('reference_id, name, position').single<ShirtSize>()
}

export async function deleteShirtSize(referenceId: string, name: string) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('shirt_sizes').delete().eq('reference_id', referenceId).eq('name', name).select('name').single()
}

export async function getShirtVariants(referenceId: string) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase
    .from('shirt_variants')
    .select(`
      *,
      color:shirt_colors(*)
    `)
    .eq('reference_id', referenceId)
}

export async function createShirtVariant(variant: { reference_id: string; color_id: string; size: string }) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('shirt_variants').insert(variant).select('*, color:shirt_colors(*)').single()
}

export async function deleteShirtVariant(id: string) {
  if (!supabase) return { error: new Error('Supabase no está configurado') }
  const { error } = await supabase.from('shirt_variants').delete().eq('id', id)
  return { error }
}

export async function getShirtMovements(variantId: string) {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  return supabase.from('shirt_movements').select('*').eq('variant_id', variantId).order('created_at', { ascending: false })
}

export type ShirtMovementInput = Pick<ShirtMovement, 'variant_id' | 'type' | 'quantity'> & { reason?: string }

export async function applyShirtMovements(projectId: string, movements: ShirtMovementInput[]): Promise<
  { data: Array<{ variant_id: string; stock: number }>; error: null } | { data: null; error: Error }
> {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  const { data, error } = await supabase.rpc('apply_shirt_movements', { p_project_id: projectId, p_movements: movements })
    .overrideTypes<Array<{ variant_id: string; stock: number }>, { merge: false }>()
  if (error) return { data: null, error }
  if (!Array.isArray(data)) return { data: null, error: new Error('No se recibió el saldo actualizado.') }
  return { data, error: null }
}

type ShirtSaleVariant = Pick<ShirtVariant, 'id' | 'reference_id' | 'size' | 'stock'> & { color: { name: string } | null }
type ShirtSaleCatalog = { references: Pick<ShirtReference, 'id' | 'name'>[]; variants: ShirtSaleVariant[] }

export async function getShirtReferenceStock(projectId: string): Promise<
  { data: ShirtSaleCatalog; error: null } | { data: null; error: Error }
> {
  if (!supabase) return { data: null, error: new Error('Supabase no está configurado') }
  const { data: references, error: referenceError } = await supabase.from('shirt_references')
    .select('id, name').eq('project_id', projectId).order('name')
  if (referenceError) return { data: null, error: referenceError }
  if (!references.length) return { data: { references, variants: [] }, error: null }

  const { data: variants, error: variantError } = await supabase.from('shirt_variants')
    .select('id, reference_id, size, stock, color:shirt_colors(name), reference:shirt_references!inner(project_id)')
    .eq('reference.project_id', projectId).gt('stock', 0).order('size')
    .returns<ShirtSaleVariant[]>()
  if (variantError) return { data: null, error: variantError }
  return { data: { references, variants }, error: null }
}
