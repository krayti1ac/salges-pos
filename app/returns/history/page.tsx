"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import LanguageToggle from "@/components/layout/LanguageToggle";
import DateRangeFilter from "@/components/common/DateRangeFilter";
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
  const router = useRouter();
  const { seller, isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ReturnRecord | null>(null);
  const [startDate, setStartDate] = useState(() => getTodayLocalDate());
  const [endDate, setEndDate] = useState(() => getTodayLocalDate());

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
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-zinc-100">
      <div className="sticky top-0 z-50 flex items-center justify-between gap-3 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="flex items-center gap-1 text-sm text-zinc-600 hover:text-zinc-900 cursor-pointer"
          >
            <ArrowLeft className={`h-4 w-4 ${isAr ? "rotate-180" : ""}`} />
          </button>
          <h1 className="text-base font-bold text-zinc-900">
            {isAr ? "مراجعة الإرجاعات" : "C.Avoirs"}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadReturns()}
            className="flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-sky-700 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <LanguageToggle variant="light" />
        </div>
      </div>

      <main className="flex-1 overflow-auto p-4">
        <div className="mx-auto max-w-lg space-y-3">
          <DateRangeFilter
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
