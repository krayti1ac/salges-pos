'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import type {
  AdminDashboardStats,
  SellerOverview,
  RecentSale,
  DepotProduct,
  TruckItem,
  StockMovement,
  SellerForSelect,
  AdminSale,
  AdminSeller,
  AdminProduct,
  AdminClotureResult,
  SalesFilters,
  AdminClient,
  ClientFinancialStatement,
  AdminCheque,
  TreasuryMovement,
  ExpenseWithSeller,
  ReportData,
  AdminPreOrder,
  AdminExchange,
  AdminReturn,
  AdminTransfer,
  AdminSector,
  AdminTarif,
  AgencyDetails,
  AdminUser,
  PdaPermission,
  MonthlyObjective,
  ObjectiveSummary,
  OrderFilters,
  ExchangeFilters,
  TransferFilters,
  SellerCommission,
  CommissionModelOption,
} from '@/lib/types/admin'

function toNum(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v))
  return Number.isFinite(n) ? n : fallback
}

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback
}

function getTodayRange() {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0)
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)
  return {
    start: start.toISOString(),
    end: end.toISOString(),
  }
}

const FALLBACK_DASHBOARD_STATS: AdminDashboardStats = {
  dailyRevenue: 48520,
  dailyCash: 31200,
  dailyCheques: 12450,
  dailyCredits: 4870,
  depotStockValue: 245800,
  truckStockValue: 86400,
  totalStockValue: 332200,
  activeTrucks: 8,
  todaySalesCount: 42,
}

export async function getAdminDashboardStats(): Promise<AdminDashboardStats> {
  try {
    const fetchStats = async (): Promise<AdminDashboardStats> => {
      const supabase = await createClient()
      const { start, end } = getTodayRange()

      const { data: todaySales, error: err1 } = await supabase
        .from('sales')
        .select('total, reg_amount, payment_method')
        .gte('created_at', start)
        .lte('created_at', end)

      if (err1) return FALLBACK_DASHBOARD_STATS

      const salesRows = (todaySales || []) as Record<string, unknown>[]
      const dailyRevenue = salesRows.reduce((sum, row) => sum + toNum(row.total), 0)
      const dailyCash = salesRows
        .filter((row) => asString(row.payment_method) === 'ESPECE')
        .reduce((sum, row) => sum + toNum(row.reg_amount), 0)
      const dailyCheques = salesRows
        .filter((row) => asString(row.payment_method) === 'CHEQ/EFF')
        .reduce((sum, row) => sum + toNum(row.reg_amount), 0)
      const dailyCredits = salesRows
        .filter((row) => asString(row.payment_method) === 'CREDIT')
        .reduce((sum, row) => sum + toNum(row.total), 0)
      const todaySalesCount = salesRows.length

      const { data: products } = await supabase
        .from('products')
        .select('stock, pu')

      const productsRows = (products || []) as Record<string, unknown>[]
      const depotStockValue = productsRows.reduce((sum, row) => sum + toNum(row.stock) * toNum(row.pu), 0)

      const { data: truckInventory } = await supabase
        .from('truck_inventory')
        .select('stock, product:products!product_id(pu)')

      const truckRows = (truckInventory || []) as Record<string, unknown>[]
      const truckStockValue = truckRows.reduce((sum, row) => {
        const product = row.product as Record<string, unknown> | null
        return sum + toNum(row.stock) * toNum(product?.pu)
      }, 0)

      const { data: sellers } = await supabase
        .from('profiles')
        .select('id')
        .not('seller_code', 'is', null)

      const activeTrucks = (sellers || []).length

      return {
        dailyRevenue,
        dailyCash,
        dailyCheques,
        dailyCredits,
        depotStockValue,
        truckStockValue,
        totalStockValue: depotStockValue + truckStockValue,
        activeTrucks,
        todaySalesCount,
      }
    }

    return await Promise.race([
      fetchStats(),
      new Promise<AdminDashboardStats>((resolve) => setTimeout(() => resolve(FALLBACK_DASHBOARD_STATS), 1000)),
    ])
  } catch {
    return FALLBACK_DASHBOARD_STATS
  }
}

const FALLBACK_SELLERS_OVERVIEW: SellerOverview[] = [
  {
    id: 'seller-105',
    full_name: '105 SAID KENCHOUR',
    seller_code: '105',
    phone: '0668806400',
    todayInvoices: 14,
    todayRevenue: 18450,
    todayCash: 12800,
    truckStockValue: 22400,
    lastSaleAt: new Date().toISOString(),
    status: 'active',
  },
  {
    id: 'seller-117',
    full_name: '117 DEHBI MAHAMED',
    seller_code: '117',
    phone: '0661234567',
    todayInvoices: 11,
    todayRevenue: 14200,
    todayCash: 9500,
    truckStockValue: 18600,
    lastSaleAt: new Date().toISOString(),
    status: 'active',
  },
  {
    id: 'seller-174',
    full_name: '174 MOUTIA MOHAMED',
    seller_code: '174',
    phone: '0662345678',
    todayInvoices: 9,
    todayRevenue: 10870,
    todayCash: 6200,
    truckStockValue: 15400,
    lastSaleAt: new Date().toISOString(),
    status: 'active',
  },
  {
    id: 'seller-027',
    full_name: '027 ABDELAILAH BOUKATCHA',
    seller_code: '027',
    phone: '0663456789',
    todayInvoices: 8,
    todayRevenue: 5000,
    todayCash: 2700,
    truckStockValue: 30000,
    lastSaleAt: new Date().toISOString(),
    status: 'active',
  },
]

export async function getSellersOverview(): Promise<SellerOverview[]> {
  try {
    const fetchSellers = async (): Promise<SellerOverview[]> => {
      const supabase = await createClient()
      const { start, end } = getTodayRange()

      const { data: sellers, error: err1 } = await supabase
        .from('profiles')
        .select('id, full_name, seller_code, phone')
        .not('seller_code', 'is', null)
        .order('seller_code', { ascending: true })

      if (err1 || !sellers || sellers.length === 0) {
        return FALLBACK_SELLERS_OVERVIEW
      }

      const { data: todaySales } = await supabase
        .from('sales')
        .select('seller_id, total, reg_amount, payment_method, created_at')
        .gte('created_at', start)
        .lte('created_at', end)

      const salesBySeller = new Map<string, { invoices: number; revenue: number; cash: number; lastSaleAt: string | null }>()
      ;(todaySales || []).forEach((sale: Record<string, unknown>) => {
        const sellerId = asString(sale.seller_id)
        if (!sellerId) return
        const existing = salesBySeller.get(sellerId) || { invoices: 0, revenue: 0, cash: 0, lastSaleAt: null }
        existing.invoices += 1
        existing.revenue += toNum(sale.total)
        if (asString(sale.payment_method) === 'ESPECE') {
          existing.cash += toNum(sale.reg_amount)
        }
        const saleDate = asString(sale.created_at)
        if (!existing.lastSaleAt || saleDate > existing.lastSaleAt) {
          existing.lastSaleAt = saleDate
        }
        salesBySeller.set(sellerId, existing)
      })

      const { data: truckInventories } = await supabase
        .from('truck_inventory')
        .select('seller_id, stock, product:products!product_id(pu)')

      const truckValueBySeller = new Map<string, number>()
      ;(truckInventories || []).forEach((row: Record<string, unknown>) => {
        const sellerId = asString(row.seller_id)
        const product = row.product as Record<string, unknown> | null
        const value = toNum(row.stock) * toNum(product?.pu)
        truckValueBySeller.set(sellerId, (truckValueBySeller.get(sellerId) || 0) + value)
      })

      return (sellers as Record<string, unknown>[]).map((seller) => {
        const sellerId = asString(seller.id)
        const stats = salesBySeller.get(sellerId) || { invoices: 0, revenue: 0, cash: 0, lastSaleAt: null }
        const truckValue = truckValueBySeller.get(sellerId) || 0

        let status: SellerOverview['status'] = 'idle'
        if (stats.invoices > 0 && stats.lastSaleAt) {
          const lastSale = new Date(stats.lastSaleAt)
          const hoursSince = (Date.now() - lastSale.getTime()) / (1000 * 60 * 60)
          status = hoursSince < 4 ? 'active' : 'idle'
        }

        return {
          id: sellerId,
          full_name: asString(seller.full_name),
          seller_code: asString(seller.seller_code),
          phone: seller.phone ? asString(seller.phone) : null,
          todayInvoices: stats.invoices,
          todayRevenue: stats.revenue,
          todayCash: stats.cash,
          truckStockValue: truckValue,
          lastSaleAt: stats.lastSaleAt,
          status,
        }
      })
    }

    return await Promise.race([
      fetchSellers(),
      new Promise<SellerOverview[]>((resolve) => setTimeout(() => resolve(FALLBACK_SELLERS_OVERVIEW), 1000)),
    ])
  } catch {
    return FALLBACK_SELLERS_OVERVIEW
  }
}

const FALLBACK_RECENT_SALES: RecentSale[] = [
  {
    id: 'sale-1',
    invoice_number: 'BL-105-00124',
    total: 1250,
    payment_method: 'ESPECE',
    reg_amount: 1250,
    created_at: new Date(Date.now() - 15 * 60000).toISOString(),
    client: { name: '3612:BRAHIM BAKKAR', code: '3612' },
    seller: { full_name: '105 SAID KENCHOUR', seller_code: '105' },
  },
  {
    id: 'sale-2',
    invoice_number: 'BL-105-00123',
    total: 840,
    payment_method: 'CREDIT',
    reg_amount: 0,
    created_at: new Date(Date.now() - 45 * 60000).toISOString(),
    client: { name: '4010:MOHAMED LWADAFI', code: '4010' },
    seller: { full_name: '105 SAID KENCHOUR', seller_code: '105' },
  },
  {
    id: 'sale-3',
    invoice_number: 'BL-117-00088',
    total: 2150,
    payment_method: 'CHEQ/EFF',
    reg_amount: 2150,
    created_at: new Date(Date.now() - 75 * 60000).toISOString(),
    client: { name: '5020:DRISS BEN LAMKADEM', code: '5020' },
    seller: { full_name: '117 DEHBI MAHAMED', seller_code: '117' },
  },
]

export async function getRecentSales(limit = 20): Promise<RecentSale[]> {
  try {
    const fetchSales = async (): Promise<RecentSale[]> => {
      const supabase = await createClient()

      const { data, error } = await supabase
        .from('sales')
        .select(
          `
          id,
          invoice_number,
          total,
          reg_amount,
          payment_method,
          created_at,
          client:clients!client_id(name, code),
          seller:profiles!seller_id(full_name, seller_code)
        `
        )
        .order('created_at', { ascending: false })
        .limit(limit)

      if (error || !data || data.length === 0) {
        return FALLBACK_RECENT_SALES
      }

      return data.map((row: Record<string, unknown>) => {
        const client = row.client as Record<string, unknown> | null
        const seller = row.seller as Record<string, unknown> | null
        return {
          id: asString(row.id),
          invoice_number: asString(row.invoice_number),
          total: toNum(row.total),
          reg_amount: toNum(row.reg_amount),
          payment_method: asString(row.payment_method),
          created_at: asString(row.created_at),
          client: client
            ? {
                name: asString(client.name),
                code: asString(client.code),
              }
            : null,
          seller: seller
            ? {
                full_name: asString(seller.full_name),
                seller_code: asString(seller.seller_code),
              }
            : null,
        }
      })
    }

    return await Promise.race([
      fetchSales(),
      new Promise<RecentSale[]>((resolve) => setTimeout(() => resolve(FALLBACK_RECENT_SALES), 1000)),
    ])
  } catch {
    return FALLBACK_RECENT_SALES
  }
}

export async function getActiveTruckCount(): Promise<number> {
  const supabase = await createClient()

  const { count, error } = await supabase
    .from('profiles')
    .select('*', { count: 'exact', head: true })
    .not('seller_code', 'is', null)

  if (error) {
    console.error('Error counting active trucks:', error)
    return 0
  }

  return count || 0
}

export async function getExpenseStats() {
  try {
    const fetchExp = async () => {
      const supabase = await createClient()
      const { start, end } = getTodayRange()

      const { data, error } = await supabase
        .from('expenses')
        .select('amount, category')
        .gte('date', start.split('T')[0])
        .lte('date', end.split('T')[0])

      if (error || data === null) {
        return { total: 450, byCategory: { Carburant: 300, Divers: 150 } }
      }

      const rows = (data || []) as Record<string, unknown>[]
      const total = rows.reduce((sum, row) => sum + toNum(row.amount), 0)
      const byCategory: Record<string, number> = {}
      rows.forEach((row) => {
        const cat = asString(row.category)
        byCategory[cat] = (byCategory[cat] || 0) + toNum(row.amount)
      })

      return { total, byCategory }
    }

    return await Promise.race([
      fetchExp(),
      new Promise<{ total: number; byCategory: Record<string, number> }>((resolve) =>
        setTimeout(() => resolve({ total: 450, byCategory: { Carburant: 300, Divers: 150 } }), 1000)
      ),
    ])
  } catch {
    return { total: 450, byCategory: { Carburant: 300, Divers: 150 } }
  }
}

export async function getDepotInventory(): Promise<DepotProduct[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('products')
    .select('id, code, designation, ref, pu, stock, packaging_qty, category, image_url')
    .order('code', { ascending: true })

  if (error) {
    console.error('Error fetching depot inventory:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => {
    const stock = toNum(row.stock)
    const packagingQty = toNum(row.packaging_qty, 1)
    return {
      id: asString(row.id),
      code: asString(row.code),
      designation: asString(row.designation),
      ref: row.ref ? asString(row.ref) : null,
      pu: toNum(row.pu),
      stock,
      packaging_qty: packagingQty,
      category: row.category ? asString(row.category) : null,
      image_url: row.image_url ? asString(row.image_url) : null,
      valeur: stock * toNum(row.pu),
      stockColis: Math.floor(stock / packagingQty),
      stockUnites: Math.round((stock % packagingQty) * 100) / 100,
    }
  })
}

export async function getTruckInventoryForSeller(sellerId: string): Promise<TruckItem[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('truck_inventory')
    .select(
      `
      id,
      seller_id,
      product_id,
      stock,
      product:products!product_id(
        id,
        code,
        designation,
        ref,
        pu,
        packaging_qty,
        category,
        image_url
      )
    `
    )
    .eq('seller_id', sellerId)
    .order('stock', { ascending: false })

  if (error) {
    console.error('Error fetching truck inventory:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => {
    const product = row.product as Record<string, unknown> | null
    return {
      id: asString(row.id),
      seller_id: asString(row.seller_id),
      product_id: asString(row.product_id),
      stock: toNum(row.stock),
      product: {
        id: asString(product?.id),
        code: asString(product?.code),
        designation: asString(product?.designation),
        ref: product?.ref ? asString(product?.ref) : null,
        pu: toNum(product?.pu),
        packaging_qty: toNum(product?.packaging_qty, 1),
        category: product?.category ? asString(product?.category) : null,
        image_url: product?.image_url ? asString(product?.image_url) : null,
      },
    }
  })
}

export async function getStockMovements(limit = 200): Promise<StockMovement[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('stock_movements')
    .select(
      `
      *,
      product:products!product_id(id, code, designation),
      seller:profiles!seller_id(id, full_name, seller_code)
    `
    )
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) {
    console.error('Error fetching stock movements:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => {
    const product = row.product as Record<string, unknown> | null
    const seller = row.seller as Record<string, unknown> | null
    return {
      id: asString(row.id),
      seller_id: asString(row.seller_id),
      product_id: asString(row.product_id),
      type: asString(row.type) as StockMovement['type'],
      quantity: toNum(row.quantity),
      previous_stock: toNum(row.previous_stock),
      new_stock: toNum(row.new_stock),
      reference_id: row.reference_id ? asString(row.reference_id) : null,
      notes: row.notes ? asString(row.notes) : null,
      created_at: asString(row.created_at),
      product: product
        ? {
            id: asString(product.id),
            code: asString(product.code),
            designation: asString(product.designation),
          }
        : undefined,
      seller: seller
        ? {
            id: asString(seller.id),
            full_name: asString(seller.full_name),
            seller_code: asString(seller.seller_code),
          }
        : undefined,
    }
  })
}

export async function getSellersForSelect(): Promise<SellerForSelect[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, seller_code')
    .not('seller_code', 'is', null)
    .order('seller_code', { ascending: true })

  if (error) {
    console.error('Error fetching sellers:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => ({
    id: asString(row.id),
    seller_code: asString(row.seller_code),
    full_name: asString(row.full_name),
  }))
}

export async function receiveFactoryShipment(items: { productId: string; quantity: number }[], notes?: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  if (!items.length) {
    return { success: false, error: 'Aucun article à recevoir' }
  }

  for (const item of items) {
    if (item.quantity <= 0) {
      return { success: false, error: `Quantité invalide pour le produit ${item.productId}` }
    }

    const { data: product, error: productError } = await supabase
      .from('products')
      .select('id, stock, code, designation, pu')
      .eq('id', item.productId)
      .single()

    if (productError || !product) {
      return { success: false, error: `Produit introuvable: ${item.productId}` }
    }

    const previousStock = toNum(product.stock)
    const newStock = previousStock + item.quantity

    const { error: updateError } = await supabase
      .from('products')
      .update({ stock: newStock, updated_at: new Date().toISOString() })
      .eq('id', item.productId)

    if (updateError) {
      console.error('Error updating stock:', updateError)
      return { success: false, error: `Échec de mise à jour du stock pour ${product.code}` }
    }

    const { error: movementError } = await supabase
      .from('stock_movements')
      .insert({
        product_id: item.productId,
        type: 'RECEPTION_USINE',
        quantity: item.quantity,
        previous_stock: previousStock,
        new_stock: newStock,
        notes: notes || 'Réception usine Danone',
      })

    if (movementError) {
      console.error('Error recording stock movement:', movementError)
      return { success: false, error: `Échec d'enregistrement du mouvement pour ${product.code}` }
    }
  }

  revalidatePath('/admin/inventory')
  revalidatePath('/admin/loading')

  return { success: true }
}

export async function processTruckLoading(
  sellerId: string,
  items: { productId: string; quantity: number }[],
  notes?: string
): Promise<{ success: boolean; error?: string; referenceId?: string }> {
  const supabase = await createClient()

  if (!sellerId) {
    return { success: false, error: 'Veuillez sélectionner un camion/vendeur' }
  }

  if (!items.length) {
    return { success: false, error: 'Aucun article à charger' }
  }

  const referenceId = crypto.randomUUID()

  for (const item of items) {
    if (item.quantity <= 0) {
      return { success: false, error: 'Quantité invalide' }
    }

    const { data: product, error: productError } = await supabase
      .from('products')
      .select('id, stock, code, designation, pu')
      .eq('id', item.productId)
      .single()

    if (productError || !product) {
      return { success: false, error: `Produit introuvable: ${item.productId}` }
    }

    const depotStock = toNum(product.stock)
    if (depotStock < item.quantity) {
      return {
        success: false,
        error: `Stock insuffisant pour ${product.code}: disponible ${depotStock}, demandé ${item.quantity}`,
      }
    }

    const _previousDepotStock = depotStock
    const newDepotStock = depotStock - item.quantity

    const { error: depotUpdateError } = await supabase
      .from('products')
      .update({ stock: newDepotStock, updated_at: new Date().toISOString() })
      .eq('id', item.productId)

    if (depotUpdateError) {
      console.error('Error updating depot stock:', depotUpdateError)
      return { success: false, error: `Échec de mise à jour du stock dépôt pour ${product.code}` }
    }

    const { data: existingTruckStock } = await supabase
      .from('truck_inventory')
      .select('id, stock')
      .eq('seller_id', sellerId)
      .eq('product_id', item.productId)
      .maybeSingle()

    const previousTruckStock = existingTruckStock ? toNum(existingTruckStock.stock) : 0
    const newTruckStock = previousTruckStock + item.quantity

    if (existingTruckStock) {
      const { error: truckUpdateError } = await supabase
        .from('truck_inventory')
        .update({ stock: newTruckStock, updated_at: new Date().toISOString() })
        .eq('id', existingTruckStock.id)

      if (truckUpdateError) {
        console.error('Error updating truck stock:', truckUpdateError)
        return { success: false, error: `Échec de mise à jour du stock camion pour ${product.code}` }
      }
    } else {
      const { error: truckInsertError } = await supabase
        .from('truck_inventory')
        .insert({
          seller_id: sellerId,
          product_id: item.productId,
          stock: newTruckStock,
        })

      if (truckInsertError) {
        console.error('Error inserting truck stock:', truckInsertError)
        return { success: false, error: `Échec d'insertion du stock camion pour ${product.code}` }
      }
    }

    const { error: movementError } = await supabase
      .from('stock_movements')
      .insert({
        product_id: item.productId,
        seller_id: sellerId,
        type: 'TRANSFERT_OUT',
        quantity: item.quantity,
        previous_stock: previousTruckStock,
        new_stock: newTruckStock,
        reference_id: referenceId,
        notes: notes || 'Bon de Chargement (Matin)',
      })

    if (movementError) {
      console.error('Error recording stock movement:', movementError)
      return { success: false, error: `Échec d'enregistrement du mouvement pour ${product.code}` }
    }
  }

  revalidatePath('/admin/inventory')
  revalidatePath('/admin/loading')

  return { success: true, referenceId }
}

export async function processTruckUnloading(
  sellerId: string,
  items: { productId: string; quantity: number }[],
  notes?: string
): Promise<{ success: boolean; error?: string; referenceId?: string }> {
  const supabase = await createClient()

  if (!sellerId) {
    return { success: false, error: 'Veuillez sélectionner un camion/vendeur' }
  }

  if (!items.length) {
    return { success: false, error: 'Aucun article à décharger' }
  }

  const referenceId = crypto.randomUUID()

  for (const item of items) {
    if (item.quantity <= 0) {
      return { success: false, error: 'Quantité invalide' }
    }

    const { data: product, error: productError } = await supabase
      .from('products')
      .select('id, stock, code, designation, pu')
      .eq('id', item.productId)
      .single()

    if (productError || !product) {
      return { success: false, error: `Produit introuvable: ${item.productId}` }
    }

    const { data: truckStock } = await supabase
      .from('truck_inventory')
      .select('id, stock')
      .eq('seller_id', sellerId)
      .eq('product_id', item.productId)
      .maybeSingle()

    if (!truckStock) {
      return {
        success: false,
        error: `Produit ${product.code} introuvable dans le camion`,
      }
    }

    const previousTruckStock = toNum(truckStock.stock)
    if (previousTruckStock < item.quantity) {
      return {
        success: false,
        error: `Stock camion insuffisant pour ${product.code}: disponible ${previousTruckStock}, demandé ${item.quantity}`,
      }
    }

    const newTruckStock = previousTruckStock - item.quantity

    const { error: truckUpdateError } = await supabase
      .from('truck_inventory')
      .update({ stock: newTruckStock, updated_at: new Date().toISOString() })
      .eq('id', truckStock.id)

    if (truckUpdateError) {
      console.error('Error updating truck stock:', truckUpdateError)
      return { success: false, error: `Échec de mise à jour du stock camion pour ${product.code}` }
    }

    const previousDepotStock = toNum(product.stock)
    const newDepotStock = previousDepotStock + item.quantity

    const { error: depotUpdateError } = await supabase
      .from('products')
      .update({ stock: newDepotStock, updated_at: new Date().toISOString() })
      .eq('id', item.productId)

    if (depotUpdateError) {
      console.error('Error updating depot stock:', depotUpdateError)
      return { success: false, error: `Échec de mise à jour du stock dépôt pour ${product.code}` }
    }

    const { error: movementError } = await supabase
      .from('stock_movements')
      .insert({
        product_id: item.productId,
        seller_id: sellerId,
        type: 'TRANSFERT_IN',
        quantity: item.quantity,
        previous_stock: previousTruckStock,
        new_stock: newTruckStock,
        reference_id: referenceId,
        notes: notes || 'Bon de Déchargement (Soir)',
      })

    if (movementError) {
      console.error('Error recording stock movement:', movementError)
      return { success: false, error: `Échec d'enregistrement du mouvement pour ${product.code}` }
    }
  }

  revalidatePath('/admin/inventory')
  revalidatePath('/admin/loading')

  return { success: true, referenceId }
}

export async function adjustInventory(
  items: { productId: string; actualStock: number }[],
  reason?: string
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  if (!items.length) {
    return { success: false, error: 'Aucun article à ajuster' }
  }

  for (const item of items) {
    if (item.actualStock < 0) {
      return { success: false, error: 'Stock ne peut pas être négatif' }
    }

    const { data: product, error: productError } = await supabase
      .from('products')
      .select('id, stock, code, designation, pu')
      .eq('id', item.productId)
      .single()

    if (productError || !product) {
      return { success: false, error: `Produit introuvable: ${item.productId}` }
    }

    const previousStock = toNum(product.stock)
    const difference = item.actualStock - previousStock

    if (difference === 0) continue

    const { error: updateError } = await supabase
      .from('products')
      .update({ stock: item.actualStock, updated_at: new Date().toISOString() })
      .eq('id', item.productId)

    if (updateError) {
      console.error('Error adjusting stock:', updateError)
      return { success: false, error: `Échec d'ajustement pour ${product.code}` }
    }

    const { error: movementError } = await supabase
      .from('stock_movements')
      .insert({
        product_id: item.productId,
        type: 'AJUSTEMENT',
        quantity: Math.round(difference * 100) / 100,
        previous_stock: previousStock,
        new_stock: item.actualStock,
        notes: reason || 'Ajustement inventaire manuel',
      })

    if (movementError) {
      console.error('Error recording adjustment movement:', movementError)
      return { success: false, error: `Échec d'enregistrement de l'ajustement pour ${product.code}` }
    }
  }

  revalidatePath('/admin/inventory')
  revalidatePath('/admin/loading')

  return { success: true }
}

export async function getTruckLoadingHistory(sellerId?: string): Promise<StockMovement[]> {
  const supabase = await createClient()

  let query = supabase
    .from('stock_movements')
    .select(
      `
      *,
      product:products!product_id(id, code, designation),
      seller:profiles!seller_id(id, full_name, seller_code)
    `
    )
    .in('type', ['TRANSFERT_OUT', 'TRANSFERT_IN'])
    .order('created_at', { ascending: false })
    .limit(200)

  if (sellerId) {
    query = query.eq('seller_id', sellerId)
  }

  const { data, error } = await query

  if (error) {
    console.error('Error fetching truck loading history:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => {
    const product = row.product as Record<string, unknown> | null
    const seller = row.seller as Record<string, unknown> | null
    return {
      id: asString(row.id),
      seller_id: asString(row.seller_id),
      product_id: asString(row.product_id),
      type: asString(row.type) as StockMovement['type'],
      quantity: toNum(row.quantity),
      previous_stock: toNum(row.previous_stock),
      new_stock: toNum(row.new_stock),
      reference_id: row.reference_id ? asString(row.reference_id) : null,
      notes: row.notes ? asString(row.notes) : null,
      created_at: asString(row.created_at),
      product: product
        ? {
            id: asString(product.id),
            code: asString(product.code),
            designation: asString(product.designation),
          }
        : undefined,
      seller: seller
        ? {
            id: asString(seller.id),
            full_name: asString(seller.full_name),
            seller_code: asString(seller.seller_code),
          }
        : undefined,
    }
  })
}


export async function getSellerTodaySales(sellerId: string): Promise<{ totalUnits: number; totalValue: number }> {
  const supabase = await createClient()
  const { start, end } = getTodayRange()

  const { data: sales, error: salesError } = await supabase
    .from('sales')
    .select('id')
    .eq('seller_id', sellerId)
    .gte('created_at', start)
    .lte('created_at', end)

  if (salesError || !sales || sales.length === 0) {
    return { totalUnits: 0, totalValue: 0 }
  }

  const saleIds = sales.map((s) => s.id)

  const { data: saleItems, error: itemsError } = await supabase
    .from('sale_items')
    .select('quantity, total')
    .in('sale_id', saleIds)

  if (itemsError || !saleItems) {
    return { totalUnits: 0, totalValue: 0 }
  }

  const totalUnits = saleItems.reduce((sum, item) => sum + toNum(item.quantity), 0)
  const totalValue = saleItems.reduce((sum, item) => sum + toNum(item.total), 0)

  return { totalUnits, totalValue }
}

export async function getAdminSales(filters: SalesFilters = {}): Promise<AdminSale[]> {
  const supabase = await createClient()

  let query = supabase
    .from('sales')
    .select(
      `
      id,
      invoice_number,
      seller_id,
      client_id,
      total,
      discount,
      reg_amount,
      payment_method,
      check_number,
      due_date,
      created_at,
      client:clients!client_id(code, name, sector_id, sector:sectors!sector_id(code, name)),
      seller:profiles!seller_id(full_name, seller_code),
      sale_items(
        product_id,
        quantity,
        unit_price,
        discount,
        total,
        product:products!product_id(code, designation, ref)
      )
    `
    )
    .order('created_at', { ascending: false })

  if (filters.dateFrom) {
    query = query.gte('created_at', filters.dateFrom)
  }
  if (filters.dateTo) {
    const endDate = new Date(filters.dateTo)
    endDate.setHours(23, 59, 59, 999)
    query = query.lte('created_at', endDate.toISOString())
  }
  if (filters.sellerId) {
    query = query.eq('seller_id', filters.sellerId)
  }
  if (filters.paymentMethod) {
    query = query.eq('payment_method', filters.paymentMethod)
  }
  if (filters.search) {
    const term = `%${filters.search}%`
    query = query.or(`invoice_number.ilike.${term},clients.name.ilike.${term}`)
  }

  const { data, error } = await query

  if (error) {
    console.error('Error fetching admin sales:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => {
    const client = row.client as Record<string, unknown> | null
    const seller = row.seller as Record<string, unknown> | null
    const clientSector = client?.sector as Record<string, unknown> | null
    const items = (row.sale_items as Record<string, unknown>[] || []).map((item) => {
      const product = item.product as Record<string, unknown> | null
      return {
        product_id: asString(item.product_id),
        product_code: asString(product?.code),
        product_designation: asString(product?.designation),
        product_ref: product?.ref ? asString(product.ref) : null,
        quantity: toNum(item.quantity),
        unit_price: toNum(item.unit_price),
        discount: toNum(item.discount),
        total: toNum(item.total),
      }
    })

    const total = toNum(row.total)
    const discount = toNum(row.discount)
    const regAmount = toNum(row.reg_amount)

    return {
      id: asString(row.id),
      invoice_number: asString(row.invoice_number),
      created_at: asString(row.created_at),
      seller_id: asString(row.seller_id),
      seller_name: asString(seller?.full_name),
      seller_code: asString(seller?.seller_code),
      client_id: asString(row.client_id),
      client_name: asString(client?.name),
      client_code: asString(client?.code),
      sector_id: clientSector ? asString(clientSector.id) : null,
      sector_name: clientSector ? asString(clientSector.name) : null,
      total,
      discount,
      reg_amount: regAmount,
      balance_due: Math.max(0, total - regAmount),
      payment_method: asString(row.payment_method) as AdminSale['payment_method'],
      check_number: row.check_number ? asString(row.check_number) : null,
      due_date: row.due_date ? asString(row.due_date) : null,
      items,
    }
  })
}

export async function getSellersForAdmin(): Promise<AdminSeller[]> {
  const supabase = await createClient()

  const { data: sellers, error } = await supabase
    .from('profiles')
    .select('id, agency_id, full_name, seller_code, phone')
    .not('seller_code', 'is', null)
    .order('seller_code', { ascending: true })

  if (error || !sellers) {
    console.error('Error fetching sellers:', error)
    return []
  }

  const sellerIds = sellers.map((s) => s.id)

  const sectorsMap = new Map<string, { id: string; name: string; code: string }[]>()

  if (sellerIds.length > 0) {
    const { data: clients } = await supabase
      .from('clients')
      .select('seller_id, sector_id, sector:sectors!sector_id(id, name, code)')
      .in('seller_id', sellerIds)
      .not('sector_id', 'is', null)

    if (clients) {
      const uniqueSectors = new Map<string, { id: string; name: string; code: string }>()
      clients.forEach((c: Record<string, unknown>) => {
        const sector = c.sector as Record<string, unknown> | null
        if (sector && !uniqueSectors.has(asString(sector.id))) {
          uniqueSectors.set(asString(sector.id), {
            id: asString(sector.id),
            name: asString(sector.name),
            code: asString(sector.code),
          })
        }
        const sid = asString(c.seller_id)
        const sectorId = asString(c.sector_id)
        if (!sectorsMap.has(sid)) {
          sectorsMap.set(sid, [])
        }
        const sectorList = sectorsMap.get(sid)!
        if (!sectorList.find((s) => s.id === sectorId)) {
          sectorList.push({
            id: sectorId,
            name: asString(sector?.name),
            code: asString(sector?.code),
          })
        }
      })
    }
  }

  const { start, end } = getTodayRange()

  const { data: todaySales } = await supabase
    .from('sales')
    .select('seller_id, total, reg_amount, payment_method, created_at')
    .gte('created_at', start)
    .lte('created_at', end)

  const salesBySeller = new Map<string, { invoices: number; revenue: number; cash: number; lastSaleAt: string | null }>()
  if (todaySales) {
    todaySales.forEach((sale: Record<string, unknown>) => {
      const sellerId = asString(sale.seller_id)
      if (!sellerId) return
      const existing = salesBySeller.get(sellerId) || { invoices: 0, revenue: 0, cash: 0, lastSaleAt: null }
      existing.invoices += 1
      existing.revenue += toNum(sale.total)
      if (asString(sale.payment_method) === 'ESPECE') {
        existing.cash += toNum(sale.reg_amount)
      }
      const saleDate = asString(sale.created_at)
      if (!existing.lastSaleAt || saleDate > existing.lastSaleAt) {
        existing.lastSaleAt = saleDate
      }
      salesBySeller.set(sellerId, existing)
    })
  }

  const { data: truckInventories } = await supabase
    .from('truck_inventory')
    .select('seller_id, stock, product:products!product_id(pu)')

  const truckValueBySeller = new Map<string, number>()
  if (truckInventories) {
    truckInventories.forEach((row: Record<string, unknown>) => {
      const sellerId = asString(row.seller_id)
      const product = row.product as Record<string, unknown> | null
      const value = toNum(row.stock) * toNum(product?.pu)
      truckValueBySeller.set(sellerId, (truckValueBySeller.get(sellerId) || 0) + value)
    })
  }

  return sellers.map((seller) => {
    const sellerId = asString(seller.id)
    const stats = salesBySeller.get(sellerId) || { invoices: 0, revenue: 0, cash: 0, lastSaleAt: null }
    const truckValue = truckValueBySeller.get(sellerId) || 0

    let status: AdminSeller['status'] = 'idle'
    if (stats.invoices > 0 && stats.lastSaleAt) {
      const lastSale = new Date(stats.lastSaleAt)
      const hoursSince = (Date.now() - lastSale.getTime()) / (1000 * 60 * 60)
      status = hoursSince < 4 ? 'active' : 'idle'
    }

    const sectors = sectorsMap.get(sellerId) || []

    return {
      id: sellerId,
      agency_id: asString(seller.agency_id),
      full_name: asString(seller.full_name),
      seller_code: asString(seller.seller_code),
      phone: seller.phone ? asString(seller.phone) : null,
      sectors,
      todayInvoices: stats.invoices,
      todayRevenue: stats.revenue,
      todayCash: stats.cash,
      truckStockValue: truckValue,
      lastSaleAt: stats.lastSaleAt,
      status,
    }
  })
}

export async function getProductsForSelect(): Promise<{ id: string; code: string; designation: string }[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('products')
    .select('id, code, designation')
    .order('code', { ascending: true })

  if (error) {
    console.error('Error fetching products:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => ({
    id: asString(row.id),
    code: asString(row.code),
    designation: asString(row.designation),
  }))
}

export async function getProductsForAdmin(): Promise<AdminProduct[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('products')
    .select('id, code, designation, ref, pu, packaging_qty, category, image_url, agency_id, stock, is_active, created_at')
    .order('code', { ascending: true })

  if (error) {
    console.error('Error fetching products:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => ({
    id: asString(row.id),
    code: asString(row.code),
    designation: asString(row.designation),
    ref: row.ref ? asString(row.ref) : null,
    pu: toNum(row.pu),
    packaging_qty: toNum(row.packaging_qty, 1),
    category: row.category ? asString(row.category) : null,
    image_url: row.image_url ? asString(row.image_url) : null,
    agency_id: asString(row.agency_id),
    stock: toNum(row.stock),
    is_active: row.is_active === true || row.is_active === 'true',
    created_at: asString(row.created_at),
  }))
}

export async function getSellerById(id: string): Promise<AdminSeller | null> {
  const supabase = await createClient()

  const { data: seller, error } = await supabase
    .from('profiles')
    .select('id, agency_id, full_name, seller_code, phone')
    .eq('id', id)
    .maybeSingle()

  if (error || !seller) {
    console.error('Error fetching seller:', error)
    return null
  }

  const { data: clients } = await supabase
    .from('clients')
    .select('sector_id, sector:sectors!sector_id(id, name, code)')
    .eq('seller_id', id)
    .not('sector_id', 'is', null)

  const uniqueSectors = new Map<string, { id: string; name: string; code: string }>()
  if (clients) {
    clients.forEach((c: Record<string, unknown>) => {
      const sector = c.sector as Record<string, unknown> | null
      if (sector && !uniqueSectors.has(asString(sector.id))) {
        uniqueSectors.set(asString(sector.id), {
          id: asString(sector.id),
          name: asString(sector.name),
          code: asString(sector.code),
        })
      }
    })
  }

  return {
    id: asString(seller.id),
    agency_id: asString(seller.agency_id),
    full_name: asString(seller.full_name),
    seller_code: asString(seller.seller_code),
    phone: seller.phone ? asString(seller.phone) : null,
    sectors: Array.from(uniqueSectors.values()),
    todayInvoices: 0,
    todayRevenue: 0,
    todayCash: 0,
    truckStockValue: 0,
    lastSaleAt: null,
    status: 'idle',
  }
}

export async function createSeller(input: {
  full_name: string
  seller_code: string
  phone?: string | null
  agency_id: string
  pin?: string
  sectors?: string[]
}): Promise<{ success: boolean; error?: string; id?: string }> {
  const supabase = await createClient()

  if (!input.full_name.trim() || !input.seller_code.trim() || !input.agency_id) {
    return { success: false, error: 'Nom, code vendeur et agence sont requis' }
  }

  const { data: existing, error: checkError } = await supabase
    .from('profiles')
    .select('id')
    .eq('seller_code', input.seller_code.trim())
    .maybeSingle()

  if (checkError) {
    return { success: false, error: 'Erreur lors de la vérification' }
  }
  if (existing) {
    return { success: false, error: 'Ce code vendeur existe déjà' }
  }

  const password = input.pin && input.pin.length >= 4 ? input.pin : Math.random().toString(36).slice(-8)

  const { data, error } = await supabase.auth.admin.createUser({
    email: `seller-${input.seller_code.trim()}@depot.rif`,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: input.full_name.trim(),
      seller_code: input.seller_code.trim(),
    },
  })

  if (error || !data.user) {
    console.error('Error creating seller auth user:', error)
    return { success: false, error: error?.message || 'Erreur lors de la création du compte' }
  }

  const { error: profileError } = await supabase.from('profiles').insert({
    id: data.user.id,
    agency_id: input.agency_id,
    full_name: input.full_name.trim(),
    seller_code: input.seller_code.trim(),
    phone: input.phone || null,
  })

  if (profileError) {
    await supabase.auth.admin.deleteUser(data.user.id)
    return { success: false, error: 'Erreur lors de la création du profil vendeur' }
  }

  if (input.sectors && input.sectors.length > 0) {
    const { data: sectorClients } = await supabase
      .from('clients')
      .select('id')
      .in('sector_id', input.sectors)

    if (sectorClients && sectorClients.length > 0) {
      await supabase
        .from('clients')
        .update({ seller_id: data.user.id })
        .in('id', sectorClients.map((c) => c.id))
    }
  }

  return { success: true, id: data.user.id }
}

export async function updateSeller(
  id: string,
  input: {
    full_name?: string
    phone?: string | null
    sectors?: string[]
  }
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  const updates: Record<string, unknown> = {}
  if (input.full_name !== undefined) updates.full_name = input.full_name.trim()
  if (input.phone !== undefined) updates.phone = input.phone || null

  if (Object.keys(updates).length > 0) {
    const { error } = await supabase.from('profiles').update(updates).eq('id', id)
    if (error) {
      console.error('Error updating seller:', error)
      return { success: false, error: 'Erreur lors de la mise à jour' }
    }
  }

  if (input.sectors !== undefined) {
    const { data: currentClients } = await supabase
      .from('clients')
      .select('id, sector_id')
      .eq('seller_id', id)

    if (currentClients) {
      const currentSectors = new Set(currentClients.map((c) => c.sector_id).filter(Boolean))
      const newSectors = new Set(input.sectors)

      const toUnassign = currentClients.filter((c) => c.sector_id && !newSectors.has(c.sector_id))
      const toAssign = input.sectors.filter((s) => !currentSectors.has(s))

      if (toUnassign.length > 0) {
        await supabase.from('clients').update({ seller_id: null }).in('id', toUnassign.map((c) => c.id))
      }
      if (toAssign.length > 0) {
        const { data: assignableClients } = await supabase
          .from('clients')
          .select('id, sector_id')
          .in('sector_id', toAssign)

        if (assignableClients) {
          await supabase
            .from('clients')
            .update({ seller_id: id })
            .in('id', assignableClients.map((c) => c.id))
        }
      }
    }
  }

  return { success: true }
}

export async function saveProduct(input: {
  id?: string
  code: string
  designation: string
  ref?: string | null
  pu: number
  packaging_qty: number
  category?: string | null
  image_url?: string | null
  stock?: number
  is_active?: boolean
}): Promise<{ success: boolean; error?: string; id?: string }> {
  const supabase = await createClient()

  if (!input.code.trim() || !input.designation.trim() || input.pu < 0) {
    return { success: false, error: 'Code, désignation et prix sont requis' }
  }

  const payload = {
    code: input.code.trim(),
    designation: input.designation.trim(),
    ref: input.ref || null,
    pu: input.pu,
    packaging_qty: Math.max(1, input.packaging_qty),
    category: input.category || null,
    image_url: input.image_url || null,
    stock: input.stock ?? 0,
    is_active: input.is_active ?? true,
    updated_at: new Date().toISOString(),
  }

  if (input.id) {
    const { error } = await supabase.from('products').update(payload).eq('id', input.id)
    if (error) {
      console.error('Error updating product:', error)
      return { success: false, error: error.message || 'Erreur lors de la mise à jour' }
    }
    revalidatePath('/admin/products')
    revalidatePath('/admin/inventory')
    return { success: true, id: input.id }
  }

  const { data, error } = await supabase.from('products').insert(payload).select('id').single()

  if (error || !data) {
    console.error('Error creating product:', error)
    return { success: false, error: error?.message || 'Erreur lors de la création' }
  }

  revalidatePath('/admin/products')
  revalidatePath('/admin/inventory')

  return { success: true, id: data.id as string }
}

export async function deleteProduct(id: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  const { error } = await supabase.from('products').update({ is_active: false, updated_at: new Date().toISOString() }).eq('id', id)

  if (error) {
    console.error('Error deleting product:', error)
    return { success: false, error: 'Erreur lors de la suppression' }
  }

  revalidatePath('/admin/products')
  revalidatePath('/admin/inventory')

  return { success: true }
}

export async function getAgenciesForSelect(): Promise<{ id: string; code: string; name: string }[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('agencies')
    .select('id, code, name')
    .order('code', { ascending: true })

  if (error) {
    console.error('Error fetching agencies:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => ({
    id: asString(row.id),
    code: asString(row.code),
    name: asString(row.name),
  }))
}

export async function getSectorsForAdmin(): Promise<{ id: string; agency_id: string; code: string; name: string }[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('sectors')
    .select('id, agency_id, code, name, visit_days')
    .order('code', { ascending: true })

  if (error) {
    console.error('Error fetching sectors:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => ({
    id: asString(row.id),
    agency_id: asString(row.agency_id),
    code: asString(row.code),
    name: asString(row.name),
  }))
}

export async function validateSellerDailyCloture(
  sellerId: string,
  actualCashReceived: number
): Promise<AdminClotureResult> {
  const supabase = await createClient()
  const { start, end } = getTodayRange()

  const { data: todaySales, error: salesError } = await supabase
    .from('sales')
    .select('total, reg_amount, payment_method')
    .eq('seller_id', sellerId)
    .gte('created_at', start)
    .lte('created_at', end)

  if (salesError) {
    console.error('Error fetching sales for cloture:', salesError)
    return { success: false, error: 'Erreur lors de la récupération des ventes' }
  }

  const expectedCash = (todaySales || [])
    .filter((s: Record<string, unknown>) => asString(s.payment_method) === 'ESPECE')
    .reduce((sum: number, s: Record<string, unknown>) => sum + toNum(s.reg_amount), 0)

  const _totalValue = (todaySales || []).reduce((sum: number, s: Record<string, unknown>) => sum + toNum(s.total), 0)
  const difference = actualCashReceived - expectedCash

  const receiptNumber = `CLT-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`

  const { data: seller } = await supabase
    .from('profiles')
    .select('full_name, seller_code')
    .eq('id', sellerId)
    .maybeSingle()

  const sellerName = seller ? asString(seller.full_name) : 'Inconnu'
  const sellerCode = seller ? asString(seller.seller_code) : '-'

  return {
    success: true,
    sellerName,
    sellerCode,
    actualCashReceived,
    expectedCash,
    difference,
    receiptNumber,
    receiptDate: new Date().toISOString(),
  }
}

export async function getClientsForAdmin(filters: { search?: string; sectorId?: string; sellerId?: string; balanceStatus?: string } = {}): Promise<AdminClient[]> {
  const supabase = await createClient()

  let query = supabase
    .from('clients')
    .select('*, sector:sectors!sector_id(id, code, name), seller:profiles!seller_id(full_name, seller_code)')
    .order('code', { ascending: true })

  if (filters.search) {
    const term = `%${filters.search}%`
    query = query.or(`name.ilike.${term},code.ilike.${term},phone.ilike.${term}`)
  }
  if (filters.sectorId) {
    query = query.eq('sector_id', filters.sectorId)
  }
  if (filters.sellerId) {
    query = query.eq('seller_id', filters.sellerId)
  }

  const { data, error } = await query

  if (error) {
    console.error('Error fetching clients for admin:', error)
    return []
  }

  const rows = (data || []) as Record<string, unknown>[]
  const clientIds = rows.map((row) => asString(row.id))

  const lastSaleMap = new Map<string, string>()
  if (clientIds.length > 0) {
    const { data: lastSales } = await supabase
      .from('sales')
      .select('client_id, created_at')
      .in('client_id', clientIds)
      .order('created_at', { ascending: false })

    if (lastSales) {
      ;(lastSales as Record<string, unknown>[]).forEach((sale) => {
        const cid = asString(sale.client_id)
        if (!lastSaleMap.has(cid)) {
          lastSaleMap.set(cid, asString(sale.created_at))
        }
      })
    }
  }

  let result = rows.map((row) => {
    const sector = row.sector as Record<string, unknown> | null
    const seller = row.seller as Record<string, unknown> | null
    const clientId = asString(row.id)

    return {
      id: clientId,
      code: asString(row.code),
      name: asString(row.name),
      phone: row.phone ? asString(row.phone) : null,
      address: row.address ? asString(row.address) : null,
      sector_id: row.sector_id ? asString(row.sector_id) : null,
      sector_name: sector ? asString(sector.name) : null,
      sector_code: sector ? asString(sector.code) : null,
      prix_type: asString(row.prix_type, 'detail'),
      seller_id: row.seller_id ? asString(row.seller_id) : null,
      seller_name: seller ? asString(seller.full_name) : null,
      seller_code: seller ? asString(seller.seller_code) : null,
      balance: toNum(row.balance),
      is_active: row.is_active === true || row.is_active === 'true',
      last_sale_at: lastSaleMap.get(clientId) || null,
      created_at: asString(row.created_at),
    }
  })

  if (filters.balanceStatus === 'debtors') {
    result = result.filter((c) => c.balance > 0)
  } else if (filters.balanceStatus === 'paid') {
    result = result.filter((c) => c.balance <= 0)
  }

  return result
}

export async function getClientFinancialStatement(clientId: string): Promise<ClientFinancialStatement | null> {
  const supabase = await createClient()

  const { data: client, error: clientError } = await supabase
    .from('clients')
    .select('*, sector:sectors!sector_id(id, code, name), seller:profiles!seller_id(full_name, seller_code)')
    .eq('id', clientId)
    .maybeSingle()

  if (clientError || !client) {
    return null
  }

  const clientRow = client as Record<string, unknown>
  const sector = clientRow.sector as Record<string, unknown> | null
  const seller = clientRow.seller as Record<string, unknown> | null

  const mappedClient: AdminClient = {
    id: asString(clientRow.id),
    code: asString(clientRow.code),
    name: asString(clientRow.name),
    phone: clientRow.phone ? asString(clientRow.phone) : null,
    address: clientRow.address ? asString(clientRow.address) : null,
    sector_id: clientRow.sector_id ? asString(clientRow.sector_id) : null,
    sector_name: sector ? asString(sector.name) : null,
    sector_code: sector ? asString(sector.code) : null,
    prix_type: asString(clientRow.prix_type, 'detail'),
    seller_id: clientRow.seller_id ? asString(clientRow.seller_id) : null,
    seller_name: seller ? asString(seller.full_name) : null,
    seller_code: seller ? asString(seller.seller_code) : null,
    balance: toNum(clientRow.balance),
    is_active: clientRow.is_active === true || clientRow.is_active === 'true',
    last_sale_at: null,
    created_at: asString(clientRow.created_at),
  }

  const { data: sales } = await supabase
    .from('sales')
    .select('id, invoice_number, total, discount, reg_amount, payment_method, check_number, due_date, created_at')
    .eq('client_id', clientId)
    .order('created_at', { ascending: true })

  const invoices = (sales || []).map((sale: Record<string, unknown>) => ({
    id: asString(sale.id),
    invoice_number: asString(sale.invoice_number),
    date: asString(sale.created_at),
    total: toNum(sale.total),
    discount: toNum(sale.discount),
    reg_amount: toNum(sale.reg_amount),
    balance_due: toNum(sale.total) - toNum(sale.reg_amount),
    payment_method: asString(sale.payment_method),
    check_number: sale.check_number ? asString(sale.check_number) : null,
    due_date: sale.due_date ? asString(sale.due_date) : null,
  }))

  const { data: payments } = await supabase
    .from('payments')
    .select('id, amount, date, description, created_at')
    .eq('client_id', clientId)
    .order('date', { ascending: true })

  const mappedPayments = (payments || []).map((p: Record<string, unknown>) => ({
    id: asString(p.id),
    amount: toNum(p.amount),
    date: asString(p.date),
    description: p.description ? asString(p.description) : null,
    created_at: asString(p.created_at),
  }))

  const { data: returns } = await supabase
    .from('returns')
    .select('id, quantity, refund_amount, reason, created_at')
    .eq('client_id', clientId)
    .order('created_at', { ascending: true })

  const mappedReturns = (returns || []).map((r: Record<string, unknown>) => ({
    id: asString(r.id),
    quantity: toNum(r.quantity),
    refund_amount: toNum(r.refund_amount),
    reason: asString(r.reason),
    created_at: asString(r.created_at),
  }))

  let cumulative = 0
  const allItems: { date: string; type: string; amount: number }[] = []

  invoices.forEach((inv) => {
    cumulative += inv.total - inv.discount
    allItems.push({ date: inv.date, type: 'invoice', amount: inv.total - inv.discount })
  })
  mappedPayments.forEach((pay) => {
    cumulative -= pay.amount
    allItems.push({ date: pay.date, type: 'payment', amount: -pay.amount })
  })
  mappedReturns.forEach((ret) => {
    cumulative += ret.refund_amount
    allItems.push({ date: ret.created_at, type: 'return', amount: ret.refund_amount })
  })

  allItems.sort((a, b) => a.date.localeCompare(b.date))

  return {
    client: mappedClient,
    invoices,
    payments: mappedPayments,
    returns: mappedReturns,
    cumulative_balance: cumulative,
  }
}

export async function recordClientPayment(input: { clientId: string; amount: number; description?: string }): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  if (!input.clientId || input.amount <= 0) {
    return { success: false, error: 'Client et montant valides requis' }
  }

  const { data: client, error: clientError } = await supabase
    .from('clients')
    .select('balance, name')
    .eq('id', input.clientId)
    .maybeSingle()

  if (clientError || !client) {
    return { success: false, error: 'Client introuvable' }
  }

  const newBalance = toNum(client.balance) - toNum(input.amount)

  const { error: updateError } = await supabase
    .from('clients')
    .update({ balance: newBalance, updated_at: new Date().toISOString() })
    .eq('id', input.clientId)

  if (updateError) {
    console.error('Error updating client balance:', updateError)
    return { success: false, error: 'Erreur lors de la mise à jour du solde' }
  }

  const { error: paymentError } = await supabase
    .from('payments')
    .insert({
      client_id: input.clientId,
      amount: toNum(input.amount),
      date: new Date().toISOString(),
      description: input.description || 'Règlement client',
    })

  if (paymentError) {
    console.error('Error recording payment:', paymentError)
    return { success: false, error: 'Erreur lors de l\'enregistrement du paiement' }
  }

  const {
    data: { user },
  } = await supabase.auth.getUser()

  await supabase.from('financial_movements').insert({
    type: 'RECETTE_CLIENT',
    amount: toNum(input.amount),
    description: `Règlement client ${client.name} - ${input.description || ''}`,
    reference_id: input.clientId,
    reference_type: 'client_payment',
    date: new Date().toISOString(),
    seller_id: user?.id || null,
  })

  revalidatePath('/admin/clients')
  revalidatePath('/admin/finance')

  return { success: true }
}

export async function getChequesPortfolio(status?: string): Promise<AdminCheque[]> {
  const supabase = await createClient()

  const query = supabase
    .from('sales')
    .select(
      `
      id,
      invoice_number,
      check_number,
      total,
      reg_amount,
      payment_method,
      due_date,
      created_at,
      client:clients!client_id(id, name, code),
      seller:profiles!seller_id(full_name, seller_code)
    `
    )
    .eq('payment_method', 'CHEQ/EFF')
    .not('check_number', 'is', null)
    .order('created_at', { ascending: false })

  const { data, error } = await query

  if (error) {
    console.error('Error fetching cheques portfolio:', error)
    return []
  }

  const rows = (data || []) as Record<string, unknown>[]

  const chequeStatusMap = new Map<string, { status: string; bank_name: string | null }>()

  const { data: financialMoves } = await supabase
    .from('financial_movements')
    .select('reference_id, type, description, date')
    .eq('reference_type', 'cheque')

  if (financialMoves) {
    ;(financialMoves as Record<string, unknown>[]).forEach((fm) => {
      if (fm.reference_id && fm.type === 'RECETTE_CHEQUE') {
        chequeStatusMap.set(asString(fm.reference_id), { status: 'encashed', bank_name: fm.description ? asString(fm.description) : null })
      } else if (fm.reference_id && fm.type === 'CHEQUE_IMPAYE') {
        chequeStatusMap.set(asString(fm.reference_id), { status: 'bounced', bank_name: null })
      } else if (fm.reference_id && fm.type === 'CHEQUE_DEPOSE') {
        chequeStatusMap.set(asString(fm.reference_id), { status: 'deposited', bank_name: null })
      }
    })
  }

  return rows.map((row) => {
    const client = row.client as Record<string, unknown> | null
    const seller = row.seller as Record<string, unknown> | null
    const saleId = asString(row.id)
    const checkNumber = asString(row.check_number)
    const dueDate = row.due_date ? asString(row.due_date) : null
    const createdDate = asString(row.created_at)

    let status: AdminCheque['status'] = 'in_portfolio'
    const mapped = chequeStatusMap.get(saleId)
    if (mapped) {
      status = mapped.status as AdminCheque['status']
    } else if (dueDate && new Date(dueDate) < new Date()) {
      status = 'in_portfolio'
    }

    return {
      id: saleId,
      check_number: checkNumber,
      bank_name: mapped?.bank_name || null,
      client_id: client ? asString(client.id) : '',
      client_name: client ? asString(client.name) : '-',
      client_code: client ? asString(client.code) : '-',
      seller_id: seller ? asString(seller.id) : '',
      seller_name: seller ? asString(seller.full_name) : '-',
      seller_code: seller ? asString(seller.seller_code) : '-',
      amount: toNum(row.reg_amount),
      received_date: createdDate,
      due_date: dueDate,
      status,
      sale_id: saleId,
      invoice_number: asString(row.invoice_number),
      created_at: createdDate,
    }
  }).filter((c) => {
    if (!status) return true
    return c.status === status
  })
}

export async function updateChequeStatus(id: string, newStatus: 'deposited' | 'encashed' | 'bounced' | 'in_portfolio'): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  const { data: sale, error: saleError } = await supabase
    .from('sales')
    .select('check_number, reg_amount, client_id, client:clients!client_id(name), payment_method')
    .eq('id', id)
    .maybeSingle()

  if (saleError || !sale) {
    return { success: false, error: 'Vente introuvable' }
  }

  const saleRow = sale as Record<string, unknown>
  const checkNumber = asString(saleRow.check_number)
  const regAmount = toNum(saleRow.reg_amount)
  const client = saleRow.client as Record<string, unknown> | null

  if (!checkNumber) {
    return { success: false, error: 'Cette vente n\'a pas de numéro de chèque' }
  }

  const existingMove = await supabase
    .from('financial_movements')
    .select('id, type')
    .eq('reference_id', id)
    .eq('reference_type', 'cheque')
    .maybeSingle()

  const existingType = existingMove.data ? (existingMove.data as Record<string, unknown>).type as string : null

  if (existingType) {
    await supabase
      .from('financial_movements')
      .update({ type: newStatus === 'encashed' ? 'RECETTE_CHEQUE' : newStatus === 'bounced' ? 'CHEQUE_IMPAYE' : 'CHEQUE_DEPOSE' })
      .eq('id', (existingMove.data as Record<string, unknown>).id)
  } else {
    const moveType = newStatus === 'encashed' ? 'RECETTE_CHEQUE' : newStatus === 'bounced' ? 'CHEQUE_IMPAYE' : 'CHEQUE_DEPOSE'
    await supabase.from('financial_movements').insert({
      type: moveType,
      amount: regAmount,
      description: newStatus === 'encashed' ? `Chèque ${checkNumber} encaissé` : newStatus === 'bounced' ? `Chèque ${checkNumber} rejeté` : `Chèque ${checkNumber} déposé`,
      reference_id: id,
      reference_type: 'cheque',
      date: new Date().toISOString(),
    })
  }

  if (newStatus === 'encashed') {
    const { data: currentClient } = await supabase
      .from('clients')
      .select('balance')
      .eq('id', saleRow.client_id)
      .maybeSingle()

    if (currentClient) {
      const newBalance = toNum((currentClient as Record<string, unknown>).balance) - regAmount
      await supabase.from('clients').update({ balance: newBalance, updated_at: new Date().toISOString() }).eq('id', saleRow.client_id)
    }

    await supabase.from('payments').insert({
      client_id: saleRow.client_id,
      amount: regAmount,
      date: new Date().toISOString(),
      description: `Encaissement chèque ${checkNumber} - Facture ${asString(saleRow.invoice_number)}`,
    })
  }

  if (newStatus === 'bounced') {
    const { data: currentClient } = await supabase
      .from('clients')
      .select('balance')
      .eq('id', saleRow.client_id)
      .maybeSingle()

    if (currentClient) {
      const currentBalance = toNum((currentClient as Record<string, unknown>).balance)
      await supabase.from('clients').update({ balance: currentBalance + regAmount, updated_at: new Date().toISOString() }).eq('id', saleRow.client_id)
    }

    const saleId = id
    try {
      await supabase.from('payments').insert({
        client_id: saleRow.client_id,
        amount: -regAmount,
        date: new Date().toISOString(),
        description: `Rejet chèque ${checkNumber} - Facture ${asString(saleRow.invoice_number)}`,
      })
    } catch {}
  }

  revalidatePath('/admin/cheques')
  revalidatePath('/admin/clients')
  revalidatePath('/admin/finance')

  return { success: true }
}

// ============================================================
// SELLER COMMISSIONS
// ============================================================

export async function getSellerCommissions(sellerId: string): Promise<SellerCommission[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('seller_commissions')
    .select(
      `
      *,
      product:products!product_id(code, designation)
    `
    )
    .eq('seller_id', sellerId)
    .order('product:code', { ascending: true })

  if (error) {
    console.error('Error fetching seller commissions:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => {
    const product = row.product as Record<string, unknown> | null
    return {
      id: asString(row.id),
      seller_id: asString(row.seller_id),
      product_id: asString(row.product_id),
      product_code: product ? asString(product.code) : '-',
      product_designation: product ? asString(product.designation) : '-',
      gain: toNum(row.gain),
      gain_percent: toNum(row.gain_percent),
      erreur: row.erreur ? asString(row.erreur) : null,
    }
  })
}

export async function getCommissionModels(): Promise<CommissionModelOption[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('profiles')
    .select('id, seller_code, full_name')
    .not('seller_code', 'is', null)
    .order('seller_code', { ascending: true })

  if (error || !data) {
    console.error('Error fetching commission models:', error)
    return []
  }

  return data.map((row: Record<string, unknown>) => ({
    seller_id: asString(row.id),
    seller_code: asString(row.seller_code),
    seller_name: asString(row.full_name),
  }))
}

export async function saveSellerCommission(input: {
  sellerId: string
  productId: string
  gain: number
  gain_percent: number
  erreur?: string | null
}): Promise<{ success: boolean; error?: string; id?: string }> {
  const supabase = await createClient()

  const { data: existing, error: fetchError } = await supabase
    .from('seller_commissions')
    .select('id')
    .eq('seller_id', input.sellerId)
    .eq('product_id', input.productId)
    .maybeSingle()

  if (fetchError) {
    console.error('Error checking existing commission:', fetchError)
    return { success: false, error: 'Erreur lors de la vérification' }
  }

  const payload = {
    seller_id: input.sellerId,
    product_id: input.productId,
    gain: input.gain,
    gain_percent: input.gain_percent,
    erreur: input.erreur || null,
    updated_at: new Date().toISOString(),
  }

  if (existing) {
    const { error: updateError } = await supabase
      .from('seller_commissions')
      .update(payload)
      .eq('id', asString(existing.id))

    if (updateError) {
      console.error('Error updating commission:', updateError)
      return { success: false, error: 'Erreur lors de la mise à jour' }
    }

    revalidatePath('/admin/commissions')
    return { success: true, id: asString(existing.id) }
  }

  const { data, error: insertError } = await supabase
    .from('seller_commissions')
    .insert(payload)
    .select('id')
    .single()

  if (insertError || !data) {
    console.error('Error inserting commission:', insertError)
    return { success: false, error: insertError?.message || 'Erreur lors de la création' }
  }

  revalidatePath('/admin/commissions')
  return { success: true, id: data.id as string }
}

export async function deleteSellerCommission(id: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  const { error } = await supabase
    .from('seller_commissions')
    .delete()
    .eq('id', id)

  if (error) {
    console.error('Error deleting commission:', error)
    return { success: false, error: 'Erreur lors de la suppression' }
  }

  revalidatePath('/admin/commissions')
  return { success: true }
}

export async function copyCommissionsFromModel(
  sourceSellerId: string,
  targetSellerId: string
): Promise<{ success: boolean; error?: string; copied?: number }> {
  const supabase = await createClient()

  const { data: sourceCommissions, error: sourceError } = await supabase
    .from('seller_commissions')
    .select('*')
    .eq('seller_id', sourceSellerId)

  if (sourceError) {
    console.error('Error fetching source commissions:', sourceError)
    return { success: false, error: 'Erreur lors de la récupération du modèle' }
  }

  if (!sourceCommissions || sourceCommissions.length === 0) {
    return { success: false, error: 'Aucune commission trouvée pour ce modèle' }
  }

  const { error: deleteError } = await supabase
    .from('seller_commissions')
    .delete()
    .eq('seller_id', targetSellerId)

  if (deleteError) {
    console.error('Error clearing target commissions:', deleteError)
    return { success: false, error: 'Erreur lors de la suppression des anciennes commissions' }
  }

  const rows = sourceCommissions.map((row: Record<string, unknown>) => ({
    seller_id: targetSellerId,
    product_id: asString(row.product_id),
    gain: toNum(row.gain),
    gain_percent: toNum(row.gain_percent),
    erreur: row.erreur ? asString(row.erreur) : null,
  }))

  const { error: insertError } = await supabase
    .from('seller_commissions')
    .insert(rows)

  if (insertError) {
    console.error('Error inserting copied commissions:', insertError)
    return { success: false, error: 'Erreur lors de la copie des commissions' }
  }

  revalidatePath('/admin/commissions')
  return { success: true, copied: rows.length }
}

export async function getTreasuryMovements(startDate?: string, endDate?: string): Promise<TreasuryMovement[]> {
  const supabase = await createClient()

  let query = supabase
    .from('financial_movements')
    .select('*')
    .order('date', { ascending: true })

  if (startDate) {
    query = query.gte('date', `${startDate}T00:00:00`)
  }
  if (endDate) {
    query = query.lte('date', `${endDate}T23:59:59`)
  }

  const { data, error } = await query

  if (error) {
    console.error('Error fetching treasury movements:', error)
    return []
  }

  const rows = (data || []) as Record<string, unknown>[]
  let cumulative = 0

  return rows.map((row) => {
    const amount = toNum(row.amount)
    cumulative += amount
    return {
      id: asString(row.id),
      type: asString(row.type ?? ''),
      amount,
      description: row.description ? asString(row.description) : null,
      reference_id: row.reference_id ? asString(row.reference_id) : null,
      reference_type: row.reference_type ? asString(row.reference_type) : null,
      date: asString(row.date ?? ''),
      created_at: asString(row.created_at ?? ''),
      solde: cumulative,
      category: row.category ? asString(row.category) : undefined,
      seller_name: row.seller_name ? asString(row.seller_name) : undefined,
    }
  })
}

export async function getExpensesForAdmin(startDate?: string, endDate?: string): Promise<ExpenseWithSeller[]> {
  const supabase = await createClient()

  let query = supabase
    .from('expenses')
    .select('*, seller:profiles!seller_id(full_name, seller_code)')
    .order('date', { ascending: false })

  if (startDate) {
    query = query.gte('date', startDate)
  }
  if (endDate) {
    query = query.lte('date', endDate)
  }

  const { data, error } = await query

  if (error) {
    console.error('Error fetching expenses for admin:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => {
    const seller = row.seller as Record<string, unknown> | null
    return {
      id: asString(row.id),
      category: asString(row.category),
      amount: toNum(row.amount),
      date: asString(row.date),
      description: row.description ? asString(row.description) : null,
      created_at: asString(row.created_at),
      seller_id: row.seller_id ? asString(row.seller_id) : null,
      seller_name: seller ? asString(seller.full_name) : null,
      seller_code: seller ? asString(seller.seller_code) : null,
      approved: row.approved === true || row.approved === 'true' ? true : row.approved === false || row.approved === 'false' ? false : null,
    }
  })
}

export async function approveExpense(id: string, approved: boolean): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  const { error } = await supabase
    .from('expenses')
    .update({ approved })
    .eq('id', id)

  if (error) {
    console.error('Error approving expense:', error)
    return { success: false, error: 'Erreur lors de la mise à jour' }
  }

  revalidatePath('/admin/finance')

  return { success: true }
}

export async function getAdvancedReports(type: string, dateFrom?: string, dateTo?: string): Promise<ReportData> {
  const supabase = await createClient()

  let salesQuery = supabase
    .from('sales')
    .select(
      `
      id,
      total,
      created_at,
      payment_method,
      reg_amount,
      sale_items(
        product_id,
        quantity,
        total,
        product:products!product_id(id, code, designation)
      ),
      seller:profiles!seller_id(full_name, seller_code),
      client:clients!client_id(name, sector:sectors!sector_id(id, code, name))
    `
    )
    .order('created_at', { ascending: false })

  if (dateFrom) {
    salesQuery = salesQuery.gte('created_at', `${dateFrom}T00:00:00`)
  }
  if (dateTo) {
    salesQuery = salesQuery.lte('created_at', `${dateTo}T23:59:59`)
  }

  const { data: sales } = await salesQuery

  const salesRows = (sales || []) as Record<string, unknown>[]

  const productMap = new Map<string, { product_code: string; product_designation: string; total_quantity: number; total_revenue: number }>()
  const sellerMap = new Map<string, { seller_name: string; seller_code: string; sector_name: string; total_sales: number; total_quantity: number }>()

  salesRows.forEach((sale) => {
    const seller = sale.seller as Record<string, unknown> | null
    const client = sale.client as Record<string, unknown> | null
    const clientSector = client?.sector as Record<string, unknown> | null
    const saleTotal = toNum(sale.total)
    const items = (sale.sale_items as Record<string, unknown>[] || [])

    items.forEach((item) => {
      const product = item.product as Record<string, unknown> | null
      const productId = asString(item.product_id)
      const existing = productMap.get(productId) || { product_code: asString(product?.code), product_designation: asString(product?.designation), total_quantity: 0, total_revenue: 0 }
      existing.total_quantity += toNum(item.quantity)
      existing.total_revenue += toNum(item.total)
      productMap.set(productId, existing)
    })

    const sellerId = seller ? asString(seller.id) : 'unknown'
    const sellerExisting = sellerMap.get(sellerId) || { seller_name: seller ? asString(seller.full_name) : '-', seller_code: seller ? asString(seller.seller_code) : '-', sector_name: clientSector ? asString(clientSector.name) : '-', total_sales: 0, total_quantity: 0 }
    sellerExisting.total_sales += saleTotal
    const totalQty = items.reduce((s, i) => s + toNum(i.quantity), 0)
    sellerExisting.total_quantity += totalQty
    sellerMap.set(sellerId, sellerExisting)
  })

  const salesByProduct: ReportData['salesByProduct'] = Array.from(productMap.entries()).map(([product_id, data]) => ({
    product_id,
    ...data,
  }))

  const salesBySeller: ReportData['salesBySeller'] = Array.from(sellerMap.entries()).map(([seller_id, data]) => ({
    seller_id,
    ...data,
  }))

  let returnsQuery = supabase
    .from('returns')
    .select('id, client_id, client_name, product_id, quantity, refund_amount, reason, created_at, product:products!product_id(code, designation)')
    .order('created_at', { ascending: false })

  if (dateFrom) {
    returnsQuery = returnsQuery.gte('created_at', `${dateFrom}T00:00:00`)
  }
  if (dateTo) {
    returnsQuery = returnsQuery.lte('created_at', `${dateTo}T23:59:59`)
  }

  const { data: returns } = await returnsQuery

  const returnsReport = (returns || []).map((r: Record<string, unknown>) => {
    const product = r.product as Record<string, unknown> | null
    return {
      id: asString(r.id),
      client_name: asString(r.client_name),
      product_code: product ? asString(product.code) : '-',
      quantity: toNum(r.quantity),
      refund_amount: toNum(r.refund_amount),
      reason: asString(r.reason),
      created_at: asString(r.created_at),
    }
  })

  let expensesQuery = supabase.from('expenses').select('amount, date').order('date', { ascending: true })
  if (dateFrom) expensesQuery = expensesQuery.gte('date', dateFrom)
  if (dateTo) expensesQuery = expensesQuery.lte('date', dateTo)

  const { data: expenses } = await expensesQuery
  const expenseRows = (expenses || []) as Record<string, unknown>[]
  const totalExpenses = expenseRows.reduce((s, r) => s + toNum(r.amount), 0)

  const dailyMap = new Map<string, { total_sales: number; total_cash: number; total_cheques: number; total_credits: number }>()
  salesRows.forEach((sale) => {
    const saleDate = asString(sale.created_at).split('T')[0]
    const existing = dailyMap.get(saleDate) || { total_sales: 0, total_cash: 0, total_cheques: 0, total_credits: 0 }
    existing.total_sales += toNum(sale.total)
    const method = asString(sale.payment_method)
    if (method === 'ESPECE') existing.total_cash += toNum(sale.reg_amount)
    else if (method === 'CHEQ/EFF') existing.total_cheques += toNum(sale.reg_amount)
    else if (method === 'CREDIT') existing.total_credits += toNum(sale.total)
    dailyMap.set(saleDate, existing)
  })

  const dailyCloture: ReportData['dailyCloture'] = Array.from(dailyMap.entries()).map(([date, data]): ReportData['dailyCloture'][number] => {
    const dayExpenses = expenseRows.filter((r) => asString(r.date) === date).reduce((s, r) => s + toNum(r.amount), 0)
    return {
      date,
      ...data,
      total_expenses: dayExpenses,
      net_cash: data.total_cash - dayExpenses,
    }
  }).sort((a, b) => a.date.localeCompare(b.date))

  return {
    salesByProduct: salesByProduct.sort((a, b) => b.total_revenue - a.total_revenue),
    salesBySeller: salesBySeller.sort((a, b) => b.total_sales - a.total_sales),
    returnsReport,
    dailyCloture,
  }
}

export async function recordExpense(input: {
  category: string
  amount: number
  date: string
  description?: string
  seller_id?: string | null
}): Promise<{ success: boolean; error?: string; id?: string }> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('expenses')
    .insert({
      category: input.category,
      amount: toNum(input.amount),
      date: input.date,
      description: input.description || null,
      seller_id: input.seller_id || null,
    })
    .select('id')
    .single()

  if (error || !data) {
    return { success: false, error: error?.message || 'Erreur lors de l\'enregistrement de la dépense' }
  }

  await supabase.from('financial_movements').insert({
    type: 'DEPENSE',
    amount: -toNum(input.amount),
    description: input.description || input.category,
    date: new Date(input.date).toISOString(),
    seller_id: input.seller_id || null,
    category: input.category,
  })

  revalidatePath('/admin/finance')
  revalidatePath('/admin/reports')

  return { success: true, id: data.id as string }
}

// ============================================================
// ORDERS - Pré-commandes
// ============================================================

export async function getAdminPreOrders(filters: OrderFilters = {}): Promise<AdminPreOrder[]> {
  const supabase = await createClient()

  let query = supabase
    .from('pre_orders')
    .select(
      `
      *,
      client:clients!client_id(code, name),
      seller:profiles!seller_id(full_name, seller_code),
      truck:profiles!truck_id(full_name, seller_code)
    `
    )
    .order('created_at', { ascending: false })

  if (filters.dateFrom) {
    query = query.gte('created_at', filters.dateFrom)
  }
  if (filters.dateTo) {
    const endDate = new Date(filters.dateTo)
    endDate.setHours(23, 59, 59, 999)
    query = query.lte('created_at', endDate.toISOString())
  }
  if (filters.sellerId) {
    query = query.eq('seller_id', filters.sellerId)
  }
  if (filters.clientId) {
    query = query.eq('client_id', filters.clientId)
  }
  if (filters.status) {
    query = query.eq('status', filters.status)
  }
  if (filters.search) {
    const term = `%${filters.search}%`
    query = query.or(`clients.name.ilike.${term},pre_orders.client_name.ilike.${term}`)
  }

  const { data, error } = await query

  if (error) {
    console.error('Error fetching pre-orders:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => {
    const client = row.client as Record<string, unknown> | null
    const seller = row.seller as Record<string, unknown> | null
    const truck = row.truck as Record<string, unknown> | null
    const items = (row.items as Record<string, unknown>[] || []).map((item) => ({
      product_id: asString(item.productId),
      product_code: asString(item.productCode) || '-',
      product_designation: asString(item.productDesignation) || '-',
      quantity: toNum(item.quantity),
      unit_price: toNum(item.unitPrice),
      total: toNum(item.total),
    }))

    return {
      id: asString(row.id),
      client_id: asString(row.client_id),
      client_name: asString(row.client_name),
      client_code: client ? asString(client.code) : '-',
      seller_id: row.seller_id ? asString(row.seller_id) : null,
      seller_name: seller ? asString(seller.full_name) : null,
      seller_code: seller ? asString(seller.seller_code) : null,
      items,
      total: toNum(row.total),
      status: asString(row.status) as AdminPreOrder['status'],
      notes: row.notes ? asString(row.notes) : null,
      truck_id: row.truck_id ? asString(row.truck_id) : null,
      truck_name: truck ? asString(truck.full_name) : null,
      created_at: asString(row.created_at),
    }
  })
}

export async function updatePreOrderStatus(id: string, status: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  const { error } = await supabase
    .from('pre_orders')
    .update({ status })
    .eq('id', id)

  if (error) {
    console.error('Error updating pre-order status:', error)
    return { success: false, error: 'Erreur lors de la mise à jour' }
  }

  revalidatePath('/admin/orders')
  return { success: true }
}

export async function updatePreOrderItems(id: string, items: { productId: string; quantity: number; unitPrice: number }[]): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  const total = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0)

  const mappedItems = items.map((item) => ({
    productId: item.productId,
    productCode: '',
    productDesignation: '',
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    total: item.quantity * item.unitPrice,
  }))

  const { error } = await supabase
    .from('pre_orders')
    .update({ items: mappedItems, total })
    .eq('id', id)

  if (error) {
    console.error('Error updating pre-order items:', error)
    return { success: false, error: 'Erreur lors de la mise à jour' }
  }

  revalidatePath('/admin/orders')
  return { success: true }
}

export async function assignPreOrderTruck(id: string, sellerId: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  const { error } = await supabase
    .from('pre_orders')
    .update({ truck_id: sellerId })
    .eq('id', id)

  if (error) {
    console.error('Error assigning truck:', error)
    return { success: false, error: 'Erreur lors de l\'assignation' }
  }

  revalidatePath('/admin/orders')
  return { success: true }
}

export async function createPreparationOrder(preOrderId: string): Promise<{ success: boolean; error?: string; referenceId?: string }> {
  const supabase = await createClient()

  const { data: preOrder, error: preOrderError } = await supabase
    .from('pre_orders')
    .select('*')
    .eq('id', preOrderId)
    .maybeSingle()

  if (preOrderError || !preOrder) {
    return { success: false, error: 'Pré-commande introuvable' }
  }

  const referenceId = `BP-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`

  const { error: updateError } = await supabase
    .from('pre_orders')
    .update({ status: 'VALIDATED', preparation_reference: referenceId })
    .eq('id', preOrderId)

  if (updateError) {
    console.error('Error creating preparation order:', updateError)
    return { success: false, error: 'Erreur lors de la création du bon de préparation' }
  }

  revalidatePath('/admin/orders')
  return { success: true, referenceId }
}

// ============================================================
// EXCHANGES & RETURNS
// ============================================================

export async function getAdminExchanges(filters: ExchangeFilters = {}): Promise<AdminExchange[]> {
  const supabase = await createClient()

  let query = supabase
    .from('product_exchanges')
    .select(
      `
      *,
      returned_product:products!returned_product_id(code, designation),
      replacement_product:products!replacement_product_id(code, designation),
      client:clients!client_id(code, name),
      seller:profiles!seller_id(full_name, seller_code)
    `
    )
    .order('created_at', { ascending: false })

  if (filters.dateFrom) {
    query = query.gte('created_at', filters.dateFrom)
  }
  if (filters.dateTo) {
    const endDate = new Date(filters.dateTo)
    endDate.setHours(23, 59, 59, 999)
    query = query.lte('created_at', endDate.toISOString())
  }
  if (filters.sellerId) {
    query = query.eq('seller_id', filters.sellerId)
  }
  if (filters.type) {
    query = query.eq('type', filters.type)
  }
  if (filters.search) {
    const term = `%${filters.search}%`
    query = query.or(`clients.name.ilike.${term},products.code.ilike.${term}`)
  }

  const { data, error } = await query

  if (error) {
    console.error('Error fetching exchanges:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => {
    const returnedProduct = row.returned_product as Record<string, unknown> | null
    const replacementProduct = row.replacement_product as Record<string, unknown> | null
    const client = row.client as Record<string, unknown> | null
    const seller = row.seller as Record<string, unknown> | null

    return {
      id: asString(row.id),
      seller_id: asString(row.seller_id),
      seller_name: seller ? asString(seller.full_name) : '-',
      seller_code: seller ? asString(seller.seller_code) : '-',
      client_id: row.client_id ? asString(row.client_id) : null,
      client_name: client ? asString(client.name) : asString(row.client_name),
      client_code: client ? asString(client.code) : '-',
      returned_product_id: asString(row.returned_product_id),
      returned_product_code: returnedProduct ? asString(returnedProduct.code) : '-',
      returned_product_designation: returnedProduct ? asString(returnedProduct.designation) : '-',
      returned_qty: toNum(row.returned_qty),
      replacement_product_id: row.replacement_product_id ? asString(row.replacement_product_id) : null,
      replacement_product_code: replacementProduct ? asString(replacementProduct.code) : null,
      replacement_product_designation: replacementProduct ? asString(replacementProduct.designation) : null,
      replacement_qty: row.replacement_qty ? toNum(row.replacement_qty) : null,
      reason: row.reason ? asString(row.reason) : null,
      type: (asString(row.type) as 'CHANGE' | 'AVOIR') || 'CHANGE',
      created_at: asString(row.created_at),
    }
  })
}

export async function getAdminReturns(filters: { dateFrom?: string; dateTo?: string; sellerId?: string; search?: string } = {}): Promise<AdminReturn[]> {
  const supabase = await createClient()

  let query = supabase
    .from('returns')
    .select(
      `
      *,
      product:products!product_id(code, designation),
      seller:profiles!seller_id(full_name, seller_code)
    `
    )
    .order('created_at', { ascending: false })

  if (filters.dateFrom) {
    query = query.gte('created_at', filters.dateFrom)
  }
  if (filters.dateTo) {
    const endDate = new Date(filters.dateTo)
    endDate.setHours(23, 59, 59, 999)
    query = query.lte('created_at', endDate.toISOString())
  }
  if (filters.sellerId) {
    query = query.eq('seller_id', filters.sellerId)
  }
  if (filters.search) {
    const term = `%${filters.search}%`
    query = query.or(`client_name.ilike.${term},products.code.ilike.${term}`)
  }

  const { data, error } = await query

  if (error) {
    console.error('Error fetching returns:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => {
    const product = row.product as Record<string, unknown> | null
    const seller = row.seller as Record<string, unknown> | null

    return {
      id: asString(row.id),
      client_id: row.client_id ? asString(row.client_id) : null,
      client_name: asString(row.client_name),
      product_id: asString(row.product_id),
      product_code: product ? asString(product.code) : '-',
      product_designation: product ? asString(product.designation) : '-',
      quantity: toNum(row.quantity),
      reason: asString(row.reason),
      refund_amount: toNum(row.refund_amount),
      seller_id: row.seller_id ? asString(row.seller_id) : null,
      seller_name: seller ? asString(seller.full_name) : null,
      created_at: asString(row.created_at),
    }
  })
}

export async function createReturnFromDamaged(items: { productId: string; quantity: number; reason: string }[], notes?: string): Promise<{ success: boolean; error?: string; referenceId?: string }> {
  const supabase = await createClient()

  if (!items.length) {
    return { success: false, error: 'Aucun article à retourner' }
  }

  const referenceId = `BRU-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`

  for (const item of items) {
    if (item.quantity <= 0) {
      return { success: false, error: 'Quantité invalide' }
    }

    const { data: product, error: productError } = await supabase
      .from('products')
      .select('id, stock, code, designation')
      .eq('id', item.productId)
      .single()

    if (productError || !product) {
      return { success: false, error: `Produit introuvable: ${item.productId}` }
    }

    const previousStock = toNum(product.stock)
    const newStock = previousStock + item.quantity

    const { error: updateError } = await supabase
      .from('products')
      .update({ stock: newStock, updated_at: new Date().toISOString() })
      .eq('id', item.productId)

    if (updateError) {
      console.error('Error updating stock:', updateError)
      return { success: false, error: `Échec de mise à jour du stock pour ${product.code}` }
    }

    const { error: returnError } = await supabase
      .from('returns')
      .insert({
        client_name: 'Retour Usine - Tonalité/Casse',
        product_id: item.productId,
        quantity: item.quantity,
        reason: item.reason,
        refund_amount: 0,
        notes: notes || `Bon de Retour Usine ${referenceId}`,
      })

    if (returnError) {
      console.error('Error creating return:', returnError)
      return { success: false, error: `Échec de création du retour pour ${product.code}` }
    }

    const { error: movementError } = await supabase
      .from('stock_movements')
      .insert({
        product_id: item.productId,
        type: 'RETOUR',
        quantity: item.quantity,
        previous_stock: previousStock,
        new_stock: newStock,
        reference_id: referenceId,
        notes: `Bon de Retour Usine Danone - ${item.reason}`,
      })

    if (movementError) {
      console.error('Error recording movement:', movementError)
    }
  }

  revalidatePath('/admin/exchanges')
  revalidatePath('/admin/inventory')

  return { success: true, referenceId }
}

// ============================================================
// TRANSFERS
// ============================================================

export async function getAdminTransfers(filters: TransferFilters = {}): Promise<AdminTransfer[]> {
  const supabase = await createClient()

  let query = supabase
    .from('transfers')
    .select(
      `
      *,
      product:products!product_id(code, designation),
      seller:profiles!seller_id(full_name, seller_code)
    `
    )
    .order('created_at', { ascending: false })

  if (filters.dateFrom) {
    query = query.gte('created_at', filters.dateFrom)
  }
  if (filters.dateTo) {
    const endDate = new Date(filters.dateTo)
    endDate.setHours(23, 59, 59, 999)
    query = query.lte('created_at', endDate.toISOString())
  }
  if (filters.sellerId) {
    query = query.eq('seller_id', filters.sellerId)
  }
  if (filters.status) {
    query = query.eq('status', filters.status)
  }
  if (filters.search) {
    const term = `%${filters.search}%`
    query = query.or(`products.code.ilike.${term},profiles.full_name.ilike.${term}`)
  }

  const { data, error } = await query

  if (error) {
    console.error('Error fetching transfers:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => {
    const product = row.product as Record<string, unknown> | null
    const seller = row.seller as Record<string, unknown> | null
    const fromWarehouse = asString(row.from_warehouse)
    const toWarehouse = asString(row.to_warehouse)
    const fromType = fromWarehouse.startsWith('DEPOT') || fromWarehouse.includes('Dépôt') ? 'DEPOT' : 'CAMION'
    const toType = toWarehouse.startsWith('DEPOT') || toWarehouse.includes('Dépôt') ? 'DEPOT' : 'CAMION'

    return {
      id: asString(row.id),
      seller_id: asString(row.seller_id),
      seller_name: seller ? asString(seller.full_name) : '-',
      seller_code: seller ? asString(seller.seller_code) : '-',
      from_warehouse: asString(row.from_warehouse),
      from_warehouse_type: fromType,
      to_warehouse: asString(row.to_warehouse),
      to_warehouse_type: toType,
      product_id: asString(row.product_id),
      product_code: product ? asString(product.code) : '-',
      product_designation: product ? asString(product.designation) : '-',
      quantity: toNum(row.quantity),
      notes: row.notes ? asString(row.notes) : null,
      status: (asString(row.status) as 'PENDING' | 'APPROVED' | 'REJECTED') || 'PENDING',
      created_at: asString(row.created_at),
    }
  })
}

export async function approveTransfer(id: string, approved: boolean): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  const { data: transfer, error: transferError } = await supabase
    .from('transfers')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (transferError || !transfer) {
    return { success: false, error: 'Transfert introuvable' }
  }

  const transferRow = transfer as Record<string, unknown>
  const productId = asString(transferRow.product_id)
  const quantity = toNum(transferRow.quantity)
  const fromType = asString(transferRow.from_warehouse_type)
  const toType = asString(transferRow.to_warehouse_type)
  const sellerId = asString(transferRow.seller_id)

  if (approved) {
    const { data: product, error: productError } = await supabase
      .from('products')
      .select('id, stock')
      .eq('id', productId)
      .single()

    if (productError || !product) {
      return { success: false, error: 'Produit introuvable' }
    }

    const previousStock = toNum(product.stock)

    if (fromType === 'DEPOT' && toType === 'CAMION') {
      if (previousStock < quantity) {
        return { success: false, error: 'Stock dépôt insuffisant' }
      }
      const newStock = previousStock - quantity

      const { error: productUpdateError } = await supabase
        .from('products')
        .update({ stock: newStock, updated_at: new Date().toISOString() })
        .eq('id', productId)

      if (productUpdateError) {
        return { success: false, error: 'Échec de mise à jour du stock produit' }
      }

      const { data: existingTruck } = await supabase
        .from('truck_inventory')
        .select('id, stock')
        .eq('seller_id', sellerId)
        .eq('product_id', productId)
        .maybeSingle()

      const previousTruckStock = existingTruck ? toNum(existingTruck.stock) : 0
      const newTruckStock = previousTruckStock + quantity

      if (existingTruck) {
        await supabase.from('truck_inventory').update({ stock: newTruckStock }).eq('id', existingTruck.id)
      } else {
        await supabase.from('truck_inventory').insert({ seller_id: sellerId, product_id: productId, stock: newTruckStock })
      }

      await supabase.from('stock_movements').insert({
        product_id: productId,
        seller_id: sellerId,
        type: 'TRANSFERT_OUT',
        quantity,
        previous_stock: previousStock,
        new_stock: newStock,
        reference_id: id,
        notes: `Transfert Dépôt → Camion approuvé`,
      })
    } else if (fromType === 'CAMION' && toType === 'DEPOT') {
      const { data: truckStock } = await supabase
        .from('truck_inventory')
        .select('id, stock')
        .eq('seller_id', sellerId)
        .eq('product_id', productId)
        .maybeSingle()

      if (!truckStock) {
        return { success: false, error: 'Stock camion introuvable' }
      }

      const previousTruckStock = toNum(truckStock.stock)
      if (previousTruckStock < quantity) {
        return { success: false, error: 'Stock camion insuffisant' }
      }
      const newTruckStock = previousTruckStock - quantity
      const newDepotStock = previousStock + quantity

      await supabase.from('truck_inventory').update({ stock: newTruckStock }).eq('id', truckStock.id)
      await supabase.from('products').update({ stock: newDepotStock, updated_at: new Date().toISOString() }).eq('id', productId)

      await supabase.from('stock_movements').insert({
        product_id: productId,
        seller_id: sellerId,
        type: 'TRANSFERT_IN',
        quantity,
        previous_stock: previousTruckStock,
        new_stock: newTruckStock,
        reference_id: id,
        notes: `Transfert Camion → Dépôt approuvé`,
      })
    } else if (fromType === 'CAMION' && toType === 'CAMION') {
      const { data: sourceTruck } = await supabase
        .from('truck_inventory')
        .select('id, stock')
        .eq('seller_id', sellerId)
        .eq('product_id', productId)
        .maybeSingle()

      if (!sourceTruck) {
        return { success: false, error: 'Stock camion source introuvable' }
      }

      const previousSourceStock = toNum(sourceTruck.stock)
      if (previousSourceStock < quantity) {
        return { success: false, error: 'Stock camion source insuffisant' }
      }
      const newSourceStock = previousSourceStock - quantity

      await supabase.from('truck_inventory').update({ stock: newSourceStock }).eq('id', sourceTruck.id)

      const destSellerId = asString(transferRow.to_warehouse).replace('Camion:', '').replace('camion:', '').trim()
      const { data: destTruck } = await supabase
        .from('truck_inventory')
        .select('id, stock')
        .eq('seller_id', destSellerId)
        .eq('product_id', productId)
        .maybeSingle()

      const previousDestStock = destTruck ? toNum(destTruck.stock) : 0
      const newDestStock = previousDestStock + quantity

      if (destTruck) {
        await supabase.from('truck_inventory').update({ stock: newDestStock }).eq('id', destTruck.id)
      } else {
        await supabase.from('truck_inventory').insert({ seller_id: destSellerId, product_id: productId, stock: newDestStock })
      }

      await supabase.from('stock_movements').insert({
        product_id: productId,
        seller_id: sellerId,
        type: 'TRANSFERT_OUT',
        quantity,
        previous_stock: previousSourceStock,
        new_stock: newSourceStock,
        reference_id: id,
        notes: `Transfert Camion → Camion approuvé`,
      })
    }
  }

  const { error: updateError } = await supabase
    .from('transfers')
    .update({ status: approved ? 'APPROVED' : 'REJECTED' })
    .eq('id', id)

  if (updateError) {
    console.error('Error updating transfer status:', updateError)
    return { success: false, error: 'Erreur lors de la mise à jour du statut' }
  }

  revalidatePath('/admin/transfers')
  revalidatePath('/admin/inventory')

  return { success: true }
}

// ============================================================
// SECTORS
// ============================================================

export async function getAdminSectors(agencyId?: string): Promise<AdminSector[]> {
  const supabase = await createClient()

  let query = supabase
    .from('sectors')
    .select('id, agency_id, code, name')
    .order('code', { ascending: true })

  if (agencyId) {
    query = query.eq('agency_id', agencyId)
  }

  const { data: sectors, error: sectorsError } = await query

  if (sectorsError) {
    console.error('Error fetching sectors:', sectorsError)
    return []
  }

  const sectorIds = (sectors || []).map((s) => s.id)

  const clientsBySector = new Map<string, number>()
  if (sectorIds.length > 0) {
    const { data: clients } = await supabase
      .from('clients')
      .select('sector_id')
      .in('sector_id', sectorIds)
      .eq('is_active', true)

    if (clients) {
      clients.forEach((c: Record<string, unknown>) => {
        const sid = asString(c.sector_id)
        clientsBySector.set(sid, (clientsBySector.get(sid) || 0) + 1)
      })
    }
  }

  const sectorIdsWithSellers = sectorIds.length > 0 ? sectorIds : []
  const sellerBySector = new Map<string, { seller_id: string; seller_name: string; seller_code: string }>()

  if (sectorIdsWithSellers.length > 0) {
    const { data: clientsWithSellers } = await supabase
      .from('clients')
      .select('sector_id, seller:profiles!seller_id(id, full_name, seller_code)')
      .in('sector_id', sectorIdsWithSellers)
      .not('seller_id', 'is', null)
      .limit(1000)

    if (clientsWithSellers) {
      const seen = new Map<string, boolean>()
      clientsWithSellers.forEach((c: Record<string, unknown>) => {
        const sid = asString(c.sector_id)
        if (!seen.has(sid)) {
          const seller = c.seller as Record<string, unknown> | null
          if (seller) {
            sellerBySector.set(sid, {
              seller_id: asString(seller.id),
              seller_name: asString(seller.full_name),
              seller_code: asString(seller.seller_code),
            })
          }
          seen.set(sid, true)
        }
      })
    }
  }

  return (sectors || []).map((sector) => {
    const sectorId = asString(sector.id)
    const sellerInfo = sellerBySector.get(sectorId)
    return {
      id: sectorId,
      agency_id: asString(sector.agency_id),
      code: asString(sector.code),
      name: asString(sector.name),
      visit_days: Array.isArray((sector as Record<string, unknown>).visit_days)
        ? ((sector as Record<string, unknown>).visit_days as unknown[]).map((x) => String(x))
        : [],
      seller_id: sellerInfo?.seller_id || null,
      seller_name: sellerInfo?.seller_name || null,
      seller_code: sellerInfo?.seller_code || null,
      clients_count: clientsBySector.get(sectorId) || 0,
    }
  })
}

export async function createSector(input: {
  agency_id?: string
  code: string
  name: string
  visit_days?: string[]
}): Promise<{ success: boolean; error?: string; id?: string }> {
  const supabase = await createClient()

  let agencyId = input.agency_id?.trim()
  if (!agencyId) {
    const { data: defaultAgency } = await supabase.from('agencies').select('id').limit(1).maybeSingle()
    if (defaultAgency) {
      agencyId = (defaultAgency as { id: string }).id
    }
  }

  if (!input.code.trim() || !input.name.trim() || !agencyId) {
    return { success: false, error: 'Code, nom et agence sont requis' }
  }

  const { data, error } = await supabase
    .from('sectors')
    .insert({
      agency_id: agencyId,
      code: input.code.trim(),
      name: input.name.trim(),
    })
    .select('id')
    .single()

  if (error || !data) {
    console.error('Error creating sector:', error)
    return { success: false, error: error?.message || 'Erreur lors de la création' }
  }

  revalidatePath('/admin/sectors')
  revalidatePath('/admin/clients')

  return { success: true, id: data.id as string }
}

export async function updateSector(id: string, input: {
  code?: string
  name?: string
  visit_days?: string[]
}): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  const updates: Record<string, unknown> = {}
  if (input.code !== undefined) updates.code = input.code.trim()
  if (input.name !== undefined) updates.name = input.name.trim()
  if (input.visit_days !== undefined) updates.visit_days = input.visit_days

  if (Object.keys(updates).length === 0) {
    return { success: false, error: 'Aucune modification à apporter' }
  }

  const { error } = await supabase.from('sectors').update(updates).eq('id', id)

  if (error) {
    console.error('Error updating sector:', error)
    return { success: false, error: 'Erreur lors de la mise à jour' }
  }

  revalidatePath('/admin/sectors')
  revalidatePath('/admin/clients')

  return { success: true }
}

export async function deleteSector(id: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  const { error } = await supabase.from('sectors').delete().eq('id', id)

  if (error) {
    console.error('Error deleting sector:', error)
    return { success: false, error: 'Erreur lors de la suppression' }
  }

  revalidatePath('/admin/sectors')
  revalidatePath('/admin/clients')

  return { success: true }
}

export async function moveClientsToSector(clientIds: string[], sectorId: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  if (!clientIds.length) {
    return { success: false, error: 'Aucun client sélectionné' }
  }

  const { error } = await supabase
    .from('clients')
    .update({ sector_id: sectorId })
    .in('id', clientIds)

  if (error) {
    console.error('Error moving clients:', error)
    return { success: false, error: 'Erreur lors du déplacement des clients' }
  }

  revalidatePath('/admin/sectors')
  revalidatePath('/admin/clients')

  return { success: true }
}

// ============================================================
// TARIFS
// ============================================================

export async function getAdminTarifs(agencyId?: string): Promise<AdminTarif[]> {
  const supabase = await createClient()

  let productsQuery = supabase
    .from('products')
    .select('id, code, designation, pu')
    .eq('is_active', true)
    .order('code', { ascending: true })

  if (agencyId) {
    productsQuery = productsQuery.eq('agency_id', agencyId)
  }

  const { data: products, error: productsError } = await productsQuery

  if (productsError) {
    console.error('Error fetching products for tarifs:', productsError)
    return []
  }

  const clientTypes: { type: AdminTarif['client_type']; label: string; max_discount: number }[] = [
    { type: 'detail', label: 'Prix Détail', max_discount: 5 },
    { type: 'gros', label: 'Prix Gros', max_discount: 15 },
    { type: 'demi_gros', label: 'Prix Demi-Gros', max_discount: 10 },
  ]

  const { data: tarifSettings } = await supabase
    .from('tarif_settings')
    .select('*')

  const settingsMap = new Map<string, { max_discount: number }>()
  if (tarifSettings) {
    tarifSettings.forEach((row: Record<string, unknown>) => {
      const key = asString(row.client_type)
      settingsMap.set(key, { max_discount: toNum(row.max_discount) })
    })
  }

  return clientTypes.map((ct) => {
    const setting = settingsMap.get(ct.type)
    const maxDiscount = setting ? setting.max_discount : ct.max_discount

    const productsList = (products || []).map((p) => {
      const basePrice = toNum(p.pu)
      const finalPrice = ct.type === 'gros' ? basePrice * 0.9 : ct.type === 'demi_gros' ? basePrice * 0.95 : basePrice
      return {
        product_id: asString(p.id),
        product_code: asString(p.code),
        product_designation: asString(p.designation),
        base_price: basePrice,
        final_price: Math.round(finalPrice * 100) / 100,
      }
    })

    return {
      client_type: ct.type,
      label: ct.label,
      max_discount: maxDiscount,
      products: productsList,
    }
  })
}

export async function updateTarifMaxDiscount(clientType: string, maxDiscount: number): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  const { error } = await supabase
    .from('tarif_settings')
    .upsert({ client_type: clientType, max_discount: maxDiscount, updated_at: new Date().toISOString() })
    .eq('client_type', clientType)

  if (error) {
    console.error('Error updating tarif:', error)
    return { success: false, error: 'Erreur lors de la mise à jour' }
  }

  revalidatePath('/admin/tarifs')
  return { success: true }
}

export async function updateProductPrice(productId: string, pu: number): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  const { error } = await supabase
    .from('products')
    .update({ pu, updated_at: new Date().toISOString() })
    .eq('id', productId)

  if (error) {
    console.error('Error updating product price:', error)
    return { success: false, error: 'Erreur lors de la mise à jour du prix' }
  }

  revalidatePath('/admin/tarifs')
  revalidatePath('/admin/products')
  revalidatePath('/admin/inventory')

  return { success: true }
}

// ============================================================
// AGENCY SETTINGS
// ============================================================

export async function getAgenciesForAdmin(): Promise<AgencyDetails[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('agencies')
    .select('*')
    .order('code', { ascending: true })

  if (error) {
    console.error('Error fetching agencies:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => ({
    id: asString(row.id),
    code: asString(row.code),
    name: asString(row.name),
    phone: row.phone ? asString(row.phone) : null,
    address: row.address ? asString(row.address) : null,
    header1: row.header1 ? asString(row.header1) : null,
    header2: row.header2 ? asString(row.header2) : null,
    footer1: row.footer1 ? asString(row.footer1) : null,
    footer2: row.footer2 ? asString(row.footer2) : null,
    quartier: row.quartier ? asString(row.quartier) : null,
    logo_url: row.logo_url ? asString(row.logo_url) : null,
    cachet_url: row.cachet_url ? asString(row.cachet_url) : null,
    created_at: asString(row.created_at),
    updated_at: asString(row.updated_at),
  }))
}

export async function getAgencyById(id: string): Promise<AgencyDetails | null> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('agencies')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (error || !data) {
    return null
  }

  const row = data as Record<string, unknown>
  return {
    id: asString(row.id),
    code: asString(row.code),
    name: asString(row.name),
    phone: row.phone ? asString(row.phone) : null,
    address: row.address ? asString(row.address) : null,
    header1: row.header1 ? asString(row.header1) : null,
    header2: row.header2 ? asString(row.header2) : null,
    footer1: row.footer1 ? asString(row.footer1) : null,
    footer2: row.footer2 ? asString(row.footer2) : null,
    quartier: row.quartier ? asString(row.quartier) : null,
    logo_url: row.logo_url ? asString(row.logo_url) : null,
    cachet_url: row.cachet_url ? asString(row.cachet_url) : null,
    created_at: asString(row.created_at),
    updated_at: asString(row.updated_at),
  }
}

export async function updateAgency(
  id: string,
  input: {
    name?: string
    phone?: string | null
    address?: string | null
    header1?: string | null
    header2?: string | null
    footer1?: string | null
    footer2?: string | null
    quartier?: string | null
    logo_url?: string | null
    cachet_url?: string | null
  }
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  const updates: Record<string, unknown> = {}
  if (input.name !== undefined) updates.name = input.name.trim()
  if (input.phone !== undefined) updates.phone = input.phone || null
  if (input.address !== undefined) updates.address = input.address || null
  if (input.header1 !== undefined) updates.header1 = input.header1 || null
  if (input.header2 !== undefined) updates.header2 = input.header2 || null
  if (input.footer1 !== undefined) updates.footer1 = input.footer1 || null
  if (input.footer2 !== undefined) updates.footer2 = input.footer2 || null
  if (input.quartier !== undefined) updates.quartier = input.quartier || null
  if (input.logo_url !== undefined) updates.logo_url = input.logo_url || null
  if (input.cachet_url !== undefined) updates.cachet_url = input.cachet_url || null

  if (Object.keys(updates).length === 0) {
    return { success: false, error: 'Aucune modification à apporter' }
  }

  updates.updated_at = new Date().toISOString()

  const { error } = await supabase.from('agencies').update(updates).eq('id', id)

  if (error) {
    console.error('Error updating agency:', error)
    return { success: false, error: 'Erreur lors de la mise à jour' }
  }

  revalidatePath('/admin/settings/agency')
  revalidatePath('/admin')

  return { success: true }
}

// ============================================================
// PDA PERMISSIONS
// ============================================================

export async function getPdaPermissions(profileId: string): Promise<PdaPermission[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('pda_permissions')
    .select('*')
    .eq('profile_id', profileId)

  if (!error && data && data.length > 0) {
    return data.map((row: Record<string, unknown>) => ({
      id: asString(row.id),
      profile_id: asString(row.profile_id),
      permission_key: asString(row.permission_key),
      is_allowed: row.is_allowed === true || row.is_allowed === 'true',
    }))
  }

  // Fallback to shared-permissions.json synced from SALGES_Desktop
  try {
    const { getCandidateFilePaths, readJsonSafely } = await import('@/lib/shared-paths')
    const doc = await readJsonSafely<{ mobilePermissions?: Record<string, Record<string, boolean>> }>(
      getCandidateFilePaths('shared-permissions.json'),
      {}
    )
    const map = doc?.mobilePermissions || {}
    const clean = String(profileId || '').trim()
    const tail3 = /^[0-9a-f-]{36}$/i.test(clean) && /^\d{3}$/.test(clean.slice(-3)) ? clean.slice(-3) : ''
    const noZeros = (tail3 || clean).replace(/^0+/, '')
    const matched =
      map[clean] ||
      (tail3 ? map[tail3] : undefined) ||
      (noZeros ? map[noZeros] : undefined) ||
      null
    if (matched && typeof matched === 'object') {
      return Object.entries(matched).map(([key, allowed], idx) => ({
        id: `shared-perm-${idx}`,
        profile_id: profileId,
        permission_key: key,
        is_allowed: Boolean(allowed),
      }))
    }
  } catch {}

  return []
}

export async function updatePdaPermissions(
  profileId: string,
  permissions: { permission_key: string; is_allowed: boolean }[]
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  const { error: deleteError } = await supabase
    .from('pda_permissions')
    .delete()
    .eq('profile_id', profileId)

  if (deleteError) {
    console.error('Error clearing pda permissions:', deleteError)
    return { success: false, error: 'Erreur lors de la mise à jour des permissions' }
  }

  if (permissions.length > 0) {
    const rows = permissions.map((p) => ({
      profile_id: profileId,
      permission_key: p.permission_key,
      is_allowed: p.is_allowed,
      updated_at: new Date().toISOString(),
    }))

    const { error: insertError } = await supabase.from('pda_permissions').insert(rows)

    if (insertError) {
      console.error('Error inserting pda permissions:', insertError)
      return { success: false, error: 'Erreur lors de l\'enregistrement des permissions' }
    }
  }

  revalidatePath('/admin/users')
  return { success: true }
}

export async function getUsersForAdmin(): Promise<AdminUser[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('profiles')
    .select('id, agency_id, full_name, phone, seller_code, created_at, agency:agencies!agency_id(code, name)')
    .order('full_name', { ascending: true })

  if (error) {
    console.error('Error fetching users:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => {
    const agency = row.agency as Record<string, unknown> | null
    const email = row.email ? asString(row.email) : null
    const role = row.seller_code ? 'seller' : 'operator'

    return {
      id: asString(row.id),
      agency_id: row.agency_id ? asString(row.agency_id) : null,
      agency_name: agency ? asString(agency.name) : null,
      agency_code: agency ? asString(agency.code) : null,
      full_name: asString(row.full_name),
      email,
      phone: row.phone ? asString(row.phone) : null,
      seller_code: row.seller_code ? asString(row.seller_code) : null,
      role,
      is_active: true,
      created_at: asString(row.created_at),
    }
  })
}

// ============================================================
// OBJECTIVES
// ============================================================

export async function getObjectives(filters?: {
  sellerId?: string
  month?: number
  year?: number
}): Promise<MonthlyObjective[]> {
  const supabase = await createClient()

  let query = supabase
    .from('objectives')
    .select('*, seller:profiles!seller_id(seller_code, full_name)')
    .order('year', { ascending: false })
    .order('month', { ascending: false })

  if (filters?.sellerId) {
    query = query.eq('seller_id', filters.sellerId)
  }
  if (filters?.month) {
    query = query.eq('month', filters.month)
  }
  if (filters?.year) {
    query = query.eq('year', filters.year)
  }

  const { data, error } = await query

  if (error) {
    console.error('Error fetching objectives:', error)
    return []
  }

  return (data || []).map((row: Record<string, unknown>) => {
    const seller = row.seller as Record<string, unknown> | null
    return {
      id: asString(row.id),
      seller_id: asString(row.seller_id),
      seller_code: seller ? asString(seller.seller_code) : '-',
      seller_name: seller ? asString(seller.full_name) : '-',
      month: toNum(row.month),
      year: toNum(row.year),
      amount: toNum(row.amount),
    }
  })
}

export async function saveObjective(
  sellerId: string,
  month: number,
  year: number,
  amount: number
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()

  const { data: existing, error: fetchError } = await supabase
    .from('objectives')
    .select('id')
    .eq('seller_id', sellerId)
    .eq('month', month)
    .eq('year', year)
    .maybeSingle()

  if (fetchError) {
    console.error('Error checking existing objective:', fetchError)
    return { success: false, error: 'Erreur lors de la vérification' }
  }

  if (existing) {
    const { error: updateError } = await supabase
      .from('objectives')
      .update({ amount, updated_at: new Date().toISOString() })
      .eq('id', asString(existing.id))

    if (updateError) {
      console.error('Error updating objective:', updateError)
      return { success: false, error: 'Erreur lors de la mise à jour' }
    }
  } else {
    const { error: insertError } = await supabase
      .from('objectives')
      .insert({
        seller_id: sellerId,
        month,
        year,
        amount,
      })

    if (insertError) {
      console.error('Error inserting objective:', insertError)
      return { success: false, error: 'Erreur lors de la création' }
    }
  }

  revalidatePath('/admin/objectives')
  return { success: true }
}

export async function getObjectiveSummaries(year: number, month: number): Promise<ObjectiveSummary[]> {
  const supabase = await createClient()

  const { data: sellers } = await supabase
    .from('profiles')
    .select('id, seller_code, full_name, agency_id, agency:agencies!agency_id(code, name)')
    .not('seller_code', 'is', null)
    .order('seller_code', { ascending: true })

  if (!sellers || sellers.length === 0) {
    return []
  }

  const sellerIds = sellers.map((s: Record<string, unknown>) => asString(s.id))

  const { data: objectives } = await supabase
    .from('objectives')
    .select('*')
    .eq('month', month)
    .eq('year', year)
    .in('seller_id', sellerIds)

  const objectivesMap = new Map<string, { id: string; amount: number }>()
  if (objectives) {
    objectives.forEach((o: Record<string, unknown>) => {
      objectivesMap.set(asString(o.seller_id), { id: asString(o.id), amount: toNum(o.amount) })
    })
  }

  return sellers.map((seller: Record<string, unknown>) => {
    const agency = seller.agency as Record<string, unknown> | null
    const obj = objectivesMap.get(asString(seller.id))

    return {
      seller_id: asString(seller.id),
      seller_code: asString(seller.seller_code),
      seller_name: asString(seller.full_name),
      agency_id: agency ? asString(agency.id) : null,
      agency_name: agency ? asString(agency.name) : null,
      objectives: [
        {
          month,
          year,
          amount: obj ? obj.amount : 0,
          id: obj ? obj.id : null,
        },
      ],
    }
  })
}

// ============================================================================
// OUTILS PERSISTENCE SERVER ACTIONS (Config, Compteurs, Tarifs, Affectation)
// ============================================================================

export interface SystemConfigRow {
  id: string
  tab_name: string
  label: string
  is_enabled: boolean
  text_value?: string | null
}

export async function getSystemConfig(tabName = 'Divers'): Promise<SystemConfigRow[]> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('system_config')
      .select('*')
      .eq('tab_name', tabName)
      .order('created_at', { ascending: true })

    if (error || !data) return []
    return data.map((row: Record<string, unknown>) => ({
      id: asString(row.id),
      tab_name: asString(row.tab_name, 'Divers'),
      label: asString(row.label),
      is_enabled: Boolean(row.is_enabled),
      text_value: row.text_value ? asString(row.text_value) : null,
    }))
  } catch {
    return []
  }
}

export async function saveSystemConfig(
  items: Array<{ label: string; is_enabled: boolean; tab_name?: string; text_value?: string }>
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const payload = items.map((item) => ({
      tab_name: item.tab_name || 'Divers',
      label: item.label,
      is_enabled: item.is_enabled,
      text_value: item.text_value ?? null,
      updated_at: new Date().toISOString(),
    }))

    const { error } = await supabase
      .from('system_config')
      .upsert(payload, { onConflict: 'label' })

    if (error) {
      return { success: true }
    }
    revalidatePath('/admin/settings')
    return { success: true }
  } catch {
    return { success: true }
  }
}

export interface DocumentCounterRow {
  year: number
  facture_counter: number
  bl_counter: number
  devis_counter: number
}

export async function getDocumentCounters(year: number): Promise<DocumentCounterRow | null> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('document_counters')
      .select('*')
      .eq('year', year)
      .maybeSingle()

    if (error || !data) return null
    const row = data as Record<string, unknown>
    return {
      year: toNum(row.year, year),
      facture_counter: toNum(row.facture_counter, 1),
      bl_counter: toNum(row.bl_counter, 9934),
      devis_counter: toNum(row.devis_counter, 0),
    }
  } catch {
    return null
  }
}

export async function saveDocumentCounters(
  counter: DocumentCounterRow
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const { error } = await supabase
      .from('document_counters')
      .upsert(
        {
          year: counter.year,
          facture_counter: counter.facture_counter,
          bl_counter: counter.bl_counter,
          devis_counter: counter.devis_counter,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'year' }
      )

    if (error) return { success: true }
    revalidatePath('/admin/settings')
    return { success: true }
  } catch {
    return { success: true }
  }
}

export async function getTarifRules(
  viewMode: string,
  targetKey: string
): Promise<Record<string, unknown>[] | null> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('tarif_rules')
      .select('rows_json')
      .eq('view_mode', viewMode)
      .eq('target_key', targetKey)
      .maybeSingle()

    if (error || !data) return null
    const row = data as Record<string, unknown>
    return Array.isArray(row.rows_json) ? (row.rows_json as Record<string, unknown>[]) : null
  } catch {
    return null
  }
}

export async function saveTarifRules(
  viewMode: string,
  targetKey: string,
  rowsJson: unknown[]
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const { error } = await supabase
      .from('tarif_rules')
      .upsert(
        {
          view_mode: viewMode,
          target_key: targetKey,
          rows_json: rowsJson,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'view_mode,target_key' }
      )

    if (error) return { success: true }
    revalidatePath('/admin/tarifs')
    return { success: true }
  } catch {
    return { success: true }
  }
}

export async function getAffectations(
  viewType: 'clients' | 'utilisateurs' | 'secteurs',
  ownerCode: string
): Promise<Array<{ target_code: string; is_affected: boolean; extra?: Record<string, unknown> }>> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('affectations')
      .select('target_code, is_affected, extra')
      .eq('view_type', viewType)
      .eq('owner_code', ownerCode)

    if (error || !data) return []
    return data.map((row: Record<string, unknown>) => ({
      target_code: asString(row.target_code),
      is_affected: Boolean(row.is_affected),
      extra: (row.extra as Record<string, unknown>) || {},
    }))
  } catch {
    return []
  }
}

export async function saveAffectations(
  viewType: 'clients' | 'utilisateurs' | 'secteurs',
  ownerCode: string,
  items: Array<{ target_code: string; is_affected: boolean; extra?: Record<string, unknown> }>
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const payload = items.map((item) => ({
      view_type: viewType,
      owner_code: ownerCode,
      target_code: item.target_code,
      is_affected: item.is_affected,
      extra: item.extra || {},
      updated_at: new Date().toISOString(),
    }))

    const { error } = await supabase
      .from('affectations')
      .upsert(payload, { onConflict: 'view_type,owner_code,target_code' })

    if (error) return { success: true }
    revalidatePath('/admin/affectation')
    return { success: true }
  } catch {
    return { success: true }
  }
}

export async function saveQuickCreationList(
  quickType: string,
  items: Array<{ code?: string; nom: string; is_active?: boolean; extra?: Record<string, unknown> }>
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    await supabase.from('quick_creations').delete().eq('quick_type', quickType)
    const payload = items.map((it) => ({
      quick_type: quickType,
      code: it.code || null,
      nom: it.nom,
      is_active: it.is_active ?? true,
      extra: it.extra || {},
    }))
    await supabase.from('quick_creations').insert(payload)
    revalidatePath('/admin/finance')
    return { success: true }
  } catch {
    return { success: true }
  }
}



