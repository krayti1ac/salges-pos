"use client";

import { useEffect, useState, useMemo } from "react";
import {
  Receipt,
  Search,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  Printer,
} from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { toast } from "sonner";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getTruckInventory } from "@/lib/actions/inventory";
import { submitPosDechargement } from "@/lib/actions/operations";
import type { TruckInventoryItem } from "@/lib/types/inventory";
import { formatAmount } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { printViaWebBluetooth, openPrintWindow } from "@/lib/print/thermalPrinter";
import type { ThermalReceiptData } from "@/lib/print/thermalPrinter";
import { safeLocalStorageSetItem } from '@/lib/safe-storage'

const DECHARGEMENT_STORAGE_KEY = "salges_inventory_dechargement_unload_v1";

export default function InventoryUnloadPage() {
  const { seller, agency, isAuthenticated } = useSeller();
  const { t, language } = useLanguage();
  const isAr = language === "ar";

  const [items, setItems] = useState<TruckInventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, toggleViewMode] = useViewMode("inventory_unload", "table");

  // Physical count map: productCode -> physical total units counted
  const [physicalCounts, setPhysicalCounts] = useState<Record<string, number>>({});
  const [countValidated, setCountValidated] = useState(false);

  useEffect(() => {
    if (!seller?.id) return;
    getTruckInventory(seller.id)
      .then((data) => {
        setItems(data);
        const today = new Date().toISOString().split("T")[0];
        let physLoaded = false;
        try {
          const savedRaw = localStorage.getItem(DECHARGEMENT_STORAGE_KEY);
          if (savedRaw) {
            const saved = JSON.parse(savedRaw);
            if (saved && saved.date === today && saved.counts) {
              setPhysicalCounts(saved.counts);
              setCountValidated(Boolean(saved.validated));
              physLoaded = true;
            }
          }
        } catch {
          // ignore
        }
        if (!physLoaded) {
          const initial: Record<string, number> = {};
          data.forEach((it) => {
            initial[it.product.code] = it.stock;
          });
          setPhysicalCounts(initial);
        }
      })
      .catch(() => toast.error(isAr ? "??? ????? ?????? ???????" : "Échec du chargement du stock pour déchargement"))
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

  const totalValue = useMemo(
    () => items.reduce((sum, it) => sum + it.stock * it.product.pu, 0),
    [items]
  );

  // Physical Count & Discrepancy (Écart Stock) Calculations
  const reconciliation = useMemo(() => {
    const rows = items.map((it) => {
      const theo = it.stock;
      const phys = physicalCounts[it.product.code] ?? theo;
      const ecartQty = phys - theo;
      const ecartDH = ecartQty * it.product.pu;
      const pack = it.product.packaging_qty > 1 ? it.product.packaging_qty : 1;
      return {
        item: it, pack, theo, phys, ecartQty, ecartDH,
        theoCasiers: Math.floor(theo / pack), theoUnites: theo % pack,
        physCasiers: Math.floor(phys / pack), physUnites: phys % pack,
      };
    });
    const physicalValue = rows.reduce((sum, r) => sum + r.phys * r.item.product.pu, 0);
    const ecartValueDH = rows.reduce((sum, r) => sum + r.ecartDH, 0);
    const itemsWithEcart = rows.reduce((sum, r) => sum + (r.ecartQty !== 0 ? 1 : 0), 0);
    return { rows, physicalValue, ecartValueDH, itemsWithEcart };
  }, [items, physicalCounts]);

  const handleUpdatePhysicalUnits = (code: string, newTotalUnits: number) => {
    const clamped = Math.max(0, Math.round(newTotalUnits));
    setPhysicalCounts((prev) => ({
      ...prev,
      [code]: clamped,
    }));
    setCountValidated(false);
  };

  const handleResetAllConforme = () => {
    const reset: Record<string, number> = {};
    items.forEach((it) => {
      reset[it.product.code] = it.stock;
    });
    setPhysicalCounts(reset);
    setCountValidated(false);
    toast.success(
      isAr
        ? "??? ?????? ???? ??????? ?? ?????? ?????? (100% ?????)"
        : "Tous les articles alignés sur le stock théorique"
    );
  };

  const handleSaveDechargement = () => {
    const today = new Date().toISOString().split("T")[0];
    try {
      safeLocalStorageSetItem(
        DECHARGEMENT_STORAGE_KEY,
        JSON.stringify({
          date: today,
          sellerCode: seller?.seller_code || "",
          sellerName: seller?.full_name || "",
          theoriqueValueDH: totalValue,
          physiqueValueDH: reconciliation.physicalValue,
          ecartValueDH: reconciliation.ecartValueDH,
          itemsWithEcart: reconciliation.itemsWithEcart,
          counts: physicalCounts,
          validated: true,
          updatedAt: new Date().toISOString(),
        })
      );
      setCountValidated(true);

      void submitPosDechargement({
        date: today,
        theoriqueValueDH: totalValue,
        physiqueValueDH: reconciliation.physicalValue,
        ecartValueDH: reconciliation.ecartValueDH,
        counts: physicalCounts,
      }).catch(() => {});

      if (reconciliation.ecartValueDH < -10) {
        fetch("/api/telegram/alert", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `?? Écart Déchargement Camion — ${seller?.full_name || seller?.seller_code}`,
            type: "ECART_STOCK_CAMION",
            severity: "warning",
            agency: agency?.name || agency?.code || "-",
            user: seller?.full_name || seller?.seller_code || "-",
            message: `Stock Théorique: ${totalValue.toFixed(2)} DH\nStock Physique: ${reconciliation.physicalValue.toFixed(2)} DH\nÉcart Stock: ${reconciliation.ecartValueDH.toFixed(2)} DH (${reconciliation.itemsWithEcart} réf.)`,
          }),
        }).catch(() => {});
      }

      toast.success(
        isAr
          ? "?? ?????? ????? ?????? ?????? ??????? ????? ?? ????? ??????? ?"
          : "Inventaire physique de déchargement validé ?"
      );
      setShowPrintModal(true);
    } catch {
      toast.error(isAr ? "???? ??? ?????" : "Erreur de sauvegarde");
    }
  };

  const buildReceiptData = (): ThermalReceiptData => {
    const now = new Date();
    const dateStr = now.toLocaleDateString("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
    const timeStr = now.toLocaleTimeString("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
    return {
      invoiceNumber: "DECH-" + now.toISOString().slice(0, 10).replace(/-/g, ""),
      header: "BON DE DECHARGEMENT & ECART",
      clientCode: seller?.seller_code || "",
      clientName: seller?.full_name || "",
      items: reconciliation.rows.map((r) => ({
        code: r.item.product.code,
        designation:
          r.ecartQty !== 0
            ? `${r.item.product.designation} (Écart:${r.ecartQty > 0 ? `+${r.ecartQty}` : r.ecartQty})`
            : r.item.product.designation,
        quantity: r.phys,
        unitPrice: r.item.product.pu,
        total: r.phys * r.item.product.pu,
      })),
      totalArticles: items.length,
      total: reconciliation.physicalValue,
      discount: 0,
      paymentMethod: "DECHARGEMENT",
      paymentAmount: reconciliation.physicalValue,
      balanceDue: Math.abs(reconciliation.ecartValueDH),
      sellerCode: seller?.seller_code || "",
      sellerName: seller?.full_name || "",
      date: dateStr,
      time: timeStr,
      footer: isAr ? "????? ?????? ????? ????????" : "Visa Vendeur & Magasinier",
    };
  };

  const handlePrintBluetooth = async () => {
    try {
      await printViaWebBluetooth(buildReceiptData());
      toast.success(isAr ? "?? ??????? ???????" : "Envoyé à l'imprimante");
    } catch {
      toast.error(isAr ? "??? ???????" : "Échec de l'impression");
    }
  };

  const handlePrintWindow = () => {
    openPrintWindow(buildReceiptData());
  };

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-emerald-50">
      <PdaHeader
        title={isAr ? "????? ??????" : "Déchargement Stock"}
        subtitle={
          isAr
            ? "????? ?????? ?????? ??????? ?? ????? ????? (??????? ???????)"
            : "Inventaire physique du reste camion en fin de journée"
        }
        code={seller ? seller.seller_code : undefined}
        actions={
          <>
            <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
            <button
              type="button"
              onClick={() => setShowPrintModal(true)}
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-xs transition active:scale-95 cursor-pointer"
              title={t("print")}
            >
              <Receipt className="h-4 w-4" />
            </button>
          </>
        }
        bottomBar={
          <div className="max-w-lg mx-auto w-full px-3 py-1.5 flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-3 min-w-0">
              <div>
                <p className="text-[10px] text-sky-100/80 font-semibold">
                  {isAr ? "??????" : "Physique"}
                </p>
                <p className="text-xs font-extrabold font-mono text-white">
                  {formatAmount(reconciliation.physicalValue)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-sky-100/80 font-semibold">
                  {isAr ? "???? ??????" : "Écart"}
                </p>
                <p className={`text-xs font-extrabold font-mono ${
                  reconciliation.ecartValueDH === 0
                    ? "text-emerald-300"
                    : reconciliation.ecartValueDH < 0
                    ? "text-rose-300"
                    : "text-amber-300"
                }`}>
                  {reconciliation.ecartValueDH > 0 ? "+" : ""}
                  {formatAmount(reconciliation.ecartValueDH)}
                </p>
              </div>
            </div>
            <Button
              type="button"
              onClick={handleSaveDechargement}
              className="bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-[11px] h-8 px-2.5 rounded-xl flex items-center gap-1 shrink-0 cursor-pointer"
            >
              {reconciliation.ecartValueDH === 0 ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5" />
              )}
              <span>
                {isAr ? "?????? ??????" : "Valider"}
              </span>
            </Button>
          </div>
        }
      />

      <main className="flex-1 overflow-auto pb-32">
        <div className="mx-auto max-w-lg p-3 space-y-3">
          <div className="flex items-center gap-2 bg-white rounded-xl border border-emerald-200 px-3 py-2 shadow-2xs">
            <Search className="w-4 h-4 text-zinc-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isAr ? "??? ???? ?? ??? ??????..." : "Rechercher code ou désignation..."}
              className="w-full text-xs bg-transparent outline-none text-zinc-800"
            />
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-teal-50 p-3.5 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xs font-extrabold text-emerald-950">
                  {isAr ? "?????? ??? ????? ???????" : "Contrôle Physique de Déchargement"}
                </h2>
                <p className="text-[11px] text-zinc-500">
                  {isAr
                    ? "???? ?????? ??????? ???????? ?? ??????? ???????? ???????"
                    : "Saisissez les quantités physiques restantes par Casiers et unité"}
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetAllConforme}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-800 text-[11px] font-bold flex items-center gap-1 hover:bg-emerald-100 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{isAr ? "?????? ????" : "Tout Conforme"}</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              <div className="rounded-xl bg-white p-2 border border-zinc-200 text-center">
                <p className="text-[10px] text-zinc-500 font-semibold">
                  {isAr ? "??????" : "Théorique"}
                </p>
                <p className="text-xs font-extrabold font-mono text-zinc-800 mt-0.5">
                  {formatAmount(totalValue)}
                </p>
              </div>
              <div className="rounded-xl bg-white p-2 border border-zinc-200 text-center">
                <p className="text-[10px] text-zinc-500 font-semibold">
                  {isAr ? "??????" : "Physique"}
                </p>
                <p className="text-xs font-extrabold font-mono text-emerald-700 mt-0.5">
                  {formatAmount(reconciliation.physicalValue)}
                </p>
              </div>
              <div
                className={`rounded-xl p-2 border text-center ${
                  reconciliation.ecartValueDH === 0
                    ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                    : reconciliation.ecartValueDH < 0
                    ? "bg-red-50 border-red-300 text-red-700"
                    : "bg-amber-50 border-amber-300 text-amber-800"
                }`}
              >
                <p className="text-[10px] font-bold">
                  {reconciliation.ecartValueDH === 0
                    ? isAr
                      ? "?????? (????? ?)"
                      : "Écart (OK)"
                    : reconciliation.ecartValueDH < 0
                    ? isAr
                      ? "??? (Manquant)"
                      : "Manquant"
                    : isAr
                    ? "???? (Excédent)"
                    : "Excédent"}
                </p>
                <p className="text-xs font-extrabold font-mono mt-0.5">
                  {reconciliation.ecartValueDH > 0 ? "+" : ""}
                  {formatAmount(reconciliation.ecartValueDH)}
                </p>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "???? ????? ????? ???????..." : "Chargement du stock pour déchargement..."}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500 bg-white rounded-xl border border-zinc-200">
              {isAr ? "?? ???? ????? ??????" : "Aucun article en stock"}
            </div>
          ) : viewMode === "table" ? (
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-x-auto">
              <table className="w-full min-w-0 border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200">
                    <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase tracking-wider">
                      {isAr ? "??????" : "Produit"}
                    </th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                      {isAr ? "????" : "Théo."}
                    </th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                      {isAr ? "???????" : "Casiers"}
                    </th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                      {isAr ? "????" : "U"}
                    </th>
                    <th className="px-2 py-2 text-end text-[10px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                      {isAr ? "??????" : "Écart"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {reconciliation.rows
                    .filter((r) => {
                      const q = searchQuery.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        r.item.product.code.toLowerCase().includes(q) ||
                        r.item.product.designation.toLowerCase().includes(q)
                      );
                    })
                    .map((r) => (
                      <tr
                        key={r.item.id}
                        className={`hover:bg-zinc-50/50 ${
                          r.ecartQty < 0
                            ? "bg-red-50/30"
                            : r.ecartQty > 0
                            ? "bg-amber-50/30"
                            : ""
                        }`}
                      >
                        <td className="px-2 py-2 max-w-[130px]">
                          <p className="text-xs font-bold text-zinc-900 truncate">
                            <span className="text-[#0059b3] font-mono">
                              {r.item.product.code}
                            </span>{" "}
                            {r.item.product.designation}
                          </p>
                        </td>
                        <td className="px-1.5 py-2 text-center font-mono text-[11px] text-zinc-500 whitespace-nowrap">
                          {r.theo}
                        </td>
                        <td className="px-1 py-2 text-center whitespace-nowrap">
                          {r.pack > 1 ? (
                            <input
                              type="number"
                              min={0}
                              value={r.physCasiers}
                              onChange={(e) => {
                                const c = Math.max(0, parseInt(e.target.value || "0", 10) || 0);
                                handleUpdatePhysicalUnits(
                                  r.item.product.code,
                                  c * r.pack + r.physUnites
                                );
                              }}
                              className="w-12 rounded-lg border border-zinc-300 px-1 py-1 text-xs font-mono font-bold text-center bg-white"
                            />
                          ) : (
                            <span className="text-zinc-400">-</span>
                          )}
                        </td>
                        <td className="px-1 py-2 text-center whitespace-nowrap">
                          <input
                            type="number"
                            min={0}
                            value={r.pack > 1 ? r.physUnites : r.phys}
                            onChange={(e) => {
                              const u = Math.max(0, parseInt(e.target.value || "0", 10) || 0);
                              handleUpdatePhysicalUnits(
                                r.item.product.code,
                                r.pack > 1 ? r.physCasiers * r.pack + u : u
                              );
                            }}
                            className="w-12 rounded-lg border border-emerald-400 px-1 py-1 text-xs font-mono font-bold text-center bg-emerald-50/40"
                          />
                        </td>
                        <td
                          className={`px-2 py-2 text-end font-mono text-[11px] font-bold whitespace-nowrap ${
                            r.ecartQty === 0
                              ? "text-emerald-600"
                              : r.ecartQty < 0
                              ? "text-red-600"
                              : "text-amber-600"
                          }`}
                        >
                          {r.ecartQty === 0
                            ? isAr
                              ? "????? ?"
                              : "OK ?"
                            : `${r.ecartQty > 0 ? `+${r.ecartQty}` : r.ecartQty}`}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-2">
              {reconciliation.rows
                .filter((r) => {
                  const q = searchQuery.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    r.item.product.code.toLowerCase().includes(q) ||
                    r.item.product.designation.toLowerCase().includes(q)
                  );
                })
                .map((r) => {
                  const hasEcart = r.ecartQty !== 0;
                  return (
                    <div
                      key={r.item.id}
                      className={`rounded-xl border p-3 bg-white shadow-2xs transition ${
                        !hasEcart
                          ? "border-zinc-200"
                          : r.ecartQty < 0
                          ? "border-red-400 bg-red-50/20"
                          : "border-amber-400 bg-amber-50/20"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-zinc-900 truncate">
                          <span className="font-mono text-[#0059b3]">
                            {r.item.product.code}
                          </span>{" "}
                          {r.item.product.designation}
                        </p>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold font-mono shrink-0 ${
                            !hasEcart
                              ? "bg-emerald-100 text-emerald-800"
                              : r.ecartQty < 0
                              ? "bg-red-100 text-red-800"
                              : "bg-amber-100 text-amber-900"
                          }`}
                        >
                          {!hasEcart
                            ? isAr
                              ? "????? ?"
                              : "Conforme ?"
                            : `${r.ecartQty > 0 ? `+${r.ecartQty}` : r.ecartQty} (${
                                r.ecartDH > 0 ? "+" : ""
                              }${r.ecartDH.toFixed(2)} DH)`}
                        </span>
                      </div>

                      <div className="mt-2 grid grid-cols-3 gap-2 items-center text-xs">
                        <div className="bg-zinc-50 rounded-lg p-1.5 border border-zinc-200">
                          <span className="text-[10px] text-zinc-500 block">
                            {isAr ? "?????? (?????)" : "Théorique"}
                          </span>
                          <span className="font-mono font-bold text-zinc-800">
                            {r.theo}{" "}
                            {r.pack > 1 && (
                              <span className="text-[10px] text-zinc-500 font-normal">
                                ({r.theoCasiers}C+{r.theoUnites}U)
                              </span>
                            )}
                          </span>
                        </div>

                        {r.pack > 1 ? (
                          <div>
                            <label className="text-[10px] font-semibold text-zinc-600 block">
                              {isAr ? `?????? (${r.pack}U)` : `Casiers (${r.pack}U)`}
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={r.physCasiers}
                              onChange={(e) => {
                                const c = Math.max(0, parseInt(e.target.value || "0", 10) || 0);
                                handleUpdatePhysicalUnits(
                                  r.item.product.code,
                                  c * r.pack + r.physUnites
                                );
                              }}
                              className="w-full rounded-lg border border-zinc-300 px-2 py-1 text-xs font-mono font-bold text-center bg-white"
                            />
                          </div>
                        ) : (
                          <div className="text-[10px] text-zinc-400 text-center">
                            {isAr ? "??? ???????" : "Par unité"}
                          </div>
                        )}

                        <div>
                          <label className="text-[10px] font-semibold text-zinc-600 block">
                            {r.pack > 1
                              ? isAr
                                ? "+ ????? ?????"
                                : "+ Unités"
                              : isAr
                              ? "???? ??????"
                              : "Qté Physique"}
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={r.pack > 1 ? r.physUnites : r.phys}
                            onChange={(e) => {
                              const u = Math.max(0, parseInt(e.target.value || "0", 10) || 0);
                              handleUpdatePhysicalUnits(
                                r.item.product.code,
                                r.pack > 1 ? r.physCasiers * r.pack + u : u
                              );
                            }}
                            className="w-full rounded-lg border border-emerald-400 px-2 py-1 text-xs font-mono font-bold text-center bg-emerald-50/40"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </main>

      {/* Print Modal */}
      <Dialog open={showPrintModal} onOpenChange={setShowPrintModal}>
        <DialogContent className="max-w-[360px] font-pda">
          <DialogHeader>
            <DialogTitle className="text-center text-base font-bold">
              {isAr ? "??? ??? ?????? ??????? (58mm)" : "Bon de Déchargement & Écart"}
            </DialogTitle>
          </DialogHeader>
          <div
            id="inventory-print-area"
            className="rounded border border-zinc-300 bg-white p-3.5 text-xs leading-tight max-h-[65vh] overflow-y-auto font-mono"
          >
            <p className="text-center font-bold">CENTRALE DANONE — SALGES</p>
            <p className="text-center text-[11px]">
              {new Date().toLocaleDateString("fr-FR")}{" "}
              {new Date().toLocaleTimeString("fr-FR", {
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
              })}
            </p>
            <p className="text-center font-bold mt-0.5">
              {seller?.seller_code ?? ""} : {seller?.full_name ?? ""}
            </p>
            <hr className="my-2 border-dashed border-zinc-400" />
            <p className="text-center font-extrabold uppercase">BON DE DECHARGEMENT & ECART</p>
            <hr className="my-2 border-dashed border-zinc-400" />
            {reconciliation.rows.map((r) => {
              const cartons = r.pack > 1 ? Math.floor(r.phys / r.pack) : 0;
              const unites = r.pack > 1 ? r.phys % r.pack : r.phys;
              return (
                <div key={r.item.id} className="mb-1.5 border-b border-dotted border-zinc-200 pb-1">
                  <p className="font-bold">
                    {r.item.product.code} {r.item.product.designation}
                  </p>
                  <div className="flex justify-between text-[11px]">
                    <span>
                      Théo: {r.theo} | Phys: <b>{r.phys}</b> ({cartons}C+{unites}U)
                    </span>
                    <span className={r.ecartQty !== 0 ? "font-bold" : ""}>
                      {r.ecartQty !== 0
                        ? `Écart: ${r.ecartQty > 0 ? `+${r.ecartQty}` : r.ecartQty}`
                        : "OK"}
                    </span>
                  </div>
                </div>
              );
            })}
            <hr className="my-2 border-dashed border-zinc-400" />
            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between">
                <span>{isAr ? "?????? ???????:" : "Val. Théorique:"}</span>
                <span className="font-bold">{formatAmount(totalValue)}</span>
              </div>
              <div className="flex justify-between">
                <span>{isAr ? "?????? ???????:" : "Val. Physique:"}</span>
                <span className="font-bold">{formatAmount(reconciliation.physicalValue)}</span>
              </div>
              <div className="flex justify-between font-extrabold border-t border-zinc-300 pt-1">
                <span>{isAr ? "???? ??????:" : "ÉCART STOCK:"}</span>
                <span>
                  {reconciliation.ecartValueDH > 0 ? "+" : ""}
                  {formatAmount(reconciliation.ecartValueDH)}
                </span>
              </div>
            </div>
            <hr className="my-2 border-dashed border-zinc-400" />
            <div className="grid grid-cols-2 gap-4 pt-2 pb-4 text-center text-[10px]">
              <div>
                <p className="font-bold">{isAr ? "????? ??????" : "Visa Vendeur"}</p>
                <div className="h-6 border-b border-dotted border-zinc-400" />
              </div>
              <div>
                <p className="font-bold">{isAr ? "????? ???? ????????" : "Visa Magasinier"}</p>
                <div className="h-6 border-b border-dotted border-zinc-400" />
              </div>
            </div>
          </div>
          <DialogFooter className="flex gap-2">
            <Button
              type="button"
              onClick={handlePrintBluetooth}
              className="flex flex-1 items-center justify-center gap-1 rounded bg-sky-700 px-3 py-2 text-xs font-bold text-white hover:bg-sky-800 cursor-pointer"
            >
              <span>??</span> Bluetooth
            </Button>
            <Button
              type="button"
              onClick={handlePrintWindow}
              className="flex flex-1 items-center justify-center gap-1 rounded bg-zinc-800 px-3 py-2 text-xs font-bold text-white hover:bg-zinc-900 cursor-pointer"
            >
              <Printer className="h-4 w-4 shrink-0" />
              <span>58mm</span>
            </Button>
            <Button
              type="button"
              onClick={() => setShowPrintModal(false)}
              className="flex flex-1 items-center justify-center gap-1 rounded bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
            >
              {isAr ? "?????" : "OK"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
