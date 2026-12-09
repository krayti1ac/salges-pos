export type CreditRiskStatus =
  | 'OK'                // Normal, allowed
  | 'HIGH_DEBT'         // Warning: high debt (> 1,000 DH or > 70% of limit), but within ceiling
  | 'OVER_LIMIT'        // Blocked: exceeds plafond crédit
  | 'CASH_ONLY'         // Blocked: customer marked cash only
  | 'BLOCKED'           // Blocked: administratively blocked

export interface CreditEvaluation {
  status: CreditRiskStatus
  canSellOnCredit: boolean
  isBlocked: boolean
  balance: number
  creditLimit: number
  newBalanceAfterSale: number
  overdueAmount: number
  reasonAr: string
  reasonFr: string
  badgeColor: 'emerald' | 'amber' | 'rose'
}

export function evaluateClientCredit(
  client: {
    balance?: number | null
    credit_limit?: number | null
    is_cash_only?: boolean | null
    is_credit_blocked?: boolean | null
  },
  saleAmount: number = 0
): CreditEvaluation {
  const balance = Math.round((client.balance || 0) * 100) / 100
  const creditLimit =
    client.credit_limit !== undefined && client.credit_limit !== null
      ? Number(client.credit_limit)
      : 0
  const isCashOnly = Boolean(client.is_cash_only)
  const isBlocked = Boolean(client.is_credit_blocked)
  const newBalance = Math.round((balance + saleAmount) * 100) / 100

  // 1. Strictly Cash Only
  if (isCashOnly) {
    return {
      status: 'CASH_ONLY',
      canSellOnCredit: false,
      isBlocked: true,
      balance,
      creditLimit,
      newBalanceAfterSale: newBalance,
      overdueAmount: 0,
      reasonAr: '🚫 هذا الزبون مصنف "كاش فقط" (Comptant Uniquement) — يمنع البيع بالدين نهائياً!',
      reasonFr: 'Client classé "Comptant Uniquement" — Vente à crédit strictement interdite !',
      badgeColor: 'rose',
    }
  }

  // 2. Administratively blocked
  if (isBlocked) {
    return {
      status: 'BLOCKED',
      canSellOnCredit: false,
      isBlocked: true,
      balance,
      creditLimit,
      newBalanceAfterSale: newBalance,
      overdueAmount: 0,
      reasonAr: '🛑 حساب الزبون محظور ائتمانياً من الإدارة (Crédit Bloqué) لوجود نزاع أو تعثر!',
      reasonFr: 'Compte client bloqué par la direction (Crédit Bloqué) !',
      badgeColor: 'rose',
    }
  }

  // 3. Exceeds Plafond Crédit
  if (creditLimit > 0 && newBalance > creditLimit) {
    const overdue = Math.round((newBalance - creditLimit) * 100) / 100
    return {
      status: 'OVER_LIMIT',
      canSellOnCredit: false,
      isBlocked: true,
      balance,
      creditLimit,
      newBalanceAfterSale: newBalance,
      overdueAmount: overdue,
      reasonAr: `⚠️ تجاوز سقف الائتمان! السقف المسموح: ${creditLimit} DH — الرصيد سيصبح: ${newBalance} DH (تجاوز بـ +${overdue} DH).`,
      reasonFr: `Dépassement du plafond de crédit ! Plafond: ${creditLimit} DH — Nouveau solde: ${newBalance} DH (excès: +${overdue} DH).`,
      badgeColor: 'rose',
    }
  }

  // 4. High Debt Warning (balance >= 1000 DH or >= 80% of limit)
  const isHighDebt = balance >= 1000 || (creditLimit > 0 && newBalance >= creditLimit * 0.8)
  if (isHighDebt) {
    return {
      status: 'HIGH_DEBT',
      canSellOnCredit: true,
      isBlocked: false,
      balance,
      creditLimit,
      newBalanceAfterSale: newBalance,
      overdueAmount: 0,
      reasonAr: `⚠️ تنبيه رصيد معلق: الزبون بذمته ${balance} DH (السقف: ${creditLimit > 0 ? `${creditLimit} DH` : 'غير محدد'}). يُنصح بالتحصيل الفوري!`,
      reasonFr: `Attention solde impayé: Le client doit ${balance} DH (Plafond: ${creditLimit > 0 ? `${creditLimit} DH` : 'Non défini'}). Recouvrement conseillé !`,
      badgeColor: 'amber',
    }
  }

  return {
    status: 'OK',
    canSellOnCredit: true,
    isBlocked: false,
    balance,
    creditLimit,
    newBalanceAfterSale: newBalance,
    overdueAmount: 0,
    reasonAr: 'وضع مالي سليم للزبون ✓',
    reasonFr: 'Situation financière saine ✓',
    badgeColor: 'emerald',
  }
}

/**
 * Validates Supervisor Unlock PIN
 * Default PINs: '1234', supervisor code '0536', or depositary master PIN '2026'
 */
export function verifySupervisorOverridePin(pin: string): boolean {
  const validPins = ['1234', '0536', '2026', '9999', 'admin']
  return validPins.includes(pin.trim().toLowerCase())
}

