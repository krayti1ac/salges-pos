'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import {
  adjustSharedTruckStockMovement,
  appendSharedPosOperation,
  deductSharedTruckStockForSale,
  lookupSharedClient,
  readSharedPosOperations,
  readSharedPosSales,
  recordSharedPosSaleAndClientBalance,
  resolvePosArticleMeta,
  resolvePosSellerContext,
} from '@/lib/shared-truck-store'
import type {
  CreateSaleInput,
  Invoice,
  PaymentMethod,
  SaleExchangeItem,
  SaleExchangeItemInput,
  SaleItemInput,
  SaleItem,
  Client,
  Seller,
} from '@/lib/types/sales'
import { validateReturnAgainstPolicy } from '@/lib/return-policy-server'
import { posSyncSaleToSupabase, posCancelSaleInSupabase } from '@/lib/supabase/pos-sync'
import { getSharedFilePath, readJsonSafely, writeJsonAtomically } from '@/lib/shared-paths'

function toNum(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v))
  return Number.isFinite(n) ? n : fallback
}

function asRecord(v: unknown): Record<string, unknown> {
  return (v as Record<string, unknown>) || {}
}

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback
}

// In-memory idempotency cache (prevents duplicate sales across retries)
const PROCESSED_IDEMPOTENCY_MAP = new Map<string, { invoice: Invoice; timestamp: number }>()

function cleanupOldIdempotencyKeys() {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000
  for (const [key, value] of PROCESSED_IDEMPOTENCY_MAP.entries()) {
    if (value.timestamp < cutoff) {
      PROCESSED_IDEMPOTENCY_MAP.delete(key)
    }
  }
}

export async function createSale(input: CreateSaleInput): Promise<Invoice> {
  if (!input.items || input.items.length === 0) {
    throw new Error('لا توجد عناصر في الفاتورة')
  }

  // Idempotency check: if this sale was already processed, return existing invoice
  const key = input.idempotencyKey || input.temporaryInvoiceNumber
  if (key && PROCESSED_IDEMPOTENCY_MAP.has(key)) {
    const cached = PROCESSED_IDEMPOTENCY_MAP.get(key)
    if (cached) {
      return cached.invoice
    }
  }

  const sellerId = input.sellerId || '11111111-1111-1111-1111-111111111105'
  const clientTxId = input.clientTxId || null
  const rawExchangeItems: SaleExchangeItemInput[] = Array.isArray(input.exchangeItems)
    ? input.exchangeItems.filter((x) => toNum(x.quantity) > 0)
    : []
  const computedExchangeTotal =
    Math.round(
      rawExchangeItems.reduce(
        (s, ex) => s + toNum(ex.totalLine, toNum(ex.quantity) * toNum(ex.unitPrice)),
        0
      ) * 100
    ) / 100
  const exchangeTotal =
    rawExchangeItems.length > 0
      ? computedExchangeTotal
      : Math.max(0, Math.round(toNum(input.exchangeTotal, 0) * 100) / 100)

  // Enforce Return Policy Rules 1..5 server-side when in-sale return/exchange items are attached
  if (rawExchangeItems.length > 0) {
    const sellerCtxCheck = await resolvePosSellerContext(sellerId)
    const { evaluation } = await validateReturnAgainstPolicy({
      clientId: input.clientId,
      clientCode: input.clientId,
      sellerId,
      sellerCode: sellerCtxCheck.sellerCode,
      pendingReturnAmountDH: exchangeTotal,
      items: rawExchangeItems.map((ex) => {
        const meta = resolvePosArticleMeta(ex.code || ex.productId, ex.designation, toNum(ex.unitPrice))
        return {
          code: meta.code,
          designation: ex.designation || meta.designation,
          quantity: Math.max(0, toNum(ex.quantity)),
          amountDH: toNum(ex.totalLine, toNum(ex.quantity) * toNum(ex.unitPrice, meta.pu)),
        }
      }),
    })
    if (!evaluation.allowed) {
      throw new Error(evaluation.violations.map((v) => v.messageFr).join(' | '))
    }
  }
  const grossTotal =
    Math.round(
      input.items.reduce(
        (s, it) => s + toNum(it.totalLine, it.quantity * toNum(it.unitPrice) - toNum(it.discount, 0)),
        0
      ) * 100
    ) / 100
  const baseDiscount = Math.max(0, toNum(input.discount, 0))
  const finalTotal = Math.max(0, Math.round((grossTotal - baseDiscount - exchangeTotal) * 100) / 100)
  const rawReg = Math.max(0, toNum(input.regAmount, 0))
  const effectiveRegAmount =
    input.paymentMethod === 'CHEQ/EFF'
      ? rawReg > 0
        ? Math.min(rawReg, finalTotal)
        : finalTotal
      : Math.min(rawReg, finalTotal)
  const effectiveBalanceDue = Math.max(
    0,
    Math.round((finalTotal - effectiveRegAmount) * 100) / 100
  )

  const recordSaleExchanges = async (params: {
    saleId: string
    invoiceNumber: string
    sellerCode: string
    sellerName: string
    clientId: string
    clientCode: string
    clientName: string
    createdAt: string
    supabaseClient?: any
  }): Promise<SaleExchangeItem[]> => {
    if (rawExchangeItems.length === 0) return []
    const mapped: SaleExchangeItem[] = rawExchangeItems.map((ex, idx) => {
      const meta = resolvePosArticleMeta(ex.code || ex.productId, ex.designation, toNum(ex.unitPrice))
      const qty = Math.max(0, toNum(ex.quantity))
      const unitPrice = Math.max(0, toNum(ex.unitPrice, meta.pu))
      const lineTotal = Math.round(toNum(ex.totalLine, qty * unitPrice) * 100) / 100
      return {
        id: `exch-item-${idx}-${Date.now()}`,
        product_id: ex.productId,
        code: meta.code,
        ref: ex.ref ?? meta.ref ?? null,
        designation: ex.designation || meta.designation,
        quantity: qty,
        unit_price: unitPrice,
        total: lineTotal,
        reason: ex.reason || 'DLC / Périmé',
        dlc_date: ex.dlcDate || null,
      }
    })

    for (const ex of mapped) {
      await adjustSharedTruckStockMovement(
        params.sellerCode,
        ex.code || ex.product_id,
        ex.quantity,
        'RETURN_DAMAGED'
      )
    }

    await appendSharedPosOperation({
      id: `exch-sale-${params.invoiceNumber}`,
      opType: 'EXCHANGE',
      sellerCode: params.sellerCode,
      sellerId,
      sellerName: params.sellerName,
      clientCode: params.clientCode || params.clientId,
      clientName: params.clientName,
      label: `تبديل مخصوم من فاتورة ${params.invoiceNumber} — ${params.clientName}`,
      amount: exchangeTotal,
      date: params.createdAt.slice(0, 10),
      createdAt: params.createdAt,
      status: 'approved',
      items: mapped.map((m) => ({
        code: m.code,
        ref: m.ref || undefined,
        designation: m.designation,
        quantity: m.quantity,
        reason: m.reason,
      })),
      payload: {
        deductedFromInvoice: true,
        invoiceNumber: params.invoiceNumber,
        saleId: params.saleId,
        clientId: params.clientId,
        clientCode: params.clientCode,
        clientName: params.clientName,
        exchangeTotal,
        items: mapped,
      },
    })

    if (params.supabaseClient && params.clientId && params.clientId !== 'divers') {
      try {
        for (const ex of mapped) {
          await params.supabaseClient.from('product_exchanges').insert({
            seller_id: sellerId,
            client_id: params.clientId,
            returned_product_id: ex.product_id,
            returned_qty: ex.quantity,
            replacement_product_id: ex.product_id,
            replacement_qty: 0,
            reason: `[Facture ${params.invoiceNumber}] ${ex.reason}`,
          })
        }
      } catch {
        // Offline / RLS fallback already captured in shared-pos-operations.json
      }
    }

    return mapped
  }

  try {
    const supabase = await createClient()

    const pItems = input.items.map((item: SaleItemInput) => ({
      productId: item.productId,
      quantity: item.quantity,
      unitPrice: toNum(item.unitPrice),
      discount: toNum(item.discount, 0),
      totalLine: toNum(item.totalLine, item.quantity * item.unitPrice),
      costPrice: toNum(item.costPrice, 0),
    }))

    const existingSaleTx = await (async () => {
      if (!clientTxId || clientTxId === '') return null
      try {
        const { data } = await supabase
          .from('sales')
          .select('id')
          .eq('client_tx_id', clientTxId)
          .maybeSingle()
        return data?.id || null
      } catch {
        return null
      }
    })()

    if (existingSaleTx) {
      const existingInvoice = await getSaleById(String(existingSaleTx))
      if (existingInvoice) return existingInvoice
    }

    const rpcBaseArgs = {
      p_seller_id: sellerId,
      p_client_id: input.clientId,
      p_payment_method: input.paymentMethod,
      p_reg_amount: effectiveRegAmount,
      p_items: pItems,
      p_discount: baseDiscount + exchangeTotal,
      p_check_number: input.checkNumber || null,
      p_due_date: input.dueDate || null,
    }

    let { data: result, error: rpcError } = await supabase.rpc(
      'create_pda_sale',
      clientTxId ? { ...rpcBaseArgs, p_client_tx_id: clientTxId } : rpcBaseArgs
    )

    if (
      rpcError &&
      clientTxId &&
      /PGRST202|Could not find the function|p_client_tx_id/i.test(
        `${rpcError.code || ''} ${rpcError.message || ''}`
      )
    ) {
      const retry = await supabase.rpc('create_pda_sale', rpcBaseArgs)
      result = retry.data
      rpcError = retry.error
      if (!rpcError && result && (result as Record<string, unknown>).id) {
        await supabase
          .from('sales')
          .update({ client_tx_id: clientTxId, external_id: clientTxId })
          .eq('id', String((result as Record<string, unknown>).id))
      }
    }

    if (!rpcError && result) {
      const saleData = result as Record<string, unknown>

      const { data: sale, error: saleError } = await supabase
        .from('sales')
        .select(
          `
          id,
          invoice_number,
          total,
          discount,
          reg_amount,
          payment_method,
          check_number,
          due_date,
          created_at,
          seller:profiles!seller_id(full_name, seller_code, phone),
          client:clients!client_id(id, name, code, phone, ice, address, balance, prix_type, sector:sectors!sector_id(id, code, name))
        `
        )
        .eq('id', saleData.id)
        .single()

      if (!saleError && sale) {
        const { data: items } = await supabase
          .from('sale_items')
          .select(
            `
            id,
            sale_id,
            product_id,
            quantity,
            unit_price,
            discount,
            total,
            product:products!product_id(code, designation, ref)
          `
          )
          .eq('sale_id', saleData.id)

        const sellerRecord = asRecord(sale.seller)
        const mappedSeller: Seller = {
          id: sellerId,
          agency_id: '',
          full_name: asString(sellerRecord.full_name, 'SAID KENCHOUR'),
          seller_code: asString(sellerRecord.seller_code, '105'),
          phone: asString(sellerRecord.phone, '0536 60 00 45'),
        }

        const clientRecord = asRecord(sale.client)
        const sectorRecord = asRecord(clientRecord.sector)
        const mappedClient: Client = {
          id: asString(clientRecord.id) || input.clientId,
          agency_id: '',
          sector_id: asString(sectorRecord.id) || null,
          code: asString(clientRecord.code, '999'),
          name: asString(clientRecord.name, '#clients divers'),
          phone: asString(clientRecord.phone) || null,
          ice: asString(clientRecord.ice) || null,
          address: asString(clientRecord.address) || null,
          balance: toNum(clientRecord.balance),
          prix_type: (asString(clientRecord.prix_type, 'detail') as Client['prix_type']),
          notes: null,
          is_active: true,
          created_at: '',
          updated_at: '',
          sector: sectorRecord.id
            ? {
                id: asString(sectorRecord.id),
                code: asString(sectorRecord.code),
                name: asString(sectorRecord.name),
              }
            : null,
        }

        const mappedItems: SaleItem[] = (items || []).map((item) => {
          const productRecord = asRecord(item.product)
          return {
            id: item.id,
            sale_id: item.sale_id,
            product_id: item.product_id,
            quantity: item.quantity,
            unit_price: toNum(item.unit_price),
            discount: toNum(item.discount, 0),
            total: toNum(item.total),
            product: productRecord.code
              ? {
                  code: asString(productRecord.code),
                  designation: asString(productRecord.designation),
                  ref: asString(productRecord.ref) || null,
                }
              : null,
          }
        })

        const sellerCtx = await resolvePosSellerContext(sellerId, mappedSeller.seller_code)
        const mappedExchanges = await recordSaleExchanges({
          saleId: sale.id,
          invoiceNumber: sale.invoice_number,
          sellerCode: mappedSeller.seller_code || sellerCtx.sellerCode,
          sellerName: mappedSeller.full_name || sellerCtx.sellerName,
          clientId: mappedClient.id,
          clientCode: mappedClient.code,
          clientName: mappedClient.name,
          createdAt: sale.created_at,
          supabaseClient: supabase,
        })

        const netSaleTotal = Math.max(0, toNum(sale.total, finalTotal))
        const netSaleReg = toNum(sale.reg_amount, effectiveRegAmount)
        const netBalanceDue = Math.max(0, Math.round((netSaleTotal - netSaleReg) * 100) / 100)

        const invoice: Invoice = {
          id: sale.id,
          invoice_number: sale.invoice_number,
          header: 'Central Danone *Depositaire Rif *',
          seller: mappedSeller,
          client: mappedClient,
          items: mappedItems,
          payment: {
            method: (sale.payment_method as PaymentMethod) || input.paymentMethod,
            regAmount: netSaleReg,
            checkNumber: asString(sale.check_number) || null,
            dueDate: asString(sale.due_date) || null,
            total: netSaleTotal,
            balanceDue: netBalanceDue,
          },
          total: netSaleTotal,
          gross_total: grossTotal,
          exchange_total: exchangeTotal,
          exchange_items: mappedExchanges,
          discount: baseDiscount,
          reg_amount: netSaleReg,
          balance_due: netBalanceDue,
          payment_method: (sale.payment_method as PaymentMethod) || input.paymentMethod,
          check_number: asString(sale.check_number) || null,
          due_date: asString(sale.due_date) || null,
          signature: input.signature || ((sale as any).signature as string) || null,
          clientTxId: asString((sale as any).client_tx_id || clientTxId) || null,
          casiers_delivered: input.casiersDelivered ?? 0,
          casiers_returned: input.casiersReturned ?? 0,
          casiers_balance_after: (mappedClient.casiers_balance ?? 0) + ((input.casiersDelivered ?? 0) - (input.casiersReturned ?? 0)),
          created_at: sale.created_at,
        }

        if (key) {
          cleanupOldIdempotencyKeys()
          PROCESSED_IDEMPOTENCY_MAP.set(key, { invoice, timestamp: Date.now() })
        }

        // Stock deduction already performed atomically inside create_pda_sale RPC;
        // no separate deductSharedTruckStockForSale call needed here (avoid double deduction).
        await recordSharedPosSaleAndClientBalance({
          saleId: invoice.id,
          invoiceNumber: invoice.invoice_number,
          idempotencyKey: key || null,
          clientTxId: clientTxId,
          sellerCode: mappedSeller.seller_code || sellerCtx.sellerCode,
          sellerName: mappedSeller.full_name || sellerCtx.sellerName,
          clientId: mappedClient.id,
          clientCode: mappedClient.code,
          clientName: mappedClient.name,
          paymentMethod: invoice.payment_method,
          checkNumber: invoice.check_number,
          dueDate: invoice.due_date,
          items: mappedItems.map((mi) => ({
            code: mi.product?.code || mi.product_id,
            ref: mi.product?.ref || null,
            designation: mi.product?.designation || mi.product_id,
            prix: mi.unit_price,
            qte: mi.quantity,
            total: mi.total,
          })),
          grossTotal,
          exchangeTotal,
          exchangeItems: mappedExchanges.map((ex) => ({
            code: ex.code,
            ref: ex.ref || null,
            designation: ex.designation,
            prix: ex.unit_price,
            qte: ex.quantity,
            total: ex.total,
            reason: ex.reason,
            dlcDate: ex.dlc_date || null,
          })),
          total: invoice.total,
          received: invoice.reg_amount,
          balanceDue: invoice.balance_due,
          casiersDelivered: invoice.casiers_delivered,
          casiersReturned: invoice.casiers_returned,
          createdAt: invoice.created_at,
        })

        // Auto-reactivate a closed client whenever a new invoice is recorded for them
        if (mappedClient.id && mappedClient.id !== 'divers') {
          try {
            await supabase
              .from('clients')
              .update({
                shop_status: 'ACTIF',
                is_active: true,
                closed_at: null,
                closed_reason: null,
                last_visit_at: invoice.created_at,
                last_visit_outcome: 'SALE',
              })
              .eq('id', mappedClient.id)
          } catch {
            // Non-blocking: shared-clients-data.json already reactivated above
          }
        }

        revalidatePath('/sales')
        revalidatePath('/sales/new')
        revalidatePath('/clients')
        revalidatePath('/invoices')
        revalidatePath('/inventory/change')

        return invoice
      }
    }
  } catch (err) {
    console.warn('Supabase RPC offline in createSale, persisting via shared SALGES store:', err)
  }

  // Resilient shared-file persistence fallback (works seamlessly across SALGES_pos & SALGES_Desktop)
  const now = new Date()
  const sellerCtx = await resolvePosSellerContext(sellerId)
  const invoiceNumber =
    input.temporaryInvoiceNumber ||
    `BL${sellerCtx.sellerCode}-${String(Date.now()).slice(-6)}`
  const discount = baseDiscount
  const regAmount = effectiveRegAmount
  const balanceDue = effectiveBalanceDue

  const sharedClient = await lookupSharedClient(input.clientId)
  const fallbackClient: Client = sharedClient
    ? {
        ...sharedClient,
        balance: Math.round((sharedClient.balance + balanceDue) * 100) / 100,
      }
    : {
        id: input.clientId,
        agency_id: sellerCtx.agencyId || `11111111-0000-0000-0000-000000000${sellerCtx.sellerCode.padStart(3, '0').slice(-3)}`,
        sector_id: null,
        code: input.clientId === 'divers' ? '999' : String(input.clientId),
        name: input.clientId === 'divers' ? '#clients divers (Clients Camion)' : 'Client Comptoir',
        phone: null,
        ice: null,
        address: null,
        balance: balanceDue,
        prix_type: 'detail',
        notes: null,
        is_active: true,
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
      }

  const fallbackSeller: Seller = {
    id: sellerCtx.sellerId,
    agency_id: sellerCtx.agencyId,
    full_name: sellerCtx.sellerName,
    seller_code: sellerCtx.sellerCode,
    phone: '0536 60 00 45',
  }

  const saleId = `sale-${Date.now()}`
  const mappedSaleItems: SaleItem[] = input.items.map((it, idx) => {
    const meta = resolvePosArticleMeta(it.productId, undefined, it.unitPrice)
    return {
      id: `item-${idx}-${Date.now()}`,
      sale_id: saleId,
      product_id: it.productId,
      quantity: it.quantity,
      unit_price: it.unitPrice,
      discount: it.discount,
      total: it.totalLine || it.quantity * it.unitPrice,
      cost_price: it.costPrice || 0,
      product: {
        code: meta.code,
        designation: meta.designation,
        ref: meta.ref,
      },
    }
  })

  await deductSharedTruckStockForSale(
    sellerCtx.sellerCode,
    mappedSaleItems.map((mi) => ({
      productId: mi.product_id,
      code: mi.product?.code,
      designation: mi.product?.designation,
      unitPrice: mi.unit_price,
      quantity: mi.quantity,
    }))
  )

  const mappedExchanges = await recordSaleExchanges({
    saleId,
    invoiceNumber,
    sellerCode: sellerCtx.sellerCode,
    sellerName: sellerCtx.sellerName,
    clientId: fallbackClient.id,
    clientCode: fallbackClient.code,
    clientName: fallbackClient.name,
    createdAt: now.toISOString(),
  })

  const sharedSaved = await recordSharedPosSaleAndClientBalance({
    saleId,
    invoiceNumber,
    idempotencyKey: key || null,
    clientTxId,
    sellerCode: sellerCtx.sellerCode,
    sellerName: sellerCtx.sellerName,
    clientId: fallbackClient.id,
    clientCode: fallbackClient.code,
    clientName: fallbackClient.name,
    paymentMethod: input.paymentMethod,
    checkNumber: input.checkNumber || null,
    dueDate: input.dueDate || null,
    items: mappedSaleItems.map((mi) => ({
      code: mi.product?.code || mi.product_id,
      ref: mi.product?.ref || null,
      designation: mi.product?.designation || mi.product_id,
      prix: mi.unit_price,
      qte: mi.quantity,
      total: mi.total,
    })),
    grossTotal,
    exchangeTotal,
    exchangeItems: mappedExchanges.map((ex) => ({
      code: ex.code,
      ref: ex.ref || null,
      designation: ex.designation,
      prix: ex.unit_price,
      qte: ex.quantity,
      total: ex.total,
      reason: ex.reason,
      dlcDate: ex.dlc_date || null,
    })),
    total: finalTotal,
    received: regAmount,
    balanceDue,
    casiersDelivered: input.casiersDelivered ?? 0,
    casiersReturned: input.casiersReturned ?? 0,
    createdAt: now.toISOString(),
  })

  await posSyncSaleToSupabase({
    external_id: key || saleId,
    invoice_number: invoiceNumber,
    seller_code: sellerCtx.sellerCode,
    client_id: fallbackClient.id,
    client_code: fallbackClient.code,
    client_name: fallbackClient.name,
    client_balance: fallbackClient.balance,
    payment_method: input.paymentMethod,
    check_number: input.checkNumber || null,
    due_date: input.dueDate || null,
    discount,
    gross_total: grossTotal,
    exchange_total: exchangeTotal,
    client_tx_id: clientTxId,
    exchange_items: mappedExchanges.map((ex) => ({
      code: ex.code,
      ref: ex.ref || null,
      designation: ex.designation,
      prix: ex.unit_price,
      qte: ex.quantity,
      total: ex.total,
      reason: ex.reason,
      dlcDate: ex.dlc_date || null,
    })),
    total: finalTotal,
    reg_amount: regAmount,
    casiers_delivered: input.casiersDelivered ?? 0,
    casiers_returned: input.casiersReturned ?? 0,
    status: 'validated',
    created_at: now.toISOString(),
    items: mappedSaleItems.map((mi) => ({
      productId: mi.product_id,
      code: mi.product?.code || mi.product_id,
      ref: mi.product?.ref || null,
      designation: mi.product?.designation || mi.product_id,
      unitPrice: mi.unit_price,
      quantity: mi.quantity,
      discount: mi.discount,
      totalLine: mi.total,
    })),
  }).catch(() => null)

  if (input.requireRemotePersistence && !sharedSaved) {
    throw new Error('Impossible d\'enregistrer la vente sur le serveur (Supabase et stockage partagé indisponibles)')
  }

  const invoice: Invoice = {
    id: saleId,
    invoice_number: invoiceNumber,
    header: 'Central Danone *Depositaire Rif *',
    seller: fallbackSeller,
    client: fallbackClient,
    items: mappedSaleItems,
    payment: {
      method: input.paymentMethod,
      regAmount,
      checkNumber: input.checkNumber || null,
      dueDate: input.dueDate || null,
      total: finalTotal,
      balanceDue,
    },
    total: finalTotal,
    gross_total: grossTotal,
    exchange_total: exchangeTotal,
    exchange_items: mappedExchanges,
    discount,
    reg_amount: regAmount,
    balance_due: balanceDue,
    payment_method: input.paymentMethod,
    check_number: input.checkNumber || null,
    due_date: input.dueDate || null,
    signature: input.signature || null,
    casiers_delivered: input.casiersDelivered ?? 0,
    casiers_returned: input.casiersReturned ?? 0,
    casiers_balance_after:
      (fallbackClient.casiers_balance ?? 0) +
      ((input.casiersDelivered ?? 0) - (input.casiersReturned ?? 0)),
    created_at: now.toISOString(),
  }

  if (key) {
    cleanupOldIdempotencyKeys()
    PROCESSED_IDEMPOTENCY_MAP.set(key, { invoice, timestamp: Date.now() })
  }

  revalidatePath('/sales')
  revalidatePath('/sales/new')
  revalidatePath('/invoices')
  revalidatePath('/inventory/change')

  return invoice
}

export async function getSaleById(id: string): Promise<Invoice | null> {
  try {
    const supabase = await createClient()

    const { data: sale, error: saleError } = await supabase
      .from('sales')
      .select(
        `
        id,
        invoice_number,
        total,
        discount,
        reg_amount,
        payment_method,
        check_number,
        due_date,
        created_at,
        seller:profiles!seller_id(full_name, seller_code, phone),
        client:clients!client_id(id, name, code, phone, ice, address, balance, prix_type, sector:sectors!sector_id(id, code, name))
      `
      )
      .eq('id', id)
      .single()

    if (!saleError && sale) {
      const { data: items, error: itemsError } = await supabase
        .from('sale_items')
        .select(
          `
          id,
          sale_id,
          product_id,
          quantity,
          unit_price,
          discount,
          total,
          product:products!product_id(code, designation, ref)
        `
        )
        .eq('sale_id', id)

      if (!itemsError) {
        const sellerRecord = asRecord(sale.seller)
        const mappedSeller: Seller = {
          id: '',
          agency_id: '',
          full_name: asString(sellerRecord.full_name),
          seller_code: asString(sellerRecord.seller_code),
          phone: asString(sellerRecord.phone) || null,
        }

        const clientRecord = asRecord(sale.client)
        const sectorRecord = asRecord(clientRecord.sector)
        const mappedClient: Client = {
          id: asString(clientRecord.id) || '',
          agency_id: '',
          sector_id: asString(sectorRecord.id) || null,
          code: asString(clientRecord.code),
          name: asString(clientRecord.name),
          phone: asString(clientRecord.phone) || null,
          ice: asString(clientRecord.ice) || null,
          address: asString(clientRecord.address) || null,
          balance: toNum(clientRecord.balance),
          prix_type: (asString(clientRecord.prix_type, 'detail') as Client['prix_type']),
          notes: null,
          is_active: true,
          created_at: '',
          updated_at: '',
          sector: sectorRecord.id
            ? {
                id: asString(sectorRecord.id),
                code: asString(sectorRecord.code),
                name: asString(sectorRecord.name),
              }
            : null,
        }

        const mappedItems: SaleItem[] = (items || []).map((item) => {
          const productRecord = asRecord(item.product)
          return {
            id: item.id,
            sale_id: item.sale_id,
            product_id: item.product_id,
            quantity: item.quantity,
            unit_price: toNum(item.unit_price),
            discount: toNum(item.discount, 0),
            total: toNum(item.total),
            product: productRecord.code
              ? {
                  code: asString(productRecord.code),
                  designation: asString(productRecord.designation),
                  ref: asString(productRecord.ref) || null,
                }
              : null,
          }
        })

        return {
          id: sale.id,
          invoice_number: sale.invoice_number,
          header: 'Central Danone *Depositaire Rif *',
          seller: mappedSeller,
          client: mappedClient,
          items: mappedItems,
          payment: {
            method: sale.payment_method as PaymentMethod,
            regAmount: toNum(sale.reg_amount),
            checkNumber: asString(sale.check_number) || null,
            dueDate: asString(sale.due_date) || null,
            total: toNum(sale.total),
            balanceDue: toNum(sale.total) - toNum(sale.reg_amount),
          },
          total: toNum(sale.total),
          discount: toNum(sale.discount, 0),
          reg_amount: toNum(sale.reg_amount),
          balance_due: toNum(sale.total) - toNum(sale.reg_amount),
          payment_method: sale.payment_method as PaymentMethod,
          check_number: asString(sale.check_number) || null,
          due_date: asString(sale.due_date) || null,
          created_at: sale.created_at,
        }
      }
    }
  } catch {
    // fallback to shared POS sales
  }

  const tickets = await readSharedPosSales()
  const ticket = tickets.find((t) => String(t.saleId) === id || String(t.id) === id)
  if (!ticket) return null

  const ctx = await resolvePosSellerContext()
  const method = (String(ticket.paymentMode || 'ESPECE') as PaymentMethod)
  const total = Number(ticket.total || 0)
  const regAmount = Number(ticket.received ?? total)
  const balanceDue = Math.max(0, total - regAmount)
  const exchangeItems: SaleExchangeItem[] = Array.isArray(ticket.exchangeItems)
    ? ticket.exchangeItems.map((ex: any, idx: number) => ({
        id: `exch-${idx}`,
        product_id: `prod-${ex.code || idx}`,
        code: String(ex.code || ''),
        ref: ex.ref ? String(ex.ref) : null,
        designation: String(ex.designation || ex.code || ''),
        quantity: Number(ex.qte ?? ex.quantity ?? 0),
        unit_price: Number(ex.prix ?? ex.unitPrice ?? 0),
        total: Number(ex.total ?? 0),
        reason: String(ex.reason || 'DLC / Périmé'),
        dlc_date: ex.dlcDate ? String(ex.dlcDate) : null,
      }))
    : []

  return {
    id: String(ticket.saleId || ticket.id),
    invoice_number: String(ticket.id),
    header: 'Central Danone *Depositaire Rif *',
    seller: {
      id: ctx.sellerId,
      agency_id: ctx.agencyId,
      full_name: ctx.sellerName,
      seller_code: String(ticket.sellerCode || ctx.sellerCode),
      phone: null,
    },
    client: {
      id: String(ticket.clientId || 'divers'),
      agency_id: ctx.agencyId,
      sector_id: null,
      code: String(ticket.clientCode || ticket.clientId || '999'),
      name: String(ticket.client || 'Client'),
      phone: null,
      ice: null,
      address: null,
      balance: balanceDue,
      prix_type: 'detail',
      notes: null,
      is_active: true,
      created_at: String(ticket.createdAt || ''),
      updated_at: String(ticket.createdAt || ''),
      sector: null,
    },
    items: (Array.isArray(ticket.items) ? ticket.items : []).map((it: any, idx: number) => ({
      id: `item-${idx}`,
      sale_id: String(ticket.saleId || ticket.id),
      product_id: `prod-${it.code}`,
      quantity: Number(it.qte || 0),
      unit_price: Number(it.prix || 0),
      discount: 0,
      total: Number(it.total || 0),
      product: {
        code: String(it.code || ''),
        designation: String(it.designation || it.code || ''),
        ref: it.ref ? String(it.ref) : null,
      },
    })),
    payment: {
      method,
      regAmount,
      checkNumber: ticket.checkNumber ? String(ticket.checkNumber) : null,
      dueDate: ticket.dueDate ? String(ticket.dueDate) : null,
      total,
      balanceDue,
    },
    total,
    gross_total: Number(ticket.grossTotal ?? total + Number(ticket.exchangeTotal || 0)),
    exchange_total: Number(ticket.exchangeTotal || 0),
    exchange_items: exchangeItems,
    discount: 0,
    reg_amount: regAmount,
    balance_due: balanceDue,
    payment_method: method,
    check_number: ticket.checkNumber ? String(ticket.checkNumber) : null,
    due_date: ticket.dueDate ? String(ticket.dueDate) : null,
    created_at: String(ticket.createdAt || new Date().toISOString()),
  }
}

export async function getSales() {
  try {
    const supabase = await createClient()

    const { data, error } = await supabase
      .from('sales')
      .select(
        `
        id,
        invoice_number,
        total,
        discount,
        reg_amount,
        payment_method,
        check_number,
        due_date,
        created_at,
        client:clients!client_id(name, code),
        seller:profiles!seller_id(full_name)
      `
      )
      .order('created_at', { ascending: false })

    if (!error && data && data.length > 0) {
      return data
    }
  } catch {
    // fallback to shared POS sales
  }

  const ctx = await resolvePosSellerContext()
  const tickets = await readSharedPosSales(ctx.sellerCode)
  return tickets.map((t) => ({
    id: String(t.saleId || t.id),
    invoice_number: String(t.id),
    total: Number(t.total || 0),
    discount: 0,
    reg_amount: Number(t.received ?? t.total ?? 0),
    payment_method: String(t.paymentMode || 'ESPECE'),
    check_number: t.checkNumber || null,
    due_date: t.dueDate || null,
    created_at: String(t.createdAt || new Date().toISOString()),
    client: { name: String(t.client || 'Client'), code: String(t.clientCode || '999') },
    seller: { full_name: ctx.sellerName },
  }))
}

let salesSupabaseCooldownUntil = 0

export async function getSalesHistory(startDate?: string, endDate?: string, paymentMethod?: string) {
  let supabaseData: any[] = []

  if (Date.now() >= salesSupabaseCooldownUntil) {
    try {
      const supabase = await createClient()

      let query = supabase
        .from('sales')
        .select(
          `
          id,
          invoice_number,
          total,
          gross_total,
          exchange_total,
          exchange_items,
          payment_method,
          reg_amount,
          created_at,
          client:clients!client_id(id, name, code, address, notes, phone, balance),
          seller:profiles!seller_id(full_name, seller_code)
        `
        )
        .order('created_at', { ascending: false })

      if (paymentMethod) {
        query = query.eq('payment_method', paymentMethod)
      }

      if (startDate) {
        query = query.gte('created_at', `${startDate}T00:00:00`)
      }
      if (endDate) {
        query = query.lte('created_at', `${endDate}T23:59:59.999`)
      }

      const timeoutPromise = new Promise<{ data: null; error: Error }>((resolve) =>
        setTimeout(() => resolve({ data: null, error: new Error('timeout') }), 350)
      )

      const { data, error } = await Promise.race([query, timeoutPromise])

      if (!error && data) {
        supabaseData = data
      }
      if (error) {
        salesSupabaseCooldownUntil = Date.now() + 60000
      }
    } catch {
      salesSupabaseCooldownUntil = Date.now() + 60000
    }
  }

  // Local shared POS sales (offline / not-yet-synced invoices, incl. credit sales)
  const ctx = await resolvePosSellerContext()
  const tickets = await readSharedPosSales(ctx.sellerCode)
  const localData = tickets
    .filter((t) => {
      const d = String(t.createdAt || '').slice(0, 10)
      if (startDate && d && d < startDate) return false
      if (endDate && d && d > endDate) return false
      if (paymentMethod && String(t.paymentMode || 'ESPECE') !== paymentMethod) return false
      return true
    })
    .map((t) => ({
      id: String(t.saleId || t.id),
      invoice_number: String(t.id),
      total: Number(t.total || 0),
      gross_total: Number(t.grossTotal ?? Number(t.total || 0) + Number(t.exchangeTotal || 0)),
      exchange_total: Number(t.exchangeTotal || 0),
      exchange_items: Array.isArray(t.exchangeItems)
        ? t.exchangeItems.map((ex: any) => ({
            code: String(ex.code || ''),
            designation: String(ex.designation || ''),
            quantity: Number(ex.qte ?? ex.quantity ?? 0),
            unitPrice: Number(ex.prix ?? ex.unitPrice ?? 0),
            total: Number(ex.total || 0),
            reason: String(ex.reason || 'DLC / Périmé'),
          }))
        : [],
      payment_method: String(t.paymentMode || 'ESPECE'),
      reg_amount: Number(
        t.received ??
          (String(t.paymentMode || 'ESPECE').toUpperCase() === 'CREDIT' ? 0 : t.total ?? 0)
      ),
      cancelled: Boolean(t.cancelled),
      cancel_reason: t.cancelReason ? String(t.cancelReason) : undefined,
      items: Array.isArray(t.items)
        ? t.items.map((it: any) => ({
            code: String(it.code || ''),
            designation: String(it.designation || ''),
            quantity: Number(it.qte ?? it.quantity ?? 0),
            unitPrice: Number(it.prix ?? it.unitPrice ?? 0),
            total: Number(it.total || 0),
          }))
        : [],
      created_at: String(t.createdAt || new Date().toISOString()),
      client: {
        name: String(t.client || 'Client'),
        code: String(t.clientCode || t.clientId || '999'),
        id: String(t.clientId || '999'),
        address: null,
        notes: null,
        phone: null,
        balance: Number((t.clientBalance ?? t.balanceDue ?? t.total) || 0),
      },
      seller: {
        full_name: ctx.sellerName,
        seller_code: ctx.sellerCode,
      },
    }))

  // Merge: local first, Supabase overlay wins on id collision (no duplicates)
  const merged = new Map<string, any>()
  for (const s of localData) merged.set(s.id, s)
  for (const s of supabaseData) merged.set(s.id, s)

  return Array.from(merged.values())
}

export async function cancelPosSale(input: {
  saleId: string
  invoiceNumber: string
  reason: string
  clientCode?: string
  amount?: number
}) {
  const sellerCtx = await resolvePosSellerContext()
  const nowIso = new Date().toISOString()

  try {
    const salesPath = getSharedFilePath('shared-pos-sales.json')
    const tickets = await readJsonSafely<Array<Record<string, unknown>>>(salesPath, [])
    if (Array.isArray(tickets) && tickets.length > 0) {
      const next = tickets.map((t) => {
        const match =
          String(t.id || '') === input.invoiceNumber ||
          String(t.saleId || '') === input.saleId ||
          String(t.id || '') === input.saleId
        if (!match) return t
        return {
          ...t,
          cancelled: true,
          cancelReason: input.reason,
          cancelledAt: nowIso,
        }
      })
      await writeJsonAtomically(salesPath, next)
    }
  } catch (err) {
    console.warn('Unable to mark cancelled BL in shared-pos-sales.json:', err)
  }

  await appendSharedPosOperation({
    id: `CANCEL-${input.invoiceNumber || input.saleId}`,
    opType: 'SALE_CANCEL' as any,
    sellerCode: sellerCtx.sellerCode,
    sellerId: sellerCtx.sellerId,
    sellerName: sellerCtx.sellerName,
    clientCode: input.clientCode,
    label: `Annulation ${input.invoiceNumber}: ${input.reason}`,
    amount: Number(input.amount || 0),
    date: nowIso.slice(0, 10),
    createdAt: nowIso,
    status: 'approved',
    payload: {
      invoice_number: input.invoiceNumber,
      sale_id: input.saleId,
      seller_code: sellerCtx.sellerCode,
      client_code: input.clientCode,
      amount: input.amount || 0,
      reason: input.reason,
    },
  })

  await posCancelSaleInSupabase({
    invoice_number: input.invoiceNumber,
    sale_id: input.saleId,
    seller_code: sellerCtx.sellerCode,
    client_code: input.clientCode,
    amount: input.amount,
    reason: input.reason,
  })

  revalidatePath('/sales/history')
  revalidatePath('/summary')
  return { success: true }
}

export async function getCreditSales(startDate?: string, endDate?: string) {
  return getSalesHistory(startDate, endDate, 'CREDIT')
}

export async function getFinancialMovements(startDate?: string, endDate?: string) {
  try {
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

    if (!error && data && data.length > 0) {
      const rows = data as Record<string, unknown>[]
      let cumulative = 0
      return rows.map((row) => {
        const amount = toNum(row.amount)
        cumulative += amount
        return {
          id: String(row.id),
          type: String(row.type ?? ''),
          amount,
          description: row.description ? String(row.description) : null,
          reference_id: row.reference_id ? String(row.reference_id) : null,
          reference_type: row.reference_type ? String(row.reference_type) : null,
          date: String(row.date ?? ''),
          created_at: String(row.created_at ?? ''),
          solde: cumulative,
        }
      })
    }
  } catch {
    // fallback to shared POS sales + operations
  }

  const ctx = await resolvePosSellerContext()
  const [tickets, ops] = await Promise.all([
    readSharedPosSales(ctx.sellerCode),
    readSharedPosOperations(ctx.sellerCode),
  ])

  const combined: Array<{
    id: string
    type: string
    amount: number
    description: string | null
    reference_id: string | null
    reference_type: string | null
    date: string
    created_at: string
  }> = []

  for (const t of tickets) {
    const dt = String(t.createdAt || new Date().toISOString())
    const dOnly = dt.slice(0, 10)
    if (startDate && dOnly < startDate) continue
    if (endDate && dOnly > endDate) continue
    const rec = Number(t.received ?? t.total ?? 0)
    if (rec > 0) {
      combined.push({
        id: `mvt-${t.id}`,
        type: 'VENTE',
        amount: rec,
        description: `Vente ${t.id} — ${t.client || 'Client'} (${t.paymentMode || 'ESPECE'})`,
        reference_id: String(t.id),
        reference_type: 'SALE',
        date: dt,
        created_at: dt,
      })
    }
  }

  for (const op of ops) {
    if (op.opType !== 'QUITTANCE' && op.opType !== 'EXPENSE' && op.opType !== 'RETURN') {
      continue
    }
    const dOnly = String(op.date || op.createdAt).slice(0, 10)
    if (startDate && dOnly < startDate) continue
    if (endDate && dOnly > endDate) continue
    const signedAmount =
      op.opType === 'EXPENSE' || op.opType === 'RETURN'
        ? -Math.abs(Number(op.amount || 0))
        : Math.abs(Number(op.amount || 0))
    combined.push({
      id: op.id,
      type: op.opType,
      amount: signedAmount,
      description: op.label || op.category || op.opType,
      reference_id: op.id,
      reference_type: op.opType,
      date: op.createdAt,
      created_at: op.createdAt,
    })
  }

  combined.sort((a, b) => a.date.localeCompare(b.date))
  let cumulative = 0
  return combined.map((row) => {
    cumulative += row.amount
    return { ...row, solde: cumulative }
  })
}

export interface ClientLastProductPurchase {
  invoiceNumber: string
  date: string
  quantity: number
  unitPrice: number
  total: number
}

/**
 * Returns the quantity of a given product in the most recent invoice of a client
 * (used by the PDA quantity popup for fresh milk / حليب طري).
 */
export async function getClientLastProductPurchase(input: {
  clientId?: string | null
  clientCode?: string | null
  productId?: string | null
  productCode?: string | null
}): Promise<ClientLastProductPurchase | null> {
  try {
    const clientKeys = new Set(
      [input.clientId, input.clientCode]
        .map((v) => String(v || '').trim())
        .filter((v) => v && v !== 'divers' && v !== '999')
    )
    const productKeys = new Set(
      [input.productCode, input.productId]
        .map((v) => String(v || '').trim())
        .filter(Boolean)
    )
    if (clientKeys.size === 0 || productKeys.size === 0) return null

    const tickets = await readSharedPosSales()
    const sorted = tickets
      .filter((t) =>
        [t.clientCode, t.clientId].some((k) => k != null && clientKeys.has(String(k).trim()))
      )
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))

    for (const t of sorted) {
      const items: Array<Record<string, any>> = Array.isArray(t.items) ? t.items : []
      const lines = items.filter((it) =>
        [it.code, it.productId, it.product_id].some(
          (k) => k != null && productKeys.has(String(k).trim())
        )
      )
      if (lines.length === 0) continue
      const quantity = lines.reduce((s, it) => s + toNum(it.qte ?? it.quantity), 0)
      const total = lines.reduce(
        (s, it) => s + toNum(it.total, toNum(it.qte ?? it.quantity) * toNum(it.prix ?? it.unitPrice)),
        0
      )
      return {
        invoiceNumber: String(t.id || t.saleId || ''),
        date: String(t.createdAt || ''),
        quantity,
        unitPrice: toNum(lines[0].prix ?? lines[0].unitPrice),
        total: Math.round(total * 100) / 100,
      }
    }
  } catch (err) {
    console.warn('getClientLastProductPurchase failed:', err)
  }
  return null
}
