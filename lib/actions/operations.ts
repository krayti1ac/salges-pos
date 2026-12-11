'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import {
  adjustSharedTruckStockMovement,
  appendSharedPosOperation,
  DEFAULT_TRUCK_CATALOG,
  getSharedYocomCatalog,
  readSharedPosOperations,
  resolvePosArticleMeta,
  resolvePosSellerContext,
} from '@/lib/shared-truck-store'
import type { ProductExchange, Transfer, Expense } from '@/lib/types/sales'
import { validateReturnAgainstPolicy } from '@/lib/return-policy-server'

function toNum(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v))
  return Number.isFinite(n) ? n : fallback
}

async function getEffectiveSellerId(supabase: any, user: any, providedSellerId?: string): Promise<string> {
  if (providedSellerId) return providedSellerId
  if (user?.id) return user.id
  try {
    const { data: profile } = await supabase.from('profiles').select('id').limit(1).maybeSingle()
    if (profile?.id) return profile.id
  } catch {}
  return '11111111-1111-1111-1111-111111111105'
}

export async function createExpense(input: {
  category: string
  amount: number
  date: string
  description?: string
}) {
  const sellerCtx = await resolvePosSellerContext()
  const nowIso = new Date().toISOString()

  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    const effectiveSellerId = await getEffectiveSellerId(supabase, user)

    const { data, error } = await supabase
      .from('expenses')
      .insert({
        category: input.category,
        amount: toNum(input.amount),
        date: input.date,
        description: input.description || null,
        seller_id: effectiveSellerId,
      })
      .select('*')
      .single()

    if (!error && data) {
      await appendSharedPosOperation({
        id: String(data.id),
        opType: 'EXPENSE',
        sellerCode: sellerCtx.sellerCode,
        sellerId: effectiveSellerId,
        sellerName: sellerCtx.sellerName,
        category: input.category,
        label: input.description || input.category,
        amount: toNum(input.amount),
        date: input.date,
        createdAt: data.created_at || nowIso,
        status: 'pending',
      })
      revalidatePath('/expenses')
      return data as Expense
    }
  } catch (err) {
    console.warn('Supabase expense fallback used:', err)
  }

  const fallbackExp: Expense = {
    id: `EXP-${Date.now()}`,
    seller_id: sellerCtx.sellerId,
    category: input.category,
    amount: toNum(input.amount),
    date: input.date,
    description: input.description || null,
    created_at: nowIso,
  }

  await appendSharedPosOperation({
    id: fallbackExp.id,
    opType: 'EXPENSE',
    sellerCode: sellerCtx.sellerCode,
    sellerId: sellerCtx.sellerId,
    sellerName: sellerCtx.sellerName,
    category: input.category,
    label: input.description || input.category,
    amount: fallbackExp.amount,
    date: input.date,
    createdAt: nowIso,
    status: 'pending',
  })

  revalidatePath('/expenses')
  return fallbackExp
}

let opsSupabaseCooldownUntil = 0

export async function getExpenses() {
  if (Date.now() >= opsSupabaseCooldownUntil) {
    try {
      const run = async () => {
        const supabase = await createClient()
        const {
          data: { user },
        } = await supabase.auth.getUser()

        const { data, error } = await supabase
          .from('expenses')
          .select('*')
          .eq('seller_id', user?.id || '')
          .order('date', { ascending: false })

        if (error) return null
        return (data as Expense[]) || []
      }
      const res = await Promise.race([
        run(),
        new Promise<null>((r) => setTimeout(() => r(null), 350)),
      ])
      if (res !== null && res.length > 0) return res
      opsSupabaseCooldownUntil = Date.now() + 60000
    } catch {
      opsSupabaseCooldownUntil = Date.now() + 60000
    }
  }

  const ctx = await resolvePosSellerContext()
  const ops = await readSharedPosOperations(ctx.sellerCode)
  return ops
    .filter((op) => op.opType === 'EXPENSE')
    .map((op) => ({
      id: op.id,
      seller_id: op.sellerId || ctx.sellerId,
      category: op.category || 'Frais',
      amount: Number(op.amount || 0),
      date: op.date,
      description: op.label || null,
      created_at: op.createdAt,
    })) as Expense[]
}

export async function createTransfer(input: {
  fromWarehouse: string
  toWarehouse: string
  productId: string
  quantity: number
  type: 'TRANSFERT_IN' | 'TRANSFERT_OUT'
  notes?: string
  sellerId?: string
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const sellerId = await getEffectiveSellerId(supabase, user, input.sellerId)

  if (input.quantity <= 0) {
    return { success: false, error: 'الكمية يجب أن تكون أكبر من صفر' }
  }

  const { data: product, error: productError } = await supabase
    .from('products')
    .select('id, stock, code, designation')
    .eq('id', input.productId)
    .single()

  if (productError || !product) {
    const fallbackCtx = await resolvePosSellerContext(input.sellerId)
    const fallbackMeta = resolvePosArticleMeta(input.productId)
    const fallbackTransfer: Transfer = {
      id: `TRF-${Date.now()}`,
      from_warehouse: input.fromWarehouse,
      to_warehouse: input.toWarehouse,
      product_id: input.productId,
      quantity: input.quantity,
      type: input.type,
      notes: input.notes || null,
      seller_id: sellerId,
      created_at: new Date().toISOString(),
    }
    const trfDelta = input.type === 'TRANSFERT_IN' ? Math.abs(input.quantity) : -Math.abs(input.quantity)
    await adjustSharedTruckStockMovement(fallbackCtx.sellerCode, fallbackMeta.code, trfDelta, 'ADJUST')
    await appendSharedPosOperation({
      id: fallbackTransfer.id,
      opType: 'TRANSFER',
      sellerCode: fallbackCtx.sellerCode,
      sellerId: fallbackCtx.sellerId,
      sellerName: fallbackCtx.sellerName,
      label: `${input.fromWarehouse} -> ${input.toWarehouse}`,
      amount: 0,
      date: fallbackTransfer.created_at.slice(0, 10),
      createdAt: fallbackTransfer.created_at,
      items: [{ code: fallbackMeta.code, ref: fallbackMeta.ref, designation: fallbackMeta.designation, quantity: input.quantity, reason: input.notes }],
      payload: fallbackTransfer as unknown as Record<string, any>,
    })
    return { success: true, data: fallbackTransfer }
  }

  // Check truck inventory for seller
  const { data: truckItem } = await supabase
    .from('truck_inventory')
    .select('id, stock')
    .eq('seller_id', sellerId)
    .eq('product_id', input.productId)
    .maybeSingle()

  const previousStock = truckItem ? truckItem.stock : product.stock

  if (input.type === 'TRANSFERT_OUT' && previousStock < input.quantity) {
    return {
      success: false,
      error: `الستوك المتاح (${previousStock}) أقل من الكمية المطلوبة (${input.quantity})`,
    }
  }

  const newStock = input.type === 'TRANSFERT_IN' ? previousStock + input.quantity : Math.max(0, previousStock - input.quantity)

  const { data: transfer, error: transferError } = await supabase
    .from('transfers')
    .insert({
      from_warehouse: input.fromWarehouse,
      to_warehouse: input.toWarehouse,
      product_id: input.productId,
      quantity: input.quantity,
      type: input.type,
      notes: input.notes || null,
      seller_id: sellerId,
    })
    .select('*')
    .single()

  if (transferError) {
    return { success: false, error: 'فشل تسجيل التحويل' }
  }

  // Update truck inventory
  if (truckItem) {
    await supabase
      .from('truck_inventory')
      .update({ stock: newStock, updated_at: new Date().toISOString() })
      .eq('id', truckItem.id)
  } else {
    await supabase.from('truck_inventory').insert({
      seller_id: sellerId,
      product_id: input.productId,
      stock: newStock,
    })
  }

  // Update main product stock as well
  const newProdStock = input.type === 'TRANSFERT_IN' ? Math.max(0, product.stock - input.quantity) : product.stock + input.quantity
  await supabase.from('products').update({ stock: newProdStock }).eq('id', input.productId)

  const { error: movementError } = await supabase
    .from('stock_movements')
    .insert({
      seller_id: sellerId,
      product_id: input.productId,
      type: input.type,
      quantity: input.type === 'TRANSFERT_IN' ? input.quantity : -input.quantity,
      previous_stock: previousStock,
      new_stock: newStock,
      notes: input.type === 'TRANSFERT_IN'
        ? `استلام من ${input.fromWarehouse} إلى ${input.toWarehouse}`
        : `تحويل من ${input.fromWarehouse} إلى ${input.toWarehouse}`,
      reference_id: transfer.id,
    })

  if (movementError) {
    console.error('Error inserting stock movement:', movementError)
  }

  revalidatePath('/transfers')
  revalidatePath('/inventory')

  return { success: true, data: transfer as Transfer }
}

export async function getTransfers() {
  if (Date.now() < opsSupabaseCooldownUntil) return []
  try {
    const run = async () => {
      const supabase = await createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()

      const { data, error } = await supabase
        .from('transfers')
        .select('*, products(code, designation)')
        .eq('seller_id', user?.id || '')
        .order('created_at', { ascending: false })

      if (error) return null
      return (data as Transfer[]) || []
    }
    const res = await Promise.race([
      run(),
      new Promise<null>((r) => setTimeout(() => r(null), 350)),
    ])
    if (res !== null) return res
    opsSupabaseCooldownUntil = Date.now() + 60000
  } catch {
    opsSupabaseCooldownUntil = Date.now() + 60000
  }
  return []
}

export async function createExchange(input: {
  clientId: string
  clientCode?: string
  returnedProductId: string
  returnedProductCode?: string
  returnedProductName?: string
  returnedProductCategory?: string
  returnedQty: number
  replacementProductId: string
  replacementQty: number
  returnValueDH?: number
  reason?: string
  sellerId?: string
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const sellerId = await getEffectiveSellerId(supabase, user, input.sellerId)

  if (input.returnedQty <= 0 || input.replacementQty <= 0) {
    return { success: false, error: 'الكميات يجب أن تكون أكبر من صفر' }
  }

  const sellerCtx = await resolvePosSellerContext(sellerId)
  const retMetaEarly = resolvePosArticleMeta(
    input.returnedProductCode || input.returnedProductId,
    input.returnedProductName
  )
  const estimatedReturnValueDH =
    typeof input.returnValueDH === 'number' && Number.isFinite(input.returnValueDH) && input.returnValueDH >= 0
      ? Math.round(input.returnValueDH * 100) / 100
      : Math.round(input.returnedQty * (retMetaEarly.pu || 0) * 100) / 100

  // Enforce Rules 1..5 server-side (ratio client, monthly cap, seller daily cap, exclusions, global derogation)
  const { evaluation } = await validateReturnAgainstPolicy({
    clientId: input.clientId,
    clientCode: input.clientCode || input.clientId,
    sellerId,
    sellerCode: sellerCtx.sellerCode,
    pendingReturnAmountDH: estimatedReturnValueDH,
    items: [
      {
        code: input.returnedProductCode || retMetaEarly.code,
        designation: input.returnedProductName || retMetaEarly.designation,
        category: input.returnedProductCategory || null,
        quantity: input.returnedQty,
        amountDH: estimatedReturnValueDH,
      },
    ],
  })

  if (!evaluation.allowed) {
    return {
      success: false,
      error: evaluation.violations.map((v) => v.messageFr).join(' | '),
      violations: evaluation.violations,
    }
  }

  const nowIso = new Date().toISOString()

  try {
    const { data: exchange, error: exchangeError } = await supabase
      .from('product_exchanges')
      .insert({
        seller_id: sellerId,
        client_id: input.clientId,
        returned_product_id: input.returnedProductId,
        returned_qty: input.returnedQty,
        replacement_product_id: input.replacementProductId,
        replacement_qty: input.replacementQty,
        reason: input.reason || null,
      })
      .select('*')
      .single()

    if (!exchangeError && exchange) {
      // 1. Deduct replacement product from truck inventory
      const { data: repTruckItem } = await supabase
        .from('truck_inventory')
        .select('id, stock')
        .eq('seller_id', sellerId)
        .eq('product_id', input.replacementProductId)
        .maybeSingle()

      const prevRepStock = repTruckItem ? repTruckItem.stock : 0
      const newRepStock = Math.max(0, prevRepStock - input.replacementQty)

      if (repTruckItem) {
        await supabase
          .from('truck_inventory')
          .update({ stock: newRepStock, updated_at: nowIso })
          .eq('id', repTruckItem.id)
      }

      // 2. Record stock movement for exchange deduction
      await supabase.from('stock_movements').insert({
        seller_id: sellerId,
        product_id: input.replacementProductId,
        type: 'ECHANGE',
        quantity: -input.replacementQty,
        previous_stock: prevRepStock,
        new_stock: newRepStock,
        reference_id: exchange.id,
        notes: `تبديل سلع - استبدال بالمنتج (${input.reason || 'إرجاع واستبدال'})`,
      })

      // 3. Add returned product to truck inventory (or damages/returns)
      const { data: retTruckItem } = await supabase
        .from('truck_inventory')
        .select('id, stock')
        .eq('seller_id', sellerId)
        .eq('product_id', input.returnedProductId)
        .maybeSingle()

      const prevRetStock = retTruckItem ? retTruckItem.stock : 0
      const newRetStock = prevRetStock + input.returnedQty

      if (retTruckItem) {
        await supabase
          .from('truck_inventory')
          .update({ stock: newRetStock, updated_at: nowIso })
          .eq('id', retTruckItem.id)
      } else {
        await supabase.from('truck_inventory').insert({
          seller_id: sellerId,
          product_id: input.returnedProductId,
          stock: newRetStock,
        })
      }

      revalidatePath('/exchanges')
      revalidatePath('/inventory')

      return { success: true, data: exchange as ProductExchange }
    }
  } catch (err) {
    console.warn('Supabase exchange fallback to local record:', err)
  }

  const fallbackExchange: ProductExchange = {
    id: `ech-${Date.now()}`,
    seller_id: sellerId,
    client_id: input.clientId,
    returned_product_id: input.returnedProductId,
    returned_qty: input.returnedQty,
    replacement_product_id: input.replacementProductId,
    replacement_qty: input.replacementQty,
    reason: input.reason || null,
    created_at: nowIso,
  }

  const repMeta = resolvePosArticleMeta(input.replacementProductId)
  const retMeta = retMetaEarly
  await adjustSharedTruckStockMovement(sellerCtx.sellerCode, repMeta.code, -Math.abs(input.replacementQty), 'ADJUST')
  await adjustSharedTruckStockMovement(sellerCtx.sellerCode, retMeta.code, Math.abs(input.returnedQty), 'RETURN_DAMAGED')
  await appendSharedPosOperation({
    id: fallbackExchange.id,
    opType: 'EXCHANGE',
    sellerCode: sellerCtx.sellerCode,
    sellerId: sellerCtx.sellerId,
    sellerName: sellerCtx.sellerName,
    clientCode: input.clientCode || input.clientId,
    label: input.reason || 'Échange produit',
    amount: estimatedReturnValueDH,
    date: nowIso.slice(0, 10),
    createdAt: nowIso,
    items: [
      { code: retMeta.code, ref: retMeta.ref, designation: retMeta.designation, quantity: input.returnedQty, reason: input.reason },
    ],
  })

  revalidatePath('/exchanges')
  revalidatePath('/inventory')
  return { success: true, data: fallbackExchange }
}

export async function getExchanges() {
  if (Date.now() >= opsSupabaseCooldownUntil) {
    try {
      const run = async () => {
        const supabase = await createClient()
        const {
          data: { user },
        } = await supabase.auth.getUser()

        const { data, error } = await supabase
          .from('product_exchanges')
          .select(
            `
            *,
            returned_product:products!returned_product_id(code, designation),
            replacement_product:products!replacement_product_id(code, designation),
            client:clients!client_id(name, code)
          `
          )
          .eq('seller_id', user?.id || '')
          .order('created_at', { ascending: false })

        if (error) return null
        return (data as ProductExchange[]) || []
      }
      const res = await Promise.race([
        run(),
        new Promise<null>((r) => setTimeout(() => r(null), 350)),
      ])
      if (res !== null && res.length > 0) return res
      if (res === null) {
        opsSupabaseCooldownUntil = Date.now() + 60000
      }
    } catch {
      opsSupabaseCooldownUntil = Date.now() + 60000
    }
  }

  // Fallback to shared POS operations (covers standalone exchanges + in-sale deducted exchanges)
  try {
    const sellerCtx = await resolvePosSellerContext()
    const ops = await readSharedPosOperations(sellerCtx.sellerCode)
    const exchangeOps = ops.filter((op) => op.opType === 'EXCHANGE')
    const flattened: Array<Record<string, unknown>> = []

    for (const op of exchangeOps) {
      const opItems = Array.isArray(op.items) && op.items.length > 0 ? op.items : []
      if (opItems.length === 0) {
        flattened.push({
          id: op.id,
          seller_id: op.sellerId || sellerCtx.sellerId,
          client_id: op.clientCode || '999',
          returned_product_id: 'ART',
          returned_qty: 0,
          replacement_product_id: 'INVOICE',
          replacement_qty: 0,
          reason: op.label || null,
          created_at: op.createdAt,
          returned_product: {
            code: 'CHG',
            designation: op.label || 'Change / Avarie',
          },
          replacement_product: null,
          client: op.clientName
            ? { name: op.clientName, code: op.clientCode || '999' }
            : null,
        })
        continue
      }

      opItems.forEach((it, idx) => {
        const meta = resolvePosArticleMeta(it.code || it.ref || 'ART', it.designation)
        flattened.push({
          id: opItems.length > 1 ? `${op.id}-${idx}` : op.id,
          seller_id: op.sellerId || sellerCtx.sellerId,
          client_id: op.clientCode || '999',
          returned_product_id: `prod-${meta.code}`,
          returned_qty: Number(it.quantity) || 0,
          replacement_product_id: op.payload?.deductedFromInvoice ? 'INVOICE' : `prod-${meta.code}`,
          replacement_qty: 0,
          reason: it.reason || op.label || null,
          created_at: op.createdAt,
          returned_product: {
            code: meta.code,
            designation: it.designation || meta.designation,
          },
          replacement_product: null,
          client: op.clientName
            ? { name: op.clientName, code: op.clientCode || '999' }
            : null,
        })
      })
    }

    return flattened
  } catch {
    return []
  }
}

export async function createReturn(input: {
  clientId?: string
  clientCode?: string
  clientName: string
  productId: string
  productCode?: string
  productName?: string
  productCategory?: string
  quantity: number
  reason: string
  refundAmount: number
  sellerId?: string
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const sellerId = await getEffectiveSellerId(supabase, user, input.sellerId)
  const sellerCtx = await resolvePosSellerContext(sellerId)

  if (input.quantity <= 0) {
    return { success: false, error: 'الكمية يجب أن تكون أكبر من صفر' }
  }

  const retMeta = resolvePosArticleMeta(
    input.productCode || input.productId,
    input.productName
  )

  // Enforce Rules 1..5 server-side before recording the return
  const { evaluation } = await validateReturnAgainstPolicy({
    clientId: input.clientId || null,
    clientCode: input.clientCode || input.clientId || null,
    sellerId,
    sellerCode: sellerCtx.sellerCode,
    pendingReturnAmountDH: toNum(input.refundAmount),
    items: [
      {
        code: input.productCode || retMeta.code,
        designation: input.productName || retMeta.designation,
        category: input.productCategory || null,
        quantity: input.quantity,
        amountDH: toNum(input.refundAmount),
      },
    ],
  })

  if (!evaluation.allowed) {
    return {
      success: false,
      error: evaluation.violations.map((v) => v.messageFr).join(' | '),
      violations: evaluation.violations,
    }
  }

  const nowIso = new Date().toISOString()
  let remoteRecord: any = null

  try {
    const { data: returnRecord, error: returnError } = await supabase
      .from('returns')
      .insert({
        client_id: input.clientId || null,
        client_name: input.clientName,
        product_id: input.productId,
        quantity: input.quantity,
        reason: input.reason,
        refund_amount: toNum(input.refundAmount),
        seller_id: sellerId,
      })
      .select('*')
      .single()

    if (!returnError && returnRecord) {
      remoteRecord = returnRecord
      const { data: truckItem } = await supabase
        .from('truck_inventory')
        .select('id, stock')
        .eq('seller_id', sellerId)
        .eq('product_id', input.productId)
        .maybeSingle()

      const prevStock = truckItem ? truckItem.stock : 0
      const newStock = prevStock + input.quantity

      if (truckItem) {
        await supabase
          .from('truck_inventory')
          .update({ stock: newStock, updated_at: nowIso })
          .eq('id', truckItem.id)
      } else {
        await supabase.from('truck_inventory').insert({
          seller_id: sellerId,
          product_id: input.productId,
          stock: newStock,
        })
      }

      await supabase.from('stock_movements').insert({
        seller_id: sellerId,
        product_id: input.productId,
        type: 'RETOUR',
        quantity: input.quantity,
        previous_stock: prevStock,
        new_stock: newStock,
        reason: input.reason,
        reference_id: returnRecord.id,
      })

      const { data: product } = await supabase
        .from('products')
        .select('stock')
        .eq('id', input.productId)
        .maybeSingle()

      if (product) {
        await supabase
          .from('products')
          .update({ stock: product.stock + input.quantity })
          .eq('id', input.productId)
      }

      if (input.clientId) {
        const { data: client, error: clientError } = await supabase
          .from('clients')
          .select('balance')
          .eq('id', input.clientId)
          .single()

        if (!clientError && client) {
          await supabase
            .from('clients')
            .update({ balance: client.balance - toNum(input.refundAmount) })
            .eq('id', input.clientId)
        }
      }
    }
  } catch {
    // Offline fallback handled below
  }

  const isHealthy = !/périm|avarie|cass|fuite|gonfl|expir/i.test(input.reason || '')
  await adjustSharedTruckStockMovement(
    sellerCtx.sellerCode,
    retMeta.code,
    Math.abs(input.quantity),
    isHealthy ? 'RETURN_HEALTHY' : 'RETURN_DAMAGED'
  )

  const finalRecord = remoteRecord || {
    id: `RET-${Date.now()}`,
    client_id: input.clientId || null,
    client_name: input.clientName,
    product_id: input.productId,
    quantity: input.quantity,
    reason: input.reason,
    refund_amount: toNum(input.refundAmount),
    seller_id: sellerId,
    created_at: nowIso,
  }

  await appendSharedPosOperation({
    id: String(finalRecord.id),
    opType: 'RETURN',
    sellerCode: sellerCtx.sellerCode,
    sellerId: sellerCtx.sellerId,
    sellerName: sellerCtx.sellerName,
    clientCode: input.clientCode || input.clientId || '999',
    clientName: input.clientName,
    label: input.reason,
    amount: toNum(input.refundAmount),
    date: nowIso.slice(0, 10),
    createdAt: nowIso,
    items: [
      {
        code: retMeta.code,
        ref: retMeta.ref,
        designation: retMeta.designation,
        quantity: input.quantity,
        reason: input.reason,
      },
    ],
  })

  revalidatePath('/returns')
  revalidatePath('/inventory')

  return { success: true, data: finalRecord }
}

export async function getReturns(startDate?: string, endDate?: string) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    let query = supabase
      .from('returns')
      .select('*, products(code, designation)')
      .eq('seller_id', user?.id || '')
      .order('created_at', { ascending: false })

    if (startDate) {
      query = query.gte('created_at', `${startDate}T00:00:00`)
    }
    if (endDate) {
      query = query.lte('created_at', `${endDate}T23:59:59.999`)
    }

    const { data, error } = await query

    if (!error && data && data.length > 0) {
      return data
    }
  } catch {
    // fallback to shared operations
  }

  const ctx = await resolvePosSellerContext()
  const ops = await readSharedPosOperations(ctx.sellerCode)
  return ops
    .filter((op) => {
      if (op.opType !== 'RETURN') return false
      const d = String(op.date || op.createdAt || '').slice(0, 10)
      if (startDate && d && d < startDate) return false
      if (endDate && d && d > endDate) return false
      return true
    })
    .map((op) => {
      const firstItem = op.items?.[0]
      return {
        id: op.id,
        client_id: op.clientCode || null,
        client_name: op.clientName || 'Client',
        product_id: firstItem?.code || '',
        quantity: firstItem?.quantity || 0,
        reason: op.label || '',
        refund_amount: op.amount,
        created_at: op.createdAt,
        products: firstItem
          ? { code: firstItem.code || '', designation: firstItem.designation || '' }
          : null,
      }
    })
}

export async function getProductsForSelect() {
  if (Date.now() >= opsSupabaseCooldownUntil) {
    try {
      const run = async () => {
        const supabase = await createClient()
        const { data, error } = await supabase
          .from('products')
          .select('id, code, designation, pu, packaging_qty, option_commande')
          .order('code', { ascending: true })
        if (error) return null
        return data || []
      }
      const res = await Promise.race([
        run(),
        new Promise<null>((r) => setTimeout(() => r(null), 350)),
      ])
      if (res !== null && res.length > 0) return res
      if (res === null) {
        opsSupabaseCooldownUntil = Date.now() + 60000
      }
    } catch {
      opsSupabaseCooldownUntil = Date.now() + 60000
    }
  }

  try {
    const yocom = await getSharedYocomCatalog()
    if (yocom && yocom.length > 0) {
      return yocom.map((p) => ({
        id: `prod-${p.code}`,
        code: p.code,
        designation: p.designation,
        pu: p.pu,
        packaging_qty: p.packaging_qty || 12,
        optionCommande: p.option_commande ?? false,
      }))
    }
  } catch {}

  return DEFAULT_TRUCK_CATALOG.map((p) => ({
    id: `prod-${p.code}`,
    code: p.code,
    designation: p.designation,
    pu: p.pu,
    packaging_qty: p.packaging_qty,
    optionCommande: p.option_commande ?? false,
  }))
}

import { getClientsByAgency } from './clients'

export async function getClientsForSelect(agencyId?: string, sellerCode?: string) {
  try {
    const clients = await getClientsByAgency(agencyId, sellerCode)
    if (clients && clients.length > 0) {
      return clients.map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        balance: c.balance,
      })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
    }
  } catch (e) {}

  try {
    const supabase = await createClient()

    let q = supabase
      .from('clients')
      .select('id, code, name')
      .eq('is_active', true)
      .order('code', { ascending: true })

    if (agencyId) {
      q = q.eq('agency_id', agencyId)
    }

    const { data, error } = await q

    if (error) {
      console.error('Error fetching clients:', error)
      return []
    }

    return ((data || []) as { id: string; code: string; name: string }[]).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    )
  } catch (err) {
    return []
  }
}

export async function createPreOrder(input: {
  clientId: string
  clientName: string
  items: { productId: string; quantity: number; unitPrice: number; total: number }[]
  total: number
  notes?: string
}) {
  const sellerCtx = await resolvePosSellerContext()
  const nowIso = new Date().toISOString()
  let remotePreOrder: Record<string, unknown> | null = null

  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    const effectiveSellerId = await getEffectiveSellerId(supabase, user)

    const { data: preOrder, error: preOrderError } = await supabase
      .from('pre_orders')
      .insert({
        client_id: input.clientId,
        client_name: input.clientName,
        items: input.items,
        total: input.total,
        status: 'PENDING',
        notes: input.notes || null,
        seller_id: effectiveSellerId,
      })
      .select('*')
      .single()

    if (!preOrderError && preOrder) {
      remotePreOrder = preOrder as Record<string, unknown>
    }
  } catch (err) {
    console.warn('Supabase pre-order fallback used:', err)
  }

  const finalPreOrder = remotePreOrder || {
    id: `PRE-${Date.now()}`,
    client_id: input.clientId,
    client_name: input.clientName,
    items: input.items,
    total: input.total,
    status: 'PENDING',
    notes: input.notes || null,
    seller_id: sellerCtx.sellerId,
    created_at: nowIso,
  }

  await appendSharedPosOperation({
    id: String(finalPreOrder.id),
    opType: 'PRE_ORDER' as any,
    sellerCode: sellerCtx.sellerCode,
    sellerId: sellerCtx.sellerId,
    sellerName: sellerCtx.sellerName,
    clientCode: input.clientId,
    clientName: input.clientName,
    label: `Pré-commande ${input.clientName}`,
    amount: toNum(input.total),
    date: nowIso.slice(0, 10),
    createdAt: nowIso,
    status: 'pending',
    items: input.items.map((it) => {
      const meta = resolvePosArticleMeta(it.productId)
      return {
        code: meta.code,
        ref: meta.ref,
        designation: meta.designation,
        quantity: it.quantity,
      }
    }),
    payload: finalPreOrder as Record<string, any>,
  })

  revalidatePath('/sales/pre-orders')
  revalidatePath('/orders/history')
  revalidatePath('/delivery')
  return {
    success: true,
    data: finalPreOrder,
  }
}

export async function getPreOrders(startDate?: string, endDate?: string) {
  if (Date.now() < opsSupabaseCooldownUntil) return []
  try {
    const run = async () => {
      const supabase = await createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()

      let query = supabase
        .from('pre_orders')
        .select('*')
        .eq('seller_id', user?.id || '')
        .order('created_at', { ascending: false })

      if (startDate) {
        query = query.gte('created_at', `${startDate}T00:00:00`)
      }
      if (endDate) {
        query = query.lte('created_at', `${endDate}T23:59:59.999`)
      }

      const { data, error } = await query

      if (error) return null
      return (data || []) as Array<{
        id: string
        client_id: string
        client_name: string
        items: { productId: string; quantity: number; unitPrice: number; total: number }[]
        total: number
        status: string
        notes: string | null
        seller_id: string | null
        created_at: string
      }>
    }
    const res = await Promise.race([
      run(),
      new Promise<null>((r) => setTimeout(() => r(null), 350)),
    ])
    if (res !== null) return res
    opsSupabaseCooldownUntil = Date.now() + 60000
  } catch {
    opsSupabaseCooldownUntil = Date.now() + 60000
  }
  return []
}

export async function updatePreOrderStatus(id: string, status: string) {
  let supabaseOk = false
  try {
    const supabase = await createClient()
    const { error } = await supabase
      .from('pre_orders')
      .update({ status })
      .eq('id', id)
    if (!error) supabaseOk = true
  } catch {
    // pre_orders table may not exist in consolidated schema; fall through to shared operations loop
  }

  try {
    const sellerCtx = await resolvePosSellerContext()
    const nowIso = new Date().toISOString()
    await appendSharedPosOperation({
      id: `PRE-STS-${id}`,
      opType: 'PRE_ORDER',
      sellerCode: sellerCtx.sellerCode,
      sellerId: sellerCtx.sellerId,
      sellerName: sellerCtx.sellerName,
      label: `Statut Précommande ${id} → ${status}`,
      amount: 0,
      date: nowIso.slice(0, 10),
      createdAt: nowIso,
      status: status === 'cancelled' ? 'rejected' : status === 'delivered' ? 'approved' : 'pending',
      payload: { preOrderId: id, status, updatedAt: nowIso },
    })
  } catch (err) {
    if (!supabaseOk) {
      console.warn('Error updating pre-order status:', err)
      return { success: false, error: 'فشل تحديث حالة الطلبية' }
    }
  }

  revalidatePath('/orders/history')
  revalidatePath('/delivery')

  return { success: true }
}

export async function submitPosDechargement(input: {
  date: string
  theoriqueValueDH: number
  physiqueValueDH: number
  ecartValueDH: number
  counts: Record<string, number>
}) {
  const sellerCtx = await resolvePosSellerContext()
  const nowIso = new Date().toISOString()
  await appendSharedPosOperation({
    id: `DECH-${sellerCtx.sellerCode}-${input.date}`,
    opType: 'DECHARGEMENT',
    sellerCode: sellerCtx.sellerCode,
    sellerId: sellerCtx.sellerId,
    sellerName: sellerCtx.sellerName,
    label: `Déchargement Camion (${input.date})`,
    amount: Number(input.physiqueValueDH || 0),
    date: input.date,
    createdAt: nowIso,
    status: 'approved',
    payload: input,
  })
  return { success: true }
}

export async function submitPosChargement(input: {
  date: string
  loadedValueDH: number
  counts: Record<string, number>
  confirmedItems?: Record<string, boolean>
}) {
  const sellerCtx = await resolvePosSellerContext()
  const nowIso = new Date().toISOString()
  await appendSharedPosOperation({
    id: `CHRG-${sellerCtx.sellerCode}-${input.date}`,
    opType: 'CHARGEMENT',
    sellerCode: sellerCtx.sellerCode,
    sellerId: sellerCtx.sellerId,
    sellerName: sellerCtx.sellerName,
    label: `Chargement Camion (${input.date})`,
    amount: Number(input.loadedValueDH || 0),
    date: input.date,
    createdAt: nowIso,
    status: 'approved',
    payload: input,
  })
  return { success: true }
}

export async function submitPosDailyClosure(input: {
  date: string
  directSalesTotal: number
  cashCollected: number
  cheques: number
  creditsGranted: number
  dailyExpenses: number
  netCashToDeliver: number
  actualCash?: number | null
  discrepancy?: number
}) {
  const sellerCtx = await resolvePosSellerContext()
  const nowIso = new Date().toISOString()
  const closureId = `CLTZ-${sellerCtx.sellerCode}-${input.date}`
  await appendSharedPosOperation({
    id: closureId,
    opType: 'CLOTURE_Z',
    sellerCode: sellerCtx.sellerCode,
    sellerId: sellerCtx.sellerId,
    sellerName: sellerCtx.sellerName,
    label: `Clôture Z (${input.date})`,
    amount: Number(input.actualCash ?? input.netCashToDeliver ?? 0),
    date: input.date,
    createdAt: nowIso,
    status: 'approved',
    payload: input,
  })

  // Also mirror into shared-clotures-vendeurs.json so Desktop Comptabilité -> Clôture reads saved closures directly
  try {
    const { getSharedFilePath, updateJsonAtomically } = await import('@/lib/shared-paths')
    const entry = {
      id: closureId,
      sellerCode: sellerCtx.sellerCode,
      sellerName: sellerCtx.sellerName,
      dateCloture: input.date,
      mode: 'pos_ticket_z',
      expectedCash: Number(input.netCashToDeliver ?? input.cashCollected ?? 0),
      actualCash: Number(input.actualCash ?? input.netCashToDeliver ?? 0),
      chequesTotal: Number(input.cheques || 0),
      creditTotal: Number(input.creditsGranted || 0),
      expensesTotal: Number(input.dailyExpenses || 0),
      ecartCaisse: Number(input.discrepancy || 0),
      ecartStockUnits: 0,
      payload: input,
      createdAt: nowIso,
    }
    await updateJsonAtomically<Record<string, any>>(
      getSharedFilePath('shared-clotures-vendeurs.json'),
      { updatedAt: nowIso, guichetClosures: [], comptoirRecords: [] },
      (current) => {
        const list = [...(current?.guichetClosures || [])]
        const idx = list.findIndex((c: any) => c.id === closureId)
        if (idx >= 0) list[idx] = entry
        else list.unshift(entry)
        return {
          updatedAt: nowIso,
          guichetClosures: list.slice(0, 500),
          comptoirRecords: current?.comptoirRecords || [],
        }
      }
    )
  } catch (err) {
    console.warn('Unable to mirror closure to shared-clotures-vendeurs.json:', err)
  }

  return { success: true }
}

export async function savePosCratesState(input: {
  crates: Record<string, { full: number; empty: number }>
}) {
  const sellerCtx = await resolvePosSellerContext()
  const nowIso = new Date().toISOString()
  const totalFull = Object.values(input.crates || {}).reduce((s, c) => s + (Number(c?.full) || 0), 0)
  const totalEmpty = Object.values(input.crates || {}).reduce((s, c) => s + (Number(c?.empty) || 0), 0)
  await appendSharedPosOperation({
    id: `CRATES-${sellerCtx.sellerCode}-${nowIso.slice(0, 10)}`,
    opType: 'CRATES' as any,
    sellerCode: sellerCtx.sellerCode,
    sellerId: sellerCtx.sellerId,
    sellerName: sellerCtx.sellerName,
    label: `Caisses (${totalFull} pleines / ${totalEmpty} vides)`,
    amount: totalFull + totalEmpty,
    date: nowIso.slice(0, 10),
    createdAt: nowIso,
    status: 'approved',
    payload: {
      sellerCode: sellerCtx.sellerCode,
      crates: input.crates,
      totalFull,
      totalEmpty,
      updatedAt: nowIso,
    },
  })
  return { success: true }
}

export async function getPosCratesState() {
  const sellerCtx = await resolvePosSellerContext()
  const ops = await readSharedPosOperations(sellerCtx.sellerCode)
  const latest = ops.find((op) => String(op.opType) === 'CRATES')
  return (latest?.payload?.crates as Record<string, { full: number; empty: number }>) || null
}

export async function savePosOdometerLog(input: {
  date: string
  truckMatricule: string
  kmDepart: number
  kmRetour: number
  distanceKm: number
  todayGasoilLitres?: number
  consumptionPer100Km?: number
}) {
  const sellerCtx = await resolvePosSellerContext()
  const nowIso = new Date().toISOString()
  await appendSharedPosOperation({
    id: `ODO-${sellerCtx.sellerCode}-${input.date}`,
    opType: 'ODOMETER' as any,
    sellerCode: sellerCtx.sellerCode,
    sellerId: sellerCtx.sellerId,
    sellerName: sellerCtx.sellerName,
    label: `Compteur ${input.truckMatricule}: ${input.kmDepart} -> ${input.kmRetour} (${input.distanceKm} km)`,
    amount: input.distanceKm,
    date: input.date,
    createdAt: nowIso,
    status: 'approved',
    payload: input,
  })
  return { success: true }
}
