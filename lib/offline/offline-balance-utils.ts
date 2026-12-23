/**
 * دوال نقية لحساب تغيّر مديونية الزبون أوفلاين.
 * تستخدم من `queueOfflineSale` و`queueOfflineCollection` و`syncManager`.
 */

export type OfflineSaleType = 'cash' | 'credit' | 'partial' | 'collection'

export interface OfflineBalanceInput {
  /** إجمالي الفاتورة (شامل الضريبة) */
  total: number
  /** المبلغ المؤدّى فعلياً عند البيع (`regAmount` أو `paid`) */
  paid: number
  /** هل العملية تحصيل (دفعة) وليس بيعاً؟ */
  isCollection?: boolean
}

/**
 * يحسب الزيادة/النقصان في رصيد الزبون (مديونيته) أوفلاين.
 * - بيع نقدي كامل (`paid >= total`) ← `0`
 * - بيع آجل أو جزئي ← `+Math.max(0, total - paid)`
 * - تحصيل دين أوفلاين ← `-amount` (حيث `amount` = المبلغ المحصّل)
 */
export function computeOfflineBalanceDelta(input: OfflineBalanceInput): number {
  const { total, paid, isCollection = false } = input

  // تطبيع القيم: NaN أو undefined ← 0
  const normalizedTotal = Number.isFinite(total) ? total : 0
  const normalizedPaid = Number.isFinite(paid) ? paid : 0

  if (isCollection) {
    // تحصيل: ننقص المبلغ المحصّل من المديونية (قيمة سالبة)
    const amount = Math.max(0, normalizedPaid) // `paid` هنا يمثل المبلغ المحصّل
    return amount === 0 ? 0 : -amount // تجنب -0
  }

  // بيع: الزيادة في المديونية = ما بقي غير مؤدّى
  const balanceDue = Math.max(0, normalizedTotal - normalizedPaid)
  return balanceDue
}

/**
 * يحدّد نوع البيع بناءً على المبالغ.
 */
export function classifyOfflineSale(total: number, paid: number): OfflineSaleType {
  if (paid >= total) return 'cash'
  if (paid <= 0) return 'credit'
  return 'partial'
}

/**
 * دالة مساعدة لطباعة وصف نوع البيع (للتشخيص/السجلات).
 */
export function describeOfflineSaleType(type: OfflineSaleType): string {
  switch (type) {
    case 'cash':
      return 'نقدي كامل'
    case 'credit':
      return 'آجل كامل'
    case 'partial':
      return 'دفع جزئي'
    case 'collection':
      return 'تحصيل'
  }
}