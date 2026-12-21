import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { createClient } from '@/lib/supabase/server'
import { getCandidateFilePaths, readJsonSafely } from '@/lib/shared-paths'
import {
  buildNearestExpiryByProduct,
  normalizeProductLotCode,
  summarizeExpiryMap,
  type ProductExpiryLot,
} from '@/lib/fefo-engine'

const PRODUCT_LOTS_FILE = 'shared-product-lots.json'

interface StoredProductLotsDoc {
  updatedAt?: string
  lots?: ProductExpiryLot[]
}

export async function GET(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response

  try {
    const url = new URL(req.url)
    const locationFilter = (url.searchParams.get('location') || '').trim().toUpperCase()
    const sellerCode = String(auth.session.seller.seller_code || '').trim()

    const mergedById = new Map<string, ProductExpiryLot>()
    let hasSupabase = false
    let hasLocal = false

    // 1. Primary cloud source: Supabase public.product_expiry_lots
    try {
      const supabase = await createClient()
      let query = supabase
        .from('product_expiry_lots')
        .select('*')
        .neq('status', 'DEPLETED')
        .gt('quantity_units', 0)
        .order('dlc_date', { ascending: true })

      if (locationFilter === 'FRIGO' || locationFilter === 'TRUCK') {
        query = query.eq('location_type', locationFilter)
      }

      const { data, error } = await query
      if (!error && Array.isArray(data)) {
        for (const row of data as ProductExpiryLot[]) {
          if (!row?.id) continue
          // Include FRIGO lots (warehouse pool) and TRUCK lots belonging to this seller (or unassigned)
          if (
            row.location_type === 'TRUCK' &&
            row.seller_code &&
            sellerCode &&
            row.seller_code !== sellerCode
          ) {
            continue
          }
          mergedById.set(row.id, {
            ...row,
            product_code: normalizeProductLotCode(row.product_code),
          })
          hasSupabase = true
        }
      }
    } catch {
      // Fall back cleanly to shared-product-lots.json
    }

    // 2. Local / Vercel Blob fallback
    try {
      const localDoc = await readJsonSafely<StoredProductLotsDoc>(
        getCandidateFilePaths(PRODUCT_LOTS_FILE),
        { lots: [] }
      )
      if (Array.isArray(localDoc?.lots)) {
        for (const raw of localDoc.lots) {
          if (!raw?.id) continue
          if (raw.status === 'DEPLETED' || (Number(raw.quantity_units) || 0) <= 0) continue
          const loc = String(raw.location_type || 'FRIGO').toUpperCase()
          if (
            (locationFilter === 'FRIGO' || locationFilter === 'TRUCK') &&
            loc !== locationFilter
          ) {
            continue
          }
          if (
            loc === 'TRUCK' &&
            raw.seller_code &&
            sellerCode &&
            raw.seller_code !== sellerCode
          ) {
            continue
          }
          hasLocal = true
          const existing = mergedById.get(raw.id)
          if (
            !existing ||
            String(raw.updated_at || '') > String(existing.updated_at || '')
          ) {
            mergedById.set(raw.id, {
              ...raw,
              product_code: normalizeProductLotCode(raw.product_code),
            })
          }
        }
      }
    } catch {
      // Fail-open on fallback read failure
    }

    const activeLots = Array.from(mergedById.values())
    const nearestByProduct = buildNearestExpiryByProduct(activeLots)
    const summary = summarizeExpiryMap(nearestByProduct)

    const source =
      hasSupabase && hasLocal
        ? 'hybrid'
        : hasSupabase
          ? 'supabase'
          : hasLocal
            ? 'local'
            : 'empty'

    return NextResponse.json(
      {
        ok: true,
        source,
        fetchedAt: new Date().toISOString(),
        nearestByProduct,
        summary,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (err: unknown) {
    // Fail-open: never disrupt POS sales when expiry telemetry is unavailable
    const message = err instanceof Error ? err.message : 'Failed to load nearest expiry lots'
    return NextResponse.json(
      {
        ok: true,
        source: 'fallback-empty',
        warning: message,
        fetchedAt: new Date().toISOString(),
        nearestByProduct: {},
        summary: summarizeExpiryMap({}),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
