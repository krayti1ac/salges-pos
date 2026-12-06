import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { getCandidateFilePaths, readJsonSafely, writeJsonAtomically } from '@/lib/shared-paths'
import { posSyncOperationToSupabase } from '@/lib/supabase/pos-sync'

function getLoadingRequestsPaths() {
  return getCandidateFilePaths('shared-loading-requests.json')
}

export async function GET() {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const paths = getLoadingRequestsPaths()
    const requests = await readJsonSafely<any[]>(paths, [])
    return NextResponse.json({
      success: true,
      requests,
      count: requests.length,
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to read loading requests' },
      { status: 500 }
    )
  }
}

export async function POST(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const body = await req.json()
    const { requestItem, requests } = body
    const paths = getLoadingRequestsPaths()

    let list: any[] = []
    if (Array.isArray(requests)) {
      list = requests
    } else if (requestItem) {
      list = await readJsonSafely<any[]>(paths, [])
      const existingIdx = list.findIndex(
        (r) =>
          r.id === requestItem.id ||
          (r.sellerCode === requestItem.sellerCode && r.targetDate === requestItem.targetDate)
      )
      if (existingIdx >= 0) {
        list[existingIdx] = requestItem
      } else {
        list.unshift(requestItem)
      }
      list = list.slice(0, 100)
    } else {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
    }

    for (const p of paths) {
      await writeJsonAtomically(p, list)
    }

    if (requestItem) {
      await posSyncOperationToSupabase({
        id: String(requestItem.id || `J1-${requestItem.sellerCode || 'POS'}-${requestItem.targetDate || Date.now()}`),
        opType: 'LOADING_REQUEST',
        sellerCode: requestItem.sellerCode || auth.session.seller.seller_code,
        sellerId: auth.session.seller.id,
        sellerName: requestItem.sellerName || auth.session.seller.full_name,
        label: `Demande Chargement J+1 (${requestItem.targetDate || ''})`,
        amount: Number(requestItem.totalValueDH || 0),
        date: String(requestItem.targetDate || new Date().toISOString().slice(0, 10)),
        createdAt: requestItem.updatedAt || requestItem.createdAt || new Date().toISOString(),
        status: 'pending',
        payload: requestItem,
      })
    }

    return NextResponse.json({ success: true, count: list.length, requests: list })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to save loading request' },
      { status: 500 }
    )
  }
}

