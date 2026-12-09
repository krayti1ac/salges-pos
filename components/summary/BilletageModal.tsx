"use client"

import { useState, useEffect, useMemo } from "react"
import { Coins, Banknote, CheckCircle2, AlertCircle, X, RotateCcw } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { formatAmount } from "@/lib/utils"
import { safeLocalStorageSetItem } from '@/lib/safe-storage'

export interface BilletageCounts {
  b200: number
  b100: number
  b50: number
  b20: number
  p10: number
  p5: number
  p2: number
  p1: number
  p05: number
}

const DEFAULT_COUNTS: BilletageCounts = {
  b200: 0,
  b100: 0,
  b50: 0,
  b20: 0,
  p10: 0,
  p5: 0,
  p2: 0,
  p1: 0,
  p05: 0,
}

interface BilletageModalProps {
  open: boolean
  onClose: () => void
  expectedCash: number
  onApplyTotal: (total: number, counts: BilletageCounts) => void
  date: string
  isAr?: boolean
}

export default function BilletageModal({
  open,
  onClose,
  expectedCash,
  onApplyTotal,
  date,
  isAr = true,
}: BilletageModalProps) {
  const [counts, setCounts] = useState<BilletageCounts>(DEFAULT_COUNTS)

  // Load from localStorage for this specific day
  useEffect(() => {
    if (!open) return
    try {
      const saved = localStorage.getItem(`salges_billetage_${date}`)
      if (saved) {
        setCounts(JSON.parse(saved))
      }
    } catch {}
  }, [open, date])

  const updateCount = (key: keyof BilletageCounts, delta: number) => {
    setCounts((prev) => ({
      ...prev,
      [key]: Math.max(0, (prev[key] || 0) + delta),
    }))
  }

  const setCountDirect = (key: keyof BilletageCounts, valStr: string) => {
    const val = parseInt(valStr, 10) || 0
    setCounts((prev) => ({
      ...prev,
      [key]: Math.max(0, val),
    }))
  }

  const handleReset = () => {
    setCounts(DEFAULT_COUNTS)
    try {
      localStorage.removeItem(`salges_billetage_${date}`)
    } catch {}
  }

  // Denominations definition
  const denominations: {
    key: keyof BilletageCounts
    label: string
    value: number
    isBanknote: boolean
    bgColor: string
  }[] = [
    { key: "b200", label: "200 DH", value: 200, isBanknote: true, bgColor: "bg-blue-50 border-blue-200 text-blue-900" },
    { key: "b100", label: "100 DH", value: 100, isBanknote: true, bgColor: "bg-amber-50 border-amber-200 text-amber-900" },
    { key: "b50", label: "50 DH", value: 50, isBanknote: true, bgColor: "bg-purple-50 border-purple-200 text-purple-900" },
    { key: "b20", label: "20 DH", value: 20, isBanknote: true, bgColor: "bg-emerald-50 border-emerald-200 text-emerald-900" },
    { key: "p10", label: "10 DH", value: 10, isBanknote: false, bgColor: "bg-zinc-50 border-zinc-200 text-zinc-900" },
    { key: "p5", label: "5 DH", value: 5, isBanknote: false, bgColor: "bg-zinc-50 border-zinc-200 text-zinc-900" },
    { key: "p2", label: "2 DH", value: 2, isBanknote: false, bgColor: "bg-zinc-50 border-zinc-200 text-zinc-900" },
    { key: "p1", label: "1 DH", value: 1, isBanknote: false, bgColor: "bg-zinc-50 border-zinc-200 text-zinc-900" },
    { key: "p05", label: "0.50 DH", value: 0.5, isBanknote: false, bgColor: "bg-zinc-50 border-zinc-200 text-zinc-900" },
  ]

  const totalCalculated = useMemo(() => {
    return (
      counts.b200 * 200 +
      counts.b100 * 100 +
      counts.b50 * 50 +
      counts.b20 * 20 +
      counts.p10 * 10 +
      counts.p5 * 5 +
      counts.p2 * 2 +
      counts.p1 * 1 +
      counts.p05 * 0.5
    )
  }, [counts])

  const discrepancy = totalCalculated - expectedCash
  const isBalanced = Math.abs(discrepancy) < 0.05

  const handleApply = () => {
    try {
      safeLocalStorageSetItem(`salges_billetage_${date}`, JSON.stringify(counts))
    } catch {}
    onApplyTotal(totalCalculated, counts)
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md p-4 font-sans max-h-[90vh] flex flex-col" dir={isAr ? "rtl" : "ltr"}>
        <DialogHeader className="pb-2 border-b border-zinc-200">
          <DialogTitle className="flex items-center justify-between text-base font-bold">
            <div className="flex items-center gap-2">
              <Banknote className="h-5 w-5 text-emerald-600" />
              <span>{isAr ? "جدول جرد النقدية" : "Billetage des Espèces"}</span>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="text-xs text-zinc-400 hover:text-zinc-600 flex items-center gap-1 font-normal cursor-pointer"
              title="إعادة التصفير"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{isAr ? "تصفير" : "Vider"}</span>
            </button>
          </DialogTitle>
        </DialogHeader>

        {/* Live Total & Discrepancy Banner */}
        <div className="my-2.5 p-3 rounded-xl bg-zinc-900 text-white flex items-center justify-between shadow-xs">
          <div>
            <span className="text-[11px] text-zinc-400 block font-medium">
              {isAr ? "إجمالي المبلغ المحسوب:" : "Total Espèces Comptées :"}
            </span>
            <span className="text-xl font-black font-mono text-emerald-400">
              {formatAmount(totalCalculated)}
            </span>
          </div>
          <div className="text-left font-mono text-xs">
            <span className="text-zinc-400 block text-[10px]">
              {isAr ? "المتوقع تسليمه:" : "Attendu caisse :"}
            </span>
            <span className="font-bold text-zinc-200">{formatAmount(expectedCash)}</span>
            <div className="mt-0.5">
              {isBalanced ? (
                <span className="text-emerald-400 font-bold text-[11px]">✓ متطابق</span>
              ) : discrepancy > 0 ? (
                <span className="text-sky-400 font-bold text-[11px]">+{formatAmount(discrepancy)} (فائض)</span>
              ) : (
                <span className="text-rose-400 font-bold text-[11px]">{formatAmount(discrepancy)} (عجز)</span>
              )}
            </div>
          </div>
        </div>

        {/* Denominations Grid */}
        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {denominations.map((item) => {
            const count = counts[item.key] || 0
            const subtotal = count * item.value

            return (
              <div
                key={item.key}
                className={`flex items-center justify-between p-2 rounded-xl border ${item.bgColor} shadow-2xs`}
              >
                {/* Denomination Name & Icon */}
                <div className="flex items-center gap-2 w-24 shrink-0">
                  {item.isBanknote ? (
                    <Banknote className="h-4 w-4 opacity-70 shrink-0" />
                  ) : (
                    <Coins className="h-4 w-4 opacity-70 shrink-0" />
                  )}
                  <span className="font-bold font-mono text-xs">{item.label}</span>
                </div>

                {/* Counter Steppers */}
                <div className="flex items-center gap-1.5" dir="ltr">
                  <button
                    type="button"
                    onClick={() => updateCount(item.key, -1)}
                    className="h-8 w-8 rounded-lg bg-white border border-zinc-300 font-black text-sm flex items-center justify-center hover:bg-zinc-100 active:scale-95 cursor-pointer shadow-2xs"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    value={count || ""}
                    placeholder="0"
                    onChange={(e) => setCountDirect(item.key, e.target.value)}
                    className="w-14 h-8 text-center font-mono font-bold text-sm rounded-lg bg-white border border-zinc-300 shadow-2xs outline-none focus:border-sky-500"
                  />
                  <button
                    type="button"
                    onClick={() => updateCount(item.key, 1)}
                    className="h-8 w-8 rounded-lg bg-white border border-zinc-300 font-black text-sm flex items-center justify-center hover:bg-zinc-100 active:scale-95 cursor-pointer shadow-2xs"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() => updateCount(item.key, 5)}
                    className="h-8 px-1.5 rounded-lg bg-zinc-200/80 font-bold text-[10px] text-zinc-700 flex items-center justify-center hover:bg-zinc-300 active:scale-95 cursor-pointer"
                    title="+5 قطع"
                  >
                    +5
                  </button>
                </div>

                {/* Subtotal */}
                <div className="w-20 text-right font-mono font-bold text-xs shrink-0">
                  {formatAmount(subtotal)}
                </div>
              </div>
            )
          })}
        </div>

        {/* Footer Buttons */}
        <div className="pt-3 border-t border-zinc-200 flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="flex-1 text-xs"
          >
            {isAr ? "إلغاء" : "Annuler"}
          </Button>
          <Button
            type="button"
            onClick={handleApply}
            className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md"
          >
            <CheckCircle2 className="h-4 w-4 mr-1" />
            <span>{isAr ? "اعتماد المبلغ في الصندوق" : "Appliquer au rapport Z"}</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

