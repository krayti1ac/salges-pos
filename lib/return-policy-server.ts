import { getCandidateFilePaths, readJsonSafely } from '@/lib/shared-paths'
import { createClient } from '@/lib/supabase/server'
import {
  DEFAULT_RETURN_POLICY,
  RETURN_POLICY_FILE,
  evaluateReturnRequest,
  normalizeReturnPolicy,
  type ReturnArticleCheckInput,
  type ReturnEvaluationResult,
  type ReturnMetricsContext,
  type ReturnPolicyConfig,
} from '@/lib/return-policy'
import { getTodayLocalDate } from '@/lib/date-range'

function extractDateKey(val: unknown): string {
  const s = String(val || '').trim()
  if (!s) return ''
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return ''
  return getTodayLocalDate(d)
}

function normId(val: unknown): string {
  return String(val || '').trim().toLowerCase()
}

function normSeller(val: unknown): string {
  const s = String(val || '').trim().toLowerCase()
  if (!s) return ''
  const codePart = s.includes(':') ? s.split(':')[0].trim() : s
  return codePart.replace(/^0+/, '') || codePart
}

export async function readReturnPolicy(): Promise<ReturnPolicyConfig> {
  const raw = await readJsonSafely<Partial<ReturnPolicyConfig>>(
    getCandidateFilePaths(RETURN_POLICY_FILE),
    DEFAULT_RETURN_POLICY
  )
  return normalizeReturnPolicy(raw)
}

export async function computeReturnMetricsContext(params: {
  clientId?: string | null
  clientCode?: string | null
  sellerId?: string | null
  sellerCode?: string | null
  referenceDate?: string
}): Promise<ReturnMetricsContext> {
  const refDay = extractDateKey(params.referenceDate) || getTodayLocalDate()
  const refMonth = refDay.slice(0, 7)

  const clientKeys = new Set<string>(
    [params.clientId, params.clientCode]
      .map(normId)
      .filter((k) => k && k !== 'divers' && k !== '999')
  )
  const sellerCodeNorm = normSeller(params.sellerCode)
  const sellerIdNorm = normId(params.sellerId)

  let clientTotalSalesDH = 0
  let clientTotalReturnsDH = 0
  let clientMonthlyReturnsDH = 0
  let sellerDailyReturnsDH = 0

  const seenSaleIds = new Set<string>()
  const seenReturnIds = new Set<string>()

  // 1. Read shared POS sales and shared POS operations
  try {
    const [sharedSales, sharedOps] = await Promise.all([
      readJsonSafely<any[]>(getCandidateFilePaths('shared-pos-sales.json'), []),
      readJsonSafely<any[]>(getCandidateFilePaths('shared-pos-operations.json'), []),
    ])

    if (Array.isArray(sharedSales)) {
      for (const s of sharedSales) {
        if (!s || typeof s !== 'object') continue
        const sid = normId(s.saleId || s.id)
        const saleClientMatches =
          clientKeys.size > 0 &&
          [s.clientId, s.clientCode].some((k) => k && clientKeys.has(normId(k)))

        if (saleClientMatches) {
          if (sid) seenSaleIds.add(sid)
          const gross = Number(s.grossTotal ?? s.total ?? 0)
          if (Number.isFinite(gross) && gross > 0) {
            clientTotalSalesDH += gross
          }
        }
      }
    }

    if (Array.isArray(sharedOps)) {
      for (const op of sharedOps) {
        if (!op || typeof op !== 'object') continue
        if (op.opType !== 'RETURN' && op.opType !== 'EXCHANGE') continue
        const amount = Math.max(0, Number(op.amount || 0))
        if (amount <= 0) continue

        const opId = normId(op.id)
        if (opId && seenReturnIds.has(opId)) continue
        if (opId) seenReturnIds.add(opId)

        const dayKey = extractDateKey(op.date || op.createdAt)
        const monthKey = dayKey.slice(0, 7)

        const opClientMatches =
          clientKeys.size > 0 &&
          [op.clientCode, op.payload?.clientId, op.payload?.clientCode].some(
            (k) => k && clientKeys.has(normId(k))
          )

        if (opClientMatches) {
          clientTotalReturnsDH += amount
          if (monthKey === refMonth) {
            clientMonthlyReturnsDH += amount
          }
        }

        const opSellerMatches =
          (sellerCodeNorm && normSeller(op.sellerCode) === sellerCodeNorm) ||
          (sellerIdNorm && normId(op.sellerId) === sellerIdNorm)

        if (opSellerMatches && dayKey === refDay) {
          sellerDailyReturnsDH += amount
        }
      }
    }
  } catch {
    // non-fatal
  }

  // 2. Supplement from Supabase (sales, returns, client_avoirs) with fast timeout
  try {
    const querySupabase = async () => {
      const supabase = await createClient()
      const tasks: Promise<void>[] = []

      if (params.clientId && params.clientId !== 'divers') {
        tasks.push(
          (async () => {
            const { data } = await supabase
              .from('sales')
              .select('id, total, created_at')
              .eq('client_id', params.clientId)
            for (const row of data || []) {
              const rid = normId(row.id)
              if (rid && seenSaleIds.has(rid)) continue
              if (rid) seenSaleIds.add(rid)
              clientTotalSalesDH += Math.max(0, Number(row.total || 0))
            }
          })()
        )

        tasks.push(
          (async () => {
            const { data } = await supabase
              .from('client_avoirs')
              .select('id, total_ttc, date, created_at, status')
              .eq('client_id', params.clientId)
            for (const row of data || []) {
              if (String(row.status || '').toLowerCase() === 'annule') continue
              const rid = `avoir:${normId(row.id)}`
              if (seenReturnIds.has(rid)) continue
              seenReturnIds.add(rid)
              const amt = Math.max(0, Number(row.total_ttc || 0))
              clientTotalReturnsDH += amt
              const dKey = extractDateKey(row.date || row.created_at)
              if (dKey.slice(0, 7) === refMonth) {
                clientMonthlyReturnsDH += amt
              }
            }
          })()
        )

        tasks.push(
          (async () => {
            const { data } = await supabase
              .from('returns')
              .select('id, refund_amount, created_at, seller_id')
              .eq('client_id', params.clientId)
            for (const row of data || []) {
              const rid = normId(row.id)
              if (rid && seenReturnIds.has(rid)) continue
              if (rid) seenReturnIds.add(rid)
              const amt = Math.max(0, Number(row.refund_amount || 0))
              clientTotalReturnsDH += amt
              const dKey = extractDateKey(row.created_at)
              if (dKey.slice(0, 7) === refMonth) {
                clientMonthlyReturnsDH += amt
              }
              if (
                sellerIdNorm &&
                normId(row.seller_id) === sellerIdNorm &&
                dKey === refDay
              ) {
                sellerDailyReturnsDH += amt
              }
            }
          })()
        )
      }

      if (params.sellerId) {
        tasks.push(
          (async () => {
            const { data } = await supabase
              .from('returns')
              .select('id, refund_amount, created_at')
              .eq('seller_id', params.sellerId)
              .gte('created_at', `${refDay}T00:00:00`)
              .lte('created_at', `${refDay}T23:59:59.999`)
            for (const row of data || []) {
              const rid = normId(row.id)
              if (rid && seenReturnIds.has(rid)) continue
              if (rid) seenReturnIds.add(rid)
              sellerDailyReturnsDH += Math.max(0, Number(row.refund_amount || 0))
            }
          })()
        )
      }

      await Promise.all(tasks)
    }

    await Promise.race([
      querySupabase(),
      new Promise<void>((resolve) => setTimeout(resolve, 500)),
    ])
  } catch {
    // Offline fallback already aggregated from shared files
  }

  return {
    clientTotalSalesDH: Math.round(clientTotalSalesDH * 100) / 100,
    clientTotalReturnsDH: Math.round(clientTotalReturnsDH * 100) / 100,
    clientMonthlyReturnsDH: Math.round(clientMonthlyReturnsDH * 100) / 100,
    sellerDailyReturnsDH: Math.round(sellerDailyReturnsDH * 100) / 100,
  }
}

export async function validateReturnAgainstPolicy(params: {
  clientId?: string | null
  clientCode?: string | null
  sellerId?: string | null
  sellerCode?: string | null
  pendingReturnAmountDH: number
  items: ReturnArticleCheckInput[]
  referenceDate?: string
}): Promise<{ policy: ReturnPolicyConfig; evaluation: ReturnEvaluationResult }> {
  const [policy, context] = await Promise.all([
    readReturnPolicy(),
    computeReturnMetricsContext({
      clientId: params.clientId,
      clientCode: params.clientCode,
      sellerId: params.sellerId,
      sellerCode: params.sellerCode,
      referenceDate: params.referenceDate,
    }),
  ])

  const evaluation = evaluateReturnRequest({
    policy,
    clientCode: params.clientCode,
    clientId: params.clientId,
    sellerCode: params.sellerCode,
    pendingReturnAmountDH: params.pendingReturnAmountDH,
    items: params.items,
    context,
  })

  return { policy, evaluation }
}
