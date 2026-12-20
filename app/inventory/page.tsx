"use client";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  Receipt,
  Package,
  ClipboardCheck,
  CheckCircle2,
  AlertTriangle,
  Search,
  RotateCcw,
  Printer,
} from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { toast } from "sonner";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getTruckInventory } from "@/lib/actions/inventory";
import { submitPosDechargement, submitPosChargement, getExchanges } from "@/lib/actions/operations";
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

const DECHARGEMENT_STORAGE_KEY = "salges_inventory_dechargement_v1";
const CHARGEMENT_STORAGE_KEY = "salges_inventory_chargement_v1";

export default function InventoryPage() {
  const router = useRouter();
  const { seller, agency, isAuthenticated } = useSeller();
  const { t, language } = useLanguage();
  const isAr = language === "ar";

  const [items, setItems] = useState<TruckInventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [activeTab, setActiveTab] = useState<"theorique" | "chargement" | "physique" | "tabdilat">("theorique");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, toggleViewMode] = useViewMode("inventory_hub", "table");
  const [exchangeRows, setExchangeRows] = useState<Array<{
    id: string;
    returned_qty: number;
    reason: string | null;
    returned_product: { code: string; designation: string } | null;
    client: { name: string; code: string } | null;
  }>>([]);

  // Physical count map: productCode -> physical total units counted
  const [physicalCounts, setPhysicalCounts] = useState<Record<string, number>>({});
  const [countValidated, setCountValidated] = useState(false);

  // Chargement (morning loading) map: productCode -> total units loaded before sales
  const [chargementCounts, setChargementCounts] = useState<Record<string, number>>({});
  const [chargementValidated, setChargementValidated] = useState(false);

  useEffect(() => {
    if (!seller?.id) return;
    getTruckInventory(seller.id)
      .then((data) => {
        setItems(data);
        const today = new Date().toISOString().split("T")[0];
        // Initialize physical counts from saved today's session or default to theoretical stock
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
        // Initialize chargement counts from saved today's session or default to 0
        let chrgLoaded = false;
        try {
          const savedChrgRaw = localStorage.getItem(CHARGEMENT_STORAGE_KEY);
          if (savedChrgRaw) {
            const savedChrg = JSON.parse(savedChrgRaw);
            if (savedChrg && savedChrg.date === today && savedChrg.counts) {
              setChargementCounts(savedChrg.counts);
              setChargementValidated(Boolean(savedChrg.validated));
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
      .catch(() => toast.error(isAr ? "فشل تحميل المخزون" : "Échec du chargement du stock"))
      .finally(() => setLoading(false));

    getExchanges()
      .then((exData) => {
        if (Array.isArray(exData)) {
          setExchangeRows(exData as typeof exchangeRows);
        }
      })
      .catch(() => {});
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

  // Phase 12: Physical Count & Discrepancy (Écart Stock) Calculations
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
          validated: true,
          updatedAt: new Date().toISOString(),
        })
      );
      setChargementValidated(true);

      void submitPosChargement({
        date: today,
        loadedValueDH: chargementValue,
        counts: chargementCounts,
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

  const handleResetAllConforme = () => {
    const reset: Record<string, number> = {};
    items.forEach((it) => {
      reset[it.product.code] = it.stock;
    });
    setPhysicalCounts(reset);
    setCountValidated(false);
    toast.success(
      isAr
        ? "تمت مطابقة جميع المواد مع الستوك النظري (100% مطابق)"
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
            title: `⚠️ Écart Déchargement Camion — ${seller?.full_name || seller?.seller_code}`,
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
          ? "تم حفظ ومزامنة الجرد الفعلي لتفريغ الشاحنة ✓"
          : "Inventaire physique de déchargement validé ✓"
      );
      setShowPrintModal(true);
    } catch {
      toast.error(isAr ? "تعذر حفظ الجرد" : "Erreur de sauvegarde");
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
    const isPhysiqueMode = activeTab === "physique" || countValidated;
    return {
      invoiceNumber: (isPhysiqueMode ? "DECH-" : "INV-") + now.toISOString().slice(0, 10).replace(/-/g, ""),
      header: isPhysiqueMode ? "BON DE DECHARGEMENT & ECART" : "Etat de Stock Camion",
      clientCode: seller?.seller_code || "",
      clientName: seller?.full_name || "",
      items: reconciliation.rows.map((r) => ({
        code: r.item.product.code,
        designation:
          r.ecartQty !== 0
            ? `${r.item.product.designation} (Écart:${r.ecartQty > 0 ? `+${r.ecartQty}` : r.ecartQty})`
            : r.item.product.designation,
        quantity: isPhysiqueMode ? r.phys : r.theo,
        unitPrice: r.item.product.pu,
        total: (isPhysiqueMode ? r.phys : r.theo) * r.item.product.pu,
      })),
      totalArticles: items.length,
      total: isPhysiqueMode ? reconciliation.physicalValue : totalValue,
      discount: 0,
      paymentMethod: isPhysiqueMode ? "DECHARGEMENT" : "INVENTAIRE",
      paymentAmount: isPhysiqueMode ? reconciliation.physicalValue : totalValue,
      balanceDue: isPhysiqueMode ? Math.abs(reconciliation.ecartValueDH) : 0,
      sellerCode: seller?.seller_code || "",
      sellerName: seller?.full_name || "",
      date: dateStr,
      time: timeStr,
      footer: isAr ? "توقيع البائع وأمين المستودع" : "Visa Vendeur & Magasinier",
    };
  };

  const handlePrintBluetooth = async () => {
    try {
      await printViaWebBluetooth(buildReceiptData());
      toast.success(isAr ? "تم الإرسال للطابعة" : "Envoyé à l'imprimante");
    } catch {
      toast.error(isAr ? "فشل الطباعة" : "Échec de l'impression");
    }
  };

  const handlePrintWindow = () => {
    openPrintWindow(buildReceiptData());
  };

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]">
      <PdaHeader
        subtitle={seller ? seller.seller_code : undefined}
        actions={
          <>
            <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
            <button
              type="button"
              onClick={() => setShowPrintModal(true)}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-xs transition active:scale-95 cursor-pointer"
              title={t("print")}
            >
              <Receipt className="h-4 w-4" />
            </button>
          </>
        }
        bottomBar={
          <div className="max-w-lg mx-auto w-full px-3 py-1.5 grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("theorique")}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                activeTab === "theorique"
                  ? "bg-white text-[#004a99] shadow-xs"
                  : "text-sky-100 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>{isAr ? "الستوك النظري" : "Stock Théorique"}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("chargement")}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                activeTab === "chargement"
                  ? "bg-amber-400 text-slate-950 shadow-xs"
                  : "text-sky-100 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>{isAr ? "شحن الصباح" : "Chargement"}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("physique")}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                activeTab === "physique"
                  ? "bg-emerald-500 text-white shadow-xs"
                  : "text-sky-100 hover:bg-white/10 hover:text-white"
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>{isAr ? "تفريغ الشاحنة" : "Déchargement"}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("tabdilat")}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                activeTab === "tabdilat"
                  ? "bg-rose-500 text-white shadow-xs"
                  : "text-sky-100 hover:bg-white/10 hover:text-white"
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isAr ? "التبديلات" : "Échanges"}</span>
            </button>
          </div>
        }
      />

      {/* Main Content */}
      <main className="flex-1 overflow-auto pb-32">
        <div className="mx-auto max-w-lg p-3 space-y-3">
          {/* Search Bar */}
          <div className="flex items-center gap-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 shadow-2xs">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isAr ? "بحث برمز أو اسم المنتج..." : "Rechercher code ou désignation..."}
              className="w-full text-xs bg-transparent outline-none text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />
          </div>

          {/* Physical Reconciliation Summary Banner */}
          {activeTab === "physique" && (
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900 p-3.5 shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-extrabold text-emerald-900 dark:text-emerald-300">
                    {isAr
                      ? "مراقبة الجرد الفعلي للتفريغ"
                      : "Contrôle Physique de Déchargement"}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isAr
                      ? "أدخل الكميات المتبقية فعلياً في الشاحنة بالصناديق والوحدات"
                      : "Saisissez les quantités physiques restantes par Casiers et unité"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetAllConforme}
                  className="px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold flex items-center gap-1 hover:bg-emerald-100 cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{isAr ? "الكل مطابق" : "Tout Conforme"}</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-2 border border-slate-200 dark:border-slate-700 text-center">
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                    {isAr ? "النظري" : "Théorique"}
                  </p>
                  <p className="text-xs font-extrabold font-mono text-slate-800 dark:text-slate-100 mt-0.5">
                    {formatAmount(totalValue)}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-2 border border-slate-200 dark:border-slate-700 text-center">
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                    {isAr ? "الفعلي" : "Physique"}
                  </p>
                  <p className="text-xs font-extrabold font-mono text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {formatAmount(reconciliation.physicalValue)}
                  </p>
                </div>

                <div
                  className={`rounded-xl p-2 border text-center ${
                    reconciliation.ecartValueDH === 0
                      ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300"
                      : reconciliation.ecartValueDH < 0
                      ? "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300"
                      : "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300"
                  }`}
                >
                  <p className="text-[10px] font-bold">
                    {reconciliation.ecartValueDH === 0
                      ? isAr
                        ? "مطابق ✓"
                        : "Écart (OK)"
                      : reconciliation.ecartValueDH < 0
                      ? isAr
                        ? "نقص (Manquant)"
                        : "Manquant"
                      : isAr
                      ? "فائض (Excédent)"
                      : "Excédent"}
                  </p>
                  <p className="text-xs font-extrabold font-mono mt-0.5">
                    {reconciliation.ecartValueDH > 0 ? "+" : ""}
                    {formatAmount(reconciliation.ecartValueDH)}
                  </p>
                </div>
              </div>
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              {isAr ? "جاري تحميل بيانات المخزون..." : "Chargement..."}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
              {isAr ? "لا توجد أصناف في المخزون" : "Aucun article en stock"}
            </div>
          ) : activeTab === "theorique" ? (
            viewMode === "table" ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-x-auto">
                <table className="w-full min-w-0 border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700">
                      <th className="px-2 py-2 text-start text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        {isAr ? "المنتج" : "Produit"}
                      </th>
                      <th className="px-1.5 py-2 text-center text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap">
                        {isAr ? "الصندوق" : "Casiers"}
                      </th>
                      <th className="px-1.5 py-2 text-center text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap">
                        {isAr ? "وحدة" : "U"}
                      </th>
                      <th className="px-1.5 py-2 text-end text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap">
                        PU
                      </th>
                      <th className="px-2 py-2 text-end text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap">
                        {isAr ? "القيمة" : "Val."}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {filteredItems.map((item) => {
                      const stock = item.stock;
                      const pu = item.product.pu;
                      const valeur = stock * pu;
                      const pack = item.product.packaging_qty > 1 ? item.product.packaging_qty : 1;
                      const casiers = Math.floor(stock / pack);
                      const unites = stock % pack;

                      return (
                        <tr key={item.id} className="hover:bg-zinc-50/50">
                          <td className="px-2 py-2 max-w-[140px]">
                            <p className="text-xs font-bold text-zinc-900 truncate">
                              <span className="text-[#0059b3] font-mono">{item.product.code}</span>{" "}
                              {item.product.designation}
                            </p>
                          </td>
                          <td className="px-1.5 py-2 text-center font-mono text-xs font-bold text-red-600 whitespace-nowrap">
                            {pack > 1 ? casiers : "-"}
                          </td>
                          <td className="px-1.5 py-2 text-center font-mono text-xs font-bold text-red-600 whitespace-nowrap">
                            {unites}
                          </td>
                          <td className="px-1.5 py-2 text-end font-mono text-[11px] text-zinc-500 whitespace-nowrap">
                            {pu.toFixed(2)}
                          </td>
                          <td className="px-2 py-2 text-end font-mono text-xs font-extrabold text-emerald-700 whitespace-nowrap">
                            {formatAmount(valeur)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {filteredItems.map((item) => {
                const stock = item.stock;
                const pu = item.product.pu;
                const valeur = stock * pu;
                const pack = item.product.packaging_qty > 1 ? item.product.packaging_qty : 1;
                const casiers = Math.floor(stock / pack);
                const unites = stock % pack;

                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-zinc-200 bg-white p-3 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-zinc-900 truncate">
                          <span className="text-[#0059b3] font-mono">{item.product.code}</span>{" "}
                          {item.product.designation}
                        </p>
                        <p className="mt-1 text-xs text-zinc-600 flex flex-wrap items-center gap-2">
                          <span className="font-bold text-red-600">
                            {isAr ? "الكمية:" : "Stock:"} {stock}
                          </span>
                          {pack > 1 && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 font-mono text-[11px] font-semibold">
                              {casiers} {isAr ? "الصندوق" : "Casiers"} + {unites} {isAr ? "وحدة" : "U"}
                            </span>
                          )}
                          <span className="text-zinc-300">|</span>
                          <span className="font-mono text-zinc-500">PU: {pu.toFixed(2)}</span>
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-extrabold font-mono text-emerald-700">
                          {formatAmount(valeur)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : activeTab === "chargement" ? (
            /* Chargement (Morning Loading) Cards */
            <div className="space-y-2">
              <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-orange-50 p-3.5 shadow-xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-xs font-extrabold text-amber-950">
                      {isAr
                        ? "شحن الشاحنة قبل بدء البيع"
                        : "Chargement du Camion (Matin)"}
                    </h2>
                    <p className="text-[11px] text-zinc-500">
                      {isAr
                        ? "أدخل الكميات المحمّلة بالصناديق والوحدات"
                        : "Saisissez les quantités chargées par Casiers et unité"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetChargement}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-800 text-[11px] font-bold flex items-center gap-1 hover:bg-amber-100 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{isAr ? "مطابقة النظري" : "Aligner"}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="rounded-xl bg-white p-2 border border-zinc-200 text-center">
                    <p className="text-[10px] text-zinc-500 font-semibold">
                      {isAr ? "الأصناف المحمّلة" : "Articles chargés"}
                    </p>
                    <p className="text-xs font-extrabold font-mono text-zinc-800 mt-0.5">
                      {
                        items.filter(
                          (it) => (chargementCounts[it.product.code] ?? 0) > 0
                        ).length
                      }
                    </p>
                  </div>
                  <div className="rounded-xl bg-white p-2 border border-amber-300 text-center">
                    <p className="text-[10px] text-amber-700 font-semibold">
                      {isAr ? "قيمة الشحن" : "Valeur Chargement"}
                    </p>
                    <p className="text-xs font-extrabold font-mono text-amber-700 mt-0.5">
                      {formatAmount(chargementValue)}
                    </p>
                  </div>
                </div>
              </div>

              {viewMode === "table" ? (
                <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-x-auto">
                  <table className="w-full min-w-0 border-collapse text-xs">
                    <thead>
                      <tr className="bg-zinc-50 border-b border-zinc-200">
                        <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase tracking-wider">
                          {isAr ? "المنتج" : "Produit"}
                        </th>
                        <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                          {isAr ? "نظري" : "Théo."}
                        </th>
                        <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                          {isAr ? "الصندوق" : "Casiers"}
                        </th>
                        <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                          {isAr ? "وحدة" : "U"}
                        </th>
                        <th className="px-2 py-2 text-end text-[10px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                          {isAr ? "القيمة" : "Val."}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {filteredItems.map((item) => {
                        const loaded = chargementCounts[item.product.code] ?? 0;
                        const pu = item.product.pu;
                        const pack =
                          item.product.packaging_qty > 1 ? item.product.packaging_qty : 1;
                        const loadCasiers = Math.floor(loaded / pack);
                        const loadUnites = loaded % pack;
                        return (
                          <tr key={item.id} className="hover:bg-zinc-50/50">
                            <td className="px-2 py-2 max-w-[130px]">
                              <p className="text-xs font-bold text-zinc-900 truncate">
                                <span className="text-[#0059b3] font-mono">
                                  {item.product.code}
                                </span>{" "}
                                {item.product.designation}
                              </p>
                            </td>
                            <td className="px-1.5 py-2 text-center font-mono text-[11px] text-zinc-500 whitespace-nowrap">
                              {item.stock}
                            </td>
                            <td className="px-1 py-2 text-center whitespace-nowrap">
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
                                value={pack > 1 ? loadUnites : loaded}
                                onChange={(e) => {
                                  const u = Math.max(0, parseInt(e.target.value || "0", 10) || 0);
                                  handleUpdateChargementUnits(
                                    item.product.code,
                                    pack > 1 ? loadCasiers * pack + u : u
                                  );
                                }}
                                className="w-12 rounded-lg border border-amber-400 px-1 py-1 text-xs font-mono font-bold text-center bg-amber-50/40"
                              />
                            </td>
                            <td className="px-2 py-2 text-end font-mono text-xs font-extrabold text-emerald-700 whitespace-nowrap">
                              {formatAmount(loaded * pu)}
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
                        {pack > 1
                          ? `(${loadCasiers}C+${loadUnites}U)`
                          : isAr
                          ? "وحدة"
                          : "U"}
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
            </div>
        ) : activeTab === "tabdilat" ? (
            /* Tabdilat (Exchanges Stock) */
            (() => {
              const q = searchQuery.trim().toLowerCase();
              const filteredExchanges = exchangeRows.filter((ex) => {
                if (!q) return true;
                return (
                  (ex.returned_product?.code || "").toLowerCase().includes(q) ||
                  (ex.returned_product?.designation || "").toLowerCase().includes(q) ||
                  (ex.client?.name || "").toLowerCase().includes(q) ||
                  (ex.reason || "").toLowerCase().includes(q)
                );
              });
              if (filteredExchanges.length === 0) {
                return (
                  <div className="py-10 text-center text-sm text-zinc-500 bg-white rounded-2xl border border-zinc-200">
                    {isAr ? "لا توجد تبديلات مسجلة اليوم" : "Aucun échange enregistré"}
                  </div>
                );
              }
              return viewMode === "table" ? (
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
                          {isAr ? "السبب / الزبون" : "Motif / Client"}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {filteredExchanges.map((ex) => (
                        <tr key={ex.id} className="hover:bg-rose-50/40">
                          <td className="px-2.5 py-2 max-w-[160px]">
                            <p className="font-bold text-zinc-900 truncate">
                              <span className="font-mono text-rose-700">
                                {ex.returned_product?.code || "CHG"}
                              </span>{" "}
                              {ex.returned_product?.designation || "-"}
                            </p>
                          </td>
                          <td className="px-2 py-2 text-center font-mono font-extrabold text-rose-600 whitespace-nowrap">
                            {ex.returned_qty}
                          </td>
                          <td className="px-2 py-2 text-[11px] text-zinc-600 truncate max-w-[140px]">
                            {ex.reason || "-"}
                            {ex.client?.name ? ` • ${ex.client.name}` : ""}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredExchanges.map((ex) => (
                    <div
                      key={ex.id}
                      className="rounded-xl border border-rose-200 bg-white p-3 shadow-2xs flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-zinc-900 truncate">
                          <span className="font-mono text-rose-700">
                            {ex.returned_product?.code || "CHG"}
                          </span>{" "}
                          {ex.returned_product?.designation || "-"}
                        </p>
                        <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                          {ex.reason || "-"} {ex.client?.name ? `• ${ex.client.name}` : ""}
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-700 font-mono text-xs font-extrabold shrink-0">
                        {ex.returned_qty}
                      </span>
                    </div>
                  ))}
                </div>
              );
            })()
        ) : viewMode === "table" ? (
            /* Physical Count Table */
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-x-auto">
              <table className="w-full min-w-0 border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700">
                    <th className="px-2 py-2 text-start text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                      {isAr ? "المنتج" : "Produit"}
                    </th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap">
                      {isAr ? "نظري" : "Théo."}
                    </th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap">
                      {isAr ? "الصندوق" : "Casiers"}
                    </th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap">
                      {isAr ? "وحدة" : "U"}
                    </th>
                    <th className="px-2 py-2 text-end text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap">
                      {isAr ? "الفارق" : "Écart"}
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
                              ? "مطابق ✓"
                              : "OK ✓"
                            : `${r.ecartQty > 0 ? `+${r.ecartQty}` : r.ecartQty}`}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
        ) : (
            /* Physical Count & Discrepancy Cards */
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
                          <span className="font-mono text-[#0059b3]">{r.item.product.code}</span>{" "}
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
                              ? "مطابق ✓"
                              : "Conforme ✓"
                            : `${r.ecartQty > 0 ? `+${r.ecartQty}` : r.ecartQty} (${
                                r.ecartDH > 0 ? "+" : ""
                              }${r.ecartDH.toFixed(2)} DH)`}
                        </span>
                      </div>

                      <div className="mt-2 grid grid-cols-3 gap-2 items-center text-xs">
                        <div className="bg-zinc-50 rounded-lg p-1.5 border border-zinc-200">
                          <span className="text-[10px] text-zinc-500 block">
                            {isAr ? "النظري (النظام)" : "Théorique"}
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
                              {isAr ? `صناديق (${r.pack}U)` : `Casiers (${r.pack}U)`}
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
                            {isAr ? "بيع بالوحدة" : "Par unité"}
                          </div>
                        )}

                        <div>
                          <label className="text-[10px] font-semibold text-zinc-600 block">
                            {r.pack > 1
                              ? isAr
                                ? "+ وحدات مفردة"
                                : "+ Unités"
                              : isAr
                              ? "الجرد الفعلي"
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

      {/* Sticky Bottom Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-white dark:bg-slate-900 px-4 py-3 shadow-lg border-t border-slate-200 dark:border-slate-800">
        <div className="mx-auto max-w-lg flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
              {activeTab === "physique"
                ? isAr
                  ? "قيمة الجرد الفعلي"
                  : "Valeur Stock Physique"
                : activeTab === "chargement"
                ? isAr
                  ? "قيمة شحن الصباح"
                  : "Valeur Chargement"
                : isAr
                ? "قيمة المخزون النظري"
                : "Total Stock Théorique"}
            </p>
            <p className="text-lg font-extrabold text-emerald-700 dark:text-emerald-400 font-mono">
              {formatAmount(
                activeTab === "physique"
                  ? reconciliation.physicalValue
                  : activeTab === "chargement"
                  ? chargementValue
                  : totalValue
              )}
            </p>
          </div>

          {activeTab === "physique" ? (
            <Button
              type="button"
              onClick={handleSaveDechargement}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-4 py-2.5 rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              {reconciliation.ecartValueDH === 0 ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <AlertTriangle className="w-4 h-4" />
              )}
              <span>
                {isAr
                  ? "اعتماد التفريغ والطباعة"
                  : "Valider & Bon Déchargement"}
              </span>
            </Button>
          ) : activeTab === "chargement" ? (
            <Button
              type="button"
              onClick={handleSaveChargement}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs px-4 py-2.5 rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {isAr ? "اعتماد شحن الصباح" : "Valider Chargement"}
              </span>
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => setShowPrintModal(true)}
              className="bg-[#0052ab] hover:bg-[#003d82] text-white font-bold text-xs px-4 py-2.5 rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <Receipt className="w-4 h-4" />
              <span>{isAr ? "طباعة حالة المخزون 58mm" : "Imprimer Stock 58mm"}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Print Modal */}
      <Dialog open={showPrintModal} onOpenChange={setShowPrintModal}>
        <DialogContent className="max-w-[360px] font-pda">
          <DialogHeader>
            <DialogTitle className="text-center text-base font-bold">
              {activeTab === "physique" || countValidated
                ? isAr
                  ? "وصل تفريغ وفارق الشاحنة (58mm)"
                  : "Bon de Déchargement & Écart"
                : t("inventoryReceipt")}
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
            <p className="text-center font-extrabold uppercase">
              {activeTab === "physique" || countValidated
                ? "BON DE DECHARGEMENT & ECART"
                : "ETAT DE STOCK CAMION"}
            </p>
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
                <span>{isAr ? "القيمة النظرية:" : "Val. Théorique:"}</span>
                <span className="font-bold">{formatAmount(totalValue)}</span>
              </div>
              <div className="flex justify-between">
                <span>{isAr ? "القيمة الفعلية:" : "Val. Physique:"}</span>
                <span className="font-bold">{formatAmount(reconciliation.physicalValue)}</span>
              </div>
              <div className="flex justify-between font-extrabold border-t border-zinc-300 pt-1">
                <span>{isAr ? "فارق المخزون:" : "ÉCART STOCK:"}</span>
                <span>
                  {reconciliation.ecartValueDH > 0 ? "+" : ""}
                  {formatAmount(reconciliation.ecartValueDH)}
                </span>
              </div>
            </div>
            <hr className="my-2 border-dashed border-zinc-400" />
            <div className="grid grid-cols-2 gap-4 pt-2 pb-4 text-center text-[10px]">
              <div>
                <p className="font-bold">{isAr ? "توقيع البائع" : "Visa Vendeur"}</p>
                <div className="h-6 border-b border-dotted border-zinc-400" />
              </div>
              <div>
                <p className="font-bold">{isAr ? "توقيع أمين المستودع" : "Visa Magasinier"}</p>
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
              <span>📶</span> Bluetooth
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
              className="flex flex-1 items-center justify-center gap-1 rounded bg-green-600 px-3 py-2 text-xs font-bold text-white hover:bg-green-700 cursor-pointer"
            >
              {isAr ? "موافق" : "OK"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
