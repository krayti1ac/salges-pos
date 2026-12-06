"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  RefreshCw,
  Search,
  CreditCard,
  Coins,
  Banknote,
  Receipt,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { getCreditSales } from "@/lib/actions/sales";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { formatAmount, formatPhone } from "@/lib/utils";
import { getWhatsAppUrl } from "@/lib/whatsapp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { safeLocalStorageSetItem } from '@/lib/safe-storage'
import DateRangeFilter from "@/components/common/DateRangeFilter";
import { getTodayLocalDate, isDateInRange } from "@/lib/date-range";
import SignaturePad from "@/components/common/SignaturePad";
import ThermalReceipt from "@/components/print/ThermalReceipt";

interface CreditSaleItem {
  code?: string;
  designation?: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

interface CreditSale {
  id: string;
  invoice_number: string;
  total: number;
  gross_total?: number;
  exchange_total?: number;
  exchange_items?: CreditSaleItem[];
  payment_method?: string;
  reg_amount?: number;
  created_at: string;
  items?: CreditSaleItem[];
  client: {
    id: string;
    name: string;
    code: string;
    phone?: string | null;
    address: string | null;
    notes: string | null;
    balance: number;
  } | null;
  seller: {
    full_name: string;
    seller_code: string;
  } | null;
}

interface SettlementRecord {
  id: string;
  receiptNumber: string;
  saleId: string;
  invoiceNumber: string;
  clientId: string;
  clientCode: string;
  clientName: string;
  clientPhone: string | null;
  invoiceTotal: number;
  previousBalance: number;
  paidAmount: number;
  newBalance: number;
  paymentMethod: "ESPECE" | "CHEQ/EFF";
  checkNumber?: string;
  signature?: string | null;
  sellerCode: string;
  sellerName: string;
  createdAt: string;
}

const STORAGE_KEY_SETTLEMENTS = "salges_credit_settlements_v1";

export default function CreditSalesPage() {
  const { seller, agency, isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [creditSales, setCreditSales] = useState<CreditSale[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, toggleViewMode] = useViewMode("sales_credit", "cards");
  const [startDate, setStartDate] = useState(() => getTodayLocalDate());
  const [endDate, setEndDate] = useState(() => getTodayLocalDate());
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSale, setSelectedSale] = useState<CreditSale | null>(null);
  const [showSettlementModal, setShowSettlementModal] = useState(false);

  // Settlement State
  const [paymentMethod, setPaymentMethod] = useState<"ESPECE" | "CHEQ/EFF">("ESPECE");
  const [paidAmountStr, setPaidAmountStr] = useState("");
  const [checkNumber, setCheckNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [activeSettlement, setActiveSettlement] = useState<SettlementRecord | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);

  const loadCreditSales = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getCreditSales(startDate || undefined, endDate || undefined);
      setCreditSales(data as unknown as CreditSale[]);
    } catch {
      toast.error(isAr ? "فشل تحميل مبيعات الكريدي" : "Erreur chargement ventes crédit");
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, isAr]);

  useEffect(() => {
    void loadCreditSales();
  }, [loadCreditSales]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_SETTLEMENTS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSettlements(parsed);
      }
    } catch {}
  }, []);

  const filteredSales = useMemo(() => {
    return creditSales.filter((s) => {
      if (!isDateInRange(s.created_at, startDate, endDate)) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchName = s.client?.name?.toLowerCase().includes(q);
        const matchCode = s.client?.code?.toLowerCase().includes(q);
        const matchInv = s.invoice_number?.toLowerCase().includes(q);
        if (!matchName && !matchCode && !matchInv) return false;
      }
      return true;
    });
  }, [creditSales, startDate, endDate, searchQuery]);

  const totalCreditAmount = useMemo(
    () => filteredSales.reduce((sum, s) => sum + (s.total || 0), 0),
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

  const handleOpenSettlement = (sale: CreditSale) => {
    setSelectedSale(sale);
    const clientBalance = sale.client?.balance || 0;
    setPaidAmountStr(String(Math.min(sale.total, clientBalance)));
    setPaymentMethod("ESPECE");
    setCheckNumber("");
    setNotes("");
    setSignature(null);
    setShowSettlementModal(true);
  };

  const buildSettlementWhatsAppMessage = (s: SettlementRecord) => {
    const dateStr = new Date(s.createdAt).toLocaleDateString("fr-FR");
    const timeStr = new Date(s.createdAt).toLocaleTimeString("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
    });
    if (isAr) {
      return [
        `*Central Danone — تسوية كريدي (سداد آجل)*`,
        `📄 رقم الفاتورة: *${s.invoiceNumber}*`,
        `📅 التاريخ: ${dateStr} ${timeStr}`,
        `👤 الزبون: *${s.clientName}* (#${s.clientCode})`,
        `────────────────────`,
        `💰 إجمالي الفاتورة: *${formatAmount(s.invoiceTotal)} DH*`,
        `💳 الرصيد السابق: *${formatAmount(s.previousBalance)} DH*`,
        `✅ المبلغ المسدد (${s.paymentMethod === "ESPECE" ? "نقداً" : `شيك ${s.checkNumber || ""}`}): *${formatAmount(s.paidAmount)} DH*`,
        `📌 الرصيد المتبقي الجديد: *${formatAmount(s.newBalance)} DH*`,
        `────────────────────`,
        `البائع: ${s.sellerName} (${s.sellerCode})`,
        `شكراً لثقتكم — SALGES Distribution`,
      ].join("\n");
    }
    return [
      `*Central Danone — Règlement Crédit*`,
      `📄 N° Facture: *${s.invoiceNumber}*`,
      `📅 Date: ${dateStr} ${timeStr}`,
      `👤 Client: *${s.clientName}* (#${s.clientCode})`,
      `────────────────────`,
      `💰 Total Facture: *${formatAmount(s.invoiceTotal)} DH*`,
      `💳 Ancien Solde: *${formatAmount(s.previousBalance)} DH*`,
      `✅ Montant Versé (${s.paymentMethod}${s.checkNumber ? ` N°${s.checkNumber}` : ""}): *${formatAmount(s.paidAmount)} DH*`,
      `📌 Nouveau Solde Restant: *${formatAmount(s.newBalance)} DH*`,
      `────────────────────`,
      `Vendeur: ${s.sellerName} (${s.sellerCode})`,
      `Merci de votre confiance — SALGES Distribution`,
    ].join("\n");
  };

  const handleConfirmSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSale) return;

    const paidAmount = Math.max(0, parseFloat(paidAmountStr) || 0);
    if (paidAmount <= 0) {
      toast.error(isAr ? "يرجى إدخال المبلغ المستلم" : "Veuillez saisir le montant");
      return;
    }
    if (paymentMethod === "CHEQ/EFF" && !checkNumber.trim()) {
      toast.error(isAr ? "يرجى إدخال رقم الشيك" : "Veuillez saisir le N° chèque");
      return;
    }

    const clientId = selectedSale.client?.id || selectedSale.client?.code || "";
    const clientCode = selectedSale.client?.code || "";
    const previousBalance = selectedSale.client?.balance || selectedSale.total;
    const newBalance = Math.max(0, Math.round((previousBalance - paidAmount) * 100) / 100);

    setSubmitting(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: clientId,
          amount: paidAmount,
          description: `تسوية كريدي - فاتورة ${selectedSale.invoice_number}`,
        }),
      });

      if (!res.ok) throw new Error("Failed to record payment");

      const newSettlement: SettlementRecord = {
        id: `settle-${Date.now()}`,
        receiptNumber: `SET-${Date.now().toString().slice(-6)}`,
        saleId: selectedSale.id,
        invoiceNumber: selectedSale.invoice_number,
        clientId,
        clientCode,
        clientName: selectedSale.client?.name || "",
        clientPhone: selectedSale.client?.phone || null,
        invoiceTotal: selectedSale.total,
        previousBalance,
        paidAmount,
        newBalance,
        paymentMethod,
        checkNumber: paymentMethod === "CHEQ/EFF" ? checkNumber.trim() : undefined,
        signature,
        sellerCode: seller?.seller_code || "105",
        sellerName: seller?.full_name || "SAID KENCHOUR",
        createdAt: new Date().toISOString(),
      };

      const updatedSettlements = [newSettlement, ...settlements].slice(0, 100);
      setSettlements(updatedSettlements);
      try {
        safeLocalStorageSetItem(STORAGE_KEY_SETTLEMENTS, JSON.stringify(updatedSettlements));
      } catch {}

      setActiveSettlement(newSettlement);
      setShowReceiptModal(true);
      setShowSettlementModal(false);

      toast.success(
        isAr
          ? `تم تسجيل التسوية بنجاح (${formatAmount(paidAmount)} DH) — الرصيد المتبقي: ${formatAmount(newBalance)} DH`
          : `Règlement validé (${formatAmount(paidAmount)} DH) — Nouveau solde: ${formatAmount(newBalance)} DH`
      );
    } catch {
      toast.error(isAr ? "تعذر حفظ التسوية" : "Erreur lors du règlement");
    } finally {
      setSubmitting(false);
    }
  };

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-zinc-100">
      <PdaHeader
        subtitle={`${filteredSales.length} ${isAr ? "فاتورة كريدي" : "factures crédit"}`}
        actions={
          <>
            <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
            <button
              type="button"
              onClick={loadCreditSales}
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
          {/* Summary KPI Card */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-3 shadow-xs flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-purple-100 text-purple-700">
                <CreditCard className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold text-zinc-700">
                {filteredSales.length} {isAr ? "فاتورة كريدي" : "factures crédit"}
              </span>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-zinc-400 font-bold block">
                {isAr ? "إجمالي المبلغ المستحق" : "Total Dû"}
              </span>
              <span className="text-base font-extrabold font-mono text-purple-700">
                {formatAmount(totalCreditAmount)}
              </span>
            </div>
          </div>

          {/* Date Range Filter */}
          <DateRangeFilter
            startDate={startDate}
            endDate={endDate}
            onStartDateChange={setStartDate}
            onEndDateChange={setEndDate}
          />

          {/* Search */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-3 shadow-2xs">
            <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2">
              <Search className="w-4 h-4 text-zinc-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isAr
                    ? "بحث باسم الزبون، الكود، أو رقم الفاتورة..."
                    : "Rechercher client, code ou N° facture..."
                }
                className="w-full text-xs bg-transparent outline-none text-zinc-800"
              />
            </div>
          </div>

          {/* Credit Sales List */}
          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "جاري تحميل مبيعات الكريدي..." : "Chargement ventes crédit..."}
            </div>
          ) : filteredSales.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500 bg-white rounded-2xl border border-zinc-200">
              {isAr ? "لا توجد مبيعات كريدي في هذه الفترة" : "Aucune vente crédit trouvée"}
            </div>
          ) : viewMode === "table" ? (
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-x-auto">
              <table className="w-full min-w-0 border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200">
                    <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">BL</th>
                    <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الزبون" : "Client"}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الحالة" : "Statut"}</th>
                    <th className="px-2 py-2 text-end text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "المبلغ" : "Dû"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredSales.map((sale) => {
                    const clientBalance = sale.client?.balance || sale.total;
                    const isSettled = clientBalance <= 0;
                    return (
                      <tr
                        key={sale.id}
                        onClick={() => handleOpenSettlement(sale)}
                        className={`cursor-pointer hover:bg-purple-50/40 ${isSettled ? "bg-emerald-50/30 opacity-75" : ""}`}
                      >
                        <td className="px-2 py-2 font-mono font-bold text-sky-700 whitespace-nowrap">
                          {sale.invoice_number}
                          <span className="block text-[10px] text-zinc-400 font-normal">{formatDate(sale.created_at)}</span>
                        </td>
                        <td className="px-2 py-2 max-w-[130px]">
                          <p className="font-bold text-zinc-900 truncate">{sale.client?.name || "---"}</p>
                          <p className="text-[10px] font-mono text-zinc-400">#{sale.client?.code || "---"}</p>
                        </td>
                        <td className="px-2 py-2 text-center whitespace-nowrap">
                          <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${isSettled ? "bg-emerald-100 text-emerald-800" : "bg-purple-100 text-purple-800"}`}>
                            {isAr ? (isSettled ? "مسددة" : "مستحقة") : isSettled ? "Réglée" : "Due"}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-end font-mono font-extrabold text-purple-700 whitespace-nowrap">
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
                const clientBalance = sale.client?.balance || sale.total;
                const isSettled = clientBalance <= 0;
                return (
                  <div
                    key={sale.id}
                    onClick={() => handleOpenSettlement(sale)}
                    className={`w-full rounded-2xl border p-3.5 shadow-2xs transition cursor-pointer ${
                      isSettled
                        ? "bg-emerald-50/40 border-emerald-300 opacity-75"
                        : "bg-white border-zinc-200 hover:border-purple-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-xs font-extrabold text-sky-700">
                            {sale.invoice_number}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              isSettled
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-purple-100 text-purple-800"
                            }`}
                          >
                            {isAr ? (isSettled ? "مسددة" : "مستحقة") : isSettled ? "Réglée" : "Due"}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-zinc-900 mt-0.5 truncate">
                          {sale.client?.name || "---"}{" "}
                          <span className="text-xs font-mono text-zinc-400">
                            (#{sale.client?.code || "---"})
                          </span>
                        </p>
                        {sale.client?.phone && (
                          <p className="text-[11px] text-zinc-500 font-mono mt-0.5">
                            {formatPhone(sale.client.phone)}
                          </p>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-sm font-extrabold font-mono text-purple-700">
                          {formatAmount(sale.total)} DH
                        </p>
                        <p className="text-[10px] text-zinc-400 font-mono">
                          {formatDate(sale.created_at)}
                        </p>
                        {!isSettled && (
                          <p className="text-[11px] text-rose-600 font-bold mt-0.5">
                            {isAr ? "رصيد الزبون:" : "Solde client:"}{" "}
                            {formatAmount(clientBalance)} DH
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-500">
                      <span>{isAr ? "بائع:" : "Vendeur:"} {sale.seller?.full_name || "-"}</span>
                      <span className="flex items-center gap-1 text-purple-600 font-bold">
                        <CreditCard className="h-3 w-3" />
                        {isAr ? "كريدي" : "Crédit"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* Settlement Modal */}
      {selectedSale && showSettlementModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-4 shadow-2xl space-y-3 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-2">
              <div>
                <h2 className="text-sm font-extrabold text-zinc-900">
                  {isAr ? "تسوية كريدي - سداد الفاتورة" : "Règlement Crédit - Facture"}
                </h2>
                <p className="text-xs font-mono text-purple-700 font-bold">
                  {selectedSale.invoice_number}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSettlementModal(false)}
                className="rounded-full p-1 text-zinc-400 hover:bg-zinc-100"
              >
                <AlertCircle className="h-5 w-5" />
              </button>
            </div>

            {/* Invoice Summary */}
            <div className="rounded-xl border border-purple-200 bg-gradient-to-br from-purple-50/80 to-indigo-50/50 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-purple-700" />
                  <span className="text-xs font-bold text-purple-950">
                    {selectedSale.client?.name} (#{selectedSale.client?.code})
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center font-mono">
                <div className="rounded-lg bg-white p-2 border border-zinc-200/80">
                  <span className="text-[10px] font-sans text-zinc-400 block">
                    {isAr ? "إجمالي الفاتورة" : "Total Facture"}
                  </span>
                  <span className="text-sm font-black text-purple-700">
                    {formatAmount(selectedSale.total)}
                  </span>
                </div>
                <div className="rounded-lg bg-white p-2 border border-rose-200">
                  <span className="text-[10px] font-sans text-zinc-400 block">
                    {isAr ? "رصيد الزبون" : "Solde Client"}
                  </span>
                  <span className="text-sm font-black text-rose-700">
                    {formatAmount(selectedSale.client?.balance || selectedSale.total)}
                  </span>
                </div>
                <div className="rounded-lg bg-white p-2 border border-emerald-200">
                  <span className="text-[10px] font-sans text-zinc-400 block">
                    {isAr ? "المسددة سابقاً" : "Déjà Payé"}
                  </span>
                  <span className="text-sm font-black text-emerald-700">
                    {formatAmount(selectedSale.reg_amount || 0)}
                  </span>
                </div>
              </div>
            </div>

            {/* Settlement Form */}
            <form onSubmit={handleConfirmSettlement} className="space-y-3.5">
              {/* Payment Method Selector */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-zinc-700">
                  {isAr ? "طريقة الأداء:" : "Mode de Règlement :"}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("ESPECE")}
                    className={`py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                      paymentMethod === "ESPECE"
                        ? "border-emerald-600 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-600"
                        : "border-zinc-200 bg-white text-zinc-600"
                    }`}
                  >
                    <Banknote className="h-4 w-4 text-emerald-600" />
                    <span>{isAr ? "نقداً" : "Espèces"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod("CHEQ/EFF")}
                    className={`py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                      paymentMethod === "CHEQ/EFF"
                        ? "border-blue-600 bg-blue-50 text-blue-900 ring-1 ring-blue-600"
                        : "border-zinc-200 bg-white text-zinc-600"
                    }`}
                  >
                    <Coins className="h-4 w-4 text-blue-600" />
                    <span>{isAr ? "شيك / كمبيالة" : "Chèque / Effet"}</span>
                  </button>
                </div>
              </div>

              {paymentMethod === "CHEQ/EFF" && (
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-zinc-700">
                    {isAr ? "رقم الشيك / الكمبيالة:" : "N° Chèque / Effet :"}
                  </label>
                  <Input
                    type="text"
                    value={checkNumber}
                    onChange={(e) => setCheckNumber(e.target.value)}
                    placeholder={isAr ? "أدخل رقم الشيك..." : "N° de chèque..."}
                    className="bg-white text-xs font-mono h-8"
                    required
                  />
                </div>
              )}

              {/* Paid Amount Input + Quick Presets */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-zinc-700">
                    {isAr ? "المبلغ المسدد (بالدرهم DH):" : "Montant Versé (DH) :"}
                  </label>
                  {selectedSale && (selectedSale.client?.balance || selectedSale.total) > 0 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const bal = selectedSale.client?.balance || selectedSale.total;
                          setPaidAmountStr((Math.round((bal / 2) * 100) / 100).toFixed(2));
                        }}
                        className="px-2 py-0.5 rounded bg-zinc-100 hover:bg-zinc-200 text-[11px] font-bold text-zinc-700"
                      >
                        50%
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const bal = selectedSale.client?.balance || selectedSale.total;
                          setPaidAmountStr(String(bal));
                        }}
                        className="px-2 py-0.5 rounded bg-emerald-100 hover:bg-emerald-200 text-[11px] font-bold text-emerald-800"
                      >
                        {isAr ? "تسديد الكل (100%)" : "Solder Tout"}
                      </button>
                    </div>
                  )}
                </div>

                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={paidAmountStr}
                  onChange={(e) => setPaidAmountStr(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-lg font-mono font-black text-emerald-700 focus:border-emerald-600 focus:outline-none"
                  required
                />
              </div>

              {/* Notes */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-zinc-700">
                  {isAr ? "ملاحظات:" : "Notes :"}
                </label>
                <Input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={isAr ? "ملاحظات اختيارية..." : "Notes optionnelles..."}
                  className="bg-white text-xs h-8"
                />
              </div>

              {/* Digital Signature Pad */}
              <div className="pt-1">
                <SignaturePad
                  onSave={(dataUrl) => setSignature(dataUrl)}
                  onClear={() => setSignature(null)}
                  isAr={isAr}
                />
              </div>

              {/* Submit Button */}
              <Button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2"
              >
                <Receipt className="h-4 w-4" />
                <span>
                  {submitting
                    ? isAr
                      ? "جاري الحفظ..."
                      : "Validation..."
                    : isAr
                    ? "تأكيد التسوية وطباعة وصل الاستلام"
                    : "Valider & Imprimer Quittance"}
                </span>
              </Button>
            </form>
          </div>
        </div>
      )}

      {/* Thermal Receipt Modal for Settlement */}
      {activeSettlement && (
        <ThermalReceipt
          open={showReceiptModal}
          onOpenChange={setShowReceiptModal}
          data={{
            invoiceNumber: activeSettlement.receiptNumber,
            header: "Central Danone *Depositaire Rif *",
            clientCode: activeSettlement.clientCode,
            clientName: activeSettlement.clientName,
            clientPhone: activeSettlement.clientPhone,
            items: [
              {
                code: "INV-TOTAL",
                designation: isAr ? `فاتورة: ${activeSettlement.invoiceNumber}` : `Facture: ${activeSettlement.invoiceNumber}`,
                quantity: 1,
                unitPrice: activeSettlement.invoiceTotal,
                total: activeSettlement.invoiceTotal,
              },
              {
                code: "PREV-BALANCE",
                designation: isAr ? "الرصيد السابق" : "Ancien Solde",
                quantity: 1,
                unitPrice: activeSettlement.previousBalance,
                total: activeSettlement.previousBalance,
              },
              {
                code: "SETTLEMENT",
                designation: isAr
                  ? `تسوية كريدي (${activeSettlement.paymentMethod})`
                  : `Règlement Crédit (${activeSettlement.paymentMethod})`,
                quantity: 1,
                unitPrice: activeSettlement.paidAmount,
                total: activeSettlement.paidAmount,
              },
            ],
            totalArticles: 1,
            total: activeSettlement.previousBalance,
            discount: 0,
            paymentMethod: activeSettlement.checkNumber
              ? `${activeSettlement.paymentMethod} N°${activeSettlement.checkNumber}`
              : activeSettlement.paymentMethod,
            paymentAmount: activeSettlement.paidAmount,
            balanceDue: activeSettlement.newBalance,
            sellerCode: activeSettlement.sellerCode,
            sellerName: activeSettlement.sellerName,
            signature: activeSettlement.signature || null,
            date: new Date(activeSettlement.createdAt).toLocaleDateString("fr-FR", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            }),
            time: new Date(activeSettlement.createdAt).toLocaleTimeString("fr-FR", {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
              hour12: false,
            }),
            footer: isAr
              ? "وصل تسوية كريدي — شكراً لثقتكم"
              : "Quittance Règlement Crédit — Merci de votre confiance",
          }}
        />
      )}

      {/* Settlement History Button (bottom) */}
      {settlements.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40">
          <Button
            type="button"
            onClick={() => setShowReceiptModal(true)}
            variant="outline"
            className="bg-white border-purple-300 text-purple-700 shadow-lg"
          >
            <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
            {isAr
              ? `سجل التسويات (${settlements.length})`
              : `Historique Règlements (${settlements.length})`}
          </Button>
        </div>
      )}
    </div>
  );
}