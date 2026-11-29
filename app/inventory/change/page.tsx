"use client";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import LanguageToggle from "@/components/layout/LanguageToggle";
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
  const router = useRouter();
  const { seller, isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [exchanges, setExchanges] = useState<ExchangeWithDetails[]>([]);
  const [loading, setLoading] = useState(true);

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
    <div className="flex min-h-screen flex-col bg-zinc-100">
      <div className="sticky top-0 z-50 flex items-center justify-between gap-3 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="flex items-center gap-1 text-sm text-zinc-600 hover:text-zinc-900 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h1 className="text-base font-bold text-zinc-900">
            {isAr ? "مخزون التبديلات والتوالف" : "Stock Change"}
          </h1>
        </div>
        <LanguageToggle variant="light" />
      </div>

      <main className="flex-1 overflow-auto p-4">
        <div className="mx-auto max-w-lg">
          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "جاري التحميل..." : "Chargement..."}
            </div>
          ) : grouped.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "لا توجد منتجات في مخزون التبديلات" : "Aucun produit dans le stock change"}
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
