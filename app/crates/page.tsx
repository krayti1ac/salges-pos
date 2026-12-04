"use client";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Package, Search, RotateCcw, Trash2 } from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getTruckInventory } from "@/lib/actions/inventory";
import { toast } from "sonner";
import type { TruckInventoryItem } from "@/lib/types/inventory";
import { Button } from "@/components/ui/button";
import { safeLocalStorageSetItem } from "@/lib/safe-storage";

const CRATES_STORAGE_KEY = "salges_crates_v1";

interface CrateState {
  full: number;
  empty: number;
}

export default function CratesPage() {
  const router = useRouter();
  const { seller, isAuthenticated } = useSeller();
  const { t, language } = useLanguage();
  const isAr = language === "ar";

  const [items, setItems] = useState<TruckInventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [crates, setCrates] = useState<Record<string, CrateState>>({});

  useEffect(() => {
    if (!seller?.id) return;
    getTruckInventory(seller.id)
      .then((data) => {
        setItems(data);
        const initial: Record<string, CrateState> = {};
        try {
          const savedRaw = localStorage.getItem(CRATES_STORAGE_KEY);
          if (savedRaw) {
            const saved = JSON.parse(savedRaw);
            if (saved && saved.sellerCode === seller.seller_code && saved.crates) {
              Object.assign(initial, saved.crates);
            }
          }
        } catch {
          // ignore
        }
        data.forEach((it) => {
          if (!initial[it.product.code]) {
            initial[it.product.code] = { full: 0, empty: 0 };
          }
        });
        setCrates(initial);
      })
      .catch(() => toast.error(isAr ? "فشل تحميل الصناديق" : "Échec du chargement des caisses"))
      .finally(() => setLoading(false));
  }, [seller?.id, isAr]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.product.code.toLowerCase().includes(q) ||
        it.product.designation.toLowerCase().includes(q)
    );
  }, [items, searchQuery]);

  const handleSave = () => {
    try {
      safeLocalStorageSetItem(CRATES_STORAGE_KEY, JSON.stringify({
        sellerCode: seller?.seller_code || "",
        sellerName: seller?.full_name || "",
        crates,
        updatedAt: new Date().toISOString(),
      }));
      toast.success(isAr ? "تم حفظ حالة الصناديق" : "État des caisses enregistré");
    } catch {
      toast.error(isAr ? "تعذر الحفظ" : "Erreur d'enregistrement");
    }
  };

  const handleUpdate = (code: string, field: "full" | "empty", value: number) => {
    setCrates((prev) => ({
      ...prev,
      [code]: { ...prev[code], [field]: Math.max(0, Math.round(value)) },
    }));
  };

  const handleReset = () => {
    const reset: Record<string, CrateState> = {};
    items.forEach((it) => {
      reset[it.product.code] = { full: 0, empty: 0 };
    });
    setCrates(reset);
    toast.info(isAr ? "تم إعادة تعيين الصناديق" : "Caisses réinitialisées");
  };

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-zinc-100">
      <PdaHeader
        subtitle={seller ? seller.seller_code : undefined}
        actions={
          <>
            <button
              type="button"
              onClick={handleSave}
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white shadow-xs transition active:scale-95 cursor-pointer"
              title={t("save")}
            >
              <Package className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 border border-white/15 text-white transition active:scale-95 cursor-pointer"
              title={isAr ? "إعادة التعيين" : "Réinitialiser"}
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </>
        }
      />

      <main className="flex-1 overflow-auto pb-24">
        <div className="mx-auto max-w-lg p-3 space-y-3">
          <div className="flex items-center gap-2 bg-white rounded-xl border border-zinc-200 px-3 py-2 shadow-2xs">
            <Search className="w-4 h-4 text-zinc-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isAr ? "بحث برمز أو اسم المنتج..." : "Rechercher code ou désignation..."}
              className="w-full text-xs bg-transparent outline-none text-zinc-800"
            />
          </div>

          <div className="flex justify-between items-center mb-1">
            <span className="text-[11px] font-bold text-zinc-500 uppercase tracking-wider">
              {isAr ? "حالة الصناديق المرافقة للسلع" : "État des Caisses (Plein / Vide)"}
            </span>
            <span className="text-[10px] text-zinc-400">
              {isAr ? "ليست مالية — حالة مادية فقط" : "Non financier — état matériel uniquement"}
            </span>
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "جاري تحميل الصناديق..." : "Chargement des caisses..."}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500 bg-white rounded-xl border border-zinc-200">
              {isAr ? "لا توجد أصناف" : "Aucun article"}
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-x-auto">
              <table className="w-full min-w-[560px]">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200">
                    <th className="px-3 py-2 text-left text-[11px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                      {isAr ? "المنتج" : "Produit"}
                    </th>
                    <th className="px-3 py-2 text-right text-[11px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                      {isAr ? "ممتلئة" : "Pleines"}
                    </th>
                    <th className="px-3 py-2 text-right text-[11px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                      {isAr ? "فارغة" : "Vides"}
                    </th>
                    <th className="px-3 py-2 text-right text-[11px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                      {isAr ? "إجمالي" : "Total"}
                    </th>
                    <th className="px-3 py-2 text-right text-[11px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                      {isAr ? "إجراء" : "Action"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredItems.map((item) => {
                    const pack = item.product.packaging_qty > 1 ? item.product.packaging_qty : 1;
                    const state = crates[item.product.code] || { full: 0, empty: 0 };
                    const totalUnits = state.full * pack + state.empty;
                    return (
                      <tr key={item.id} className="hover:bg-zinc-50/50">
                        <td className="px-3 py-2.5 max-w-[170px]">
                          <p className="text-sm font-bold text-zinc-900 truncate">
                            <span className="text-[#0059b3] font-mono">{item.product.code}</span>{" "}
                            {item.product.designation}
                          </p>
                          {pack > 1 && (
                            <p className="text-[10px] text-zinc-500 mt-0.5">
                              {isAr ? `صندوق = ${pack} وحدة` : `Caisse = ${pack} unités`}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <input
                            type="number"
                            min={0}
                            value={state.full}
                            onChange={(e) =>
                              handleUpdate(item.product.code, "full", parseInt(e.target.value || "0", 10) || 0)
                            }
                            className="w-20 rounded-lg border border-zinc-300 px-2 py-1 text-xs font-mono font-bold text-center bg-emerald-50/40 text-emerald-700"
                          />
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <input
                            type="number"
                            min={0}
                            value={state.empty}
                            onChange={(e) =>
                              handleUpdate(item.product.code, "empty", parseInt(e.target.value || "0", 10) || 0)
                            }
                            className="w-20 rounded-lg border border-zinc-300 px-2 py-1 text-xs font-mono font-bold text-center bg-rose-50/40 text-rose-700"
                          />
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs font-bold text-zinc-800 whitespace-nowrap">
                          {totalUnits} {isAr ? "وحدة" : "U"}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleUpdate(item.product.code, "full", 0)}
                            className="h-7 w-7 rounded-lg border border-zinc-300 bg-white text-xs font-bold text-zinc-500 hover:bg-zinc-100 flex items-center justify-center"
                            title={isAr ? "صفر ممتلئة" : "Plein à zéro"}
                          >
                            0
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdate(item.product.code, "empty", 0)}
                            className="h-7 w-7 rounded-lg border border-zinc-300 bg-white text-xs font-bold text-zinc-500 hover:bg-zinc-100 flex items-center justify-center ml-1"
                            title={isAr ? "صفر فارغة" : "Vide à zéro"}
                          >
                            0
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
