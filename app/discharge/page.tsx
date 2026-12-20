"use client";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Package, Search, RotateCcw, ClipboardList, History, Truck } from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getTruckInventory } from "@/lib/actions/inventory";
import { submitPosDechargement } from "@/lib/actions/operations";
import { toast } from "sonner";
import type { TruckInventoryItem } from "@/lib/types/inventory";
import { Button } from "@/components/ui/button";
import { safeLocalStorageSetItem } from "@/lib/safe-storage";

const DISCHARGE_STORAGE_KEY = "salges_discharge_v1";
const EXCHANGES_KEY = "salges_daily_exchanges_v1";
const CRATES_KEY = "salges_crates_v1";

interface DischargeRecord {
  date: string;
  sellerCode: string;
  sellerName: string;
  items: { code: string; designation: string; physicalUnits: number }[];
  exchangesCount: number;
  exchangesValueDH: number;
  cratesFull: number;
  cratesEmpty: number;
  validated: boolean;
  updatedAt: string;
}

export default function DischargePage() {
  const router = useRouter();
  const { seller, isAuthenticated } = useSeller();
  const { t, language } = useLanguage();
  const isAr = language === "ar";

  const [items, setItems] = useState<TruckInventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [physicalCounts, setPhysicalCounts] = useState<Record<string, number>>({});
  const [exchanges, setExchanges] = useState<{ count: number; value: number }>({ count: 0, value: 0 });
  const [crates, setCrates] = useState<{ full: number; empty: number }>({ full: 0, empty: 0 });
  const [validated, setValidated] = useState(false);
  const [viewMode, toggleViewMode] = useViewMode("discharge", "table");

  const todayKey = new Date().toISOString().split("T")[0];

  useEffect(() => {
    if (!seller?.id) return;
    getTruckInventory(seller.id)
      .then((data) => {
        setItems(data);
        const initial: Record<string, number> = {};
        data.forEach((it) => {
          initial[it.product.code] = it.stock;
        });
        setPhysicalCounts(initial);
      })
      .catch(() => toast.error(isAr ? "فشل تحميل الستوك" : "Échec du chargement du stock"))
      .finally(() => setLoading(false));
  }, [seller?.id, isAr]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(EXCHANGES_KEY);
      if (raw) {
        const list = JSON.parse(raw);
        const today = Array.isArray(list)
          ? list.filter((e: any) => e.dateKey === todayKey && e.sellerCode === seller?.seller_code)
          : [];
        setExchanges({
          count: today.length,
          value: today.reduce((s: number, e: any) => s + Number(e.valueDH || 0), 0),
        });
      }
    } catch {
      // ignore
    }

    try {
      const raw = localStorage.getItem(CRATES_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && saved.sellerCode === seller?.seller_code && saved.crates) {
          const all = Object.values(saved.crates as Record<string, { full: number; empty: number }>);
          setCrates({
            full: all.reduce((s, c) => s + c.full, 0),
            empty: all.reduce((s, c) => s + c.empty, 0),
          });
        }
      }
    } catch {
      // ignore
    }
  }, [todayKey, seller?.seller_code, isAr]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.product.code.toLowerCase().includes(q) ||
        it.product.designation.toLowerCase().includes(q)
    );
  }, [items, searchQuery]);

  const handleUpdateUnits = (code: string, value: number) => {
    setPhysicalCounts((prev) => ({ ...prev, [code]: Math.max(0, Math.round(value)) }));
    setValidated(false);
  };

  const handleSave = () => {
    const record: DischargeRecord = {
      date: todayKey,
      sellerCode: seller?.seller_code || "",
      sellerName: seller?.full_name || "",
      items: items.map((it) => ({
        code: it.product.code,
        designation: it.product.designation,
        physicalUnits: physicalCounts[it.product.code] ?? 0,
      })),
      exchangesCount: exchanges.count,
      exchangesValueDH: exchanges.value,
      cratesFull: crates.full,
      cratesEmpty: crates.empty,
      validated: true,
      updatedAt: new Date().toISOString(),
    };
    try {
      const existingRaw = localStorage.getItem(DISCHARGE_STORAGE_KEY);
      const list = existingRaw ? JSON.parse(existingRaw) : [];
      if (!Array.isArray(list)) {
        safeLocalStorageSetItem(DISCHARGE_STORAGE_KEY, JSON.stringify([record]));
      } else {
        safeLocalStorageSetItem(
          DISCHARGE_STORAGE_KEY,
          JSON.stringify([record, ...list].slice(0, 200))
        );
      }
      setValidated(true);
      void submitPosDechargement({
        date: todayKey,
        theoriqueValueDH: theoreticalValue,
        physiqueValueDH: physicalValue,
        ecartValueDH: physicalValue - theoreticalValue,
        counts: physicalCounts,
      }).catch(() => {});
      toast.success(isAr ? "تم حفظ ومزامنة الجرد والتفريغ" : "Déchargement & jard synchronisé");
    } catch {
      toast.error(isAr ? "تعذر الحفظ" : "Erreur d'enregistrement");
    }
  };

  const physicalValue = useMemo(
    () =>
      items.reduce((sum, it) => sum + (physicalCounts[it.product.code] ?? 0) * it.product.pu, 0),
    [items, physicalCounts]
  );

  const theoreticalValue = useMemo(
    () => items.reduce((sum, it) => sum + it.stock * it.product.pu, 0),
    [items]
  );

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]">
      <PdaHeader
        subtitle={seller ? seller.seller_code : undefined}
        actions={
          <>
            <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
            <button
              type="button"
              onClick={handleSave}
              disabled={validated}
              className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                validated ? "bg-emerald-500" : "bg-[#0059b3]"
              } hover:bg-emerald-400 text-white shadow-xs transition active:scale-95 cursor-pointer ${
                validated ? "opacity-70 cursor-not-allowed" : ""
              }`}
              title={t("save")}
            >
              <ClipboardList className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setValidated(false)}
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
          <div className="rounded-2xl border border-zinc-200 bg-white p-3 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xs font-extrabold text-zinc-900">
                  {isAr ? "الجرد والتفريغ (نهاية اليوم)" : "Jard & Déchargement (Fin de Journée)"}
                </h2>
                <p className="text-[10px] text-zinc-500">
                  {isAr ? "الكمية المتبقية + التبديلات المسترجعة + الصناديق" : "Reste + échanges + caisses"}
                </p>
              </div>
              <Truck className="w-5 h-5 text-blue-600 shrink-0" />
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1">
              <div className="rounded-xl bg-white p-2 border border-zinc-200 text-center">
                <p className="text-[10px] text-zinc-500 font-semibold">
                  {isAr ? "النظري" : "Théorique"}
                </p>
                <p className="text-xs font-extrabold font-mono text-zinc-800 mt-0.5">
                  {theoreticalValue.toFixed(2)} DH
                </p>
              </div>
              <div className="rounded-xl bg-white p-2 border border-zinc-200 text-center">
                <p className="text-[10px] text-zinc-500 font-semibold">
                  {isAr ? "المتبقي الفعلي" : "Reste Physique"}
                </p>
                <p className="text-xs font-extrabold font-mono text-emerald-700 mt-0.5">
                  {physicalValue.toFixed(2)} DH
                </p>
              </div>
              <div className={`rounded-xl p-2 border text-center ${
                physicalValue === theoreticalValue ? "bg-emerald-50 border-emerald-300 text-emerald-800" : "bg-amber-50 border-amber-300 text-amber-800"
              }`}>
                <p className="text-[10px] font-bold">
                  {isAr ? "الفارق" : "Écart"}
                </p>
                <p className="text-xs font-extrabold font-mono mt-0.5">
                  {(physicalValue - theoreticalValue).toFixed(2)} DH
                </p>
              </div>
            </div>
          </div>

          {/* Summary: exchanges + crates */}
          <div className="flex gap-2">
            <div className="flex-1 rounded-xl border border-rose-200 bg-rose-50/40 p-3 shadow-2xs">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-bold text-rose-800 flex items-center gap-1">
                  <History className="h-3 w-3" />
                  {isAr ? "التبديلات المسترجعة اليوم" : "Échanges récupérés du jour"}
                </span>
                <span className="text-xs font-mono font-bold text-rose-700">
                  {exchanges.count} — {exchanges.value.toFixed(2)} DH
                </span>
              </div>
              <p className="text-[10px] text-zinc-500">
                {isAr ? "المنتجات المسترجعة من الزبائن (غير مالية)" : "Produits retournés clients — matériel"}
              </p>
            </div>
            <div className="flex-1 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 shadow-2xs">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-bold text-emerald-800 flex items-center gap-1">
                  <Package className="h-3 w-3" />
                  {isAr ? "الصناديق" : "Caisses"}
                </span>
                <span className="text-xs font-mono font-bold text-emerald-700">
                  {crates.full} {isAr ? "ممتلئة" : "Pleines"} / {crates.empty} {isAr ? "فارغة" : "Vides"}
                </span>
              </div>
              <p className="text-[10px] text-zinc-500">
                {isAr ? "حالة مادية حسب النوع" : "État matériel par type"}
              </p>
            </div>
          </div>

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

          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "جاري التحميل..." : "Chargement..."}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500 bg-white rounded-xl border border-zinc-200">
              {isAr ? "لا توجد أصناف" : "Aucun article"}
            </div>
          ) : viewMode === "table" ? (
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-x-auto">
              <table className="w-full min-w-0 border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200">
                    <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">
                      {isAr ? "المنتج" : "Produit"}
                    </th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase whitespace-nowrap">
                      {isAr ? "نظري" : "Théo."}
                    </th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase whitespace-nowrap">
                      {isAr ? "متبقي" : "Reste"}
                    </th>
                    <th className="px-2 py-2 text-end text-[10px] font-bold text-zinc-500 uppercase whitespace-nowrap">
                      {isAr ? "القيمة" : "Val."}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredItems.map((item) => {
                    const theo = item.stock;
                    const phys = physicalCounts[item.product.code] ?? theo;
                    const pack = item.product.packaging_qty > 1 ? item.product.packaging_qty : 1;
                    const casiers = Math.floor(phys / pack);
                    const unites = phys % pack;
                    const ecart = phys - theo;
                    return (
                      <tr key={item.id} className={`hover:bg-zinc-50/50 ${ecart < 0 ? "bg-red-50/20" : ecart > 0 ? "bg-amber-50/20" : ""}`}>
                        <td className="px-2 py-2 max-w-[140px]">
                          <p className="text-xs font-bold text-zinc-900 truncate">
                            <span className="text-[#0059b3] font-mono">{item.product.code}</span>{" "}
                            {item.product.designation}
                          </p>
                          {pack > 1 && (
                            <p className="text-[10px] text-zinc-500">
                              {casiers}C+{unites}U
                            </p>
                          )}
                        </td>
                        <td className="px-1.5 py-2 text-center font-mono text-[11px] text-zinc-500 whitespace-nowrap">
                          {theo}
                        </td>
                        <td className="px-1 py-2 text-center whitespace-nowrap">
                          <input
                            type="number"
                            min={0}
                            value={phys}
                            onChange={(e) =>
                              handleUpdateUnits(item.product.code, parseInt(e.target.value || "0", 10) || 0)
                            }
                            className="w-16 rounded-lg border border-zinc-300 px-1 py-1 text-xs font-mono font-bold text-center bg-emerald-50/40 text-emerald-700"
                          />
                        </td>
                        <td className="px-2 py-2 text-end font-mono text-[11px] font-bold text-zinc-800 whitespace-nowrap">
                          {(phys * item.product.pu).toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredItems.map((item) => {
                const theo = item.stock;
                const phys = physicalCounts[item.product.code] ?? theo;
                const pack = item.product.packaging_qty > 1 ? item.product.packaging_qty : 1;
                const casiers = Math.floor(phys / pack);
                const unites = phys % pack;
                const ecart = phys - theo;
                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-3 bg-white shadow-2xs space-y-2 ${
                      ecart < 0 ? "border-red-300 bg-red-50/20" : ecart > 0 ? "border-amber-300 bg-amber-50/20" : "border-zinc-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-zinc-900 truncate">
                        <span className="text-[#0059b3] font-mono">{item.product.code}</span>{" "}
                        {item.product.designation}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleUpdateUnits(item.product.code, theo)}
                        className="h-6 px-2 rounded-lg border border-zinc-300 bg-white text-[10px] font-bold text-zinc-600 hover:bg-zinc-100 shrink-0 cursor-pointer"
                      >
                        ↻ {theo}
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2 items-center text-xs">
                      <div className="rounded-lg bg-zinc-50 border border-zinc-200 p-1.5">
                        <span className="text-[10px] text-zinc-500 block">{isAr ? "النظري" : "Théorique"}</span>
                        <span className="font-mono font-bold text-zinc-800">{theo}</span>
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-zinc-600 block">
                          {isAr ? "المتبقي (وحدة)" : "Reste (U)"}
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={phys}
                          onChange={(e) =>
                            handleUpdateUnits(item.product.code, parseInt(e.target.value || "0", 10) || 0)
                          }
                          className="w-full rounded-lg border border-emerald-400 px-2 py-1 text-xs font-mono font-bold text-center bg-emerald-50/40 text-emerald-700"
                        />
                      </div>
                      <div className="text-end">
                        <span className="text-[10px] text-zinc-500 block">{isAr ? "القيمة" : "Valeur"}</span>
                        <span className="font-mono font-bold text-emerald-700">{(phys * item.product.pu).toFixed(2)} DH</span>
                        {pack > 1 && <span className="block text-[10px] text-zinc-400">{casiers}C+{unites}U</span>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
