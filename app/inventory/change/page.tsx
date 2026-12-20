"use client";

import { useEffect, useState, useMemo } from "react";
import { toast } from "sonner";
import PdaHeader from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getExchanges } from "@/lib/actions/operations";

type ExchangeWithDetails = {
  id: string
  client_id: string
  returned_product_id: string
  returned_qty: number
  replacement_product_id: string
  replacement_qty: number
  reason: string | null
  created_at: string
  returned_product: {
    code: string
    designation: string
  } | null
  replacement_product: {
    code: string
    designation: string
  } | null
  client: {
    name: string
    code: string
  } | null
}

export default function StockChangePage() {
  const { seller, isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [exchanges, setExchanges] = useState<ExchangeWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, toggleViewMode] = useViewMode("inventory_change", "table");

  useEffect(() => {
    if (!seller?.id) return;
    getExchanges()
      .then((data) => setExchanges(data as unknown as ExchangeWithDetails[]))
      .catch(() => toast.error("فشل تحميل التبديلات"))
      .finally(() => setLoading(false));
  }, [seller?.id]);

  const grouped = useMemo(() => {
    const map = new Map<string, { product: { code: string; designation: string }; qty: number; reason: string | null; clients: string[] }>();
    exchanges.forEach((ex) => {
      if (!ex.returned_product) return;
      const key = ex.returned_product_id;
      const existing = map.get(key);
      if (existing) {
        existing.qty += ex.returned_qty;
        if (ex.reason && !existing.reason) existing.reason = ex.reason;
        if (ex.client?.name && !existing.clients.includes(ex.client.name)) {
          existing.clients.push(ex.client.name);
        }
      } else {
        map.set(key, {
          product: ex.returned_product,
          qty: ex.returned_qty,
          reason: ex.reason,
          clients: ex.client?.name ? [ex.client.name] : [],
        });
      }
    });
    return Array.from(map.values());
  }, [exchanges]);

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]">
      <PdaHeader
        actions={<ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />}
      />

      <main className="flex-1 overflow-auto p-3">
        <div className="mx-auto max-w-lg">
          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "جاري التحميل..." : "Chargement..."}
            </div>
          ) : grouped.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "لا توجد منتجات في مخزون التبديلات" : "Aucun produit dans le stock change"}
            </div>
          ) : viewMode === "table" ? (
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-x-auto">
              <table className="w-full min-w-0 border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200">
                    <th className="px-2.5 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">
                      {isAr ? "المنتج" : "Produit"}
                    </th>
                    <th className="px-2 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase whitespace-nowrap">
                      {isAr ? "الكمية" : "Qté"}
                    </th>
                    <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">
                      {isAr ? "السبب / الزبناء" : "Raison / Clients"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {grouped.map((item, idx) => (
                    <tr key={idx} className="hover:bg-rose-50/40">
                      <td className="px-2.5 py-2 max-w-[160px]">
                        <p className="font-bold text-zinc-900 truncate">
                          <span className="font-mono text-[#0059b3]">{item.product.code}</span>{" "}
                          {item.product.designation}
                        </p>
                      </td>
                      <td className="px-2 py-2 text-center font-mono font-extrabold text-red-600 whitespace-nowrap">
                        {item.qty}
                      </td>
                      <td className="px-2 py-2 text-[11px] text-zinc-600 truncate max-w-[150px]">
                        {item.reason || "-"}
                        {item.clients.length > 0 ? ` • ${item.clients.join(", ")}` : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 bg-white rounded-xl border border-zinc-200 shadow-sm">
              {grouped.map((item, idx) => (
                <div
                  key={idx}
                  className="px-4 py-3"
                >
                  <p className="text-sm font-bold text-black">
                    {item.product.code} {item.product.designation}
                  </p>
                  <p className="mt-1 text-xs">
                    <span className="text-red-600 font-semibold">
                      {isAr ? "الكمية :" : "Qté :"} {item.qty}
                    </span>
                    {item.reason && (
                      <>
                        <span className="mx-2 text-zinc-400">|</span>
                        <span className="text-zinc-600">
                          {isAr ? "السبب :" : "Raison :"} {item.reason}
                        </span>
                      </>
                    )}
                    {item.clients.length > 0 && (
                      <>
                        <span className="mx-2 text-zinc-400">|</span>
                        <span className="text-zinc-500">
                          {isAr ? "الزبناء :" : "Clients:"} {item.clients.join(", ")}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
