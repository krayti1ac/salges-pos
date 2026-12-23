"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  RefreshCw,
  Printer,
  X,
  Search,
  MessageSquare,
  Ban,
  ShieldAlert,
  CheckCircle2,
  Receipt,
  Calendar,
  CreditCard,
} from "lucide-react";
import { toast } from "sonner";
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import RecordDateBar from "@/components/common/RecordDateBar";
import { cancelPosSale, getSalesHistory } from "@/lib/actions/sales";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getAllSyncQueueItems } from "@/lib/offline/db";
import { formatAmount } from "@/lib/utils";
import { getWhatsAppUrl } from "@/lib/whatsapp";
import WhatsAppIcon from "@/components/common/WhatsAppIcon";
import { printViaWebBluetooth, openPrintWindow } from "@/lib/print/thermalPrinter";
import type { ThermalReceiptData } from "@/lib/print/thermalPrinter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { safeLocalStorageSetItem } from "@/lib/safe-storage";
import { getTodayLocalDate } from "@/lib/date-range";
import {
  filterTodaySettledSalesHistory,
  isCreditInvoiceFullySettled,
  type CreditSettlementLike,
} from "@/lib/credit-sales";

interface HistorySaleItem {
  code?: string;
  designation?: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

interface HistorySaleExchangeItem {
  code?: string;
  designation?: string;
  quantity: number;
  unitPrice: number;
  total: number;
  reason?: string;
}

interface HistorySale {
  id: string;
  invoice_number: string;
  total: number;
  gross_total?: number;
  exchange_total?: number;
  exchange_items?: HistorySaleExchangeItem[];
  payment_method?: string;
  reg_amount?: number;
  created_at: string;
  cancelled?: boolean;
  cancel_reason?: string;
  items?: HistorySaleItem[];
  client: {
    name: string;
    code: string;
    phone?: string | null;
    address: string | null;
    notes: string | null;
    balance?: number | null;
  } | null;
  seller: {
    full_name: string;
    seller_code: string;
  } | null;
}

const CANCELLED_BL_KEY = "salges_cancelled_bls_v1";
const STORAGE_KEY_SETTLEMENTS = "salges_credit_settlements_v1";
const SUPERVISOR_PINS = ["2026", "1050", "9999"];

export default function SalesHistoryPage() {
  const { seller, agency, isAuthenticated, canPerform } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [remoteSales, setRemoteSales] = useState<HistorySale[]>([]);
  const [offlineItems, setOfflineItems] = useState<any[]>([]);
  const [settlements, setSettlements] = useState<CreditSettlementLike[]>([]);
  const [loading, setLoading] = useState(true);
  const todayDate = getTodayLocalDate();
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayLocalDate());
  const [searchQuery, setSearchQuery] = useState("");
  const [paymentFilter, setPaymentFilter] = useState<"ALL" | "ESPECE" | "CREDIT" | "CHEQ/EFF">("ALL");
  const [selectedSale, setSelectedSale] = useState<HistorySale | null>(null);
  const [viewMode, toggleViewMode] = useViewMode("sales_history", "cards");

  // Cancellation state protected by Supervisor PIN
  const [cancelledMap, setCancelledMap] = useState<Record<string, { reason: string; date: string }>>({});
  const [showCancelPrompt, setShowCancelPrompt] = useState(false);
  const [supervisorPin, setSupervisorPin] = useState("");
  const [cancelReason, setCancelReason] = useState("");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CANCELLED_BL_KEY);
      if (raw) setCancelledMap(JSON.parse(raw));
    } catch {
      // ignore
    }
    try {
      const rawSettle = localStorage.getItem(STORAGE_KEY_SETTLEMENTS);
      if (rawSettle) {
        const parsed = JSON.parse(rawSettle);
        if (Array.isArray(parsed)) setSettlements(parsed);
      }
    } catch {
      // ignore
    }
  }, []);

  const loadSales = useCallback(async () => {
    setLoading(true);
    try {
      const [data, offQueue] = await Promise.all([
        getSalesHistory(selectedDate, selectedDate).catch(() => []),
        getAllSyncQueueItems().catch(() => []),
      ]);
      setRemoteSales((data as unknown as HistorySale[]) || []);
      setOfflineItems(offQueue || []);
    } catch {
      setRemoteSales([]);
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    void loadSales();
  }, [loadSales]);

  // Merge remote sales with local offline sales queue
  const allSales = useMemo(() => {
    const localConverted: HistorySale[] = offlineItems.map((off: any) => ({
      id: String(off.id),
      invoice_number: `BL-${String(off.id).slice(-6).toUpperCase()}`,
      total: Number(off.total) || 0,
      gross_total: Number(off.gross_total ?? Number(off.total || 0) + Number(off.exchange_total || 0)),
      exchange_total: Number(off.exchange_total) || 0,
      exchange_items: (off.exchange_items || []).map((ex: any) => ({
        code: ex.code || ex.productId,
        designation: ex.designation || `Article ${ex.code || ""}`,
        quantity: Number(ex.quantity) || 0,
        unitPrice: Number(ex.unitPrice) || 0,
        total: Number(ex.totalLine) || 0,
        reason: ex.reason || "DLC / Périmé",
      })),
      payment_method: off.payment_method || off.paymentMethod || "ESPECE",
      reg_amount: Number(off.reg_amount ?? off.regAmount) || 0,
      created_at: new Date(off.created_at || off.createdAt || 0).toISOString(),
      items: (off.items || []).map((it: any) => ({
        code: it.productCode || it.productId,
        designation: it.designation || `Article ${it.productCode || ""}`,
        quantity: Number(it.quantity) || 1,
        unitPrice: Number(it.unitPrice) || 0,
        total: Number(it.totalLine) || 0,
      })),
      client: {
        name: off.clientName || "Client",
        code: off.clientId || "---",
        address: null,
        notes: null,
      },
      seller: {
        full_name: seller?.full_name || "Vendeur",
        seller_code: seller?.seller_code || "105",
      },
    }));

    const map = new Map<string, HistorySale>();
    [...localConverted, ...remoteSales].forEach((s) => {
      const cancelInfo = cancelledMap[s.id] || cancelledMap[s.invoice_number];
      map.set(s.id, {
        ...s,
        cancelled: Boolean(s.cancelled || cancelInfo),
        cancel_reason: s.cancel_reason || cancelInfo?.reason,
      });
    });

    return Array.from(map.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [offlineItems, remoteSales, cancelledMap, seller]);

  const filteredSales = useMemo(
    () =>
      filterTodaySettledSalesHistory(allSales, {
        todayDate: selectedDate,
        settlements,
        paymentFilter,
        searchQuery,
      }),
    [allSales, selectedDate, settlements, paymentFilter, searchQuery]
  );

  const activeTotalDH = useMemo(
    () =>
      filteredSales
        .filter((s) => !s.cancelled)
        .reduce((sum, s) => sum + (s.total || 0), 0),
    [filteredSales]
  );

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleString("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const buildDuplicataReceipt = (sale: HistorySale): ThermalReceiptData => {
    const d = new Date(sale.created_at);
    return {
      invoiceNumber: `${sale.invoice_number} (DUPLICATA)`,
      header: "DUPLICATA BON DE LIVRAISON",
      clientCode: sale.client?.code || "---",
      clientName: sale.client?.name || "Client",
      items:
        sale.items && sale.items.length > 0
          ? sale.items.map((it) => ({
              code: it.code || "ART",
              designation: it.designation || "Article Danone",
              quantity: it.quantity,
              unitPrice: it.unitPrice,
              total: it.total,
            }))
          : [
{
                code: "BL",
                designation: `Facture Globale ${sale.invoice_number}`,
                quantity: 1,
                unitPrice: sale.total,
                total: sale.total,
              },
            ],
          totalArticles:
            sale.items && sale.items.length > 0
              ? sale.items.reduce((sum, i) => sum + i.quantity, 0)
              : 1,
          exchangeItems: (sale.exchange_items || []).map((ex) => ({
            code: ex.code || "CHG",
            designation: ex.designation || "Article",
            quantity: ex.quantity,
            unitPrice: ex.unitPrice,
            total: ex.total,
            reason: ex.reason,
          })),
          grossTotal: sale.gross_total ?? sale.total + Number(sale.exchange_total || 0),
          exchangeTotal: Number(sale.exchange_total || 0),
          total: sale.total,
          discount: 0,
          paymentMethod: sale.payment_method || "ESPECE",
          paymentAmount: sale.reg_amount ?? sale.total,
          balanceDue: Math.max(0, sale.total - (sale.reg_amount ?? sale.total)),
          sellerCode: sale.seller?.seller_code || seller?.seller_code || "",
          sellerName: sale.seller?.full_name || seller?.full_name || "",
          date: d.toLocaleDateString("fr-FR"),
          time: d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
          footer: isAr ? "نسخة مطابقة للأصل" : "Duplicata Conforme",
        };
      };

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  const handlePrintBluetooth = async () => {
    if (!selectedSale) return;
    try {
      await printViaWebBluetooth(buildDuplicataReceipt(selectedSale));
      toast.success(isAr ? "تم إرسال النسخة للطابعة 🖨️" : "Duplicata envoyé à l'imprimante");
    } catch {
      toast.error(isAr ? "فشل الاتصال بطابعة البلوتوث" : "Échec impression Bluetooth");
    }
  };

  const handlePrint58mm = () => {
    if (!selectedSale) return;
    openPrintWindow(buildDuplicataReceipt(selectedSale));
  };

  const handleShareWhatsApp = (sale: HistorySale) => {
    const exchangeTotal = Number(sale.exchange_total || 0);
    const lines = [
      `🧾 *CENTRALE DANONE — SALGES*`,
      `📄 *Bon de Livraison :* ${sale.invoice_number}`,
      `👤 *Client :* ${sale.client?.name || "---"} (#${sale.client?.code || ""})`,
      `📅 *Date :* ${formatDate(sale.created_at)}`,
      `💳 *Mode :* ${sale.payment_method || "ESPECE"}`,
      ...(exchangeTotal > 0
        ? [
            `🧾 *Total Brut :* ${formatAmount(sale.gross_total ?? sale.total + exchangeTotal)} DH`,
            `♻️ *Change Déduit :* -${formatAmount(exchangeTotal)} DH`,
          ]
        : []),
      `💰 *Total Net :* *${formatAmount(sale.total)} DH*`,
      `🚚 *Vendeur :* ${sale.seller?.full_name || seller?.full_name || ""}`,
    ].join("\n");
    const phone = sale.client?.phone || "0600000000";
    window.open(getWhatsAppUrl(phone, lines), "_blank");
  };

  const handleConfirmCancelSale = () => {
    if (!selectedSale) return;
    if (!SUPERVISOR_PINS.includes(supervisorPin.trim())) {
      toast.error(
        isAr
          ? "كود المشرف غير صحيح (استخدم 2026)"
          : "Code superviseur incorrect (2026)"
      );
      return;
    }
    if (!cancelReason.trim()) {
      toast.error(
        isAr ? "يرجى كتابة سبب إلغاء الفاتورة" : "Veuillez saisir le motif d'annulation"
      );
      return;
    }

    const nextMap = {
      ...cancelledMap,
      [selectedSale.id]: {
        reason: cancelReason.trim(),
        date: new Date().toISOString(),
      },
    };
    setCancelledMap(nextMap);
    try {
      safeLocalStorageSetItem(CANCELLED_BL_KEY, JSON.stringify(nextMap));
    } catch {
      // ignore
    }

    void cancelPosSale({
      saleId: selectedSale.id,
      invoiceNumber: selectedSale.invoice_number,
      reason: cancelReason.trim(),
      clientCode: selectedSale.client?.code,
      amount: selectedSale.total,
    }).catch(() => {});

    fetch("/api/telegram/alert", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: `🚫 Annulation BL (${selectedSale.invoice_number}) — ${
          seller?.full_name || seller?.seller_code
        }`,
        type: "ANNULATION_BL",
        severity: "warning",
        agency: agency?.name || agency?.code || "-",
        user: seller?.full_name || seller?.seller_code || "-",
        message: `Facture: ${selectedSale.invoice_number}\nClient: ${
          selectedSale.client?.name || "-"
        }\nMontant annulé: ${selectedSale.total.toFixed(2)} DH\nMotif: ${cancelReason.trim()}`,
      }),
    }).catch(() => {});

    toast.success(
      isAr
        ? `تم إلغاء الفاتورة ${selectedSale.invoice_number} بموافقة المشرف`
        : `Facture ${selectedSale.invoice_number} annulée`
    );
    setShowCancelPrompt(false);
    setSupervisorPin("");
    setCancelReason("");
    setSelectedSale(null);
  };

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]">
      <PdaHeader
        subtitle={`${filteredSales.length} ${isAr ? "فاتورة" : "factures"}`}
        actions={
          <>
            <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
            <button
              type="button"
              onClick={loadSales}
              className={POS_HEADER_ICON_BTN_CLASS}
              title={isAr ? "تحديث" : "Actualiser"}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </>
        }
      />
      <main className="flex-1 p-3.5 pb-16">
        <div className="mx-auto max-w-lg space-y-3">
          <RecordDateBar value={selectedDate} onChange={setSelectedDate} />

          {/* Summary KPI Card */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-3 shadow-xs flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-sky-100 text-sky-700">
                <Receipt className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold text-zinc-700">
                {filteredSales.length} {isAr ? "فاتورة" : "factures"}
              </span>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-zinc-400 font-bold block">
                {isAr ? "إجمالي المبيعات الفعالة" : "Total Actif"}
              </span>
              <span className="text-base font-extrabold font-mono text-emerald-700">
                {formatAmount(activeTotalDH)}
              </span>
            </div>
          </div>

          {/* Selected-date indicator (Cash, Cheque, and Settled Credit) */}
          <div className="rounded-2xl border border-sky-200 dark:border-sky-800/50 bg-sky-50/80 dark:bg-sky-950/30 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Calendar className="w-4 h-4 text-sky-700 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-sky-950 truncate">
                  {isAr
                    ? selectedDate === todayDate
                      ? `فواتير اليوم (${selectedDate})`
                      : `فواتير يوم ${selectedDate}`
                    : selectedDate === todayDate
                    ? `Factures du jour (${selectedDate})`
                    : `Factures du ${selectedDate}`}
                </p>
                <p className="text-[10px] text-sky-800/90 leading-snug">
                  {isAr
                    ? "نقداً، شيك، أو فواتير كريدي تمت تسويتها بالكامل"
                    : "Espèces, chèque ou crédits entièrement réglés"}
                </p>
              </div>
            </div>
            <Link
              href="/sales/credit"
              className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-white dark:bg-slate-800 border border-sky-200 dark:border-sky-700/60 px-2.5 py-1.5 text-[11px] font-bold text-purple-800 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/40 transition"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>{isAr ? "مبيعات الكريدي" : "Crédits"}</span>
            </Link>
          </div>

          {/* Search & Payment Filter Tabs */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-3 shadow-2xs space-y-2.5">
            <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2">
              <Search className="w-4 h-4 text-zinc-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isAr
                    ? "بحث باسم الزبون، الكود، أو رقم الفاتورة BL..."
                    : "Rechercher client, code ou N° BL..."
                }
                className="w-full text-xs bg-transparent outline-none text-zinc-800"
              />
            </div>

            <div className="grid grid-cols-4 gap-1 bg-zinc-100 p-1 rounded-xl text-[11px] font-bold">
              {[
                { id: "ALL" as const, ar: "الكل", fr: "Tous" },
                { id: "ESPECE" as const, ar: "نقداً", fr: "Espèces" },
                { id: "CHEQ/EFF" as const, ar: "شيك", fr: "Chèque" },
                { id: "CREDIT" as const, ar: "كريدي مسدد", fr: "Crédit réglé" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPaymentFilter(tab.id)}
                  className={`py-1.5 rounded-lg transition cursor-pointer ${
                    paymentFilter === tab.id
                      ? "bg-white text-sky-700 shadow-2xs"
                      : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  {isAr ? tab.ar : tab.fr}
                </button>
              ))}
            </div>
          </div>

          {/* Sales List */}
          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "جاري تحميل الفواتير..." : "Chargement..."}
            </div>
          ) : filteredSales.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500 bg-white rounded-2xl border border-zinc-200">
              {isAr ? "لا توجد فواتير مطابقة" : "Aucune vente trouvée"}
            </div>
          ) : viewMode === "table" ? (
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-x-auto">
              <table className="w-full min-w-0 border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200">
                    <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">BL</th>
                    <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الزبون" : "Client"}</th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الدفع" : "Mode"}</th>
                    <th className="px-2 py-2 text-end text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الإجمالي" : "Total"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredSales.map((sale) => {
                    const pm = (sale.payment_method || "ESPECE").toUpperCase();
                    return (
                      <tr
                        key={sale.id}
                        onClick={() => {
                          setSelectedSale(sale);
                          setShowCancelPrompt(false);
                        }}
                        className={`cursor-pointer hover:bg-sky-50/40 ${sale.cancelled ? "bg-red-50/40 opacity-75" : ""}`}
                      >
                        <td className="px-2 py-2 font-mono font-bold text-sky-700 whitespace-nowrap">
                          {sale.invoice_number}
                          <span className="block text-[10px] text-zinc-400 font-normal">{formatDate(sale.created_at)}</span>
                        </td>
                        <td className="px-2 py-2 max-w-[130px]">
                          <p className="font-bold text-zinc-900 truncate">{sale.client?.name || "---"}</p>
                          <p className="text-[10px] font-mono text-zinc-400">#{sale.client?.code || "---"}</p>
                        </td>
                        <td className="px-1.5 py-2 text-center whitespace-nowrap">
                          {sale.cancelled ? (
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-red-600 text-white">
                              {isAr ? "ملغاة" : "ANNULÉ"}
                            </span>
                          ) : (
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                                pm === "CREDIT"
                                  ? "bg-purple-100 text-purple-800"
                                  : pm.includes("CHEQ")
                                  ? "bg-blue-100 text-blue-800"
                                  : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              {pm}
                            </span>
                          )}
                          {!sale.cancelled &&
                            pm === "CREDIT" &&
                            isCreditInvoiceFullySettled(sale, settlements) && (
                              <span className="ms-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                {isAr ? "مسددة" : "Réglée"}
                              </span>
                            )}
                        </td>
                        <td className={`px-2 py-2 text-end font-mono font-extrabold whitespace-nowrap ${sale.cancelled ? "line-through text-red-500" : "text-zinc-900"}`}>
                          {formatAmount(sale.total)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredSales.map((sale) => {
                const pm = (sale.payment_method || "ESPECE").toUpperCase();
                return (
                  <div
                    key={sale.id}
                    onClick={() => {
                      setSelectedSale(sale);
                      setShowCancelPrompt(false);
                    }}
                    className={`w-full rounded-2xl border p-3.5 shadow-2xs transition cursor-pointer ${
                      sale.cancelled
                        ? "bg-red-50/40 border-red-300 opacity-75"
                        : "bg-white border-zinc-200 hover:border-sky-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-extrabold text-sky-700">
                            {sale.invoice_number}
                          </span>
                          {sale.cancelled ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-600 text-white">
                              {isAr ? "ملغاة" : "ANNULÉ"}
                            </span>
                          ) : (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                pm === "CREDIT"
                                  ? "bg-purple-100 text-purple-800"
                                  : pm.includes("CHEQ")
                                  ? "bg-blue-100 text-blue-800"
                                  : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              {pm}
                            </span>
                          )}
                          {!sale.cancelled &&
                            pm === "CREDIT" &&
                            isCreditInvoiceFullySettled(sale, settlements) && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                {isAr ? "مسددة" : "Réglée"}
                              </span>
                            )}
                        </div>
                        <p className="text-sm font-bold text-zinc-900 mt-0.5 truncate">
                          {sale.client?.name || "---"}{" "}
                          <span className="text-xs font-mono text-zinc-400">
                            (#{sale.client?.code || "---"})
                          </span>
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <p
                          className={`text-sm font-extrabold font-mono ${
                            sale.cancelled
                              ? "line-through text-red-500"
                              : "text-zinc-900"
                          }`}
                        >
                          {formatAmount(sale.total)}
                        </p>
                        <p className="text-[10px] text-zinc-400 font-mono">
                          {formatDate(sale.created_at)}
                        </p>
                      </div>
                    </div>

                    {sale.cancel_reason && (
                      <p className="mt-1.5 text-[11px] text-red-700 bg-red-100/70 rounded-lg px-2 py-1">
                        {isAr ? "سبب الإلغاء:" : "Motif:"} {sale.cancel_reason}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* Duplicata BL 58mm & Actions Modal */}
      {selectedSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-4 shadow-2xl space-y-3 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-2">
              <div>
                <h2 className="text-sm font-extrabold text-zinc-900">
                  {isAr ? "نسخة فاتورة (58mm)" : "Duplicata BL 58mm"}
                </h2>
                <p className="text-xs font-mono text-sky-700 font-bold">
                  {selectedSale.invoice_number}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSale(null)}
                className="rounded-full p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* 58mm Thermal Preview */}
            <div className="rounded-xl border border-zinc-300 bg-zinc-50 p-3 font-mono text-xs space-y-1.5">
              <p className="text-center font-bold">CENTRALE DANONE — SALGES</p>
              <p className="text-center text-[11px] font-bold">
                {isAr ? "*** نسخة وصل تسليم ***" : "*** DUPLICATA BON DE LIVRAISON ***"}
              </p>
              <hr className="border-dashed border-zinc-300" />
              <div className="flex justify-between text-[11px]">
                <span>{isAr ? "رقم:" : "N°:"} {selectedSale.invoice_number}</span>
                <span>{formatDate(selectedSale.created_at)}</span>
              </div>
              <p className="text-[11px]">
                {isAr ? "الزبون:" : "Client:"} <b>{selectedSale.client?.name || "---"}</b> (#
                {selectedSale.client?.code || "---"})
              </p>
              <p className="text-[11px]">
                {isAr ? "البائع:" : "Vendeur:"} {selectedSale.seller?.full_name || seller?.full_name}
              </p>
              <hr className="border-dashed border-zinc-300" />

              {selectedSale.items && selectedSale.items.length > 0 && (
                <div className="space-y-1 py-1">
                  {selectedSale.items.map((it, idx) => (
                    <div key={idx} className="flex justify-between text-[11px]">
                      <span className="truncate max-w-[180px]">
                        {it.quantity}x {it.designation || it.code}
                      </span>
                      <span className="font-bold">{formatAmount(it.total)}</span>
                    </div>
                  ))}
                  <hr className="border-dashed border-zinc-300" />
                </div>
              )}

              {((selectedSale.exchange_items && selectedSale.exchange_items.length > 0) || (selectedSale.exchange_total || 0) > 0) && (
                <div className="space-y-1 py-1 text-rose-700">
                  <p className="text-[10px] font-bold">
                    {isAr ? "التبديل المخصوم (-):" : "Change déduit (-):"}
                  </p>
                  {(selectedSale.exchange_items || []).map((ex, idx) => (
                    <div key={idx} className="flex justify-between text-[11px]">
                      <span className="truncate max-w-[180px]">
                        -{ex.quantity}x {ex.designation || ex.code}
                      </span>
                      <span className="font-bold">-{formatAmount(ex.total)}</span>
                    </div>
                  ))}
                  <hr className="border-dashed border-zinc-300" />
                </div>
              )}

              {(selectedSale.exchange_total || 0) > 0 && (
                <>
                  <div className="flex justify-between text-[11px] text-zinc-600">
                    <span>{isAr ? "المجموع قبل التبديل:" : "Total Brut:"}</span>
                    <span>{formatAmount(selectedSale.gross_total ?? selectedSale.total + Number(selectedSale.exchange_total || 0))} DH</span>
                  </div>
                  <div className="flex justify-between text-[11px] font-bold text-rose-700">
                    <span>{isAr ? "قيمة التبديل:" : "Change Déduit:"}</span>
                    <span>-{formatAmount(selectedSale.exchange_total || 0)} DH</span>
                  </div>
                </>
              )}

              <div className="flex justify-between text-sm font-extrabold">
                <span>{isAr ? "الصافي:" : "TOTAL NET:"}</span>
                <span>{formatAmount(selectedSale.total)} DH</span>
              </div>
              <div className="flex justify-between text-[11px]">
                <span>{isAr ? "طريقة الأداء:" : "Mode Règlement:"}</span>
                <span className="font-bold">
                  {selectedSale.payment_method || "ESPECE"}
                </span>
              </div>
            </div>

            {/* Supervisor Cancellation Box */}
            {showCancelPrompt ? (
              <div className="rounded-xl border border-red-300 bg-red-50 p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-red-800">
                  <ShieldAlert className="w-4 h-4" />
                  <span>
                    {isAr
                      ? "إلغاء الفاتورة يتطلب كود المشرف (2026)"
                      : "Annulation soumise au code superviseur (2026)"}
                  </span>
                </div>
                <Input
                  type="password"
                  placeholder={isAr ? "كود المشرف (2026)..." : "Code PIN Superviseur..."}
                  value={supervisorPin}
                  onChange={(e) => setSupervisorPin(e.target.value)}
                  className="bg-white text-xs font-mono h-8"
                />
                <Input
                  type="text"
                  placeholder={
                    isAr
                      ? "سبب الإلغاء (مثال: خطأ في الكمية أو الزبون)..."
                      : "Motif d'annulation obligatoire..."
                  }
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="bg-white text-xs h-8"
                />
                <div className="flex gap-2">
                  <Button
                    type="button"
                    onClick={handleConfirmCancelSale}
                    className="flex-1 bg-red-600 hover:bg-red-700 text-white text-xs font-bold h-8 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                    {isAr ? "تأكيد الإلغاء" : "Confirmer Annulation"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowCancelPrompt(false)}
                    className="text-xs h-8"
                  >
                    {isAr ? "تراجع" : "Retour"}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Button
                  type="button"
                  onClick={handlePrintBluetooth}
                  className="bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold gap-1.5 cursor-pointer"
                >
                  <span>📶</span> Bluetooth 58mm
                </Button>

                <Button
                  type="button"
                  onClick={handlePrint58mm}
                  className="bg-zinc-800 hover:bg-zinc-900 text-white text-xs font-bold gap-1.5 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>{isAr ? "طباعة 58mm" : "Imprimer 58mm"}</span>
                </Button>

                <Button
                  type="button"
                  onClick={() => handleShareWhatsApp(selectedSale)}
                  className="bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-bold gap-1.5 cursor-pointer"
                >
                  <WhatsAppIcon className="h-4 w-4 shrink-0" />
                  <span>WhatsApp</span>
                </Button>

                {!selectedSale.cancelled && canPerform("suppTicket") && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowCancelPrompt(true)}
                    className="border-red-300 text-red-600 hover:bg-red-50 text-xs font-bold gap-1.5 cursor-pointer"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    <span>{isAr ? "إلغاء BL" : "Annuler BL"}</span>
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
