import { NextResponse } from 'next/server'
import { createSale } from '@/lib/actions/sales'
import type { PaymentMethod, SaleExchangeItemInput, SaleItemInput } from '@/lib/types/sales'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { getSharedFilePath, updateJsonAtomically } from '@/lib/shared-paths'
import { resolvePosArticleMeta } from '@/lib/shared-truck-store'

export async function POST(req: Request) {
  try {
    const auth = await requireSellerSessionApi()
    if ('response' in auth) return auth.response
    const { session } = auth

    const body = await req.json()
    const {
      queueId,
      clientId,
      items,
      paymentMethod,
      regAmount,
      discount,
      exchangeItems,
      exchangeTotal,
      checkNumber,
      dueDate,
      temporaryInvoiceNumber,
      client_tx_id,
      signature,
      casiersDelivered,
      casiersReturned,
    } = body

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'No items provided' }, { status: 400 })
    }

    const saleItems: SaleItemInput[] = items.map((it: Record<string, unknown>) => {
      const quantity = Number(it.quantity)
      const unitPrice = Number(it.unitPrice)
      const discount = Number(it.discount) || 0
      const costPrice = Number(it.costPrice) || 0
      if (!it.productId || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new Error('INVALID_SALE_ITEM')
      }
      return {
        productId: String(it.productId),
        quantity,
        packageCount: Number(it.packageCount) || 1,
        unitPrice,
        discount,
        costPrice,
        totalLine:
          Number.isFinite(Number(it.totalLine))
            ? Number(it.totalLine)
            : quantity * unitPrice - discount,
      }
    })

    const parsedExchangeItems: SaleExchangeItemInput[] = Array.isArray(exchangeItems)
      ? exchangeItems
          .filter((ex: Record<string, unknown>) => Number(ex?.quantity) > 0)
          .map((ex: Record<string, unknown>) => {
            const quantity = Number(ex.quantity)
            const unitPrice = Number(ex.unitPrice) || 0
            return {
              productId: String(ex.productId || ex.code || ''),
              code: ex.code ? String(ex.code) : undefined,
              ref: ex.ref ? String(ex.ref) : null,
              designation: ex.designation ? String(ex.designation) : undefined,
              quantity,
              unitPrice,
              totalLine: Number.isFinite(Number(ex.totalLine))
                ? Number(ex.totalLine)
                : quantity * unitPrice,
              reason: String(ex.reason || 'DLC / Périmé'),
              dlcDate: ex.dlcDate ? String(ex.dlcDate) : null,
            }
          })
      : []

    const idempotencyKey = queueId || temporaryInvoiceNumber

    const invoice = await createSale({
      sellerId: session.seller.id,
      clientId: clientId || 'divers',
      items: saleItems,
      paymentMethod: (paymentMethod as PaymentMethod) || 'ESPECE',
      regAmount: Number(regAmount) || 0,
      discount: Number(discount) || 0,
      exchangeItems: parsedExchangeItems,
      exchangeTotal: Number(exchangeTotal) || 0,
      checkNumber: checkNumber || null,
      dueDate: dueDate || null,
      idempotencyKey,
      temporaryInvoiceNumber: temporaryInvoiceNumber || null,
      clientTxId: client_tx_id || null,
      signature: signature || null,
      casiersDelivered: Number(casiersDelivered) || 0,
      casiersReturned: Number(casiersReturned) || 0,
      requireRemotePersistence: true,
    })

    try {
      const salesPath = getSharedFilePath('shared-pos-sales.json')
      const ticketId = invoice.invoice_number || invoice.id
      const mirroredTicket: Record<string, unknown> = {
        id: ticketId,
        saleId: invoice.id,
        idempotencyKey: idempotencyKey || null,
        clientTxId: client_tx_id || invoice.clientTxId || null,
        sellerCode: session.seller.seller_code,
        agency: session.seller.seller_code
          ? `${session.seller.seller_code}:${session.seller.full_name || 'VENDEUR'}`
          : session.seller.full_name || 'POS-MOBILE',
        clientId: invoice.client?.code || invoice.client?.id || clientId || 'divers',
        clientCode: invoice.client?.code || '999',
        client: invoice.client?.name || clientId || 'Client Comptoir',
        paymentMode: (paymentMethod as string) || 'ESPECE',
        checkNumber: checkNumber || null,
        dueDate: dueDate || null,
        items: saleItems.map((it, idx) => {
          const invItem = invoice.items?.[idx]
          const meta = resolvePosArticleMeta(
            invItem?.product?.code || it.productId,
            invItem?.product?.designation,
            it.unitPrice
          )
          return {
            code: meta.code,
            ref: meta.ref,
            designation: meta.designation,
            prix: it.unitPrice,
            qte: it.quantity,
            total: it.totalLine,
          }
        }),
        total: Number(invoice.total || 0),
        grossTotal: Number(invoice.gross_total ?? invoice.total ?? 0),
        exchangeTotal: Number(invoice.exchange_total ?? 0),
        exchangeItems: (invoice.exchange_items || []).map((ex) => ({
          code: ex.code,
          ref: ex.ref || null,
          designation: ex.designation,
          prix: ex.unit_price,
          qte: ex.quantity,
          total: ex.total,
          reason: ex.reason,
          dlcDate: ex.dlc_date || null,
        })),
        received: Number(invoice.reg_amount ?? regAmount ?? 0),
        balanceDue: Number(invoice.balance_due ?? 0),
        rendu: 0,
        casiersDelivered: Number(casiersDelivered) || 0,
        casiersReturned: Number(casiersReturned) || 0,
        createdAt: invoice.created_at || new Date().toISOString(),
        source: 'SALGES_pos',
      }
      await updateJsonAtomically<Array<Record<string, unknown>>>(salesPath, [], (existing) => {
        const list = Array.isArray(existing) ? existing : []
        return [
          mirroredTicket,
          ...list.filter(
            (item) =>
              item?.id !== ticketId &&
              item?.saleId !== invoice.id &&
              (!idempotencyKey || item?.idempotencyKey !== idempotencyKey) &&
              (!client_tx_id || item?.clientTxId !== client_tx_id)
          ),
        ].slice(0, 1000)
      })
    } catch (mirrorErr) {
      console.warn('Warning: unable to mirror sale into shared-pos-sales.json:', mirrorErr)
    }

    return NextResponse.json({
      success: true,
      invoiceNumber: invoice.invoice_number,
      saleId: invoice.id,
      syncedAt: new Date().toISOString(),
    })
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'INVALID_SALE_ITEM') {
      return NextResponse.json({ error: 'Invalid sale item payload' }, { status: 400 })
    }
    console.error('Error in /api/sales/sync:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erreur de synchronisation de la vente' },
      { status: 500 }
    )
  }
}
