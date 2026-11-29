"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, ArrowRightLeft, Printer } from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import { useLanguage } from "@/lib/context/LanguageContext";
import { useSeller } from "@/lib/context/SellerContext";
import { getTransfers } from "@/lib/actions/operations";
import { openPrintWindow } from "@/lib/print/thermalPrinter";
import type { Transfer } from "@/lib/types/sales";
import { LOCAL_TRANSFERS_KEY } from "./new/page";

export default function TransfersPage() {
  const router = useRouter();
  const { t, language } = useLanguage();
  const { seller, isAuthenticated } = useSeller();
  const isAr = language === "ar";

  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [loading, setLoading] = useState(true);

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
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-zinc-100">
      <PdaHeader />
      <main className="flex-1 p-3.5 pb-16">
        <div className="mx-auto max-w-lg space-y-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => router.back()}
              className="flex items-center gap-1 text-sm font-semibold text-zinc-600 hover:text-zinc-900"
            >
              <ArrowLeft className={`h-4 w-4 ${isAr ? "rotate-180" : ""}`} />
              {t("back")}
            </button>
            <button
              type="button"
              onClick={() => router.push("/transfers/new")}
              className="flex items-center gap-1 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-orange-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {isAr ? "تحويل بيني جديد" : t("newTransfer")}
            </button>
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-orange-100 text-orange-600">
              <ArrowRightLeft className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-zinc-900">
                {isAr
                  ? "سجل التحويلات والإمداد بين الشاحنات"
                  : "Historique des Transferts Inter-Camions"}
              </h1>
              <p className="text-[11px] text-zinc-500">
                {transfers.length} {isAr ? "عملية تحويل" : "opérations"}
              </p>
            </div>
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {t("loading")}
            </div>
          ) : transfers.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500 bg-white rounded-2xl border border-zinc-200">
              {t("noData")}
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 rounded-2xl border border-zinc-200 bg-white shadow-xs overflow-hidden">
              {transfers.map((tr) => (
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
