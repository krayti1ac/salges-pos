import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { submitPosDailyClosure } from '@/lib/actions/operations'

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

    return NextResponse.json({ ok: true })
  } catch (err: unknown) {
    console.error('Error in /api/pos-clotures:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erreur de clôture' },
      { status: 500 }
    )
  }
}
