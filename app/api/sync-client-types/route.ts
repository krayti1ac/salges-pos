import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { getCandidateFilePaths, readJsonSafely } from '@/lib/shared-paths'

const DEFAULT_POS_CLIENT_TYPES = [
  { id: 'ct-detail', code: 'DETAIL', nom: 'Détail', nomAr: 'تقسيط', tarifTier: 'detail', active: true },
  { id: 'ct-demi-gros', code: 'DEMI_GROS', nom: 'Demi-Gros', nomAr: 'نصف جملة', tarifTier: 'demi_gros', active: true },
  { id: 'ct-gros', code: 'GROS', nom: 'Gros', nomAr: 'جملة', tarifTier: 'gros', active: true },
  { id: 'ct-boutique', code: 'BOUTIQUE', nom: 'Épicerie', nomAr: 'بقالة', tarifTier: 'detail', active: true },
  { id: 'ct-superette', code: 'SUPERETTE', nom: 'Superette', nomAr: 'ميني ماركت / سوبرماركت', tarifTier: 'demi_gros', active: true },
  { id: 'ct-laitier', code: 'LAITIER', nom: 'Laiterie', nomAr: 'محلبة', tarifTier: 'detail', active: true },
  { id: 'ct-cafe', code: 'CAFE', nom: 'Café / Restaurant', nomAr: 'مقهى / مطعم', tarifTier: 'detail', active: true },
]

export async function GET() {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const raw = await readJsonSafely<any[]>(getCandidateFilePaths('shared-client-types.json'), [])
    const clientTypes = Array.isArray(raw) && raw.length > 0 ? raw : DEFAULT_POS_CLIENT_TYPES
    return NextResponse.json({ success: true, clientTypes })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed' }, { status: 500 })
  }
}
