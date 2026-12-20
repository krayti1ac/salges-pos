"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { RecordDateRangeBar } from "@/components/common/RecordDateBar";
import { getReturns } from "@/lib/actions/operations";
import { getTodayLocalDate, isDateInRange } from "@/lib/date-range";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { formatAmount } from "@/lib/utils";

type ReturnRecord = {
  id: string
  client_name: string
  product_id: string
  quantity: number
  reason: string
  refund_amount: number
  created_at: string
  products?: {
    code: string
    designation: string
  } | null
}

export default function ReturnsHistoryPage() {
  const { seller, isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ReturnRecord | null>(null);
  const [startDate, setStartDate] = useState(() => getTodayLocalDate());
  const [endDate, setEndDate] = useState(() => getTodayLocalDate());
  const [viewMode, toggleViewMode] = useViewMode("returns_history", "cards");

  const loadReturns = useCallback(async () => {
    if (!seller?.id) return;
    setLoading(true);
    try {
      const data = await getReturns(startDate || undefined, endDate || undefined);
      setReturns((data as ReturnRecord[]) || []);
    } catch {
      toast.error(isAr ? "فشل تحميل الإرجاعات" : "Échec du chargement des avoirs");
    } finally {
      setLoading(false);
    }
  }, [seller?.id, startDate, endDate, isAr]);

  useEffect(() => {
    void loadReturns();
  }, [loadReturns]);

  const filteredReturns = useMemo(
    () => returns.filter((r) => isDateInRange(r.created_at, startDate, endDate)),
    [returns, startDate, endDate]
  );

  const totalRefundDH = useMemo(
    () => filteredReturns.reduce((sum, r) => sum + (Number(r.refund_amount) || 0), 0),
    [filteredReturns]
  );

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  };

  const formatTime = (dateString: string) => {
    return new Date(dateString).toLocaleTimeString("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  };

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]">
      <PdaHeader
        actions={
          <>
            <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
            <button
              type="button"
              onClick={() => void loadReturns()}
              className={POS_HEADER_ICON_BTN_CLASS}
              title={isAr ? "تحديث" : "Actualiser"}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </>
        }
      />

      <main className="flex-1 overflow-auto p-4">
        <div className="mx-auto max-w-lg space-y-3">
          <RecordDateRangeBar
            startDate={startDate}
            endDate={endDate}
            onStartDateChange={setStartDate}
            onEndDateChange={setEndDate}
          />

          <div className="rounded-2xl border border-zinc-200 bg-white px-3.5 py-2.5 shadow-2xs flex items-center justify-between text-xs">
            <span className="font-bold text-zinc-600">
              {filteredReturns.length} {isAr ? "إرجاع" : "avoirs"}
            </span>
            <span className="font-mono font-extrabold text-emerald-700">
              {formatAmount(totalRefundDH)}
            </span>
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "جاري التحميل..." : "Chargement..."}
            </div>
          ) : filteredReturns.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500 bg-white rounded-2xl border border-zinc-200">
              {isAr ? "لا توجد مرتجعات مسجلة في هذه الفترة" : "Aucun avoir enregistré sur cette période"}
            </div>
          ) : viewMode === "table" ? (
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm overflow-x-auto">
              <table className="w-full min-w-0 border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200">
                    <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الزبون / المنتج" : "Client / Prod."}</th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الكمية" : "Qté"}</th>
                    <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "السبب" : "Raison"}</th>
                    <th className="px-2 py-2 text-end text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "المبلغ" : "Montant"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredReturns.map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => setSelected(r)}
                      className="cursor-pointer hover:bg-zinc-50/70"
                    >
                      <td className="px-2 py-2 max-w-[140px]">
                        <p className="font-bold text-zinc-900 truncate">{r.client_name}</p>
                        <p className="text-[10px] text-zinc-500 truncate">{r.products?.code ?? r.product_id} {r.products?.designation ?? ""}</p>
                      </td>
                      <td className="px-1.5 py-2 text-center font-mono font-bold text-zinc-700 whitespace-nowrap">
                        {r.quantity}
                      </td>
                      <td className="px-2 py-2 text-[11px] text-zinc-600 truncate max-w-[100px]">
                        {r.reason}
                      </td>
                      <td className="px-2 py-2 text-end font-mono font-bold text-emerald-700 whitespace-nowrap">
                        {formatAmount(r.refund_amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReturns.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelected(r)}
                  className="w-full rounded-xl border border-zinc-200 bg-white p-4 text-right shadow-sm transition hover:shadow-md cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold text-zinc-900">
                      {r.client_name}
                    </p>
                    <span className="text-sm font-bold text-emerald-700">
                      {formatAmount(r.refund_amount)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-600">
                    {r.products?.code ?? r.product_id} {r.products?.designation ?? ""}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    {isAr ? "الكمية :" : "Qté :"} {r.quantity} | {formatDate(r.created_at)} {formatTime(r.created_at)}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    {isAr ? "السبب :" : "Raison :"} {r.reason}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Detail Modal */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{isAr ? "تفاصيل وصل الاسترجاع" : "Détail Avoir"}</DialogTitle>
          </DialogHeader>
          {selected && (
            <div className="space-y-2 text-sm">
              <p>
                <span className="font-medium">{isAr ? "الزبون :" : "Client :"}</span> {selected.client_name}
              </p>
              <p>
                <span className="font-medium">{isAr ? "المنتج :" : "Produit :"}</span>{" "}
                {selected.products?.code ?? selected.product_id}{" "}
                {selected.products?.designation ?? ""}
              </p>
              <p>
                <span className="font-medium">{isAr ? "الكمية :" : "Quantité :"}</span> {selected.quantity}
              </p>
              <p>
                <span className="font-medium">{isAr ? "السبب :" : "Raison :"}</span> {selected.reason}
              </p>
              <p>
                <span className="font-medium">{isAr ? "المبلغ :" : "Montant :"}</span>{" "}
                <span className="text-emerald-700 font-bold">
                  {formatAmount(selected.refund_amount)}
                </span>
              </p>
              <p>
                <span className="font-medium">{isAr ? "التاريخ :" : "Date :"}</span>{" "}
                {formatDate(selected.created_at)} {formatTime(selected.created_at)}
              </p>
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              onClick={() => setSelected(null)}
              className="w-full cursor-pointer"
            >
              {isAr ? "إغلاق" : "Fermer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
