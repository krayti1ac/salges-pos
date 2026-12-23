export type ClotureBalanceStatus = "BALANCED" | "SHORTAGE" | "SURPLUS"

export interface ClotureSaleLine {
  id: string
  total: number
  grossTotal?: number
  discount?: number
  exchangeTotal?: number
  paymentMethod: "ESPECE" | "CHEQ/EFF" | "CREDIT"
  regAmount: number
}

export interface ClotureCollectionLine {
  amount: number
  paymentMethod: "ESPECE" | "CHEQ/EFF"
}

export interface ClotureExpenseLine {
  amount: number
}

export interface ClotureSnapshotInput {
  date: string
  sales: ClotureSaleLine[]
  collections: ClotureCollectionLine[]
  expenses: ClotureExpenseLine[]
  localExpenses?: ClotureExpenseLine[]
  offlineSalesCount: number
  offlineCollectionsCount: number
  resultat: number
  hideRevenue?: boolean
  billetageCounts?: Record<string, number>
}

export interface ClotureSnapshotOutput {
  date: string
  venteBrute: number
  reductions: number
  venteNet: number
  especes: number
  collectionsEspeces: number
  cheques: number
  credits: number
  depenses: number
  recette: number
  resultat: number
  difference: number
  balanceStatus: ClotureBalanceStatus
  pendingOfflineCount: number
  hasPendingOffline: boolean
  hideRevenue: boolean
  billetageCounts: Record<string, number>
  computedAt: string
}

function toNum(v: unknown, fallback = 0): number {
  const n = typeof v === "number" ? v : parseFloat(String(v))
  return Number.isFinite(n) ? n : fallback
}

function round2(v: number): number {
  return Math.round(v * 100) / 100
}

export function computeSellerClotureSummary(input: ClotureSnapshotInput): ClotureSnapshotOutput {
  const {
    sales = [],
    collections = [],
    expenses = [],
    localExpenses = [],
    offlineSalesCount = 0,
    offlineCollectionsCount = 0,
    resultat = 0,
    hideRevenue = false,
    billetageCounts = {},
  } = input

  const venteBrute = round2(
    sales.reduce((sum, s) => sum + toNum(s.grossTotal ?? s.total), 0)
  )

  const reductions = round2(
    sales.reduce(
      (sum, s) => sum + toNum(s.discount, 0) + toNum(s.exchangeTotal, 0),
      0
    )
  )

  const venteNet = round2(venteBrute - reductions)

  const especes = round2(
    sales
      .filter((s) => s.paymentMethod === "ESPECE")
      .reduce((sum, s) => sum + toNum(s.regAmount), 0)
  )

  const collectionsEspeces = round2(
    collections
      .filter((c) => c.paymentMethod === "ESPECE")
      .reduce((sum, c) => sum + toNum(c.amount), 0)
  )

  const collectionsCheques = round2(
    collections
      .filter((c) => c.paymentMethod === "CHEQ/EFF")
      .reduce((sum, c) => sum + toNum(c.amount), 0)
  )

  const chequesSales = round2(
    sales
      .filter((s) => s.paymentMethod === "CHEQ/EFF")
      .reduce((sum, s) => sum + toNum(s.regAmount), 0)
  )

  const cheques = round2(chequesSales + collectionsCheques)

  const credits = round2(
    sales
      .filter((s) => s.paymentMethod === "CREDIT")
      .reduce((sum, s) => sum + toNum(s.total), 0)
  )

  const depenses = round2(
    expenses
      .concat(localExpenses)
      .reduce((sum, e) => sum + toNum(e.amount), 0)
  )

  const recette = round2(especes + collectionsEspeces - depenses)

  const resultatRounded = round2(resultat)
  const difference = Number((resultatRounded - recette).toFixed(2))

  let balanceStatus: ClotureBalanceStatus = "BALANCED"
  if (difference < -0.005) balanceStatus = "SHORTAGE"
  else if (difference > 0.005) balanceStatus = "SURPLUS"

  const pendingOfflineCount = offlineSalesCount + offlineCollectionsCount

  return {
    date: input.date,
    venteBrute,
    reductions,
    venteNet,
    especes,
    collectionsEspeces,
    cheques,
    credits,
    depenses,
    recette,
    resultat: resultatRounded,
    difference,
    balanceStatus,
    pendingOfflineCount,
    hasPendingOffline: pendingOfflineCount > 0,
    hideRevenue,
    billetageCounts,
    computedAt: new Date().toISOString(),
  }
}
