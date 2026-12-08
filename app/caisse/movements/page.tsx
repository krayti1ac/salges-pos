"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import {
  RefreshCw,
  History,
} from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { toast } from "sonner";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getFinancialMovements } from "@/lib/actions/sales";
import type { FinancialMovement } from "@/lib/types/sales";
import { formatAmount } from "@/lib/utils";

export default function CaisseMovementsPage() {
  const { isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [viewMode, toggleViewMode] = useViewMode("caisse_movements", "cards");

  const [movements, setMovements] = useState<FinancialMovement[]>([]);
  const [loadingMovements, setLoadingMovements] = useState(true);
  const todayIso = useMemo(() => new Date().toISOString().split("T")[0], []);
  const monthStartIso = useMemo(() => `${todayIso.slice(0, 8)}01`, [todayIso]);
  const [startDate, setStartDate] = useState(monthStartIso);
  const [endDate, setEndDate] = useState(todayIso);

  const fetchMovements = useCallback(async () => {
    setLoadingMovements(true);
    try {
      const data = await getFinancialMovements(startDate, endDate);
      setMovements(data);
    } catch {
      toast.error(isAr ? "فشل تحميل الحركات" : "Erreur de chargement");
    } finally {
      setLoadingMovements(false);
    }
  }, [startDate, endDate, isAr]);

  useEffect(() => {
    if (isAuthenticated) void fetchMovements();
  }, [isAuthenticated, fetchMovements]);

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-zinc-100 dark:bg-[#090d16]">
      <PdaHeader
        title={isAr ? "سجل حركات الصندوق" : "Mouvements de Caisse"}
        subtitle={
          isAr ? `${movements.length} حركة` : `${movements.length} mouvements`
        }
        code="CAISSE"
        backHref="/caisse"
        maxWidthClass="max-w-lg"
        actions={
          <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
        }
      />

      <main className="flex-1 overflow-auto p-3.5">
        <div className="mx-auto max-w-lg space-y-4">
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-blue-600" />
                <h2 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  {isAr ? "سجل حركات الصندوق" : "Mouvements de Caisse"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => void fetchMovements()}
                className="p-1.5 rounded-full hover:bg-zinc-100 text-blue-600 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingMovements ? "animate-spin" : ""}`} />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-8 flex-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2 text-xs font-mono"
              />
              <span className="text-xs text-zinc-400">→</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-8 flex-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2 text-xs font-mono"
              />
            </div>

            {loadingMovements ? (
              <p className="py-6 text-center text-xs text-zinc-400">
                {isAr ? "جاري التحميل..." : "Chargement..."}
              </p>
            ) : movements.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-400">
                {isAr ? "لا توجد حركات في هذه الفترة" : "Aucun mouvement trouvé"}
              </p>
            ) : viewMode === "table" ? (
              <div className="overflow-x-auto max-h-64 rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full min-w-0 border-collapse text-xs">
                  <thead>
                    <tr className="bg-zinc-50 dark:bg-zinc-800 border-b border-zinc-200 dark:border-zinc-700">
                      <th className="px-2 py-1.5 text-start text-[10px] font-bold text-zinc-500 uppercase">
                        {isAr ? "الوصف" : "Libellé"}
                      </th>
                      <th className="px-1.5 py-1.5 text-center text-[10px] font-bold text-zinc-500 uppercase">
                        {isAr ? "التاريخ" : "Date"}
                      </th>
                      <th className="px-2 py-1.5 text-end text-[10px] font-bold text-zinc-500 uppercase">
                        {isAr ? "المبلغ" : "Montant"}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {movements.map((m) => (
                      <tr key={m.id} className="hover:bg-zinc-50/70">
                        <td className="px-2 py-1.5 max-w-[160px] truncate font-bold text-zinc-800 dark:text-zinc-200">
                          {m.description ?? m.type.toUpperCase()}
                        </td>
                        <td className="px-1.5 py-1.5 text-center font-mono text-[10px] text-zinc-500 whitespace-nowrap">
                          {new Date(m.date).toLocaleDateString("fr-FR")}
                        </td>
                        <td className="px-2 py-1.5 text-end font-mono font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                          {formatAmount(m.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-64 overflow-y-auto">
                {movements.map((m) => (
                  <div key={m.id} className="py-2 text-xs">
                    <div className="flex items-center justify-between font-bold text-zinc-800 dark:text-zinc-200">
                      <span>{m.description ?? m.type.toUpperCase()}</span>
                      <span className="font-mono">{formatAmount(m.amount)} DH</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-zinc-400 mt-0.5 font-mono">
                      <span>{new Date(m.date).toLocaleDateString("fr-FR")}</span>
                      <span>Solde: {formatAmount(m.solde ?? 0)} DH</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
