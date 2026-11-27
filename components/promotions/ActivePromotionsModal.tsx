"use client"

import { Gift, Sparkles, CheckCircle2, X, Package, Tag } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import type { PromotionRule } from "@/lib/actions/promotions"

interface ActivePromotionsModalProps {
  open: boolean
  onClose: () => void
  promotions: PromotionRule[]
  isAr?: boolean
}

export default function ActivePromotionsModal({
  open,
  onClose,
  promotions,
  isAr = true,
}: ActivePromotionsModalProps) {
  const activeList = promotions.filter((p) => p.isActive)

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md w-full p-0 rounded-2xl overflow-hidden bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl">
        <DialogHeader className="p-4 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 text-white">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-white/20 rounded-xl backdrop-blur-sm">
                <Gift className="h-5 w-5 text-white" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-white">
                  {isAr ? "🎁 عروض ومجانيات دانون النشطة" : "🎁 Promotions Danone Actives"}
                </DialogTitle>
                <p className="text-xs text-white/80 mt-0.5">
                  {isAr
                    ? `${activeList.length} عروض مجانية ومكافآت حجم سارية اليوم`
                    : `${activeList.length} offres de gratuités en vigueur aujourd'hui`}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1 rounded-full text-white/80 hover:text-white hover:bg-white/20 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </DialogHeader>

        <div className="p-4 max-h-[70vh] overflow-y-auto space-y-3">
          {activeList.length === 0 ? (
            <div className="text-center py-8 text-zinc-500">
              <Package className="h-10 w-10 mx-auto text-zinc-300 mb-2" />
              <p className="text-sm font-medium">
                {isAr ? "لا توجد عروض ترويجية نشطة حالياً" : "Aucune promotion active actuellement"}
              </p>
            </div>
          ) : (
            activeList.map((promo) => (
              <div
                key={promo.id}
                className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-gradient-to-br from-amber-50/70 via-white to-orange-50/50 dark:from-amber-950/20 dark:via-zinc-900 dark:to-orange-950/20 p-3.5 shadow-sm space-y-2 transition-all hover:border-amber-300"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                    <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                      {isAr ? promo.titleAr : promo.titleFr}
                    </h3>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700">
                    <Sparkles className="h-3 w-3" />
                    {isAr ? "مجاني تلقائي" : "Auto Gratuité"}
                  </span>
                </div>

                <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                  {promo.description}
                </p>

                <div className="flex items-center justify-between pt-2 border-t border-amber-100 dark:border-zinc-800 text-xs">
                  <span className="text-zinc-500 flex items-center gap-1">
                    <Tag className="h-3 w-3 text-amber-600" />
                    {isAr ? `حد أدنى: ${promo.minQuantity} وحدة` : `Seuil min: ${promo.minQuantity} unités`}
                  </span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {isAr
                      ? `+${promo.rewardQtyPerTier} فابور (${promo.rewardDesignation.split('(')[0].trim()})`
                      : `+${promo.rewardQtyPerTier} offert`}
                  </span>
                </div>
              </div>
            ))
          )}

          <div className="rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 p-3 text-xs text-blue-800 dark:text-blue-300">
            <p className="font-bold mb-1">
              {isAr ? "💡 نصيحة زيادة المبيعات للبائع:" : "💡 Conseil de vente au vendeur:"}
            </p>
            <p className="text-[11px] leading-relaxed">
              {isAr
                ? "اقترح على الزبون الوصول إلى الحد الترويجي (مثلاً من 8 إلى 10 علب) ليستفيد من الوحدة المجانية المباشرة؛ يقوم التطبيق باحتسابها وإضافتها وتحديث المخزون آلياً فور تحقق الشرط."
                : "Proposez au client d'atteindre le palier promo pour bénéficier de l'unité gratuite. L'application l'ajoute automatiquement sur le ticket et déstocke le camion."}
            </p>
          </div>
        </div>

        <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 border-t border-zinc-200 dark:border-zinc-800 flex justify-end">
          <Button
            type="button"
            onClick={onClose}
            className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold h-9 text-xs"
          >
            {isAr ? "فهمت، العودة للبيع" : "Compris, retour à la vente"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

