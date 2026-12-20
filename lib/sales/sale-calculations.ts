import type { PaymentMethod } from '@/lib/types/sales'

export const NEARBY_BASE_RADIUS_M = 150
export const NEARBY_MAX_RADIUS_M = 300
export const NEARBY_MAX_CLIENTS = 3

export interface CalculableCartLine {
  quantity: number
  unitPrice: number
  discount?: number
}

export interface CalculableExchangeLine {
  quantity: number
  unitPrice: number
}

export interface PaymentSettlementResult {
  effectiveReg: number
  balanceDue: number
  changeToReturn: number
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.round((value + Number.EPSILON) * 100) / 100
}

/**
 * Computes unit selling price according to client tariff type ("gros" applies 10% wholesale discount).
 */
export function computeUnitPrice(basePu: number, priceType: string): number {
  const pu = Number(basePu) || 0
  if (priceType === 'gros' && pu) {
    return Math.round(pu * 0.9 * 10000) / 10000
  }
  return pu
}

/**
 * Computes total units from cartons (caisses) and loose units using packaging_qty.
 */
export function computeColisageUnits(
  cartons: number,
  looseUnits: number,
  packagingQty: number
): number {
  const pack = Number(packagingQty) > 1 ? Math.floor(Number(packagingQty)) : 1
  const safeCartons = Math.max(0, Math.floor(Number(cartons) || 0))
  const safeUnits = Math.max(0, Math.floor(Number(looseUnits) || 0))
  return safeCartons * pack + safeUnits
}

/**
 * Splits a unit quantity into cartons + remaining units.
 */
export function splitUnitsToColisage(
  totalUnits: number,
  packagingQty: number
): { cartons: number; units: number } {
  const pack = Number(packagingQty) > 1 ? Math.floor(Number(packagingQty)) : 1
  const total = Math.max(0, Math.round(Number(totalUnits) || 0))
  if (pack <= 1) return { cartons: 0, units: total }
  return {
    cartons: Math.floor(total / pack),
    units: total % pack,
  }
}

/**
 * Computes line total after percentage line discount (rounded to 2 decimals).
 */
export function computeLineTotal(
  qty: number,
  unitPrice: number,
  discountPct = 0
): number {
  const safeQty = Math.max(0, Number(qty) || 0)
  const safePu = Math.max(0, Number(unitPrice) || 0)
  const safeDisc = Math.min(100, Math.max(0, Number(discountPct) || 0))
  return round2(safeQty * safePu * (1 - safeDisc / 100))
}

/**
 * Computes gross cart total across all lines (each line already net of its line discount).
 */
export function computeCartGrossTotal(lines: CalculableCartLine[]): number {
  if (!Array.isArray(lines) || lines.length === 0) return 0
  const sum = lines.reduce(
    (acc, line) => acc + computeLineTotal(line.quantity, line.unitPrice, line.discount ?? 0),
    0
  )
  return round2(sum)
}

/**
 * Computes total value of in-sale exchange items (التبديل / Change déduit de la facture).
 */
export function computeExchangeTotal(lines: CalculableExchangeLine[]): number {
  if (!Array.isArray(lines) || lines.length === 0) return 0
  const sum = lines.reduce(
    (acc, line) => acc + round2(Math.max(0, Number(line.quantity) || 0) * Math.max(0, Number(line.unitPrice) || 0)),
    0
  )
  return round2(sum)
}

/**
 * Computes Net-à-Payer after deducting in-sale exchange total (clamped >= 0).
 */
export function computeNetInvoiceTotal(
  grossTotal: number,
  exchangeTotal: number
): number {
  const gross = Math.max(0, Number(grossTotal) || 0)
  const exch = Math.max(0, Number(exchangeTotal) || 0)
  return Math.max(0, round2(gross - exch))
}

/**
 * Computes settlement breakdown (effective payment recorded, remaining balance due / credit, and cash change)
 * according to payment method (ESPECE / CHEQ/EFF / CREDIT).
 */
export function computePaymentSettlement(
  netTotal: number,
  method: PaymentMethod,
  regAmountInput: number
): PaymentSettlementResult {
  const net = Math.max(0, round2(Number(netTotal) || 0))
  const paid = Math.max(0, round2(Number(regAmountInput) || 0))

  if (method === 'ESPECE') {
    if (paid >= net) {
      return {
        effectiveReg: net,
        balanceDue: 0,
        changeToReturn: round2(paid - net),
      }
    }
    return {
      effectiveReg: paid,
      balanceDue: round2(net - paid),
      changeToReturn: 0,
    }
  }

  if (method === 'CHEQ/EFF') {
    const effectiveReg = Math.min(net, paid)
    return {
      effectiveReg,
      balanceDue: Math.max(0, round2(net - effectiveReg)),
      changeToReturn: 0,
    }
  }

  // CREDIT (allows optional partial advance payment `paid`)
  const effectiveReg = Math.min(net, paid)
  return {
    effectiveReg,
    balanceDue: Math.max(0, round2(net - effectiveReg)),
    changeToReturn: 0,
  }
}

/**
 * Breaks down MAD cash change into Moroccan banknotes and coins.
 */
export function calculateChangeBreakdown(
  change: number
): { value: number; count: number }[] {
  const denominations = [200, 100, 50, 20, 10, 5, 2, 1, 0.5]
  const result: { value: number; count: number }[] = []
  let remaining = round2(Math.max(0, Number(change) || 0))
  for (const d of denominations) {
    if (remaining >= d) {
      const count = Math.floor(remaining / d)
      remaining = round2(remaining - count * d)
      result.push({ value: d, count })
    }
  }
  return result
}

export function fmtPu(n: number): string {
  const rounded4 = Math.round((Number(n) || 0) * 10000) / 10000
  const str = rounded4.toString()
  const parts = str.split('.')
  if (!parts[1]) return `${parts[0]},00`
  if (parts[1].length === 1) return `${parts[0]},${parts[1]}0`
  return `${parts[0]},${parts[1]}`
}

/** Small search radius, widened only when the phone's GPS accuracy is poor (never beyond 300 m). */
export function nearbyRadiusFor(accuracyM?: number | null): number {
  return Math.min(
    NEARBY_MAX_RADIUS_M,
    Math.max(NEARBY_BASE_RADIUS_M, Math.round(Number(accuracyM) || 0))
  )
}

/** Splits a quantity in units into "cartons + units" (e.g. 29 / x12 -> 2 الصندوق 5 حبة). */
export function fmtCartonsUnits(
  totalUnits: number,
  packSize: number,
  isAr: boolean
): string {
  const pack = packSize > 1 ? packSize : 1
  const total = Math.max(0, Math.round(Number(totalUnits) || 0))
  const c = Math.floor(total / pack)
  const u = total % pack
  if (pack <= 1) return isAr ? `${total} حبة` : `${total} U`
  return isAr ? `${c} الصندوق ${u} حبة` : `${c} التغليف ${u} U`
}

/** Fresh milk (حليب طري / Lait pasteurisé) detection — only these products show the client's last invoice. */
export function isFreshMilkProduct(p: {
  code?: string | null
  designation?: string | null
}): boolean {
  const des = String(p.designation || '').trim()
  return (
    String(p.code || '').trim() === '1010' ||
    /^LP\s/i.test(des) ||
    /حليب\s*طري|lait\s*frais|pasteuris/i.test(des)
  )
}
