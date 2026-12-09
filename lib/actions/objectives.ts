'use server'

import { createClient } from '@/lib/supabase/server'

export interface SellerTargetData {
  sellerId: string
  month: number
  year: number
  monthlyTarget: number
  monthlyRealized: number
  monthlyProgress: number
  dailyTarget: number
  dailyRealized: number
  dailyProgress: number
  dailyRemaining: number
  workingDays: number
  salesCountToday: number
}

function toNum(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v))
  return Number.isFinite(n) ? n : fallback
}

export async function getSellerSalesTarget(sellerId: string): Promise<SellerTargetData> {
  const now = new Date()
  const month = now.getMonth() + 1
  const year = now.getFullYear()
  const todayStr = now.toISOString().slice(0, 10)
  const monthStartStr = `${year}-${String(month).padStart(2, '0')}-01T00:00:00`
  const todayStartStr = `${todayStr}T00:00:00`
  const todayEndStr = `${todayStr}T23:59:59`

  // Default targets for Centrale Danone van sellers if not yet assigned in backoffice
  const DEFAULT_MONTHLY_TARGET = 150000 // 150,000 DH / month
  const WORKING_DAYS_PER_MONTH = 26

  let monthlyTarget = DEFAULT_MONTHLY_TARGET
  let monthlyRealized = 0
  let dailyRealized = 0
  let salesCountToday = 0

  try {
    const supabase = await createClient()

    // 1. Fetch assigned monthly objective from backoffice if exists
    const { data: objData } = await supabase
      .from('objectives')
      .select('amount')
      .eq('seller_id', sellerId)
      .eq('month', month)
      .eq('year', year)
      .maybeSingle()

    if (objData && toNum(objData.amount) > 0) {
      monthlyTarget = toNum(objData.amount)
    }

    // 2. Fetch sales for current month
    const { data: monthSales } = await supabase
      .from('sales')
      .select('total, created_at')
      .eq('seller_id', sellerId)
      .gte('created_at', monthStartStr)

    if (monthSales && monthSales.length > 0) {
      for (const s of monthSales) {
        const tot = toNum(s.total)
        monthlyRealized += tot
        if (s.created_at >= todayStartStr && s.created_at <= todayEndStr) {
          dailyRealized += tot
          salesCountToday++
        }
      }
    }
  } catch (err) {
    console.warn('Error fetching seller objective from Supabase:', err)
  }

  const dailyTarget = Math.round(monthlyTarget / WORKING_DAYS_PER_MONTH)
  const dailyProgress = dailyTarget > 0 ? Math.min(200, (dailyRealized / dailyTarget) * 100) : 0
  const monthlyProgress = monthlyTarget > 0 ? Math.min(200, (monthlyRealized / monthlyTarget) * 100) : 0
  const dailyRemaining = Math.max(0, dailyTarget - dailyRealized)

  return {
    sellerId,
    month,
    year,
    monthlyTarget,
    monthlyRealized,
    monthlyProgress: Math.round(monthlyProgress * 10) / 10,
    dailyTarget,
    dailyRealized,
    dailyProgress: Math.round(dailyProgress * 10) / 10,
    dailyRemaining,
    workingDays: WORKING_DAYS_PER_MONTH,
    salesCountToday,
  }
}

