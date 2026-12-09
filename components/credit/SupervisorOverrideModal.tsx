"use client"

import { useState } from "react"
import { ShieldAlert, KeyRound, CheckCircle2, Lock, ArrowRight, Ban, DollarSign } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { formatAmount } from "@/lib/utils"
import { verifySupervisorOverridePin, type CreditEvaluation } from "@/lib/credit/creditManager"

interface SupervisorOverrideModalProps {
  open: boolean
  onClose: () => void
  evaluation: CreditEvaluation
  clientName: string
  onUnlockCredit: () => void
  onSwitchToCash: () => void
  isAr?: boolean
}

export default function SupervisorOverrideModal({
  open,
  onClose,
  evaluation,
  clientName,
  onUnlockCredit,
  onSwitchToCash,
  isAr = true,
}: SupervisorOverrideModalProps) {
  const [pin, setPin] = useState("")
  const [error, setError] = useState(false)

  const handleVerify = () => {
    if (verifySupervisorOverridePin(pin)) {
      setError(false)
      setPin("")
      onUnlockCredit()
    } else {
      setError(true)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md w-full p-0 rounded-2xl overflow-hidden bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl">
        <DialogHeader className="p-4 bg-gradient-to-r from-rose-600 via-red-600 to-rose-700 text-white">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-white/20 rounded-xl backdrop-blur-sm">
              <ShieldAlert className="h-6 w-6 text-white" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-white">
                {isAr ? "🛑 تنبيه ائتماني: حظر البيع بالكريدي" : "🛑 Alerte Crédit : Vente Bloquée"}
              </DialogTitle>
              <p className="text-xs text-white/80 mt-0.5 truncate max-w-[280px]">
                {clientName}
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="p-4 space-y-4">
          {/* Reason Alert Box */}
          <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/20 p-3.5 space-y-2">
            <div className="flex items-start gap-2">
              <Ban className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              <p className="text-xs font-bold text-rose-900 dark:text-rose-200 leading-relaxed">
                {isAr ? evaluation.reasonAr : evaluation.reasonFr}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-rose-100 dark:border-rose-900/40 text-center text-xs">
              <div className="p-2 bg-white/80 dark:bg-zinc-800 rounded-lg">
                <span className="text-[10px] text-zinc-500 block">
                  {isAr ? "الرصيد السابق" : "Solde Actuel"}
                </span>
                <span className="font-mono font-bold text-zinc-800 dark:text-zinc-200">
                  {formatAmount(evaluation.balance)} DH
                </span>
              </div>
              <div className="p-2 bg-white/80 dark:bg-zinc-800 rounded-lg">
                <span className="text-[10px] text-zinc-500 block">
                  {isAr ? "السقف المسموح" : "Plafond"}
                </span>
                <span className="font-mono font-bold text-zinc-800 dark:text-zinc-200">
                  {evaluation.creditLimit > 0 ? `${formatAmount(evaluation.creditLimit)} DH` : (isAr ? "غير محدد" : "N/A")}
                </span>
              </div>
              <div className="p-2 bg-rose-100/70 dark:bg-rose-900/50 rounded-lg">
                <span className="text-[10px] text-rose-700 dark:text-rose-300 block font-bold">
                  {isAr ? "الرصيد الجديد" : "Nouv. Solde"}
                </span>
                <span className="font-mono font-black text-rose-700 dark:text-rose-300">
                  {formatAmount(evaluation.newBalanceAfterSale)} DH
                </span>
              </div>
            </div>
          </div>

          {/* Supervisor PIN Section */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/40 p-3.5 space-y-3">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-amber-600" />
              <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                {isAr ? "فتح استثنائي بإذن المشرف:" : "Déblocage exceptionnel par code Superviseur :"}
              </h3>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {isAr
                ? "لإتمام هذه العملية بالكريدي بتفويض خاص، اتصل بالمشرف أو أدخل الرمز السري للمستودع:"
                : "Pour valider cette vente à crédit à titre exceptionnel, saisissez le code PIN superviseur :"}
            </p>

            <div className="flex gap-2">
              <Input
                type="password"
                placeholder={isAr ? "الرمز السري للمشرف" : "Code PIN"}
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value)
                  setError(false)
                }}
                className={`font-mono text-center tracking-widest text-base font-bold h-10 ${
                  error ? "border-rose-500 focus-visible:ring-rose-500 bg-rose-50" : ""
                }`}
                maxLength={6}
              />
              <Button
                type="button"
                onClick={handleVerify}
                className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-4 h-10 text-xs shrink-0"
              >
                {isAr ? "فك الحظر" : "Débloquer"}
              </Button>
            </div>

            {error && (
              <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1">
                <span>✕</span> {isAr ? "رمز المشرف غير صحيح!" : "Code Superviseur invalide !"}
              </p>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 border-t border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row gap-2">
          <Button
            type="button"
            onClick={onSwitchToCash}
            className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-9 text-xs gap-1.5"
          >
            <DollarSign className="h-3.5 w-3.5" />
            <span>{isAr ? "تحويل للدفع نقداً" : "Payer au Comptant"}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="h-9 text-xs font-semibold"
          >
            {isAr ? "إلغاء والعودة" : "Annuler"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

