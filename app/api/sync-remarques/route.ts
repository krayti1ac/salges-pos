import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { getCandidateFilePaths, readJsonSafely } from '@/lib/shared-paths'

const DEFAULT_POS_MOTIFS = [
  'DLC dépassée / Produit périmé',
  'Opercule fuité',
  'Emballage gonflé',
  'Casse transport',
  'Lait caillé / Chaîne de froid',
]

export async function GET() {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const raw = await readJsonSafely<any>(getCandidateFilePaths('shared-remarques-visites.json'), null)
    const visiteRemarques = Array.isArray(raw)
      ? raw
      : Array.isArray(raw?.visiteRemarques)
        ? raw.visiteRemarques
        : []
    const motifsAvaries =
      Array.isArray(raw?.motifsAvaries) && raw.motifsAvaries.length > 0
        ? raw.motifsAvaries
        : DEFAULT_POS_MOTIFS
    return NextResponse.json({ success: true, visiteRemarques, motifsAvaries })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed' }, { status: 500 })
  }
}
