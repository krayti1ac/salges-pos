export const RETURN_POLICY_FILE = 'shared-return-policy.json'
export const RETURN_POLICY_CACHE_KEY = 'salges_return_policy_cache_v1'

export interface ClientReturnLimits {
  /** Custom max return ratio threshold in % (0-100). Null/undefined falls back to defaultClientMaxRatioPct. */
  maxRatioPct?: number | null
  /** Custom monthly cumulative return cap in DH. Null/undefined falls back to defaultClientMonthlyCapDH. */
  monthlyCapDH?: number | null
  clientName?: string
}

export interface SellerReturnLimits {
  /** Custom daily max return value in DH for this seller */
  dailyCapDH: number
  sellerName?: string
}

export interface GlobalExclusionOverride {
  /** Rule 5: Temporarily authorize excluded articles for ALL sellers */
  enabled: boolean
  /** Optional ISO expiration date/time; when omitted and enabled=true, stays active until disabled */
  expiresAt?: string | null
  reason?: string
  activatedBy?: string
  activatedAt?: string
}

export interface ReturnPolicyConfig {
  enabled: boolean
  // Rule 1: Ratio de retour par client = sum(retours) / (sum(ventes) + sum(retours))
  defaultClientMaxRatioPct: number
  enforceClientRatio: boolean
  // Rule 2: Cumul mensuel des retours par client
  defaultClientMonthlyCapDH: number
  enforceClientMonthlyCap: boolean
  clientOverrides: Record<string, ClientReturnLimits>
  // Rule 3: Plafond journalier de la valeur totale des retours par vendeur
  defaultSellerDailyCapDH: number
  enforceSellerDailyCap: boolean
  sellerDailyCaps: Record<string, SellerReturnLimits>
  // Rule 4: Articles exclus par défaut (ex: beurre)
  excludedKeywords: string[]
  excludedProductCodes: string[]
  excludedCategories: string[]
  // Rule 5: Dérogation globale temporaire (Desktop -> tous les vendeurs)
  globalOverride: GlobalExclusionOverride
  updatedAt?: string
  updatedBy?: string
}

export const DEFAULT_EXCLUDED_KEYWORDS = ['beurre', 'زبدة', 'butter']
export const DEFAULT_EXCLUDED_CATEGORIES = ['beurre']

export const DEFAULT_RETURN_POLICY: ReturnPolicyConfig = {
  enabled: true,
  defaultClientMaxRatioPct: 5,
  enforceClientRatio: true,
  defaultClientMonthlyCapDH: 1000,
  enforceClientMonthlyCap: true,
  clientOverrides: {},
  defaultSellerDailyCapDH: 300,
  enforceSellerDailyCap: true,
  sellerDailyCaps: {},
  excludedKeywords: [...DEFAULT_EXCLUDED_KEYWORDS],
  excludedProductCodes: [],
  excludedCategories: [...DEFAULT_EXCLUDED_CATEGORIES],
  globalOverride: {
    enabled: false,
    expiresAt: null,
    reason: '',
    activatedBy: '',
    activatedAt: '',
  },
}

export interface ReturnArticleCheckInput {
  code?: string | null
  designation?: string | null
  category?: string | null
  quantity?: number
  amountDH?: number
}

export interface ReturnMetricsContext {
  /** Cumulative sales value for this client (DH) */
  clientTotalSalesDH: number
  /** Cumulative returns value for this client before current request (DH) */
  clientTotalReturnsDH: number
  /** Current calendar-month returns value for this client before current request (DH) */
  clientMonthlyReturnsDH: number
  /** Current day total returns value for this seller before current request (DH) */
  sellerDailyReturnsDH: number
}

export type ReturnViolationCode =
  | 'EXCLUDED_ARTICLE'
  | 'CLIENT_RATIO_EXCEEDED'
  | 'CLIENT_MONTHLY_CAP_EXCEEDED'
  | 'SELLER_DAILY_CAP_EXCEEDED'

export interface ReturnViolation {
  code: ReturnViolationCode
  rule: 1 | 2 | 3 | 4
  messageFr: string
  messageAr: string
  details?: Record<string, unknown>
}

export interface ExcludedArticleMatch {
  code?: string
  designation?: string
  matchedRule: string
}

export interface ReturnEvaluationResult {
  allowed: boolean
  violations: ReturnViolation[]
  warnings: string[]
  metrics: {
    clientTotalSalesDH: number
    clientTotalReturnsDH: number
    clientCurrentRatioPct: number
    clientProjectedRatioPct: number
    clientMaxRatioPct: number
    clientMonthlyReturnsDH: number
    clientProjectedMonthlyReturnsDH: number
    clientMonthlyCapDH: number
    sellerDailyReturnsDH: number
    sellerProjectedDailyReturnsDH: number
    sellerDailyCapDH: number
    globalOverrideActive: boolean
    globalOverrideExpiresAt: string | null
    excludedMatches: ExcludedArticleMatch[]
  }
}

function toSafeNumber(val: unknown, fallback: number, min = 0): number {
  const n = typeof val === 'number' ? val : Number(val)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, n)
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100
}

export function normalizeTextForMatch(input: string | null | undefined): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function uniqueCleanStrings(list: unknown, fallback: string[]): string[] {
  if (!Array.isArray(list)) return [...fallback]
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of list) {
    const cleaned = String(item || '').trim()
    if (!cleaned) continue
    const key = normalizeTextForMatch(cleaned)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(cleaned)
  }
  return out
}

export function normalizeReturnPolicy(raw: unknown): ReturnPolicyConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<ReturnPolicyConfig>

  const clientOverrides: Record<string, ClientReturnLimits> = {}
  if (src.clientOverrides && typeof src.clientOverrides === 'object') {
    for (const [k, v] of Object.entries(src.clientOverrides)) {
      const key = String(k || '').trim()
      if (!key || !v || typeof v !== 'object') continue
      const maxRatioPct =
        v.maxRatioPct === null || v.maxRatioPct === undefined || String(v.maxRatioPct) === ''
          ? null
          : Math.min(100, toSafeNumber(v.maxRatioPct, 0, 0))
      const monthlyCapDH =
        v.monthlyCapDH === null || v.monthlyCapDH === undefined || String(v.monthlyCapDH) === ''
          ? null
          : toSafeNumber(v.monthlyCapDH, 0, 0)
      if (maxRatioPct === null && monthlyCapDH === null) continue
      clientOverrides[key] = {
        maxRatioPct,
        monthlyCapDH,
        clientName: v.clientName ? String(v.clientName).trim() : undefined,
      }
    }
  }

  const sellerDailyCaps: Record<string, SellerReturnLimits> = {}
  if (src.sellerDailyCaps && typeof src.sellerDailyCaps === 'object') {
    for (const [k, v] of Object.entries(src.sellerDailyCaps)) {
      const key = String(k || '').trim()
      if (!key || !v || typeof v !== 'object') continue
      const dailyCapDH = toSafeNumber(v.dailyCapDH, 0, 0)
      sellerDailyCaps[key] = {
        dailyCapDH,
        sellerName: v.sellerName ? String(v.sellerName).trim() : undefined,
      }
    }
  }

  const rawOverride =
    src.globalOverride && typeof src.globalOverride === 'object'
      ? src.globalOverride
      : DEFAULT_RETURN_POLICY.globalOverride

  return {
    enabled: src.enabled !== undefined ? Boolean(src.enabled) : DEFAULT_RETURN_POLICY.enabled,
    defaultClientMaxRatioPct: Math.min(
      100,
      toSafeNumber(src.defaultClientMaxRatioPct, DEFAULT_RETURN_POLICY.defaultClientMaxRatioPct, 0)
    ),
    enforceClientRatio:
      src.enforceClientRatio !== undefined
        ? Boolean(src.enforceClientRatio)
        : DEFAULT_RETURN_POLICY.enforceClientRatio,
    defaultClientMonthlyCapDH: toSafeNumber(
      src.defaultClientMonthlyCapDH,
      DEFAULT_RETURN_POLICY.defaultClientMonthlyCapDH,
      0
    ),
    enforceClientMonthlyCap:
      src.enforceClientMonthlyCap !== undefined
        ? Boolean(src.enforceClientMonthlyCap)
        : DEFAULT_RETURN_POLICY.enforceClientMonthlyCap,
    clientOverrides,
    defaultSellerDailyCapDH: toSafeNumber(
      src.defaultSellerDailyCapDH,
      DEFAULT_RETURN_POLICY.defaultSellerDailyCapDH,
      0
    ),
    enforceSellerDailyCap:
      src.enforceSellerDailyCap !== undefined
        ? Boolean(src.enforceSellerDailyCap)
        : DEFAULT_RETURN_POLICY.enforceSellerDailyCap,
    sellerDailyCaps,
    excludedKeywords:
      src.excludedKeywords !== undefined
        ? uniqueCleanStrings(src.excludedKeywords, [])
        : [...DEFAULT_EXCLUDED_KEYWORDS],
    excludedProductCodes: uniqueCleanStrings(src.excludedProductCodes, []),
    excludedCategories:
      src.excludedCategories !== undefined
        ? uniqueCleanStrings(src.excludedCategories, [])
        : [...DEFAULT_EXCLUDED_CATEGORIES],
    globalOverride: {
      enabled: Boolean(rawOverride?.enabled),
      expiresAt: rawOverride?.expiresAt ? String(rawOverride.expiresAt).trim() : null,
      reason: rawOverride?.reason ? String(rawOverride.reason).trim() : '',
      activatedBy: rawOverride?.activatedBy ? String(rawOverride.activatedBy).trim() : '',
      activatedAt: rawOverride?.activatedAt ? String(rawOverride.activatedAt).trim() : '',
    },
    updatedAt: src.updatedAt ? String(src.updatedAt) : undefined,
    updatedBy: src.updatedBy ? String(src.updatedBy) : undefined,
  }
}

/**
 * Rule 1 Formula:
 * ratio = sum(retours) / (sum(ventes) + sum(retours))
 * Returns percentage in [0, 100] rounded to 2 decimal places.
 */
export function computeClientReturnRatioPct(
  totalReturnsDH: number,
  totalSalesDH: number
): number {
  const ret = Math.max(0, Number.isFinite(totalReturnsDH) ? totalReturnsDH : 0)
  const sales = Math.max(0, Number.isFinite(totalSalesDH) ? totalSalesDH : 0)
  const denominator = sales + ret
  if (denominator <= 0) return 0
  return Math.round((ret / denominator) * 10000) / 100
}

/**
 * Rule 5: Checks whether the global exclusion derogation is currently active and non-expired.
 */
export function isGlobalOverrideActive(
  policy: ReturnPolicyConfig,
  now: Date = new Date()
): boolean {
  if (!policy.globalOverride?.enabled) return false
  if (!policy.globalOverride.expiresAt) return true
  const expiry = new Date(policy.globalOverride.expiresAt)
  if (Number.isNaN(expiry.getTime())) return true
  return expiry.getTime() > now.getTime()
}

/**
 * Rule 4: Checks whether a given article is excluded from returns by default
 * (e.g. beurre / butter by keyword, category, or explicit product code).
 */
export function checkArticleExclusion(
  article: ReturnArticleCheckInput,
  policy: ReturnPolicyConfig
): { excluded: boolean; matchedRule?: string } {
  const codeNorm = normalizeTextForMatch(article.code)
  const desigNorm = normalizeTextForMatch(article.designation)
  const catNorm = normalizeTextForMatch(article.category)

  if (codeNorm) {
    for (const excludedCode of policy.excludedProductCodes) {
      if (normalizeTextForMatch(excludedCode) === codeNorm) {
        return { excluded: true, matchedRule: `Code exclu : ${excludedCode}` }
      }
    }
  }

  if (catNorm) {
    for (const excludedCat of policy.excludedCategories) {
      const normCat = normalizeTextForMatch(excludedCat)
      if (normCat && (catNorm === normCat || catNorm.includes(normCat))) {
        return { excluded: true, matchedRule: `Famille exclue : ${excludedCat}` }
      }
    }
  }

  for (const kw of policy.excludedKeywords) {
    const normKw = normalizeTextForMatch(kw)
    if (!normKw) continue
    if (
      (desigNorm && desigNorm.includes(normKw)) ||
      (catNorm && catNorm.includes(normKw)) ||
      (codeNorm && codeNorm.includes(normKw))
    ) {
      return { excluded: true, matchedRule: `Mot-clé exclu : ${kw}` }
    }
  }

  return { excluded: false }
}

export function getEffectiveClientLimits(
  policy: ReturnPolicyConfig,
  clientCode?: string | null,
  clientId?: string | null
): {
  maxRatioPct: number
  monthlyCapDH: number
  hasCustomRatio: boolean
  hasCustomMonthlyCap: boolean
} {
  const candidates = [clientCode, clientId]
    .map((v) => String(v || '').trim())
    .filter(Boolean)

  let matched: ClientReturnLimits | undefined
  for (const candidate of candidates) {
    if (policy.clientOverrides[candidate]) {
      matched = policy.clientOverrides[candidate]
      break
    }
    const lower = candidate.toLowerCase()
    const foundEntry = Object.entries(policy.clientOverrides).find(
      ([k]) => k.trim().toLowerCase() === lower
    )
    if (foundEntry) {
      matched = foundEntry[1]
      break
    }
  }

  const hasCustomRatio =
    matched?.maxRatioPct !== null && matched?.maxRatioPct !== undefined
  const hasCustomMonthlyCap =
    matched?.monthlyCapDH !== null && matched?.monthlyCapDH !== undefined

  return {
    maxRatioPct: hasCustomRatio
      ? Number(matched!.maxRatioPct)
      : policy.defaultClientMaxRatioPct,
    monthlyCapDH: hasCustomMonthlyCap
      ? Number(matched!.monthlyCapDH)
      : policy.defaultClientMonthlyCapDH,
    hasCustomRatio,
    hasCustomMonthlyCap,
  }
}

export function getEffectiveSellerDailyCap(
  policy: ReturnPolicyConfig,
  sellerCode?: string | null
): { dailyCapDH: number; isCustom: boolean } {
  const code = String(sellerCode || '').trim()
  if (code) {
    if (policy.sellerDailyCaps[code]) {
      return {
        dailyCapDH: policy.sellerDailyCaps[code].dailyCapDH,
        isCustom: true,
      }
    }
    const stripped = code.replace(/^0+/, '') || code
    const entry = Object.entries(policy.sellerDailyCaps).find(([k]) => {
      const kTrim = k.trim()
      const kStripped = kTrim.replace(/^0+/, '') || kTrim
      return kTrim.toLowerCase() === code.toLowerCase() || kStripped === stripped
    })
    if (entry) {
      return { dailyCapDH: entry[1].dailyCapDH, isCustom: true }
    }
  }
  return { dailyCapDH: policy.defaultSellerDailyCapDH, isCustom: false }
}

export function evaluateReturnRequest(input: {
  policy: ReturnPolicyConfig
  clientCode?: string | null
  clientId?: string | null
  sellerCode?: string | null
  pendingReturnAmountDH: number
  items: ReturnArticleCheckInput[]
  context: ReturnMetricsContext
  now?: Date
}): ReturnEvaluationResult {
  const { policy, clientCode, clientId, sellerCode, items, context } = input
  const now = input.now ?? new Date()
  const pending = Math.max(0, round2(input.pendingReturnAmountDH))

  const clientLimits = getEffectiveClientLimits(policy, clientCode, clientId)
  const sellerLimits = getEffectiveSellerDailyCap(policy, sellerCode)
  const overrideActive = isGlobalOverrideActive(policy, now)

  const clientTotalSalesDH = Math.max(0, round2(context.clientTotalSalesDH))
  const clientTotalReturnsDH = Math.max(0, round2(context.clientTotalReturnsDH))
  const clientCurrentRatioPct = computeClientReturnRatioPct(
    clientTotalReturnsDH,
    clientTotalSalesDH
  )
  const clientProjectedRatioPct = computeClientReturnRatioPct(
    clientTotalReturnsDH + pending,
    clientTotalSalesDH
  )

  const clientMonthlyReturnsDH = Math.max(0, round2(context.clientMonthlyReturnsDH))
  const clientProjectedMonthlyReturnsDH = round2(clientMonthlyReturnsDH + pending)

  const sellerDailyReturnsDH = Math.max(0, round2(context.sellerDailyReturnsDH))
  const sellerProjectedDailyReturnsDH = round2(sellerDailyReturnsDH + pending)

  const excludedMatches: ExcludedArticleMatch[] = []
  for (const item of items) {
    const check = checkArticleExclusion(item, policy)
    if (check.excluded) {
      excludedMatches.push({
        code: item.code ? String(item.code) : undefined,
        designation: item.designation ? String(item.designation) : undefined,
        matchedRule: check.matchedRule || 'Article exclu',
      })
    }
  }

  const violations: ReturnViolation[] = []
  const warnings: string[] = []

  if (!policy.enabled) {
    return {
      allowed: true,
      violations,
      warnings,
      metrics: {
        clientTotalSalesDH,
        clientTotalReturnsDH,
        clientCurrentRatioPct,
        clientProjectedRatioPct,
        clientMaxRatioPct: clientLimits.maxRatioPct,
        clientMonthlyReturnsDH,
        clientProjectedMonthlyReturnsDH,
        clientMonthlyCapDH: clientLimits.monthlyCapDH,
        sellerDailyReturnsDH,
        sellerProjectedDailyReturnsDH,
        sellerDailyCapDH: sellerLimits.dailyCapDH,
        globalOverrideActive: overrideActive,
        globalOverrideExpiresAt: policy.globalOverride.expiresAt || null,
        excludedMatches,
      },
    }
  }

  // Rules 4 & 5: Excluded articles vs global derogation
  if (excludedMatches.length > 0) {
    const namesList = excludedMatches
      .map((m) => [m.code, m.designation].filter(Boolean).join(' ') || m.matchedRule)
      .join(', ')
    if (overrideActive) {
      warnings.push(
        `Dérogation globale active : retour temporairement autorisé pour ${namesList}`
      )
    } else {
      violations.push({
        code: 'EXCLUDED_ARTICLE',
        rule: 4,
        messageFr: `Article(s) exclu(s) du droit de retour : ${namesList}. Activez une dérogation globale sur Desktop pour autoriser.`,
        messageAr: `منتج غير مسموح بإرجاعه افتراضياً: ${namesList}. يلزم تفعيل الاستثناء العام من نسخة Desktop.`,
        details: { excludedMatches },
      })
    }
  }

  // Rule 1: Client return ratio = sum(retours) / (sum(ventes) + sum(retours))
  if (
    policy.enforceClientRatio &&
    pending > 0 &&
    clientLimits.maxRatioPct > 0 &&
    clientProjectedRatioPct > clientLimits.maxRatioPct
  ) {
    violations.push({
      code: 'CLIENT_RATIO_EXCEEDED',
      rule: 1,
      messageFr: `Seuil de ratio retour client dépassé : ${clientProjectedRatioPct.toFixed(2)}% > ${clientLimits.maxRatioPct.toFixed(2)}% (Actuel : ${clientCurrentRatioPct.toFixed(2)}%).`,
      messageAr: `تجاوز نسبة المرتجعات المسموحة للزبون: ${clientProjectedRatioPct.toFixed(2)}% > ${clientLimits.maxRatioPct.toFixed(2)}% (الحالي: ${clientCurrentRatioPct.toFixed(2)}%).`,
      details: {
        currentRatioPct: clientCurrentRatioPct,
        projectedRatioPct: clientProjectedRatioPct,
        maxRatioPct: clientLimits.maxRatioPct,
      },
    })
  }

  // Rule 2: Monthly cumulative returns cap per client
  if (
    policy.enforceClientMonthlyCap &&
    pending > 0 &&
    clientLimits.monthlyCapDH > 0 &&
    clientProjectedMonthlyReturnsDH > clientLimits.monthlyCapDH
  ) {
    violations.push({
      code: 'CLIENT_MONTHLY_CAP_EXCEEDED',
      rule: 2,
      messageFr: `Plafond mensuel client dépassé : ${clientProjectedMonthlyReturnsDH.toFixed(2)} DH > ${clientLimits.monthlyCapDH.toFixed(2)} DH (Déjà retourné ce mois : ${clientMonthlyReturnsDH.toFixed(2)} DH).`,
      messageAr: `تجاوز السقف الشهري لمرتجعات الزبون: ${clientProjectedMonthlyReturnsDH.toFixed(2)} درهم > ${clientLimits.monthlyCapDH.toFixed(2)} درهم (المسجل هذا الشهر: ${clientMonthlyReturnsDH.toFixed(2)} درهم).`,
      details: {
        monthlyReturnsDH: clientMonthlyReturnsDH,
        projectedMonthlyReturnsDH: clientProjectedMonthlyReturnsDH,
        monthlyCapDH: clientLimits.monthlyCapDH,
      },
    })
  }

  // Rule 3: Daily total return value cap per seller
  if (
    policy.enforceSellerDailyCap &&
    pending > 0 &&
    sellerLimits.dailyCapDH > 0 &&
    sellerProjectedDailyReturnsDH > sellerLimits.dailyCapDH
  ) {
    violations.push({
      code: 'SELLER_DAILY_CAP_EXCEEDED',
      rule: 3,
      messageFr: `Plafond journalier vendeur dépassé : ${sellerProjectedDailyReturnsDH.toFixed(2)} DH > ${sellerLimits.dailyCapDH.toFixed(2)} DH (Utilisé aujourd'hui : ${sellerDailyReturnsDH.toFixed(2)} DH).`,
      messageAr: `تجاوز السقف اليومي لمرتجعات البائع: ${sellerProjectedDailyReturnsDH.toFixed(2)} درهم > ${sellerLimits.dailyCapDH.toFixed(2)} درهم (المستخدم اليوم: ${sellerDailyReturnsDH.toFixed(2)} درهم).`,
      details: {
        sellerDailyReturnsDH,
        sellerProjectedDailyReturnsDH,
        sellerDailyCapDH: sellerLimits.dailyCapDH,
      },
    })
  }

  return {
    allowed: violations.length === 0,
    violations,
    warnings,
    metrics: {
      clientTotalSalesDH,
      clientTotalReturnsDH,
      clientCurrentRatioPct,
      clientProjectedRatioPct,
      clientMaxRatioPct: clientLimits.maxRatioPct,
      clientMonthlyReturnsDH,
      clientProjectedMonthlyReturnsDH,
      clientMonthlyCapDH: clientLimits.monthlyCapDH,
      sellerDailyReturnsDH,
      sellerProjectedDailyReturnsDH,
      sellerDailyCapDH: sellerLimits.dailyCapDH,
      globalOverrideActive: overrideActive,
      globalOverrideExpiresAt: policy.globalOverride.expiresAt || null,
      excludedMatches,
    },
  }
}
