'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import {
  adjustSharedTruckStockMovement,
  DEFAULT_TRUCK_CATALOG,
  getSharedSellerTruckItems,
  getSharedYocomCatalog,
  resolvePosSellerContext,
} from '@/lib/shared-truck-store'
import type {
  Product,
  StockMovement,
  StockMovementType,
  UpdateStockInput,
  TruckInventoryItem,
  InventoryValuation,
  InventoryItem,
} from '@/lib/types/inventory'

function toNum(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v))
  return Number.isFinite(n) ? n : fallback
}

async function getEffectiveSellerId(supabase: any, providedSellerId?: string): Promise<string> {
  if (providedSellerId) return providedSellerId
  try {
    const { data: { user } } = await supabase.auth.getUser()
    if (user?.id) return user.id
    const { data: profile } = await supabase.from('profiles').select('id').limit(1).maybeSingle()
    if (profile?.id) return profile.id
  } catch {}
  return '11111111-1111-1111-1111-111111111105'
}

export async function getInventory(): Promise<Product[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('products')
    .select('*')
    .order('code', { ascending: true })

  if (error) {
    console.error('Error fetching inventory:', error)
    return []
  }

  return (data as Product[]) || []
}

export async function getStockMovements(productId?: string): Promise<StockMovement[]> {
  const supabase = await createClient()

  let query = supabase
    .from('stock_movements')
    .select('*')
    .order('created_at', { ascending: false })

  if (productId) {
    query = query.eq('product_id', productId)
  }

  const { data, error } = await query

  if (error) {
    console.error('Error fetching stock movements:', error)
    return []
  }

  return (data as StockMovement[]) || []
}

export async function updateStock(input: UpdateStockInput & { sellerId?: string }): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()
  const sellerId = await getEffectiveSellerId(supabase, (input as any).sellerId)

  if (input.quantity <= 0) {
    return { success: false, error: 'الكمية يجب أن تكون أكبر من صفر' }
  }

  const sellerCtx = await resolvePosSellerContext(sellerId)
  const type: StockMovementType = input.type || 'AJUSTEMENT'
  const delta = type === 'VENTE' || type === 'TRANSFERT_OUT' ? -Math.abs(input.quantity) : Math.abs(input.quantity)

  try {
    const { data: product, error: productError } = await supabase
      .from('products')
      .select('id, stock, code, designation, pu')
      .eq('id', input.productId)
      .single()

    if (!productError && product) {
      const { data: truckItem } = await supabase
        .from('truck_inventory')
        .select('id, stock')
        .eq('seller_id', sellerId)
        .eq('product_id', input.productId)
        .maybeSingle()

      const previousTruckStock = truckItem ? truckItem.stock : product.stock
      const newTruckStock = Math.max(0, previousTruckStock + delta)

      if (truckItem) {
        await supabase
          .from('truck_inventory')
          .update({ stock: newTruckStock, updated_at: new Date().toISOString() })
          .eq('id', truckItem.id)
      } else {
        await supabase.from('truck_inventory').insert({
          seller_id: sellerId,
          product_id: input.productId,
          stock: newTruckStock,
        })
      }

      const previousStock = product.stock
      const newStock = Math.max(0, previousStock + delta)

      await supabase
        .from('products')
        .update({ stock: newStock, updated_at: new Date().toISOString() })
        .eq('id', input.productId)

      await supabase
        .from('stock_movements')
        .insert({
          seller_id: sellerId,
          product_id: input.productId,
          type,
          quantity: input.quantity,
          previous_stock: previousTruckStock,
          new_stock: newTruckStock,
          reference_id: input.referenceId || null,
          notes: input.reason || null,
        })
    }
  } catch {
    // Offline fallback handled below
  }

  await adjustSharedTruckStockMovement(
    sellerCtx.sellerCode,
    input.productId,
    delta,
    type === 'RETOUR' ? 'RETURN_HEALTHY' : 'ADJUST'
  )

  revalidatePath('/inventory')

  return { success: true }
}

export async function transferStock(input: {
  productId: string
  quantity: number
  type: 'TRANSFERT_IN' | 'TRANSFERT_OUT'
  reason?: string
  referenceId?: string | null
  sellerId?: string
}): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()
  const sellerId = await getEffectiveSellerId(supabase, input.sellerId)
  const sellerCtx = await resolvePosSellerContext(sellerId)

  if (input.quantity <= 0) {
    return { success: false, error: 'الكمية يجب أن تكون أكبر من صفر' }
  }

  try {
    const { data: product, error: productError } = await supabase
      .from('products')
      .select('id, stock, code, designation')
      .eq('id', input.productId)
      .single()

    if (!productError && product) {
      const { data: truckItem } = await supabase
        .from('truck_inventory')
        .select('id, stock')
        .eq('seller_id', sellerId)
        .eq('product_id', input.productId)
        .maybeSingle()

      const previousTruckStock = truckItem ? truckItem.stock : product.stock

      if (input.type === 'TRANSFERT_OUT' && previousTruckStock < input.quantity && product.stock < input.quantity) {
        return {
          success: false,
          error: `المخزون المتاح (${previousTruckStock}) أقل من الكمية المطلوبة (${input.quantity})`,
        }
      }

      const newTruckStock =
        input.type === 'TRANSFERT_IN'
          ? previousTruckStock + input.quantity
          : Math.max(0, previousTruckStock - input.quantity)

      if (truckItem) {
        await supabase
          .from('truck_inventory')
          .update({ stock: newTruckStock, updated_at: new Date().toISOString() })
          .eq('id', truckItem.id)
      } else {
        await supabase.from('truck_inventory').insert({
          seller_id: sellerId,
          product_id: input.productId,
          stock: newTruckStock,
        })
      }

      const previousStock = product.stock
      const newStock =
        input.type === 'TRANSFERT_IN'
          ? Math.max(0, previousStock - input.quantity)
          : previousStock + input.quantity

      await supabase
        .from('products')
        .update({ stock: newStock, updated_at: new Date().toISOString() })
        .eq('id', input.productId)

      await supabase
        .from('stock_movements')
        .insert({
          seller_id: sellerId,
          product_id: input.productId,
          type: input.type,
          quantity: input.type === 'TRANSFERT_IN' ? input.quantity : -input.quantity,
          previous_stock: previousTruckStock,
          new_stock: newTruckStock,
          reference_id: input.referenceId || null,
          notes: input.reason || null,
        })
    }
  } catch {
    // Offline fallback handled below
  }

  const delta = input.type === 'TRANSFERT_IN' ? input.quantity : -input.quantity
  await adjustSharedTruckStockMovement(sellerCtx.sellerCode, input.productId, delta, 'TRANSFER')

  revalidatePath('/inventory')

  return { success: true }
}

const FALLBACK_TRUCK_PRODUCTS: Array<{
  code: string
  designation: string
  pu: number
  ref: string
  packaging_qty: number
  category: string
  stock: number
}> = [
  { code: '1010', designation: 'LP SALIM ELO 47CL', pu: 3.70, ref: 'C1035', packaging_qty: 12, category: 'LAIT', stock: 287 },
  { code: '1011', designation: 'LAIT DEMI-ECREME 200ML', pu: 2.25, ref: 'C1102', packaging_qty: 24, category: 'LAIT', stock: 144 },
  { code: '1022', designation: 'CENTRALE JIBI *24', pu: 3.55, ref: 'C1180', packaging_qty: 24, category: 'LAIT', stock: 239 },
  { code: '1070', designation: 'DANONE MAX 250G', pu: 3.47, ref: 'C1267', packaging_qty: 20, category: 'YAOURT', stock: 83 },
  { code: '1080', designation: 'DANONE A BOIRE 170 G', pu: 3.05, ref: 'C1223', packaging_qty: 20, category: 'YAOURT', stock: 143 },
  { code: '1111', designation: 'DANAO 240ML', pu: 3.05, ref: 'C1111', packaging_qty: 12, category: 'BOISSON', stock: 96 },
  { code: '1160', designation: 'JAMILA GRENADINE 165G', pu: 2.20, ref: 'C2001', packaging_qty: 24, category: 'CONFITURE', stock: 1364 },
  { code: '1161', designation: 'JAMILA ELOPAK 440G', pu: 5.20, ref: 'C2041', packaging_qty: 12, category: 'CONFITURE', stock: 48 },
  { code: '1170', designation: 'JAMILA CUP 220G', pu: 3.47, ref: 'C1170', packaging_qty: 12, category: 'CONFITURE', stock: 96 },
  { code: '1180', designation: 'JAMILA MINI 75G', pu: 1.30, ref: 'C1180', packaging_qty: 30, category: 'CONFITURE', stock: 150 },
  { code: '1191', designation: 'DANONE ASSIL 110G', pu: 2.20, ref: 'C1191', packaging_qty: 16, category: 'YAOURT', stock: 400 },
  { code: '1230', designation: 'ACTIVIA 110G', pu: 2.60, ref: 'C1230', packaging_qty: 16, category: 'YAOURT', stock: 240 },
  { code: '1251', designation: 'ACTIVIA A BOIRE 240ML', pu: 4.30, ref: 'C1251', packaging_qty: 12, category: 'BOISSON', stock: 80 },
  { code: '1290', designation: 'DANETTE CREME CHOC 80 G', pu: 2.20, ref: 'C1290', packaging_qty: 16, category: 'DESSERT', stock: 300 },
  { code: '1300', designation: 'DANETTE FLAN CARA 80G', pu: 2.20, ref: 'C1300', packaging_qty: 16, category: 'DESSERT', stock: 250 },
  { code: '1340', designation: 'DANINO FRAISE 45G', pu: 1.33, ref: 'C1340', packaging_qty: 24, category: 'YAOURT', stock: 320 },
  { code: '1380', designation: 'SALIM LBEN SACHET 440G', pu: 3.50, ref: 'C1380', packaging_qty: 20, category: 'LAIT', stock: 200 },
  { code: '1420', designation: 'JEBLI 190G 12', pu: 13.00, ref: 'C1420', packaging_qty: 12, category: 'FROMAGE', stock: 90 },
]

let supabaseOfflineCooldownUntil = 0

function buildFallbackTruckInventory(sellerId: string): TruckInventoryItem[] {
  return FALLBACK_TRUCK_PRODUCTS.map((p) => ({
    id: `trk-${p.code}-${sellerId || 'default'}`,
    seller_id: sellerId,
    product_id: `prod-${p.code}`,
    stock: p.stock,
    updated_at: new Date().toISOString(),
    product: {
      id: `prod-${p.code}`,
      code: p.code,
      designation: p.designation,
      pu: p.pu,
      ref: p.ref,
      packaging_qty: p.packaging_qty,
      category: p.category,
      image_url: null,
      stock: p.stock,
      valeur: Math.round(p.stock * p.pu * 100) / 100,
      agency_id: '11111111-0000-0000-0000-000000000105',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  }))
}

export async function getTruckInventory(sellerId: string): Promise<TruckInventoryItem[]> {
  if (Date.now() < supabaseOfflineCooldownUntil) {
    const sharedItems = await getSharedSellerTruckItems(sellerId)
    return sharedItems ?? buildFallbackTruckInventory(sellerId)
  }

  try {
    const supabase = await createClient()

    const queryPromise = supabase
      .from('truck_inventory')
      .select(
        `
        id,
        seller_id,
        product_id,
        stock,
        updated_at,
        product:products!product_id(
          id,
          code,
          designation,
          pu,
          ref,
          packaging_qty,
          category,
          image_url
        )
      `
      )
      .eq('seller_id', sellerId)
      .order('stock', { ascending: false })

    const timeoutPromise = new Promise<{ data: null; error: Error }>((resolve) =>
      setTimeout(() => resolve({ data: null, error: new Error('timeout') }), 350)
    )

    const { data, error } = await Promise.race([queryPromise, timeoutPromise])

    if (!error && data && data.length > 0) {
      return data as unknown as TruckInventoryItem[]
    }
    supabaseOfflineCooldownUntil = Date.now() + 60000
  } catch {
    supabaseOfflineCooldownUntil = Date.now() + 60000
  }

  const sharedItems = await getSharedSellerTruckItems(sellerId)
  return sharedItems ?? buildFallbackTruckInventory(sellerId)
}

export async function getInventoryValuation(sellerId: string): Promise<InventoryValuation> {
  try {
    const supabase = await createClient()

    const { data, error } = await supabase
      .from('truck_inventory')
      .select(
        `
        id,
        product_id,
        stock,
        product:products!product_id(
          id,
          code,
          designation,
          pu,
          ref,
          packaging_qty,
          category
        )
      `
      )
      .eq('seller_id', sellerId)

    if (!error && data && data.length > 0) {
      const items: InventoryItem[] = data.map((row: Record<string, unknown>) => {
        const product = row.product as Record<string, unknown> | null
        const stock = toNum(row.stock)
        const pu = toNum(product?.pu)
        return {
          id: row.product_id as string,
          code: (product?.code as string) || '',
          designation: (product?.designation as string) || '',
          pu,
          ref: (product?.ref as string) || null,
          packaging_qty: toNum(product?.packaging_qty, 1),
          stock,
          valeur: stock * pu,
        }
      })

      const totalValue = items.reduce((sum, item) => sum + item.valeur, 0)
      const totalStock = items.reduce((sum, item) => sum + item.stock, 0)

      return {
        totalValue,
        totalItems: items.length,
        totalStock,
        items,
      }
    }
  } catch {
    // fallback to shared truck inventory
  }

  const shared = (await getSharedSellerTruckItems(sellerId)) ?? buildFallbackTruckInventory(sellerId)
  const items: InventoryItem[] = shared.map((row) => ({
    id: row.product_id,
    code: row.product.code,
    designation: row.product.designation,
    pu: row.product.pu,
    ref: row.product.ref,
    packaging_qty: row.product.packaging_qty,
    stock: row.stock,
    valeur: row.stock * row.product.pu,
  }))
  return {
    totalValue: items.reduce((sum, i) => sum + i.valeur, 0),
    totalItems: items.length,
    totalStock: items.reduce((sum, i) => sum + i.stock, 0),
    items,
  }
}

export async function getExchangeCatalogProducts(sellerId?: string): Promise<TruckInventoryItem[]> {
  const [truckItems, yocomCatalog] = await Promise.all([
    getTruckInventory(sellerId || '11111111-1111-1111-1111-111111111105'),
    getSharedYocomCatalog().catch(() => []),
  ])
  const byCode = new Map<string, TruckInventoryItem>()
  for (const ti of truckItems) {
    byCode.set(ti.product.code.toUpperCase(), ti)
  }

  const nowIso = new Date().toISOString()
  for (const yp of yocomCatalog) {
    const key = yp.code.toUpperCase()
    if (!byCode.has(key)) {
      byCode.set(key, {
        id: `cat-${yp.code}`,
        seller_id: sellerId || '105',
        product_id: `prod-${yp.code}`,
        stock: 0,
        product: {
          id: `prod-${yp.code}`,
          code: yp.code,
          designation: yp.designation,
          pu: yp.pu,
          ref: yp.ref,
          packaging_qty: yp.packaging_qty || 12,
          category: yp.category || 'DANONE',
          image_url: null,
          stock: 0,
          valeur: 0,
          agency_id: '11111111-0000-0000-0000-000000000105',
          created_at: nowIso,
          updated_at: nowIso,
        },
      })
    }
  }

  return Array.from(byCode.values()).sort((a, b) =>
    a.product.code.localeCompare(b.product.code, undefined, { numeric: true })
  )
}

export async function getProductsForSelect() {
  const shared = await getSharedSellerTruckItems()
  const fallbackList = (shared && shared.length > 0
    ? shared.map((s) => ({
        id: s.product.id,
        code: s.product.code,
        designation: s.product.designation,
        pu: s.product.pu,
        packaging_qty: s.product.packaging_qty,
      }))
    : DEFAULT_TRUCK_CATALOG.map((p) => ({
        id: `prod-${p.code}`,
        code: p.code,
        designation: p.designation,
        pu: p.pu,
        packaging_qty: p.packaging_qty,
      })))

  if (Date.now() < supabaseOfflineCooldownUntil) {
    return fallbackList
  }

  try {
    const supabase = await createClient()

    const queryPromise = supabase
      .from('products')
      .select('id, code, designation, pu, packaging_qty')
      .order('code', { ascending: true })

    const timeoutPromise = new Promise<{ data: null; error: Error }>((resolve) =>
      setTimeout(() => resolve({ data: null, error: new Error('timeout') }), 350)
    )

    const { data, error } = await Promise.race([queryPromise, timeoutPromise])

    if (!error && data && data.length > 0) {
      return data
    }
    supabaseOfflineCooldownUntil = Date.now() + 60000
  } catch {
    supabaseOfflineCooldownUntil = Date.now() + 60000
  }

  return fallbackList
}
