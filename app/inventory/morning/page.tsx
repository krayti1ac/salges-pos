"use client";

import { useEffect, useState, useMemo } from "react";
import {
  RotateCcw,
  Search,
  LayoutGrid,
  List,
  CheckCircle2,
} from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import { toast } from "sonner";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getTruckInventory } from "@/lib/actions/inventory";
import { submitPosChargement } from "@/lib/actions/operations";
import type { TruckInventoryItem } from "@/lib/types/inventory";
import { formatAmount } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { safeLocalStorageSetItem } from "@/lib/safe-storage";

const CHARGEMENT_STORAGE_KEY = "salges_inventory_chargement_morning_v1";

export default function InventoryMorningPage() {
  const { seller, isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [items, setItems] = useState<TruckInventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");

  // Chargement (morning loading) map: productCode -> total units loaded before sales
  const [chargementCounts, setChargementCounts] = useState<Record<string, number>>({});
  const [chargementValidated, setChargementValidated] = useState(false);
  const [confirmedItems, setConfirmedItems] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!seller?.id) return;
    getTruckInventory(seller.id)
      .then((data) => {
        setItems(data);
        const today = new Date().toISOString().split("T")[0];
        let chrgLoaded = false;
        try {
          const savedRaw = localStorage.getItem(CHARGEMENT_STORAGE_KEY);
          if (savedRaw) {
            const saved = JSON.parse(savedRaw);
            if (saved && saved.date === today && saved.counts) {
              setChargementCounts(saved.counts);
              setChargementValidated(Boolean(saved.validated));
              if (saved.confirmedItems) setConfirmedItems(saved.confirmedItems);
              chrgLoaded = true;
            }
          }
        } catch {
          // ignore
        }
        if (!chrgLoaded) {
          const initialChrg: Record<string, number> = {};
          data.forEach((it) => {
            initialChrg[it.product.code] = it.stock;
          });
          setChargementCounts(initialChrg);
        }
      })
      .catch(() => toast.error(isAr ? "فشل تحميل مخزون الصباح" : "Échec du chargement du stock matin"))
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

  const chargementValue = useMemo(
    () =>
      items.reduce(
        (sum, it) => sum + (chargementCounts[it.product.code] ?? 0) * it.product.pu,
        0
      ),
    [items, chargementCounts]
  );

  const handleUpdateChargementUnits = (code: string, newTotalUnits: number) => {
    const clamped = Math.max(0, Math.round(newTotalUnits));
    setChargementCounts((prev) => ({
      ...prev,
      [code]: clamped,
    }));
    setChargementValidated(false);
  };

  const handleResetChargement = () => {
    const reset: Record<string, number> = {};
    items.forEach((it) => {
      reset[it.product.code] = it.stock;
    });
    setChargementCounts(reset);
    setChargementValidated(false);
    toast.success(
      isAr ? "تمت مطابقة الشحن مع الستوك النظري" : "Chargement aligné sur le stock théorique"
    );
  };

  const handleSaveChargement = () => {
    const today = new Date().toISOString().split("T")[0];
    try {
      safeLocalStorageSetItem(
        CHARGEMENT_STORAGE_KEY,
        JSON.stringify({
          date: today,
          sellerCode: seller?.seller_code || "",
          sellerName: seller?.full_name || "",
          loadedValueDH: chargementValue,
          counts: chargementCounts,
          confirmedItems,
          validated: true,
          updatedAt: new Date().toISOString(),
        })
      );
      setChargementValidated(true);

      void submitPosChargement({
        date: today,
        loadedValueDH: chargementValue,
        counts: chargementCounts,
        confirmedItems,
      }).catch(() => {});

      toast.success(
        isAr
          ? "تم اعتماد شحن الشاحنة قبل بدء البيع ✓"
          : "Chargement du camion validé ✓"
      );
    } catch {
      toast.error(isAr ? "تعذر حفظ الشحن" : "Erreur de sauvegarde");
    }
  };

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-amber-50">
      <PdaHeader
        title={isAr ? "الستوك الصباحي" : "Stock Matin"}
        subtitle={
          isAr
            ? "تحميل الشاحنة قبل بدء البيع (الصناديق والوحدات)"
            : "Chargement du camion avant le début des ventes"
        }
        code={seller ? seller.seller_code : undefined}
        actions={
          <>
            <button
              type="button"
              onClick={() => setViewMode((v) => (v === "table" ? "cards" : "table"))}
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 border border-white/15 text-white transition active:scale-95 cursor-pointer"
              title={isAr ? "تبديل العرض" : "Changer vue"}
            >
              {viewMode === "table" ? <LayoutGrid className="h-4 w-4" /> : <List className="h-4 w-4" />}
            </button>
          </>
        }
        bottomBar={
          <div className="max-w-lg mx-auto w-full px-3 py-1.5 grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={handleResetChargement}
              className="py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer text-amber-800 bg-white border border-amber-300 shadow-xs"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isAr ? "مطابقة النظري" : "Aligner"}</span>
            </button>
            <div className="col-span-2 flex items-center justify-end gap-1.5">
              <div className="text-right hidden sm:block">
                <p className="text-[10px] text-zinc-500 font-semibold">
                  {isAr ? "قيمة الشحن" : "Valeur Chargement"}
                </p>
                <p className="text-xs font-extrabold font-mono text-amber-800">
                  {formatAmount(chargementValue)}
                </p>
              </div>
              <Button
                type="button"
                onClick={handleSaveChargement}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {chargementValidated
                    ? isAr
                      ? "تم الاعتماد"
                      : "Validé"
                    : isAr
                    ? "اعتماد شحن الشاحنة"
                    : "Valider Chargement"}
                </span>
              </Button>
            </div>
          </div>
        }
      />

      <main className="flex-1 overflow-auto pb-32">
        <div className="mx-auto max-w-lg p-3 space-y-3">
          <div className="flex items-center gap-2 bg-white rounded-xl border border-amber-200 px-3 py-2 shadow-2xs">
            <Search className="w-4 h-4 text-amber-600 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isAr ? "بحث برمز أو اسم المنتج..." : "Rechercher code ou désignation..."}
              className="w-full text-xs bg-transparent outline-none text-zinc-800"
            />
          </div>

          {chargementValidated && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 shadow-xs">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-amber-600" />
                <span className="text-xs font-bold text-amber-800">
                  {isAr ? "تم اعتماد شحن الصباح لهذا اليوم" : "Chargement matin validé aujourd'hui"}
                </span>
              </div>
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "جاري تحميل مخزون الصباح..." : "Chargement du stock matin..."}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500 bg-white rounded-xl border border-zinc-200">
              {isAr ? "لا توجد أصناف مطابقة" : "Aucun article en stock"}
            </div>
          ) : viewMode === "table" ? (
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-x-auto">
              <table className="w-full min-w-0">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200">
                    <th className="px-3 py-2 text-left text-[11px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                      {isAr ? "المنتج" : "Produit"}
                    </th>
                    <th className="px-3 py-2 text-right text-[11px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                      {isAr ? "صندوق" : "Casier"}
                    </th>
                    <th className="px-3 py-2 text-right text-[11px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                      {isAr ? "وحدة" : "Unité"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredItems.map((item) => {
                    const loaded = chargementCounts[item.product.code] ?? 0;
                    const pack = item.product.packaging_qty > 1 ? item.product.packaging_qty : 1;
                    const loadCasiers = Math.floor(loaded / pack);
                    const loadUnites = loaded % pack;
                    return (
                      <tr key={item.id} className="hover:bg-zinc-50/50">
                        <td className="px-2 py-2.5 max-w-[140px]">
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmedItems((prev) => ({
                                ...prev,
                                [item.product.code]: !prev[item.product.code],
                              }))
                            }
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setConfirmedItems((prev) => ({
                                ...prev,
                                [item.product.code]: false,
                              }));
                            }}
                            className={`text-sm font-bold truncate block w-full text-left px-1 py-0.5 rounded transition ${
                              confirmedItems[item.product.code]
                                ? "bg-emerald-100 text-emerald-700"
                                : "text-zinc-900"
                            }`}
                          >
                            <span className="text-[#0059b3] font-mono">
                              {item.product.code}
                            </span>{" "}
                            {item.product.designation}
                          </button>
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          {pack > 1 ? (
                            <input
                              type="number"
                              min={0}
                              value={loadCasiers}
                              onChange={(e) => {
                                const c = Math.max(0, parseInt(e.target.value || "0", 10) || 0);
                                handleUpdateChargementUnits(
                                  item.product.code,
                                  c * pack + loadUnites
                                );
                              }}
                              className="w-16 rounded-lg border border-zinc-300 px-2 py-1 text-xs font-mono font-bold text-center bg-white"
                            />
                          ) : (
                            <span className="text-zinc-400">-</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <input
                            type="number"
                            min={0}
                            value={pack > 1 ? loadUnites : loaded}
                            onChange={(e) => {
                              const u = Math.max(0, parseInt(e.target.value || "0", 10) || 0);
                              handleUpdateChargementUnits(
                                item.product.code,
                                pack > 1 ? loadCasiers * pack + u : u
                              );
                            }}
                            className="w-16 rounded-lg border border-amber-400 px-2 py-1 text-xs font-mono font-bold text-center bg-amber-50/40"
                          />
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
                const loaded = chargementCounts[item.product.code] ?? 0;
                const pack =
                  item.product.packaging_qty > 1 ? item.product.packaging_qty : 1;
                const loadCasiers = Math.floor(loaded / pack);
                const loadUnites = loaded % pack;
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-zinc-200 p-3 bg-white shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-zinc-900 truncate">
                        <span className="font-mono text-[#0059b3]">
                          {item.product.code}
                        </span>{" "}
                        {item.product.designation}
                      </p>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono shrink-0 bg-amber-100 text-amber-800">
                        {loaded}{" "}
                        {pack > 1 ? `(${loadCasiers}C+${loadUnites}U)` : isAr ? "وحدة" : "U"}
                      </span>
                    </div>

                    <div className="mt-2 grid grid-cols-3 gap-2 items-center text-xs">
                      <div className="bg-zinc-50 rounded-lg p-1.5 border border-zinc-200">
                        <span className="text-[10px] text-zinc-500 block">
                          {isAr ? "الستوك النظري" : "Théorique"}
                        </span>
                        <span className="font-mono font-bold text-zinc-800">
                          {item.stock}
                        </span>
                      </div>

                      {pack > 1 ? (
                        <div>
                          <label className="text-[10px] font-semibold text-zinc-600 block">
                            {isAr ? `صناديق (${pack}U)` : `Casiers (${pack}U)`}
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={loadCasiers}
                            onChange={(e) => {
                              const c = Math.max(0, parseInt(e.target.value || "0", 10) || 0);
                              handleUpdateChargementUnits(
                                item.product.code,
                                c * pack + loadUnites
                              );
                            }}
                            className="w-full rounded-lg border border-zinc-300 px-2 py-1 text-xs font-mono font-bold text-center bg-white"
                          />
                        </div>
                      ) : (
                        <div className="text-[10px] text-zinc-400 text-center">
                          {isAr ? "بيع بالوحدة" : "Par unité"}
                        </div>
                      )}

                      <div>
                        <label className="text-[10px] font-semibold text-zinc-600 block">
                          {pack > 1
                            ? isAr
                              ? "+ وحدات مفردة"
                              : "+ Unités"
                            : isAr
                            ? "الكمية المحمّلة"
                            : "Qté Chargée"}
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={pack > 1 ? loadUnites : loaded}
                          onChange={(e) => {
                            const u = Math.max(0, parseInt(e.target.value || "0", 10) || 0);
                            handleUpdateChargementUnits(
                              item.product.code,
                              pack > 1 ? loadCasiers * pack + u : u
                            );
                          }}
                          className="w-full rounded-lg border border-amber-400 px-2 py-1 text-xs font-mono font-bold text-center bg-amber-50/40"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {(() => {
            const totalValue = items.reduce((s, it) => s + (chargementCounts[it.product.code] ?? 0) * it.product.pu, 0);
            const byPack: Record<number, number> = {};
            items.forEach((it) => {
              const pack = it.product.packaging_qty > 1 ? it.product.packaging_qty : 1;
              const loaded = chargementCounts[it.product.code] ?? 0;
              byPack[pack] = (byPack[pack] ?? 0) + Math.floor(loaded / pack);
            });
            return (
              <div className="rounded-xl border border-amber-200 bg-white p-3 shadow-2xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-700">{isAr ? "قيمة الستوك الإجمالي" : "Valeur stock total"}</span>
                  <span className="font-mono text-sm font-extrabold text-amber-800">{formatAmount(totalValue)}</span>
                </div>
                <div className="border-t border-zinc-100 pt-2 space-y-1">
                  {Object.entries(byPack).map(([pack, boxes]) => (
                    <div key={pack} className="flex items-center justify-between text-xs">
                      <span className="text-zinc-600">{isAr ? `صناديق (${pack} وحدة)` : `Casiers (${pack}U)`}</span>
                      <span className="font-mono font-bold text-zinc-800">{boxes}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>
      </main>
    </div>
  );
}
