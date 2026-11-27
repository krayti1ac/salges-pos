import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { getCandidateFilePaths, readJsonSafely } from '@/lib/shared-paths'

const DEFAULT_POS_CHARGES = [
  { id: 'ch-3', nom: 'Gasoil & Carburant', compte: '60221', isChargeAchat: true, active: true },
  { id: 'ch-2', nom: 'Lavage Camion', compte: '6002', isChargeAchat: true, active: true },
  { id: 'ch-9', nom: 'Péage / Parking', compte: '6142', isChargeAchat: false, active: true },
  { id: 'ch-6', nom: 'Entretien / Pneus', compte: '61335', isChargeAchat: true, active: true },
  { id: 'ch-13', nom: 'Autre', compte: '61768', isChargeAchat: false, active: true },
]

export async function GET() {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const raw = await readJsonSafely<any[]>(getCandidateFilePaths('shared-charges.json'), [])
    const charges = Array.isArray(raw) && raw.length > 0 ? raw : DEFAULT_POS_CHARGES
    return NextResponse.json({ success: true, charges })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed' }, { status: 500 })
  }
}
