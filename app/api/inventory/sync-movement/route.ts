import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import {
  adjustSharedTruckStockMovement,
  appendSharedPosOperation,
} from '@/lib/shared-truck-store'

export async function POST(req: Request) {
  try {
    const auth = await requireSellerSessionApi()
    if ('response' in auth) return auth.response
    const { session } = auth
    const body = await req.json()
    const { movementId, productId, type, quantity, referenceId, notes } = body

    if (!productId) {
      return NextResponse.json({ error: 'productId required' }, { status: 400 })
    }

    const absQty = Math.abs(Number(quantity) || 0)
    const delta = type === 'VENTE' || type === 'TRANSFERT_OUT' ? -absQty : absQty

    try {
      const supabase = await createClient()
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId)
      if (isUuid) {
        const change = (type === 'VENTE' || type === 'TRANSFERT_OUT' ? -1 : 1) * absQty
        await supabase.from('stock_movements').insert({
          product_id: productId,
          seller_code: session.seller.seller_code || null,
          change,
          reason: notes || `Mouvement ${type} hors-ligne`,
          external_id: movementId ? String(movementId) : null,
          reference_id:
            referenceId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(referenceId)
              ? referenceId
              : null,
        })
      }
    } catch {
      // Supabase insert fallback
    }

    if (type !== 'VENTE' && absQty > 0) {
      await adjustSharedTruckStockMovement(
        session.seller.seller_code,
        String(productId),
        delta,
        type === 'RETOUR' ? 'RETURN_HEALTHY' : 'ADJUST'
      )
      await appendSharedPosOperation({
        id: String(movementId || `MVT-${Date.now()}`),
        opType: type === 'RETOUR' ? 'RETURN' : 'TRANSFER',
        sellerCode: session.seller.seller_code,
        sellerId: session.seller.id,
        sellerName: session.seller.full_name,
        label: notes || `Mouvement ${type}`,
        amount: 0,
        date: new Date().toISOString().split('T')[0],
        createdAt: new Date().toISOString(),
        items: [{ code: String(productId).replace(/^prod-/, ''), quantity: absQty }],
      })
    }

    return NextResponse.json({ success: true, movementId })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to sync movement' },
      { status: 500 }
    )
  }
}
