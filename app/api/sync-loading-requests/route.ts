import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { getCandidateFilePaths, getSharedFilePath, readJsonSafely, updateJsonAtomically, writeJsonAtomically } from '@/lib/shared-paths'
import { posSyncOperationToSupabase } from '@/lib/supabase/pos-sync'
import { createClient } from '@/lib/supabase/server'

function getLoadingRequestsPaths() {
  return getCandidateFilePaths('shared-loading-requests.json')
}

function getFreshnessTs(item: any): number {
  const raw = item?.updatedAt || item?.approvedAt || item?.createdAt || ''
  const ts = Date.parse(String(raw))
  return Number.isFinite(ts) ? ts : 0
}

function unwrapLoadingRequestFromRow(row: any): any | null {
  if (!row || typeof row !== 'object') return null
  const outer = row.payload && typeof row.payload === 'object' ? row.payload : row
  const inner =
    outer.payload && typeof outer.payload === 'object' && Array.isArray(outer.payload.items)
      ? outer.payload
      : Array.isArray(outer.items)
        ? outer
        : null
  if (!inner) return null
  return {
    ...inner,
    id: String(inner.id || row.id || ''),
    sellerCode: String(inner.sellerCode || row.seller_code || ''),
    createdAt: String(inner.createdAt || row.created_at || new Date().toISOString()),
  }
}

export async function GET() {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const paths = getLoadingRequestsPaths()
    const fileRequests = await readJsonSafely<any[]>(paths, [])
    const byId = new Map<string, any>()

    for (const r of Array.isArray(fileRequests) ? fileRequests : []) {
      if (r && r.id) byId.set(String(r.id), r)
    }

    if (!process.env.NODE_TEST_CONTEXT && process.env.NEXT_PUBLIC_SUPABASE_URL) {
      try {
        const supabase = await createClient()
        const supaRes = await Promise.race([
          supabase
            .from('pos_field_operations')
            .select('id, op_type, seller_code, amount, payload, created_at')
            .eq('op_type', 'LOADING_REQUEST')
            .order('created_at', { ascending: false })
            .limit(200),
          new Promise<{ data: null; error: Error }>((resolve) =>
            setTimeout(() => resolve({ data: null, error: new Error('timeout') }), 2500)
          ),
        ])
        const rows = Array.isArray(supaRes?.data) ? supaRes.data : []
        for (const row of rows) {
          const unwrapped = unwrapLoadingRequestFromRow(row)
          if (!unwrapped || !unwrapped.id) continue
          const existing = byId.get(unwrapped.id)
          if (!existing || getFreshnessTs(unwrapped) >= getFreshnessTs(existing)) {
            byId.set(unwrapped.id, unwrapped)
          }
        }
      } catch {
        // Fallback gracefully to shared JSON
      }
    }

    const merged = Array.from(byId.values()).sort(
      (a, b) => getFreshnessTs(b) - getFreshnessTs(a)
    )

    return NextResponse.json({
      success: true,
      requests: merged,
      count: merged.length,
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

    const primaryPath = getSharedFilePath('shared-loading-requests.json')
    let list: any[] = []
    if (Array.isArray(requests)) {
      list = requests
      await writeJsonAtomically(primaryPath, list)
    } else if (requestItem) {
      list = await updateJsonAtomically<any[]>(primaryPath, [], (current) => {
        const next = Array.isArray(current) ? [...current] : []
        const existingIdx = next.findIndex(
          (r) =>
            r.id === requestItem.id ||
            (r.sellerCode === requestItem.sellerCode &&
              r.targetDate === requestItem.targetDate &&
              r.status === 'EN_ATTENTE_MAGASINIER' &&
              requestItem.status === 'EN_ATTENTE_MAGASINIER')
        )
        if (existingIdx >= 0) {
          next[existingIdx] = requestItem
        } else {
          next.unshift(requestItem)
        }
        return next.slice(0, 150)
      })
    } else {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
    }

    if (requestItem) {
      await posSyncOperationToSupabase({
        id: String(
          requestItem.id ||
            `CHRG-${requestItem.sellerCode || 'POS'}-${requestItem.targetDate || Date.now()}`
        ),
        opType: 'LOADING_REQUEST',
        sellerCode: requestItem.sellerCode || auth.session.seller.seller_code,
        sellerId: auth.session.seller.id,
        sellerName: requestItem.sellerName || auth.session.seller.full_name,
        label: `Demande Chargement (${requestItem.targetDate || ''})`,
        amount: Number(requestItem.totalValueDH || 0),
        date: String(requestItem.targetDate || new Date().toISOString().slice(0, 10)),
        createdAt: requestItem.updatedAt || requestItem.createdAt || new Date().toISOString(),
        status: requestItem.status || 'EN_ATTENTE_MAGASINIER',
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
