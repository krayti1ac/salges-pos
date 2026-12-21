/**
 * Pure FEFO (First Expired, First Out) & DLC early-expiry classification engine.
 * Shared identically between salges-desktop and salges-pos (no DOM/React/Node-fs deps).
 */

export type ExpirySeverity = 'EXPIRED' | 'CRITICAL' | 'WARNING' | 'OK'

export type ExpiryFamilyCategory = 'FRESH_MILK' | 'DAIRY_FRESH' | 'LONG_LIFE'

export interface ExpiryThresholds {
  category: ExpiryFamilyCategory
  criticalMaxDays: number
  warningMaxDays: number
}

export interface ProductExpiryLot {
  id: string
  product_code: string
  product_name?: string | null
  family_code?: string | null
  lot_number?: string | null
  dlc_date: string // YYYY-MM-DD
  quantity_units: number
  agency_code?: string | null
  location_type?: 'FRIGO' | 'TRUCK'
  seller_code?: string | null
  status?: 'ACTIVE' | 'DEPLETED' | 'EXPIRED'
  updated_at?: string | null
}

export interface LotExpiryClassification {
  status: ExpirySeverity
  daysRemaining: number
  thresholds: ExpiryThresholds
}

export interface NearestExpirySummary {
  productCode: string
  productName: string
  familyCode: string
  nearestDlcDate: string
  lotNumber: string
  daysRemaining: number
  status: ExpirySeverity
  category: ExpiryFamilyCategory
  nearestLotQuantity: number
  criticalQuantityUnits: number
  totalActiveUnits: number
  activeLotsCount: number
  locationType: 'FRIGO' | 'TRUCK'
  lotId: string
}

export interface ExpiryFleetSummary {
  totalTracked: number
  expiredCount: number
  criticalCount: number
  warningCount: number
  okCount: number
  urgentCount: number
  urgentItems: NearestExpirySummary[]
}

export const FRESH_MILK_THRESHOLDS: ExpiryThresholds = {
  category: 'FRESH_MILK',
  criticalMaxDays: 2,
  warningMaxDays: 4,
}

export const DAIRY_FRESH_THRESHOLDS: ExpiryThresholds = {
  category: 'DAIRY_FRESH',
  criticalMaxDays: 4,
  warningMaxDays: 9,
}

export const LONG_LIFE_THRESHOLDS: ExpiryThresholds = {
  category: 'LONG_LIFE',
  criticalMaxDays: 15,
  warningMaxDays: 30,
}

const LONG_LIFE_CODES = new Set([
  '1030',
  '1040',
  '1041',
  '1050',
  'C1005',
  'C1187',
  'C1189',
  'C1190',
  'C1192',
  'C5000',
  'C5003',
  'F9013',
  'F9039',
  'F9058',
])

const FRESH_MILK_CODES = new Set([
  '1010',
  '1380',
  'C1035',
  'C1031',
  'C103',
  'C8017',
  'C8018',
])

const MS_PER_DAY = 86_400_000

/**
 * Normalizes a product code to uppercase trimmed string for deterministic FEFO indexing.
 */
export function normalizeProductLotCode(code: string | null | undefined): string {
  return String(code ?? '').trim().toUpperCase()
}

/**
 * Parses a YYYY-MM-DD string or Date into UTC midnight timestamp (ms), avoiding timezone drift.
 */
export function parseCalendarDateUtcMs(input?: string | Date | null): number | null {
  if (!input) return null
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return null
    return Date.UTC(input.getUTCFullYear(), input.getUTCMonth(), input.getUTCDate())
  }
  const raw = String(input).trim()
  if (!raw) return null
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (isoMatch) {
    const y = Number(isoMatch[1])
    const m = Number(isoMatch[2])
    const d = Number(isoMatch[3])
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return Date.UTC(y, m - 1, d)
    }
    return null
  }
  // Support dd/mm/yyyy if encountered from French forms
  const frMatch = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (frMatch) {
    const d = Number(frMatch[1])
    const m = Number(frMatch[2])
    const y = Number(frMatch[3])
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return Date.UTC(y, m - 1, d)
    }
    return null
  }
  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime())) return null
  return Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate())
}

/**
 * Normalizes a Date or date string into YYYY-MM-DD (UTC calendar date).
 */
export function toIsoDateOnly(input?: string | Date | null): string | null {
  const ms = parseCalendarDateUtcMs(input)
  if (ms === null) return null
  const d = new Date(ms)
  const yyyy = d.getUTCFullYear()
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(d.getUTCDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

/**
 * Resolves dynamic Centrale Danone expiry thresholds according to product family / designation:
 * - Fresh milk & daily (LP, Lben): critical <= 2d, warning <= 4d
 * - Yogurt & chilled dairy (PLF, Yaourt, Raibi, Fromage frais, Danette, Danino...): critical <= 4d, warning <= 9d
 * - Long-life (UHT, Beurre, Croissance, Cremio, CDL): critical <= 15d, warning <= 30d
 */
export function resolveExpiryThresholds(
  productCode: string,
  familyOrDesignation?: string | null
): ExpiryThresholds {
  const code = normalizeProductLotCode(productCode)
  const text = String(familyOrDesignation ?? '').trim()

  // 1. Explicit long-life designation/family takes priority (e.g. UHT, Beurre, Croissance, Cremio, CDL)
  if (
    /\buht\b|beurre|croissance|st[ée]rilis|cremio|\bcdl\b|fromage\s+fondu|longue\s+conservation|زبدة|معقم/i.test(
      text
    )
  ) {
    return LONG_LIFE_THRESHOLDS
  }

  // 2. Explicit fresh milk / daily Lben designation/family (LP, Lait Frais, Pasteuris, Lben)
  if (
    /\blp\b|^lp\s|lait\s*frais|pasteuris|\blben\b|حليب\s*طري|لبن/i.test(text)
  ) {
    return FRESH_MILK_THRESHOLDS
  }

  // 3. Explicit chilled yogurt / PLF / fresh cheese designation/family
  if (
    /\bplf\b|yaourt|yogourt|raibi|jamila|danette|danino|activia|actimel|danup|assiri|assil|veloute|yawmi|moufid|gervais|jebli|fromage\s*frais|dessert|ياغورت|رايبي/i.test(
      text
    )
  ) {
    return DAIRY_FRESH_THRESHOLDS
  }

  // 4. Fallback to known Centrale Danone product codes when no designation is provided
  if (LONG_LIFE_CODES.has(code)) {
    return LONG_LIFE_THRESHOLDS
  }
  if (FRESH_MILK_CODES.has(code)) {
    return FRESH_MILK_THRESHOLDS
  }

  // Default: standard chilled dairy (PLF / Yaourt)
  return DAIRY_FRESH_THRESHOLDS
}

/**
 * Classifies a lot's DLC date relative to a reference date (defaults to today).
 */
export function classifyLotExpiry(
  dlcDate: string,
  referenceDate: string | Date = new Date(),
  thresholds: ExpiryThresholds = DAIRY_FRESH_THRESHOLDS
): LotExpiryClassification {
  const dlcMs = parseCalendarDateUtcMs(dlcDate)
  const refMs = parseCalendarDateUtcMs(referenceDate) ?? parseCalendarDateUtcMs(new Date())!

  if (dlcMs === null) {
    return { status: 'OK', daysRemaining: 999, thresholds }
  }

  const daysRemaining = Math.floor((dlcMs - refMs) / MS_PER_DAY)

  let status: ExpirySeverity = 'OK'
  if (daysRemaining < 0) {
    status = 'EXPIRED'
  } else if (daysRemaining <= thresholds.criticalMaxDays) {
    status = 'CRITICAL'
  } else if (daysRemaining <= thresholds.warningMaxDays) {
    status = 'WARNING'
  }

  return { status, daysRemaining, thresholds }
}

/**
 * Builds a FEFO (First Expired, First Out) lookup map keyed by normalized product_code.
 * Ignores depleted lots (quantity_units <= 0 or status === 'DEPLETED').
 * Selects the earliest active DLC per product and aggregates critical quantities.
 */
export function buildNearestExpiryByProduct(
  lots: ProductExpiryLot[],
  referenceDate: string | Date = new Date()
): Record<string, NearestExpirySummary> {
  if (!Array.isArray(lots) || lots.length === 0) return {}

  const grouped = new Map<
    string,
    Array<{ lot: ProductExpiryLot; dlcIso: string; cls: LotExpiryClassification }>
  >()

  for (const lot of lots) {
    if (!lot) continue
    const qty = Math.max(0, Math.floor(Number(lot.quantity_units) || 0))
    if (qty <= 0 || lot.status === 'DEPLETED') continue

    const code = normalizeProductLotCode(lot.product_code)
    if (!code) continue

    const dlcIso = toIsoDateOnly(lot.dlc_date)
    if (!dlcIso) continue

    const descriptor = [lot.family_code, lot.product_name].filter(Boolean).join(' ')
    const thresholds = resolveExpiryThresholds(code, descriptor)
    const cls = classifyLotExpiry(dlcIso, referenceDate, thresholds)

    const bucket = grouped.get(code) || []
    bucket.push({ lot, dlcIso, cls })
    grouped.set(code, bucket)
  }

  const result: Record<string, NearestExpirySummary> = {}

  for (const [productCode, entries] of grouped.entries()) {
    entries.sort((a, b) => {
      if (a.dlcIso !== b.dlcIso) return a.dlcIso.localeCompare(b.dlcIso)
      return a.cls.daysRemaining - b.cls.daysRemaining
    })

    const nearest = entries[0]
    let criticalQuantityUnits = 0
    let totalActiveUnits = 0

    for (const entry of entries) {
      const qty = Math.max(0, Math.floor(Number(entry.lot.quantity_units) || 0))
      totalActiveUnits += qty
      if (entry.cls.status === 'EXPIRED' || entry.cls.status === 'CRITICAL') {
        criticalQuantityUnits += qty
      }
    }

    result[productCode] = {
      productCode,
      productName: String(nearest.lot.product_name || '').trim(),
      familyCode: String(nearest.lot.family_code || '').trim(),
      nearestDlcDate: nearest.dlcIso,
      lotNumber: String(nearest.lot.lot_number || '').trim(),
      daysRemaining: nearest.cls.daysRemaining,
      status: nearest.cls.status,
      category: nearest.cls.thresholds.category,
      nearestLotQuantity: Math.max(0, Math.floor(Number(nearest.lot.quantity_units) || 0)),
      criticalQuantityUnits,
      totalActiveUnits,
      activeLotsCount: entries.length,
      locationType: nearest.lot.location_type === 'TRUCK' ? 'TRUCK' : 'FRIGO',
      lotId: String(nearest.lot.id || ''),
    }
  }

  return result
}

/**
 * Looks up the nearest expiry summary across canonical code and Access ref aliases
 * (e.g. '1010' / 'C1035' / 'C1187' / '1040').
 */
export function lookupNearestExpiry(
  map: Record<string, NearestExpirySummary> | null | undefined,
  productCode?: string | null,
  altRef?: string | null
): NearestExpirySummary | null {
  if (!map) return null
  const candidates: string[] = []
  const pushCandidate = (raw?: string | null) => {
    const norm = normalizeProductLotCode(raw)
    if (!norm) return
    candidates.push(norm)
    if (/^[CF]\d+$/.test(norm)) {
      candidates.push(norm.slice(1))
    } else if (/^\d+$/.test(norm)) {
      candidates.push(`C${norm}`)
      candidates.push(`F${norm}`)
    }
  }

  pushCandidate(productCode)
  pushCandidate(altRef)

  let best: NearestExpirySummary | null = null
  for (const key of candidates) {
    const hit = map[key]
    if (!hit) continue
    if (!best || hit.daysRemaining < best.daysRemaining) {
      best = hit
    }
  }
  return best
}

export function getExpirySortPriority(
  summary: Pick<NearestExpirySummary, 'status'> | null | undefined
): number {
  if (!summary) return 4
  if (summary.status === 'EXPIRED') return 0
  if (summary.status === 'CRITICAL') return 1
  if (summary.status === 'WARNING') return 2
  return 3
}

/**
 * Summarizes an entire nearest-expiry map for Frigo/Loading/POS alert headers.
 */
export function summarizeExpiryMap(
  map: Record<string, NearestExpirySummary> | null | undefined
): ExpiryFleetSummary {
  const entries = map ? Object.values(map) : []
  // Deduplicate by lotId when canonical aliases point to the same underlying lot
  const uniqueByKey = new Map<string, NearestExpirySummary>()
  for (const item of entries) {
    const dedupKey = item.lotId ? `${item.lotId}::${item.nearestDlcDate}` : item.productCode
    if (!uniqueByKey.has(dedupKey)) {
      uniqueByKey.set(dedupKey, item)
    }
  }

  const uniqueItems = Array.from(uniqueByKey.values())
  let expiredCount = 0
  let criticalCount = 0
  let warningCount = 0
  let okCount = 0

  for (const item of uniqueItems) {
    if (item.status === 'EXPIRED') expiredCount++
    else if (item.status === 'CRITICAL') criticalCount++
    else if (item.status === 'WARNING') warningCount++
    else okCount++
  }

  const urgentItems = uniqueItems
    .filter((i) => i.status === 'EXPIRED' || i.status === 'CRITICAL' || i.status === 'WARNING')
    .sort((a, b) => {
      const pDiff = getExpirySortPriority(a) - getExpirySortPriority(b)
      if (pDiff !== 0) return pDiff
      return a.daysRemaining - b.daysRemaining
    })

  return {
    totalTracked: uniqueItems.length,
    expiredCount,
    criticalCount,
    warningCount,
    okCount,
    urgentCount: expiredCount + criticalCount + warningCount,
    urgentItems,
  }
}

/**
 * Formats a compact bilingual badge label for PDA / Desktop UI.
 */
export function formatExpiryBadgeLabel(
  summary: Pick<NearestExpirySummary, 'status' | 'daysRemaining'>,
  isAr: boolean
): string {
  if (summary.status === 'EXPIRED') {
    return isAr ? '⛔ منتهي' : '⛔ EXPIRÉ'
  }
  if (summary.status === 'CRITICAL') {
    if (summary.daysRemaining === 0) {
      return isAr ? '🔴 DLC اليوم' : '🔴 DLC J-0'
    }
    return `🔴 DLC J-${summary.daysRemaining}`
  }
  if (summary.status === 'WARNING') {
    return `🟠 DLC J-${summary.daysRemaining}`
  }
  return `🟢 DLC J-${summary.daysRemaining}`
}
