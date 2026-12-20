"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Printer } from "lucide-react";
import PdaHeader, { POS_HEADER_PILL_BTN_CLASS } from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import RecordDateBar from "@/components/common/RecordDateBar";
import { getTodayLocalDate, isDateInRange } from "@/lib/date-range";
import { useLanguage } from "@/lib/context/LanguageContext";
import { useSeller } from "@/lib/context/SellerContext";
import { getTransfers } from "@/lib/actions/operations";
import { openPrintWindow } from "@/lib/print/thermalPrinter";
import type { Transfer } from "@/lib/types/sales";
import { LOCAL_TRANSFERS_KEY } from "@/lib/storage-keys";

export default function TransfersPage() {
  const router = useRouter();
  const { t, language } = useLanguage();
  const { seller, isAuthenticated } = useSeller();
  const isAr = language === "ar";

  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, toggleViewMode] = useViewMode("transfers", "cards");
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayLocalDate());

  async function loadTransfers() {
    setLoading(true);
    try {
      let localList: Transfer[] = [];
      try {
        const raw = localStorage.getItem(LOCAL_TRANSFERS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) localList = parsed;
        }
      } catch {
        // ignore
      }
      const remoteData = await getTransfers().catch(() => []);
      const map = new Map<string, Transfer>();
      [...localList, ...remoteData].forEach((tr) => map.set(tr.id, tr));
      setTransfers(Array.from(map.values()));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTransfers();
  }, []);

  const filteredTransfers = useMemo(
    () => transfers.filter((tr) => isDateInRange(tr.created_at, selectedDate, selectedDate)),
    [transfers, selectedDate]
  );

  const formatDate = (dateString: string) => {
    const d = new Date(dateString);
    return d.toLocaleDateString("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const handlePrintBon = (tr: Transfer) => {
    const d = new Date(tr.created_at);
    openPrintWindow({
      invoiceNumber: tr.id.slice(0, 12),
      header: "BON DE TRANSFERT INTER-CAMIONS",
      clientCode: tr.type === "TRANSFERT_IN" ? "ENTREE" : "SORTIE",
      clientName: `${tr.from_warehouse} -> ${tr.to_warehouse}`,
      items: [
        {
          code: tr.products?.code || "ART",
          designation: tr.products?.designation || "Produit Danone",
          quantity: tr.quantity,
          unitPrice: 0,
          total: 0,
        },
      ],
      totalArticles: tr.quantity,
      total: 0,
      discount: 0,
      paymentMethod: tr.type,
      paymentAmount: 0,
      balanceDue: 0,
      sellerCode: seller?.seller_code || "",
      sellerName: seller?.full_name || "",
      date: d.toLocaleDateString("fr-FR"),
      time: d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
      footer: isAr ? "توقيع المسلِّم والمستلِم" : "Visa Cédant & Récepteur",
    });
  };

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]">
      <PdaHeader
        subtitle={`${filteredTransfers.length} ${isAr ? "عملية تحويل" : "opérations"}`}
        actions={
          <>
            <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
            <button
              type="button"
              onClick={() => router.push("/transfers/new")}
              className={POS_HEADER_PILL_BTN_CLASS}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isAr ? "جديد" : "Nouveau"}</span>
            </button>
          </>
        }
      />
      <main className="flex-1 p-3.5 pb-16">
        <div className="mx-auto max-w-lg space-y-3">
          <RecordDateBar value={selectedDate} onChange={setSelectedDate} />

          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {t("loading")}
            </div>
          ) : filteredTransfers.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500 bg-white rounded-2xl border border-zinc-200">
              {t("noData")}
            </div>
          ) : viewMode === "table" ? (
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-xs overflow-x-auto">
              <table className="w-full min-w-0 border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200">
                    <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "المنتج / المسار" : "Prod. / Trajet"}</th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "النوع" : "Type"}</th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الكمية" : "Qté"}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "طباعة" : "58mm"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredTransfers.map((tr) => (
                    <tr key={tr.id} className="hover:bg-zinc-50/60">
                      <td className="px-2 py-2 max-w-[150px]">
                        <p className="font-bold text-zinc-900 truncate">{tr.products?.code} {tr.products?.designation}</p>
                        <p className="text-[10px] text-zinc-500 truncate">{tr.from_warehouse} → {tr.to_warehouse}</p>
                      </td>
                      <td className="px-1.5 py-2 text-center whitespace-nowrap">
                        <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${tr.type === "TRANSFERT_IN" ? "bg-emerald-100 text-emerald-800" : "bg-orange-100 text-orange-800"}`}>
                          {tr.type === "TRANSFERT_IN" ? (isAr ? "استلام" : "IN") : (isAr ? "تسليم" : "OUT")}
                        </span>
                      </td>
                      <td className="px-1.5 py-2 text-center font-mono font-extrabold text-orange-700 whitespace-nowrap">
                        {tr.quantity}
                      </td>
                      <td className="px-2 py-2 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handlePrintBon(tr)}
                          className="p-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 cursor-pointer"
                          title={isAr ? "طباعة وصل التحويل 58mm" : "Imprimer Bon 58mm"}
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 rounded-2xl border border-zinc-200 bg-white shadow-xs overflow-hidden">
              {filteredTransfers.map((tr) => (
                <div key={tr.id} className="px-4 py-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-mono text-zinc-400">
                      {formatDate(tr.created_at)}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          tr.type === "TRANSFERT_IN"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-orange-100 text-orange-800"
                        }`}
                      >
                        {tr.type === "TRANSFERT_IN"
                          ? isAr
                            ? "📥 استلام إمداد"
                            : "📥 Entrée"
                          : isAr
                          ? "📤 تسليم لبائع"
                          : "📤 Sortie"}
                      </span>
                      <button
                        type="button"
                        onClick={() => handlePrintBon(tr)}
                        className="p-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 cursor-pointer"
                        title={isAr ? "طباعة وصل التحويل 58mm" : "Imprimer Bon 58mm"}
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs font-bold text-zinc-900">
                    {tr.from_warehouse} → {tr.to_warehouse}
                  </p>
                  <div className="flex items-center justify-between text-xs text-zinc-700 bg-zinc-50 rounded-lg px-2.5 py-1.5">
                    <span className="font-semibold">
                      {tr.products?.code} {tr.products?.designation}
                    </span>
                    <span className="font-mono font-extrabold text-orange-700">
                      {tr.quantity} U
                    </span>
                  </div>
                  {tr.notes && (
                    <p className="text-[11px] text-zinc-500 italic">{tr.notes}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
