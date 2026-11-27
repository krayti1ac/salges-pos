"use client"

import { useState, useEffect, useCallback } from "react"
import { Trophy, Target, Flame, TrendingUp, ChevronDown, ChevronUp, RefreshCw } from "lucide-react"
import { formatAmount } from "@/lib/utils"
import { useSeller } from "@/lib/context/SellerContext"
import { useLanguage } from "@/lib/context/LanguageContext"
import { getSellerSalesTarget, type SellerTargetData } from "@/lib/actions/objectives"
import { getAllSyncQueueItems, type OfflineSaleQueueItem } from "@/lib/offline/db"

export default function SellerQuotaWidget() {
  const { seller } = useSeller()
  const { language } = useLanguage()
  const isAr = language === "ar"

  const [data, setData] = useState<SellerTargetData | null>(null)
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState(false)
  const [offlineExtraSales, setOfflineExtraSales] = useState(0)

  const loadData = useCallback(async () => {
    if (!seller?.id) return
    setLoading(true)
    try {
      const [targetData, offlineQueue] = await Promise.all([
        getSellerSalesTarget(seller.id).catch(() => null),
        getAllSyncQueueItems().catch(() => []),
      ])

      // Calculate offline sales done today
      const today = new Date().toISOString().slice(0, 10)
      const offlineToday = (offlineQueue as OfflineSaleQueueItem[])
        .filter((item: OfflineSaleQueueItem) => (item.created_at || "").slice(0, 10) === today)
        .reduce((sum: number, item: OfflineSaleQueueItem) => sum + (item.total || 0), 0)

      setOfflineExtraSales(offlineToday)
      if (targetData) {
        setData(targetData)
      }
    } finally {
      setLoading(false)
    }
  }, [seller?.id])

  useEffect(() => {
    loadData()
  }, [loadData])

  if (!seller) return null

  // Effective daily realized including offline sales
  const effectiveDailyRealized = (data?.dailyRealized || 0) + offlineExtraSales
  const dailyTarget = data?.dailyTarget || 5769
  const dailyProgress = dailyTarget > 0 ? Math.min(200, Math.round((effectiveDailyRealized / dailyTarget) * 1000) / 10) : 0
  const dailyRemaining = Math.max(0, dailyTarget - effectiveDailyRealized)

  // Status configuration
  const isCompleted = dailyProgress >= 100
  const isClose = dailyProgress >= 70 && dailyProgress < 100

  return (
    <div className="mb-3 rounded-2xl bg-white border border-zinc-200/90 p-3 shadow-xs font-sans">
      {/* Top Header Row */}
      <div className="flex items-center justify-between gap-2 pb-2">
        <div className="flex items-center gap-1.5">
          <div className={`p-1.5 rounded-lg ${isCompleted ? "bg-emerald-100 text-emerald-700" : isClose ? "bg-sky-100 text-sky-700" : "bg-amber-100 text-amber-700"}`}>
            {isCompleted ? <Trophy className="w-4 h-4" /> : isClose ? <Flame className="w-4 h-4" /> : <Target className="w-4 h-4" />}
          </div>
          <div>
            <span className="text-xs font-bold text-zinc-900 block leading-tight">
              {isAr ? "هدف المبيعات اليومي" : "Objectif Vente du Jour"}
            </span>
            <span className="text-[10px] text-zinc-500 font-medium">
              {isAr ? `الحصة اليومية: ${formatAmount(dailyTarget)}` : `Quota: ${formatAmount(dailyTarget)}`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className={`text-xs font-black px-2 py-0.5 rounded-full ${
              isCompleted
                ? "bg-emerald-600 text-white shadow-2xs"
                : isClose
                ? "bg-sky-600 text-white"
                : "bg-amber-500 text-slate-950 font-bold"
            }`}
          >
            {dailyProgress}%
          </span>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="p-1 text-zinc-400 hover:text-zinc-600 transition cursor-pointer"
            title={isAr ? "تحديث" : "Actualiser"}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-sky-600" : ""}`} />
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="space-y-1.5 pt-0.5">
        <div className="h-2.5 w-full bg-zinc-100 rounded-full overflow-hidden p-0.5 border border-zinc-200/60">
          <div
            className={`h-full rounded-full transition-all duration-700 ${
              isCompleted
                ? "bg-gradient-to-r from-emerald-500 to-green-600"
                : isClose
                ? "bg-gradient-to-r from-sky-500 to-blue-600"
                : "bg-gradient-to-r from-amber-400 to-orange-500"
            }`}
            style={{ width: `${Math.min(100, dailyProgress)}%` }}
          />
        </div>

        {/* Realized vs Remaining Numbers */}
        <div className="flex items-center justify-between text-[11px] pt-0.5">
          <div className="flex items-center gap-1">
            <span className="text-zinc-500">{isAr ? "المحقق:" : "Réalisé:"}</span>
            <span className="font-black text-zinc-900 font-mono">
              {formatAmount(effectiveDailyRealized)}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <span className="text-zinc-500">{isAr ? "المتبقي:" : "Reste:"}</span>
            <span className={`font-black font-mono ${isCompleted ? "text-emerald-600" : "text-rose-600"}`}>
              {isCompleted ? (isAr ? "تم بلوغ الهدف! 🎯" : "Atteint! 🎯") : formatAmount(dailyRemaining)}
            </span>
          </div>
        </div>
      </div>

      {/* Toggle Expand for Monthly Details */}
      <div className="mt-2 pt-2 border-t border-zinc-100 flex items-center justify-between text-[10px] text-zinc-500">
        <span className="flex items-center gap-1 font-medium">
          <TrendingUp className="w-3 h-3 text-zinc-400" />
          <span>
            {isAr
              ? `الشهري: ${formatAmount((data?.monthlyRealized || 0) + offlineExtraSales)} / ${formatAmount(data?.monthlyTarget || 150000)}`
              : `Mois: ${formatAmount((data?.monthlyRealized || 0) + offlineExtraSales)} / ${formatAmount(data?.monthlyTarget || 150000)}`}
          </span>
        </span>
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="flex items-center gap-0.5 font-bold text-sky-700 hover:text-sky-800 transition cursor-pointer"
        >
          <span>{expanded ? (isAr ? "إخفاء" : "Moins") : (isAr ? "تفاصيل" : "Détails")}</span>
          {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>
      </div>

      {/* Expanded Monthly & Efficiency View */}
      {expanded && (
        <div className="mt-2 p-2 rounded-xl bg-zinc-50 border border-zinc-200/70 text-[11px] space-y-1.5 animate-in fade-in slide-in-from-top-1">
          <div className="flex items-center justify-between">
            <span className="text-zinc-600">{isAr ? "نسبة إنجاز الشهر:" : "Réalisation Mois (MTD):"}</span>
            <span className="font-bold text-zinc-900 font-mono">
              {data?.monthlyProgress || 0}%
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zinc-600">{isAr ? "عمليات البيع اليوم:" : "Ventes conclues ajd:"}</span>
            <span className="font-bold text-zinc-900 font-mono">
              {(data?.salesCountToday || 0) + (offlineExtraSales > 0 ? 1 : 0)} BL
            </span>
          </div>
          {offlineExtraSales > 0 && (
            <div className="flex items-center justify-between text-amber-800 bg-amber-50 p-1 rounded border border-amber-200">
              <span>{isAr ? "مبيعات محلية قيد المزامنة:" : "Ventes hors-ligne en attente:"}</span>
              <span className="font-mono font-bold">+{formatAmount(offlineExtraSales)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
