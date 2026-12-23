import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { submitPosDailyClosure } from '@/lib/actions/operations'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const auth = await requireSellerSessionApi()
    if ('response' in auth) return auth.response

    const body = await req.json()
    const {
      date,
      venteBrute,
      reductions,
      venteNet,
      especes,
      collectionsEspeces,
      cheques,
      credits,
      depenses,
      recette,
      resultat,
      difference,
    } = body

    if (!date) {
      return NextResponse.json({ error: 'date required' }, { status: 400 })
    }

    await submitPosDailyClosure({
      date: String(date),
      directSalesTotal: Number(venteNet) || 0,
      cashCollected: (Number(especes) || 0) + (Number(collectionsEspeces) || 0),
      cheques: Number(cheques) || 0,
      creditsGranted: Number(credits) || 0,
      dailyExpenses: Number(depenses) || 0,
      netCashToDeliver: Number(recette) || 0,
      actualCash: Number(resultat) ?? undefined,
      discrepancy: Number(difference) || 0,
    })

    const closureId = `CLTZ-${auth.session.seller.seller_code}-${String(date)}`
    let syncedToCloud = false
    try {
      const supabase = await createClient()
      const { error } = await supabase.from('pos_cloud_clotures').upsert(
        {
          id: closureId,
          seller_code: auth.session.seller.seller_code,
          seller_name: auth.session.seller.full_name || null,
          date_cloture: String(date),
          mode: 'pos_ticket_z',
          status: 'PENDING',
          expected_cash: Number(recette) || 0,
          actual_cash: Number(resultat) ?? 0,
          cheques_total: Number(cheques) || 0,
          credit_total: Number(credits) || 0,
          expenses_total: Number(depenses) || 0,
          ecart_caisse: Number(difference) || 0,
          ecart_stock_units: 0,
          payload: {
            date: String(date),
            directSalesTotal: Number(venteNet) || 0,
            cashCollected: (Number(especes) || 0) + (Number(collectionsEspeces) || 0),
            cheques: Number(cheques) || 0,
            creditsGranted: Number(credits) || 0,
            dailyExpenses: Number(depenses) || 0,
            netCashToDeliver: Number(recette) || 0,
            actualCash: Number(resultat) ?? null,
            discrepancy: Number(difference) || 0,
            venteBrute: Number(venteBrute) || 0,
            reductions: Number(reductions) || 0,
            especes: Number(especes) || 0,
            collectionsEspeces: Number(collectionsEspeces) || 0,
          },
        },
        { onConflict: 'id' }
      )
      if (!error) syncedToCloud = true
    } catch {
      syncedToCloud = false
    }

    return NextResponse.json({ ok: true, id: closureId, syncedToCloud })
  } catch (err: unknown) {
    console.error('Error in /api/pos-clotures:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erreur de clÃ´ture' },
      { status: 500 }
    )
  }
}
