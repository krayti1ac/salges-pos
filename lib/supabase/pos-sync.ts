import { createClient } from '@/lib/supabase/server'

const SUPABASE_SYNC_TIMEOUT_MS = 4500

async function callPosRpc<T = unknown>(
  fnName: string,
  args: Record<string, unknown>
): Promise<T | null> {
  if (process.env.NODE_TEST_CONTEXT) return null
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    (!process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY && !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  ) {
    return null
  }

  try {
    const supabase = await createClient()
    const rpcPromise = supabase.rpc(fnName, args)
    const timeoutPromise = new Promise<{ data: null; error: Error }>((resolve) =>
      setTimeout(() => resolve({ data: null, error: new Error(`Supabase RPC timeout: ${fnName}`) }), SUPABASE_SYNC_TIMEOUT_MS)
    )
    const { data, error } = await Promise.race([rpcPromise, timeoutPromise])
    if (error) {
      console.warn(`[pos-sync] ${fnName} warning:`, error.message)
      return null
    }
    return (data as T) ?? null
  } catch (err) {
    console.warn(`[pos-sync] ${fnName} error:`, err instanceof Error ? err.message : err)
    return null
  }
}

export interface PosClientSyncPayload {
  ext_id?: string | null
  code?: string | null
  name?: string | null
  phone?: string | null
  address?: string | null
  sector?: string | null
  ice?: string | null
  fridge_number?: string | null
  email?: string | null
  prix_type?: string | null
  qr_code?: string | null
  type?: string | null
  balance?: number | null
  casiers_balance?: number | null
  is_active?: boolean | null
  shop_status?: string | null
  closed_reason?: string | null
  closed_at?: string | null
  latitude?: number | null
  longitude?: number | null
  visit_frequency?: string | null
  visit_days?: number[] | null
  notes?: string | null
  last_visit_at?: string | null
  last_visit_outcome?: string | null
  vendeur_code?: string | null
  agency_code?: string | null
  commerciale?: string | null
}

export async function posSyncClientToSupabase(payload: PosClientSyncPayload): Promise<string | null> {
  return callPosRpc<string>('pos_sync_client', { p_payload: payload })
}

export interface PosVisitSyncPayload {
  client_id: string
  client_code?: string | null
  client_name?: string | null
  seller_code?: string | null
  secteur?: string | null
  outcome: 'SALE' | 'NO_SALE' | string
  reason_ar?: string | null
  gps_lat?: number | null
  gps_lng?: number | null
  visited_at?: string | null
  distance_meters?: number | null
}

export async function posSyncVisitToSupabase(payload: PosVisitSyncPayload): Promise<string | null> {
  return callPosRpc<string>('pos_sync_visit', { p_payload: payload })
}

export interface PosSaleSyncPayload {
  external_id?: string | null
  invoice_number: string
  seller_code?: string | null
  client_id: string
  client_code?: string | null
  client_name?: string | null
  client_balance?: number | null
  payment_method: string
  check_number?: string | null
  due_date?: string | null
  discount?: number
  gross_total?: number
  exchange_total?: number
  exchange_items?: Array<Record<string, unknown>>
  total: number
  reg_amount: number
  casiers_delivered?: number
  casiers_returned?: number
  status?: string
  created_at?: string
  client_tx_id?: string | null
  items: Array<{
    productId?: string
    code?: string
    ref?: string | null
    designation?: string
    quantity?: number
    qte?: number
    unitPrice?: number
    prix?: number
    discount?: number
    totalLine?: number
    total?: number
  }>
}

export async function posSyncSaleToSupabase(payload: PosSaleSyncPayload): Promise<string | null> {
  return callPosRpc<string>('pos_sync_sale', { p_payload: payload })
}

export async function posCancelSaleInSupabase(payload: {
  invoice_number: string
  sale_id?: string
  seller_code?: string
  client_code?: string
  amount?: number
  reason: string
}): Promise<boolean> {
  const res = await callPosRpc<boolean>('pos_cancel_sale', { p_payload: payload })
  return Boolean(res)
}

export interface PosPaymentSyncPayload {
  id?: string
  receipt_number: string
  client_id: string
  client_code?: string | null
  client_name?: string | null
  seller_code?: string | null
  amount: number
  previous_balance?: number
  new_balance?: number
  payment_method?: string
  check_number?: string | null
  description?: string | null
  created_at?: string
}

export async function posSyncPaymentToSupabase(payload: PosPaymentSyncPayload): Promise<string | null> {
  return callPosRpc<string>('pos_sync_payment', { p_payload: payload })
}

export async function posSyncOperationToSupabase(op: Record<string, unknown>): Promise<string | null> {
  return callPosRpc<string>('pos_sync_operation', { p_op: op })
}

export async function posSyncSectorsToSupabase(
  ownerCode: string,
  rows: Array<Record<string, unknown>>
): Promise<number | null> {
  return callPosRpc<number>('pos_sync_sectors', {
    p_owner_code: ownerCode,
    p_rows: rows,
  })
}

export async function posSyncAffectationsToSupabase(
  viewType: string,
  ownerCode: string,
  map: Record<string, boolean>
): Promise<number | null> {
  return callPosRpc<number>('pos_sync_affectations', {
    p_view_type: viewType,
    p_owner_code: ownerCode,
    p_map: map,
  })
}
