"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, FileSearch, RefreshCw } from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import DateRangeFilter from "@/components/common/DateRangeFilter";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getPreOrders } from "@/lib/actions/operations";
import { getTodayLocalDate, isDateInRange } from "@/lib/date-range";
import { toast } from "sonner";
import { formatAmount } from "@/lib/utils";

interface PreOrder {
  id: string
  client_id: string
  client_name: string
  items: { productId: string; quantity: number; unitPrice: number; total: number }[]
  total: number
  status: string
  notes: string | null
  seller_id: string | null
  created_at: string
}

export default function OrdersHistoryPage() {
  const router = useRouter();
  const { t, language } = useLanguage();
  const isAr = language === "ar";
  const [orders, setOrders] = useState<PreOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [startDate, setStartDate] = useState(() => getTodayLocalDate());
  const [endDate, setEndDate] = useState(() => getTodayLocalDate());

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getPreOrders(startDate || undefined, endDate || undefined);
      setOrders(data);
    } catch {
      toast.error(language === "ar" ? "فشل تحميل الطلبيات" : "Échec du chargement des commandes");
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, language]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (!isDateInRange(o.created_at, startDate, endDate)) return false;
      if (filterStatus !== "all" && o.status !== filterStatus) return false;
      return true;
    });
  }, [orders, startDate, endDate, filterStatus]);

  const formatDate = (dateString: string) => {
    const d = new Date(dateString);
    return d.toLocaleDateString(language === "ar" ? "ar-SA" : "fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getStatusBadge = (status: string) => {
    const statusMap: Record<string, { ar: string; fr: string; class: string }> = {
      PENDING: { ar: "قيد الانتظار", fr: "En attente", class: "bg-yellow-100 text-yellow-700" },
      DELIVERED: { ar: "تم التسليم", fr: "Livrée", class: "bg-green-100 text-green-700" },
      CANCELLED: { ar: "ملغى", fr: "Annulée", class: "bg-red-100 text-red-700" },
    };
    const s = statusMap[status] || { ar: status, fr: status, class: "bg-zinc-100 text-zinc-700" };
    return (
      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${s.class}`}>
        {language === "ar" ? s.ar : s.fr}
      </span>
    );
  };

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-zinc-100">
      <PdaHeader />
      <main className="flex-1 p-4">
        <div className="mx-auto max-w-lg space-y-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => router.back()}
              className="flex items-center gap-1 text-sm font-semibold text-zinc-600 hover:text-zinc-900 cursor-pointer"
            >
              <ArrowLeft className={`h-4 w-4 ${isAr ? "rotate-180" : ""}`} />
              {t("back")}
            </button>
            <div className="flex items-center gap-2">
              <FileSearch className="h-5 w-5 text-blue-600" />
              <h1 className="text-base font-bold text-zinc-900">{t("ordersReview")}</h1>
            </div>
            <button
              type="button"
              onClick={() => void loadOrders()}
              className="flex items-center gap-1 rounded-xl bg-blue-600 px-2.5 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-blue-700 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>

          <DateRangeFilter
            startDate={startDate}
            endDate={endDate}
            onStartDateChange={setStartDate}
            onEndDateChange={setEndDate}
          />

          <div className="flex flex-wrap gap-2">
            {["all", "PENDING", "DELIVERED", "CANCELLED"].map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setFilterStatus(status)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  filterStatus === status
                    ? "bg-blue-600 text-white"
                    : "bg-white text-zinc-600 border border-zinc-200"
                }`}
              >
                {status === "all"
                  ? t("all")
                  : status === "PENDING"
                  ? t("pending")
                  : status === "DELIVERED"
                  ? t("delivered")
                  : t("cancelled")}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {t("loading")}
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {t("noData")}
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white shadow-sm">
              {filteredOrders.map((order) => (
                <div key={order.id} className="px-4 py-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-zinc-500">{formatDate(order.created_at)}</p>
                    {getStatusBadge(order.status)}
                  </div>
                  <p className="mt-1 text-sm font-bold text-zinc-900">
                    {order.client_name}
                  </p>
                  <div className="mt-1 space-y-0.5">
                    {order.items?.slice(0, 3).map((item, idx) => (
                      <p key={idx} className="text-xs text-zinc-600">
                        {item.productId} x{item.quantity} = {formatAmount(item.total)}
                      </p>
                    ))}
                    {(order.items?.length || 0) > 3 && (
                      <p className="text-[11px] text-zinc-400">
                        +{(order.items?.length || 0) - 3} {t("items").toLowerCase()}
                      </p>
                    )}
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-xs text-zinc-500">
                      {t("total")}: <span className="font-bold text-zinc-900">{formatAmount(order.total)}</span>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
