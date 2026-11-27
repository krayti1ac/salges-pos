import { NextResponse } from 'next/server'
import { createSale } from '@/lib/actions/sales'
import type { PaymentMethod, SaleItemInput } from '@/lib/types/sales'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { getSharedFilePath, readJsonSafely, writeJsonAtomically } from '@/lib/shared-paths'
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
      checkNumber,
      dueDate,
      temporaryInvoiceNumber,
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
      if (!it.productId || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new Error('INVALID_SALE_ITEM')
      }
      return {
        productId: String(it.productId),
        quantity,
        packageCount: Number(it.packageCount) || 1,
        unitPrice,
        discount,
        totalLine:
          Number.isFinite(Number(it.totalLine))
            ? Number(it.totalLine)
            : quantity * unitPrice - discount,
      }
    })

    const idempotencyKey = queueId || temporaryInvoiceNumber

    const invoice = await createSale({
      sellerId: session.seller.id,
      clientId: clientId || 'divers',
      items: saleItems,
      paymentMethod: (paymentMethod as PaymentMethod) || 'ESPECE',
      regAmount: Number(regAmount) || 0,
      discount: Number(discount) || 0,
      checkNumber: checkNumber || null,
      dueDate: dueDate || null,
      idempotencyKey,
      temporaryInvoiceNumber: temporaryInvoiceNumber || null,
      signature: signature || null,
      casiersDelivered: Number(casiersDelivered) || 0,
      casiersReturned: Number(casiersReturned) || 0,
      requireRemotePersistence: true,
    })

    try {
      const salesPath = getSharedFilePath('shared-pos-sales.json')
      const existing = await readJsonSafely<Array<Record<string, unknown>>>(salesPath, [])
      const ticketId = invoice.invoice_number || invoice.id
      const mirroredTicket: Record<string, unknown> = {
        id: ticketId,
        saleId: invoice.id,
        idempotencyKey: idempotencyKey || null,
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
        received: Number(invoice.reg_amount ?? regAmount ?? 0),
        balanceDue: Number(invoice.balance_due ?? 0),
        rendu: 0,
        casiersDelivered: Number(casiersDelivered) || 0,
        casiersReturned: Number(casiersReturned) || 0,
        createdAt: invoice.created_at || new Date().toISOString(),
        source: 'SALGES_pos',
      }
      const nextTickets = [
        mirroredTicket,
        ...existing.filter((item) => item?.id !== ticketId && item?.saleId !== invoice.id),
      ].slice(0, 1000)
      await writeJsonAtomically(salesPath, nextTickets)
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
