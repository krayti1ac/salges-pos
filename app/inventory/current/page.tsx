"use client";

import { useEffect, useState, useMemo } from "react";
import {
  Search,
  Receipt,
  Printer,
} from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { toast } from "sonner";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getTruckInventory } from "@/lib/actions/inventory";
import type { TruckInventoryItem } from "@/lib/types/inventory";
import { formatAmount } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { printViaWebBluetooth, openPrintWindow } from "@/lib/print/thermalPrinter";
import type { ThermalReceiptData } from "@/lib/print/thermalPrinter";

export default function InventoryCurrentPage() {
  const { seller, isAuthenticated } = useSeller();
  const { t, language } = useLanguage();
  const isAr = language === "ar";

  const [items, setItems] = useState<TruckInventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, toggleViewMode] = useViewMode("inventory_current", "table");
  const [showPrintModal, setShowPrintModal] = useState(false);

  useEffect(() => {
    if (!seller?.id) return;
    getTruckInventory(seller.id)
      .then((data) => {
        setItems(data);
      })
      .catch(() => toast.error(isAr ? "فشل تحميل الستوك الحالي" : "Échec du chargement du stock actuel"))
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
  const totalStock = useMemo(
    () => items.reduce((sum, it) => sum + it.stock, 0),
    [items]
  );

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
      invoiceNumber: "INV-" + now.toISOString().slice(0, 10).replace(/-/g, ""),
      header: "ETAT DE STOCK CAMION",
      clientCode: seller?.seller_code || "",
      clientName: seller?.full_name || "",
      items: filteredItems.map((item) => {
        return {
          code: item.product.code,
          designation: item.product.designation,
          quantity: item.stock,
          unitPrice: item.product.pu,
          total: item.stock * item.product.pu,
        };
      }),
      totalArticles: items.length,
      total: totalValue,
      discount: 0,
      paymentMethod: "INVENTAIRE",
      paymentAmount: totalValue,
      balanceDue: 0,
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

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]">
      <PdaHeader
        title={isAr ? "الستوك الحالي" : "Stock Actuel"}
        subtitle={
          isAr
            ? "حالة الستوك المتاح على الشاحنة خلال اليوم"
            : "État du stock disponible sur le camion durant la journée"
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
                  {isAr ? "إجمالي الستوك" : "Stock Total"}
                </p>
                <p className="text-xs font-extrabold font-mono text-white">
                  {totalStock} {isAr ? "وحدة" : "U"}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-sky-100/80 font-semibold">
                  {isAr ? "القيمة الإجمالية" : "Valeur Totale"}
                </p>
                <p className="text-xs font-extrabold font-mono text-emerald-300">
                  {formatAmount(totalValue)}
                </p>
              </div>
            </div>
            <Button
              type="button"
              onClick={() => setShowPrintModal(true)}
              className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px] h-8 px-2.5 rounded-xl flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>{isAr ? "طباعة 58mm" : "Imprimer 58mm"}</span>
            </Button>
          </div>
        }
      />

      <main className="flex-1 overflow-auto pb-32">
        <div className="mx-auto max-w-lg p-3 space-y-3">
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

          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "جاري تحميل الستوك الحالي..." : "Chargement du stock actuel..."}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500 bg-white rounded-xl border border-zinc-200">
              {isAr ? "لا توجد أصناف مطابقة" : "Aucun article en stock"}
            </div>
          ) : viewMode === "table" ? (
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-x-auto">
              <table className="w-full min-w-0 border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200">
                    <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase tracking-wider">
                      {isAr ? "المنتج" : "Produit"}
                    </th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                      {isAr ? "الصندوق" : "Casiers"}
                    </th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                      {isAr ? "وحدة" : "U"}
                    </th>
                    <th className="px-1.5 py-2 text-end text-[10px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
                      PU
                    </th>
                    <th className="px-2 py-2 text-end text-[10px] font-bold text-zinc-500 uppercase tracking-wider whitespace-nowrap">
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
                      <tr key={item.id} className="hover:bg-zinc-50/60">
                        <td className="px-2 py-2 max-w-[140px]">
                          <p className="text-xs font-bold text-zinc-900 truncate">
                            <span className="text-[#0059b3] font-mono">
                              {item.product.code}
                            </span>{" "}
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
                          <span className="text-[#0059b3] font-mono">
                            {item.product.code}
                          </span>{" "}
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
          )}
        </div>
      </main>

      {/* Print Modal - rendered only when explicitly requested */}
      {showPrintModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-[360px] bg-white rounded-2xl shadow-2xl border border-zinc-200 overflow-hidden flex flex-col max-h-[85vh]">
            <div className="bg-[#0059b3] text-white px-4 py-2 font-bold text-sm flex items-center justify-between">
              <span>{isAr ? "وصل حالة الستوك (58mm)" : "Bon État de Stock (58mm)"}</span>
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="text-white hover:text-red-300 font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div
              id="current-stock-print-area"
              className="rounded border border-zinc-300 bg-white text-xs leading-tight max-h-[60vh] overflow-y-auto font-mono p-4"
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
              <p className="text-center font-extrabold uppercase">ETAT DE STOCK CAMION</p>
              <hr className="my-2 border-dashed border-zinc-400" />
              {filteredItems.map((item) => {
                const pack = item.product.packaging_qty > 1 ? item.product.packaging_qty : 1;
                const cartons = pack > 1 ? Math.floor(item.stock / pack) : 0;
                const unites = pack > 1 ? item.stock % pack : item.stock;
                return (
                  <div key={item.id} className="mb-1.5 border-b border-dotted border-zinc-200 pb-1">
                    <p className="font-bold">
                      {item.product.code} {item.product.designation}
                    </p>
                    <div className="flex justify-between text-[11px]">
                      <span>
                        {pack > 1
                          ? `${cartons}C+${unites}U`
                          : `${item.stock}U`}
                      </span>
                      <span className="font-bold text-emerald-700">
                        {formatAmount(item.stock * item.product.pu)} DH
                      </span>
                    </div>
                  </div>
                );
              })}
              <hr className="my-2 border-dashed border-zinc-400" />
              <div className="space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span>{isAr ? "إجمالي الوحدات:" : "Total Unités:"}</span>
                  <span className="font-bold">{totalStock}</span>
                </div>
                <div className="flex justify-between font-extrabold border-t border-zinc-300 pt-1">
                  <span>{isAr ? "القيمة الإجمالية:" : "Valeur Totale:"}</span>
                  <span>{formatAmount(totalValue)} DH</span>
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
            <div className="p-3 bg-slate-50 border-t border-slate-200 flex gap-2">
              <button
                type="button"
                onClick={handlePrintBluetooth}
                className="flex flex-1 items-center justify-center gap-1 rounded bg-sky-700 px-3 py-2 text-xs font-bold text-white hover:bg-sky-800 cursor-pointer"
              >
                <span>📶</span> Bluetooth
              </button>
              <button
                type="button"
                onClick={handlePrintWindow}
                className="flex flex-1 items-center justify-center gap-1 rounded bg-zinc-800 px-3 py-2 text-xs font-bold text-white hover:bg-zinc-900 cursor-pointer"
              >
                <Printer className="h-4 w-4 shrink-0" />
                <span>58mm</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="flex flex-1 items-center justify-center gap-1 rounded bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
              >
                {isAr ? "موافق" : "OK"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
