import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { createClient } from '@/lib/supabase/server'
import {
  getCandidateFilePaths,
  getSharedFilePath,
  readJsonSafely,
  updateJsonAtomically,
} from '@/lib/shared-paths'
import { APP_BUILD_NUMBER, APP_VERSION } from '@/lib/app-version'

export const SYNC_HEALTH_FILE = 'shared-sync-health.json'

export interface PosSyncHealthRecord {
  seller_code: string
  seller_name: string
  agency_code: string
  app_version: string
  app_build_number: number
  pending_sales_count: number
  syncing_sales_count: number
  failed_sales_count: number
  last_sync_at: string | null
  last_heartbeat_at: string
  last_error: string | null
  is_online: boolean
  device_info: string | null
  updated_at: string
}

interface StoredSyncHealthDoc {
  latestPosVersion?: string
  latestPosBuild?: number
  updatedAt?: string
  sellers: Record<string, PosSyncHealthRecord>
}

const DEFAULT_DOC: StoredSyncHealthDoc = {
  sellers: {},
}

function toNonNegativeInt(value: unknown): number {
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.min(100000, Math.floor(n))
}

function toSafeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, maxLen)
}

function toSafeIsoOrNull(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) return null
  return new Date(ms).toISOString()
}

export async function GET() {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response

  const sellerCode = String(auth.session.seller.seller_code || '').trim()
  let record: PosSyncHealthRecord | null = null
  let source: 'supabase' | 'local' | 'none' = 'none'

  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('pos_sync_health')
      .select('*')
      .eq('seller_code', sellerCode)
      .maybeSingle()

    if (!error && data) {
      record = data as PosSyncHealthRecord
      source = 'supabase'
    }
  } catch {
    // Fallback to local shared bus
  }

  if (!record) {
    try {
      const doc = await readJsonSafely<StoredSyncHealthDoc>(
        getCandidateFilePaths(SYNC_HEALTH_FILE),
        DEFAULT_DOC
      )
      if (doc?.sellers?.[sellerCode]) {
        record = doc.sellers[sellerCode]
        source = 'local'
      }
    } catch {
      // ignore local read error
    }
  }

  return NextResponse.json(
    {
      ok: true,
      source,
      latestVersion: APP_VERSION,
      latestBuild: APP_BUILD_NUMBER,
      record,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}

export async function POST(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response

  let body: Record<string, unknown> = {}
  try {
    const parsed = await req.json()
    if (parsed && typeof parsed === 'object') {
      body = parsed as Record<string, unknown>
    }
  } catch {
    // Fail-open even on malformed body: record minimal heartbeat for session seller
  }

  const nowIso = new Date().toISOString()
  const sellerCode = String(auth.session.seller.seller_code || '').trim()
  const sellerName =
    toSafeText(auth.session.seller.full_name, 120) ||
    toSafeText(body.seller_name ?? body.sellerName, 120) ||
    sellerCode
  const agencyCode =
    toSafeText(auth.session.agency?.code, 60) ||
    toSafeText(body.agency_code ?? body.agencyCode, 60)

  const record: PosSyncHealthRecord = {
    seller_code: sellerCode,
    seller_name: sellerName,
    agency_code: agencyCode,
    app_version: toSafeText(body.app_version ?? body.appVersion, 40) || APP_VERSION,
    app_build_number: toNonNegativeInt(
      body.app_build_number ?? body.appBuildNumber ?? APP_BUILD_NUMBER
    ),
    pending_sales_count: toNonNegativeInt(
      body.pending_sales_count ?? body.pendingSalesCount
    ),
    syncing_sales_count: toNonNegativeInt(
      body.syncing_sales_count ?? body.syncingSalesCount
    ),
    failed_sales_count: toNonNegativeInt(
      body.failed_sales_count ?? body.failedSalesCount
    ),
    last_sync_at: toSafeIsoOrNull(body.last_sync_at ?? body.lastSyncAt),
    last_heartbeat_at: nowIso,
    last_error: toSafeText(body.last_error ?? body.lastError, 500) || null,
    is_online: typeof body.is_online === 'boolean'
      ? body.is_online
      : typeof body.isOnline === 'boolean'
        ? body.isOnline
        : true,
    device_info: toSafeText(body.device_info ?? body.deviceInfo, 240) || null,
    updated_at: nowIso,
  }

  let supabaseOk = false
  let localOk = false

  // 1. Primary cloud bridge: Supabase upsert (works across separate Vercel deployments)
  try {
    const supabase = await createClient()
    const { error } = await supabase
      .from('pos_sync_health')
      .upsert(record, { onConflict: 'seller_code' })
    if (!error) {
      supabaseOk = true
    }
  } catch {
    // Fail-open: never disturb POS sales
  }

  // 2. Local / shared bus fallback (for dev or offline LAN deployments)
  try {
    const filePath = getSharedFilePath(SYNC_HEALTH_FILE)
    await updateJsonAtomically<StoredSyncHealthDoc>(filePath, DEFAULT_DOC, (current) => ({
      latestPosVersion: APP_VERSION,
      latestPosBuild: APP_BUILD_NUMBER,
      updatedAt: nowIso,
      sellers: {
        ...(current?.sellers || {}),
        [sellerCode]: record,
      },
    }))
    localOk = true
  } catch {
    // Expected on read-only serverless FS without Blob token; non-fatal
  }

  const persisted =
    supabaseOk && localOk
      ? 'both'
      : supabaseOk
        ? 'supabase'
        : localOk
          ? 'local'
          : 'none'

  return NextResponse.json(
    {
      ok: true,
      persisted,
      latestVersion: APP_VERSION,
      latestBuild: APP_BUILD_NUMBER,
      record,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
