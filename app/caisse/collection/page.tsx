"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  RefreshCw,
  Printer,
  Share2,
  CreditCard,
  Banknote,
  UserCheck,
  Search,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Wallet,
  History,
  Clock,
  AlertCircle,
} from "lucide-react";
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import VisitDelayBadge from "@/components/common/VisitDelayBadge";
import { toast } from "sonner";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import {
  getClientsByAgency,
  recordSellerEncaissement,
} from "@/lib/actions/clients";
import { getCreditSales } from "@/lib/actions/sales";
import { getAllSyncQueueItems } from "@/lib/offline/db";
import { queueOfflineCollection, isOnline } from "@/lib/offline/syncManager";
import type { Client } from "@/lib/types/sales";
import { formatAmount, formatPhone } from "@/lib/utils";
import { getWhatsAppUrl, buildClientBalanceWhatsAppMessage } from "@/lib/whatsapp";
import { Button } from "@/components/ui/button";
import ThermalReceipt from "@/components/print/ThermalReceipt";
import SignaturePad from "@/components/common/SignaturePad";
import WhatsAppIcon from "@/components/common/WhatsAppIcon";
import { safeLocalStorageSetItem } from "@/lib/safe-storage";
import { getTodayLocalDate } from "@/lib/date-range";
import {
  filterOldCreditClients,
  getClientOldCreditSummary,
  type CreditSaleLike,
  type CreditSettlementLike,
} from "@/lib/credit-sales";

interface LocalQuittanceRecord {
  id: string;
  receiptNumber: string;
  clientId: string;
  clientCode: string;
  clientName: string;
  clientPhone: string | null;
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

const STORAGE_KEY_QUITTANCES = "salges_caisse_quittances_v1";
const STORAGE_KEY_SETTLEMENTS = "salges_credit_settlements_v1";

export default function DebtCollectionPage() {
  const { agency, seller, isAuthenticated, canPerform } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [viewMode, toggleViewMode] = useViewMode("caisse_collection", "cards");
  const [clients, setClients] = useState<Client[]>([]);
  const [todayCreditSales, setTodayCreditSales] = useState<CreditSaleLike[]>([]);
  const [offlineItems, setOfflineItems] = useState<any[]>([]);
  const [settlements, setSettlements] = useState<CreditSettlementLike[]>([]);
  const [loadingClients, setLoadingClients] = useState(true);
  const [clientSearch, setClientSearch] = useState("");
  const todayDate = getTodayLocalDate();
  const [overdueFilter, setOverdueFilter] = useState(false);

  // Active client payment screen state
  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<"ESPECE" | "CHEQ/EFF">("ESPECE");
  const [paidAmountStr, setPaidAmountStr] = useState("");
  const [checkNumber, setCheckNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Receipt modal state
  const [activeQuittance, setActiveQuittance] = useState<LocalQuittanceRecord | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_SETTLEMENTS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSettlements(parsed);
      }
    } catch {}
  }, []);

  const loadClients = useCallback(() => {
    setLoadingClients(true);
    Promise.all([
      getClientsByAgency(
        agency?.code || agency?.name || agency?.id,
        seller?.seller_code
      ),
      getCreditSales(todayDate, todayDate).catch(() => []),
      getAllSyncQueueItems().catch(() => []),
    ])
      .then(([list, creditSales, offQueue]) => {
        const sorted = [...list].sort(
          (a, b) => (b.balance || 0) - (a.balance || 0)
        );
        setClients(sorted);
        setTodayCreditSales((creditSales as unknown as CreditSaleLike[]) || []);
        setOfflineItems(offQueue || []);
      })
      .catch(() => {
        toast.error(isAr ? "تعذر تحميل قائمة الزبناء" : "Erreur de chargement des clients");
      })
      .finally(() => setLoadingClients(false));
  }, [agency?.id, agency?.code, agency?.name, seller?.seller_code, todayDate, isAr]);

  useEffect(() => {
    if (isAuthenticated) loadClients();
  }, [isAuthenticated, loadClients]);

  const mergedTodayCreditSales = useMemo(() => {
    const offlineConverted: CreditSaleLike[] = offlineItems
      .filter(
        (off: any) =>
          String(off.payment_method || off.paymentMethod || "").toUpperCase() === "CREDIT"
      )
      .map((off: any) => ({
        id: String(off.id),
        invoice_number: `BL-${String(off.id).slice(-6).toUpperCase()}`,
        total: Number(off.total) || 0,
        payment_method: "CREDIT",
        reg_amount: Number(off.reg_amount ?? off.regAmount) || 0,
        created_at: new Date(off.created_at || off.createdAt || 0).toISOString(),
        client: {
          id: String(off.clientId || "---"),
          name: off.clientName || "Client",
          code: String(off.clientId || "---"),
          balance: Math.max(
            0,
            (Number(off.total) || 0) - (Number(off.reg_amount ?? off.regAmount) || 0)
          ),
        },
      }));

    const map = new Map<string, CreditSaleLike>();
    for (const s of offlineConverted) map.set(s.id, s);
    for (const s of todayCreditSales) map.set(s.id, s);
    return Array.from(map.values());
  }, [offlineItems, todayCreditSales]);

  const overdueClientIds = useMemo(() => {
    const overdue = new Set<string>();
    const todayOnly = todayDate;
    for (const s of mergedTodayCreditSales) {
      const saleDate = new Date(s.created_at).toISOString().slice(0, 10);
      const remaining = Number(s.total) - (Number(s.reg_amount) || 0);
      if (saleDate < todayOnly && remaining > 0 && s.client?.id) {
        overdue.add(String(s.client.id));
      }
    }
    return overdue;
  }, [mergedTodayCreditSales, todayDate]);

  const allOldCreditEntries = useMemo(
    () =>
      filterOldCreditClients(clients, mergedTodayCreditSales, {
        todayDate,
        settlements,
      }),
    [clients, mergedTodayCreditSales, todayDate, settlements]
  );

  const debtorsCount = allOldCreditEntries.length;

  const totalDebtAmount = useMemo(
    () => allOldCreditEntries.reduce((sum, entry) => sum + entry.oldCreditBalance, 0),
    [allOldCreditEntries]
  );

  const filteredEntries = useMemo(() => {
    const base = filterOldCreditClients(clients, mergedTodayCreditSales, {
      todayDate,
      settlements,
      searchQuery: clientSearch,
    });
    if (!overdueFilter) return base;
    return base.filter(
      ({ client: c }) => c.id && overdueClientIds.has(String(c.id))
    );
  }, [clients, mergedTodayCreditSales, todayDate, settlements, clientSearch, overdueFilter, overdueClientIds]);

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) || null,
    [clients, selectedClientId]
  );

  const selectedClientCreditSummary = useMemo(() => {
    if (!selectedClient) return { oldCreditBalance: 0, todayCreditBalance: 0 };
    return getClientOldCreditSummary(selectedClient, mergedTodayCreditSales, {
      todayDate,
      settlements,
    });
  }, [selectedClient, mergedTodayCreditSales, todayDate, settlements]);

  const previousBalance = selectedClientCreditSummary.oldCreditBalance;
  const todayClientCreditBalance = selectedClientCreditSummary.todayCreditBalance;
  const paidAmount = Math.max(0, parseFloat(paidAmountStr) || 0);
  const newBalance = Math.max(
    0,
    Math.round((previousBalance - paidAmount) * 100) / 100
  );

  const openClientPayment = (c: Client, oldBalance: number) => {
    setSelectedClientId(c.id);
    setPaymentMethod("ESPECE");
    setPaidAmountStr(oldBalance > 0 ? String(oldBalance) : "");
    setCheckNumber("");
    setNotes("");
    setSignature(null);
  };

  const sendClientBalanceReminder = (c: Client) => {
    if (!c.phone) {
      toast.warning(isAr ? "لا يوجد رقم هاتف لهذا الزبون" : "Aucun numéro de téléphone pour ce client");
      return;
    }
    const msg = buildClientBalanceWhatsAppMessage(
      { name: c.name, code: c.code, balance: c.balance ?? 0 },
      seller?.full_name,
      isAr
    );
    const url = getWhatsAppUrl(c.phone, msg);
    window.open(url, "_blank");
  };

  const buildQuittanceWhatsAppMessage = (q: LocalQuittanceRecord) => {
    const dateStr = new Date(q.createdAt).toLocaleDateString("fr-FR");
    const timeStr = new Date(q.createdAt).toLocaleTimeString("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
    });
    if (isAr) {
      return [
        `*Central Danone — وصل استلام دفعة (Quittance)*`,
        `📄 رقم الوصل: *${q.receiptNumber}*`,
        `📅 التاريخ: ${dateStr} ${timeStr}`,
        `👤 الزبون: *${q.clientName}* (#${q.clientCode})`,
        `────────────────────`,
        `💰 الرصيد السابق: *${formatAmount(q.previousBalance)} DH*`,
        `✅ المبلغ المؤدى (${q.paymentMethod === "ESPECE" ? "نقداً" : `شيك ${q.checkNumber || ""}`}): *${formatAmount(q.paidAmount)} DH*`,
        `📌 الرصيد المتبقي الجديد: *${formatAmount(q.newBalance)} DH*`,
        `────────────────────`,
        `البائع: ${q.sellerName} (${q.sellerCode})`,
        `شكراً لثقتكم — SALGES Distribution`,
      ].join("\n");
    }
    return [
      `*Central Danone — Quittance de Règlement*`,
      `📄 N° Quittance: *${q.receiptNumber}*`,
      `📅 Date: ${dateStr} ${timeStr}`,
      `👤 Client: *${q.clientName}* (#${q.clientCode})`,
      `────────────────────`,
      `💰 Ancien Solde: *${formatAmount(q.previousBalance)} DH*`,
      `✅ Montant Versé (${q.paymentMethod}${q.checkNumber ? ` N°${q.checkNumber}` : ""}): *${formatAmount(q.paidAmount)} DH*`,
      `📌 Nouveau Solde Restant: *${formatAmount(q.newBalance)} DH*`,
      `────────────────────`,
      `Vendeur: ${q.sellerName} (${q.sellerCode})`,
      `Merci de votre confiance — SALGES Distribution`,
    ].join("\n");
  };

  const handleConfirmEncaissement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;
    if (paidAmount <= 0) {
      toast.error(
        isAr ? "يرجى إدخال المبلغ المستلم" : "Veuillez saisir le montant encaissé"
      );
      return;
    }
    if (previousBalance <= 0) {
      toast.error(
        isAr
          ? "لا يوجد رصيد كريدي قديم لهذا الزبون"
          : "Aucun ancien solde crédit pour ce client"
      );
      return;
    }
    if (paidAmount > previousBalance + 0.009) {
      toast.error(
        isAr
          ? `الحد الأقصى للكريدي القديم هو ${formatAmount(previousBalance)} DH (فواتير اليوم تُسوّى من شاشة مبيعات الكريدي)`
          : `Le solde ancien maximum est ${formatAmount(previousBalance)} DH (les factures du jour se règlent dans Ventes Crédit)`
      );
      return;
    }
    if (paymentMethod === "CHEQ/EFF" && !checkNumber.trim()) {
      toast.error(
        isAr ? "يرجى إدخال رقم الشيك" : "Veuillez saisir le numéro du chèque"
      );
      return;
    }

    // Permission gate: reglement (Encaissements / Règlements)
    if (!canPerform("reglement")) {
      toast.error(
        isAr ? "ليس لديك صلاحية تسجيل التحصيل" : "Vous n'avez pas la permission d'enregistrer l'encaissement"
      );
      return;
    }

    setSubmitting(true);
    try {
      const online = isOnline();
      let res: { receiptNumber: string; timestamp: string; previousBalance: number; newBalance: number };
      
      if (online) {
        // Online mode - use existing API
        const apiRes = await recordSellerEncaissement({
          clientId: selectedClient.id,
          clientCode: selectedClient.code,
          amount: paidAmount,
          paymentMethod,
          checkNumber: paymentMethod === "CHEQ/EFF" ? checkNumber.trim() : null,
          notes: notes.trim() || null,
          sellerCode: seller?.seller_code || "105",
        });
        res = {
          receiptNumber: apiRes.receiptNumber,
          timestamp: apiRes.timestamp,
          previousBalance: apiRes.previousBalance,
          newBalance: apiRes.newBalance,
        };
      } else {
        // Offline mode - queue for later sync
        const offlineReceiptNumber = `REC-OFF-${seller?.seller_code || "105"}-${String(Date.now()).slice(-6)}`;
        await queueOfflineCollection({
          sellerId: seller?.id || "",
          agencyId: agency?.id || "",
          clientId: selectedClient.id,
          clientCode: selectedClient.code,
          clientName: selectedClient.name,
          amount: paidAmount,
          paymentMethod,
          checkNumber: paymentMethod === "CHEQ/EFF" ? checkNumber.trim() : null,
          notes: notes.trim() || null,
          previousBalance,
          newBalance,
          receiptNumber: offlineReceiptNumber,
        });
        res = {
          receiptNumber: offlineReceiptNumber,
          timestamp: new Date().toISOString(),
          previousBalance,
          newBalance,
        };
        toast.info(
          isAr
            ? "تم تسجيل التحصيل في وضع عدم الاتصال. سيتم مزامنته عند استعادة الاتصال."
            : "Encaissement enregistré hors ligne. Sera synchronisé à la reconnexion."
        );
      }

      const newQuittance: LocalQuittanceRecord = {
        id: `quit-${Date.now()}`,
        receiptNumber: res.receiptNumber,
        clientId: selectedClient.id,
        clientCode: selectedClient.code,
        clientName: selectedClient.name,
        clientPhone: selectedClient.phone || null,
        previousBalance,
        paidAmount,
        newBalance,
        paymentMethod,
        checkNumber: paymentMethod === "CHEQ/EFF" ? checkNumber.trim() : undefined,
        signature,
        sellerCode: seller?.seller_code || "105",
        sellerName: seller?.full_name || "SAID KENCHOUR",
        createdAt: res.timestamp,
      };

      try {
        const raw = localStorage.getItem(STORAGE_KEY_QUITTANCES);
        const existing: LocalQuittanceRecord[] = raw ? JSON.parse(raw) : [];
        const updated = [newQuittance, ...(Array.isArray(existing) ? existing : [])].slice(0, 100);
        safeLocalStorageSetItem(STORAGE_KEY_QUITTANCES, JSON.stringify(updated));
      } catch {}

      const nextTotalClientBalance = Math.max(
        0,
        Math.round(((selectedClient.balance || 0) - paidAmount) * 100) / 100
      );
      setClients((prev) =>
        prev
          .map((c) =>
            c.id === selectedClient.id ? { ...c, balance: nextTotalClientBalance } : c
          )
          .sort((a, b) => (b.balance || 0) - (a.balance || 0))
      );

      setActiveQuittance(newQuittance);
      setShowReceiptModal(true);
      setPaidAmountStr("");
      setCheckNumber("");
      setNotes("");
      setSignature(null);

      toast.success(
        isAr
          ? `تم تسجيل التحصيل بنجاح (${formatAmount(paidAmount)} DH) — الرصيد المتبقي: ${formatAmount(newBalance)} DH`
          : `Encaissement validé (${formatAmount(paidAmount)} DH) — Nouveau solde: ${formatAmount(newBalance)} DH`
      );
    } catch {
      toast.error(isAr ? "تعذر حفظ عملية التحصيل" : "Erreur lors de l'encaissement");
    } finally {
      setSubmitting(false);
    }
  };

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]">
      {selectedClient ? (
        /* ==================== SCREEN B: CLIENT PAYMENT COLLECTION ==================== */
        <>
          <PdaHeader
            title={isAr ? "تحصيل دفعة الزبون" : "Encaissement Client"}
            subtitle={`${selectedClient.name} (#${selectedClient.code})`}
            code="REC"
            onBack={() => setSelectedClientId("")}
            maxWidthClass="max-w-lg"
          />

          <main className="flex-1 overflow-auto p-3.5">
            <div className="mx-auto max-w-lg space-y-4">
              <form
                onSubmit={handleConfirmEncaissement}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 shadow-2xs space-y-4"
              >
                {/* Client Statement Summary Card */}
                <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-gradient-to-br from-blue-50/80 to-indigo-50/50 dark:from-blue-950/40 dark:to-indigo-950/30 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 border-b border-blue-200/60 dark:border-blue-900/60 pb-2">
                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                      <UserCheck className="h-4 w-4 text-blue-700 dark:text-blue-400 shrink-0" />
                      <span className="text-xs font-bold text-blue-950 dark:text-blue-100 truncate">
                        {selectedClient.name} (#{selectedClient.code})
                      </span>
                      <VisitDelayBadge client={selectedClient} isAr={isAr} compact />
                    </div>
                    {selectedClient.phone && (
                      <span className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[11px] font-mono text-zinc-500">
                          {formatPhone(selectedClient.phone)}
                        </span>
                        <button
                          type="button"
                          onClick={() => sendClientBalanceReminder(selectedClient)}
                          className="h-6 w-6 rounded-lg border border-zinc-300 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 flex items-center justify-center text-xs transition"
                          title={isAr ? "إرسال تذكير بالرصيد عبر واتساب" : "Envoyer rappel solde WhatsApp"}
                          aria-label={isAr ? "تذكير واتساب" : "WhatsApp reminder"}
                        >
                          <WhatsAppIcon className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center font-mono">
                    <div className="rounded-lg bg-white dark:bg-zinc-900 p-2 border border-zinc-200/80 dark:border-zinc-800">
                      <span className="text-[10px] font-sans text-zinc-400 block">
                        {isAr ? "الكريدي القديم" : "Ancien Crédit"}
                      </span>
                      <span className="text-sm font-black text-rose-700 dark:text-rose-400">
                        {formatAmount(previousBalance)}
                      </span>
                    </div>
                    <div className="rounded-lg bg-white dark:bg-zinc-900 p-2 border border-emerald-200 dark:border-emerald-900">
                      <span className="text-[10px] font-sans text-zinc-400 block">
                        {isAr ? "المؤدى اليوم" : "Montant Versé"}
                      </span>
                      <span className="text-sm font-black text-emerald-700 dark:text-emerald-400">
                        -{formatAmount(paidAmount)}
                      </span>
                    </div>
                    <div className="rounded-lg bg-white dark:bg-zinc-900 p-2 border border-blue-200 dark:border-blue-900">
                      <span className="text-[10px] font-sans text-zinc-400 block">
                        {isAr ? "المتبقي القديم" : "Reste Ancien"}
                      </span>
                      <span className="text-sm font-black text-blue-800 dark:text-blue-400">
                        {formatAmount(newBalance)}
                      </span>
                    </div>
                  </div>
                  {todayClientCreditBalance > 0 && (
                    <p className="text-[11px] font-bold text-purple-800 bg-purple-50 border border-purple-200 rounded-lg px-2.5 py-1.5">
                      {isAr
                        ? `ملاحظة: كريدي اليوم (${formatAmount(todayClientCreditBalance)} DH) يُسوّى من شاشة مبيعات الكريدي.`
                        : `Note : le crédit du jour (${formatAmount(todayClientCreditBalance)} DH) se règle dans Ventes Crédit.`}
                    </p>
                  )}
                </div>

                {/* Payment Method Selector */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                    {isAr ? "طريقة الأداء:" : "Mode de Règlement :"}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (canPerform("reglement")) {
                          setPaymentMethod("ESPECE");
                        } else {
                          toast.error(isAr ? "ليس لديك صلاحية تسجيل التحصيل" : "Pas de permission pour l'encaissement");
                        }
                      }}
                      disabled={!canPerform("reglement")}
                      className={`py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                        !canPerform("reglement")
                          ? "opacity-50 cursor-not-allowed border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500"
                          : paymentMethod === "ESPECE"
                            ? "border-emerald-600 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-600"
                            : "border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300"
                      }`}
                    >
                      <Banknote className="h-4 w-4 text-emerald-600" />
                      <span>{isAr ? "نقداً" : "Espèces"}</span>
                      {!canPerform("reglement") && <AlertCircle className="h-3 w-3 text-rose-500" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (canPerform("reglement") && canPerform("modeReglement")) {
                          setPaymentMethod("CHEQ/EFF");
                        } else {
                          toast.error(isAr ? "ليس لديك صلاحية اختيار طريقة الأداء" : "Pas de permission pour choisir le mode de règlement");
                        }
                      }}
                      disabled={!canPerform("reglement") || !canPerform("modeReglement")}
                      className={`py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                        !canPerform("reglement") || !canPerform("modeReglement")
                          ? "opacity-50 cursor-not-allowed border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500"
                          : paymentMethod === "CHEQ/EFF"
                            ? "border-blue-600 bg-blue-50 text-blue-900 ring-1 ring-blue-600"
                            : "border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300"
                      }`}
                    >
                      <CreditCard className="h-4 w-4 text-blue-600" />
                      <span>{isAr ? "شيك / كمبيالة" : "Chèque / Effet"}</span>
                      {!canPerform("reglement") || !canPerform("modeReglement") ? <AlertCircle className="h-3 w-3 text-rose-500" /> : null}
                    </button>
                  </div>
                </div>

                {paymentMethod === "CHEQ/EFF" && (
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                      {isAr ? "رقم الشيك / الكمبيالة:" : "N° Chèque / Effet :"}
                    </label>
                    <input
                      type="text"
                      value={checkNumber}
                      onChange={(e) => setCheckNumber(e.target.value)}
                      placeholder={isAr ? "أدخل رقم الشيك..." : "N° de chèque..."}
                      className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm font-mono focus:outline-none"
                      required
                    />
                  </div>
                )}

                {/* Paid Amount Input + Quick Presets */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                      {isAr ? "المبلغ المستلم (بالدرهم DH):" : "Montant Encaissé (DH) :"}
                    </label>
                    {previousBalance > 0 && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setPaidAmountStr(
                              (Math.round((previousBalance / 2) * 100) / 100).toFixed(2)
                            )
                          }
                          className="px-2 py-0.5 rounded bg-zinc-100 hover:bg-zinc-200 text-[11px] font-bold text-zinc-700 cursor-pointer"
                        >
                          50%
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaidAmountStr(String(previousBalance))}
                          className="px-2 py-0.5 rounded bg-emerald-100 hover:bg-emerald-200 text-[11px] font-bold text-emerald-800 cursor-pointer"
                        >
                          {isAr ? "تسديد الكل (100%)" : "Solder Tout"}
                        </button>
                      </div>
                    )}
                  </div>

                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={paidAmountStr}
                    onChange={(e) => setPaidAmountStr(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3.5 py-2.5 text-lg font-mono font-black text-emerald-700 dark:text-emerald-400 focus:border-emerald-600 focus:outline-none"
                    required
                  />
                </div>

                {/* Optional Notes */}
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                    {isAr ? "ملاحظة (اختياري):" : "Remarque (optionnel) :"}
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={isAr ? "ملاحظة حول الدفعة..." : "Note sur le règlement..."}
                    className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3 py-2 text-xs focus:outline-none focus:border-blue-600"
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

                {/* Submit & Print Quittance */}
                <Button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Printer className="h-4 w-4" />
                  <span>
                    {submitting
                      ? isAr
                        ? "جاري الحفظ..."
                        : "Validation..."
                      : isAr
                      ? "تأكيد التحصيل وطباعة وصل الاستلام (Quittance)"
                      : "Valider & Imprimer Quittance de Règlement"}
                  </span>
                </Button>

                {activeQuittance && activeQuittance.clientId === selectedClient.id && (
                  <button
                    type="button"
                    onClick={() => {
                      const msg = buildQuittanceWhatsAppMessage(activeQuittance);
                      window.open(getWhatsAppUrl(activeQuittance.clientPhone, msg), "_blank");
                    }}
                    className="w-full py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
                  >
                    <WhatsAppIcon className="h-4 w-4 shrink-0" />
                    <span>{isAr ? "إرسال آخر وصل عبر واتساب" : "Envoyer dernière quittance par WhatsApp"}</span>
                  </button>
                )}
              </form>
            </div>
          </main>
        </>
      ) : (
        /* ==================== SCREEN A: DEBTORS LIST ==================== */
        <>
          <PdaHeader
            title={isAr ? "تحصيل الكريدي" : "Recouvrement des Crédits"}
            subtitle={
              overdueFilter
                ? isAr
                  ? `${overdueClientIds.size} زبون متأخر عن السداد`
                  : `${overdueClientIds.size} client en retard`
                : isAr
                ? `${debtorsCount} زبون عليه كريدي • ${formatAmount(totalDebtAmount)} DH`
                : `${debtorsCount} débiteurs • ${formatAmount(totalDebtAmount)} DH`
            }
            code="REC"
            backHref="/"
            maxWidthClass="max-w-lg"
            actions={
              <>
                <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
                <button
                  type="button"
                  onClick={() => setOverdueFilter((prev) => !prev)}
                  className={`h-8 w-8 rounded-xl border flex items-center justify-center text-xs transition ${
                    overdueFilter
                      ? "bg-rose-600 border-rose-600 text-white shadow-sm"
                      : "border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700"
                  }`}
                  title={isAr ? "عرض المتأخرين عن السداد فقط" : "Afficher les retards de paiement uniquement"}
                  aria-pressed={overdueFilter}
                >
                  <Clock className={`h-4 w-4 ${overdueFilter ? "text-white" : "text-current"}`} />
                </button>
                <button
                  type="button"
                  onClick={loadClients}
                  disabled={loadingClients}
                  className={POS_HEADER_ICON_BTN_CLASS}
                  title={isAr ? "تحديث" : "Actualiser"}
                >
                  <RefreshCw className={`h-4 w-4 ${loadingClients ? "animate-spin" : ""}`} />
                </button>
              </>
            }
          />

          <main className="flex-1 overflow-auto p-3">
            <div className="mx-auto max-w-lg space-y-3">
              {/* Total Debt Summary Card */}
              <div className="rounded-2xl bg-gradient-to-r from-[#0059b3] to-[#0073e6] text-white p-3.5 shadow-sm flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] text-sky-100 font-bold">
                    {isAr ? "إجمالي الكريدي القديم المستحق" : "Total Anciennes Créances"}
                  </p>
                  <p className="text-xl font-black font-mono mt-0.5">
                    {formatAmount(totalDebtAmount)} DH
                  </p>
                </div>
                <div className="text-end">
                  <span className="inline-flex items-center gap-1 rounded-xl bg-white/15 px-2.5 py-1 text-xs font-extrabold">
                    <Wallet className="h-3.5 w-3.5" />
                    {debtorsCount} {isAr ? "كريدي" : "débiteurs"}
                  </span>
                </div>
              </div>

              {/* Old Credit (> 0) Only Banner */}
              <div className="rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <History className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-rose-950 dark:text-rose-200 truncate">
                      {isAr ? "الفواتير القديمة فقط (رصيد > 0)" : "Anciennes factures uniquement (solde > 0)"}
                    </p>
                    <p className="text-[10px] text-rose-800/90 dark:text-rose-300/80 leading-snug">
                      {isAr
                        ? "فواتير الكريدي الخاصة باليوم تُسوّى من شاشة مبيعات الكريدي"
                        : "Les factures crédit du jour se règlent dans Ventes à Crédit"}
                    </p>
                  </div>
                </div>
                <Link
                  href="/sales/credit"
                  className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 px-2.5 py-1.5 text-[11px] font-bold text-purple-800 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-slate-800 transition"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>{isAr ? "كريدي اليوم" : "Crédit Jour"}</span>
                </Link>
              </div>

              {/* Search */}
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2.5 shadow-2xs">
                <div className="relative">
                  <Search className="h-4 w-4 text-zinc-400 absolute start-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    placeholder={
                      isAr
                        ? "بحث باسم الزبون، الكود، أو السكتور..."
                        : "Rechercher par nom, code ou secteur..."
                    }
                    className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 ps-9 pe-3 py-2 text-xs font-medium focus:border-[#0059b3] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Clients Debt List or Table */}
              {loadingClients ? (
                <div className="py-12 text-center text-xs text-zinc-500">
                  {isAr ? "جاري تحميل قائمة الكريدي القديم..." : "Chargement des anciennes créances..."}
                </div>
              ) : filteredEntries.length === 0 ? (
                <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center text-xs text-zinc-500">
                  {overdueFilter
                    ? isAr
                      ? "لا يوجد زبناء متأخرون عن السداد حالياً"
                      : "Aucun client en retard de paiement actuellement"
                    : clientSearch.trim()
                    ? isAr
                      ? "لا يوجد زبناء مطابقون للبحث برصيد كريدي قديم"
                      : "Aucun client trouvé avec un ancien crédit"
                    : isAr
                    ? "لا يوجد زبناء عليهم كريدي قديم (أكبر من الصفر) حالياً"
                    : "Aucun client avec ancien solde crédit > 0"}
                </div>
              ) : viewMode === "table" ? (
                <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xs overflow-x-auto">
                  <table className="w-full min-w-0 border-collapse text-xs">
                    <thead>
                      <tr className="bg-zinc-50 dark:bg-zinc-800/70 border-b border-zinc-200 dark:border-zinc-700">
                        <th className="px-2.5 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">
                          {isAr ? "الزبون" : "Client"}
                        </th>
                        <th className="px-2 py-2 text-end text-[10px] font-bold text-zinc-500 uppercase whitespace-nowrap">
                          {isAr ? "الكريدي القديم" : "Ancien Crédit"}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {filteredEntries.map(({ client: c, oldCreditBalance }) => (
                        <tr
                          key={c.id}
                          onClick={() => openClientPayment(c, oldCreditBalance)}
                          className="hover:bg-sky-50/70 dark:hover:bg-sky-950/30 cursor-pointer transition"
                        >
                          <td className="px-2.5 py-2.5 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                {c.name}
                              </span>
                              <VisitDelayBadge client={c} isAr={isAr} compact />
                            </div>
                            <p className="text-[10px] text-zinc-400 font-mono">
                              #{c.code}
                              {c.sector?.name ? ` • ${c.sector.name}` : ""}
                            </p>
                          </td>
                          <td className="px-2 py-2.5 text-end whitespace-nowrap">
                            <span className="font-mono font-black text-xs text-rose-700 dark:text-rose-400">
                              {formatAmount(oldCreditBalance)} DH
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredEntries.map(({ client: c, oldCreditBalance }) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => openClientPayment(c, oldCreditBalance)}
                      className="w-full rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 shadow-2xs flex items-center justify-between gap-2.5 text-start hover:border-[#0059b3] active:scale-[0.99] transition cursor-pointer"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-sm font-extrabold text-zinc-900 dark:text-zinc-100 truncate">
                            {c.name}
                          </p>
                          <VisitDelayBadge client={c} isAr={isAr} compact />
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-zinc-500 flex-wrap">
                          <span className="font-mono font-bold text-[#0059b3]">
                            #{c.code}
                          </span>
                          {c.sector?.name && (
                            <span className="inline-flex items-center gap-0.5 truncate">
                              <MapPin className="h-3 w-3 text-[#e66712] shrink-0" />
                              <span className="truncate">{c.sector.name}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-end">
                          <span className="block text-[10px] text-zinc-400 font-bold">
                            {isAr ? "كريدي قديم" : "Ancien Crédit"}
                          </span>
                          <span className="font-mono font-black text-sm text-rose-700 dark:text-rose-400">
                            {formatAmount(oldCreditBalance)} DH
                          </span>
                        </div>
                        {isAr ? (
                          <ChevronLeft className="h-4 w-4 text-zinc-400" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-zinc-400" />
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </main>
        </>
      )}

      {/* Thermal Receipt Modal for Quittance de Règlement */}
      {activeQuittance && (
        <ThermalReceipt
          open={showReceiptModal}
          onOpenChange={setShowReceiptModal}
          data={{
            invoiceNumber: activeQuittance.receiptNumber,
            header: "Central Danone *Depositaire Rif *",
            clientCode: activeQuittance.clientCode,
            clientName: activeQuittance.clientName,
            clientPhone: activeQuittance.clientPhone,
            items: [
              {
                code: "SOLDE-PREC",
                designation: isAr ? "الرصيد السابق" : "Ancien Solde Client",
                quantity: 1,
                unitPrice: activeQuittance.previousBalance,
                total: activeQuittance.previousBalance,
              },
              {
                code: "VERSEMENT",
                designation: isAr
                  ? `دفعة مستلمة (${activeQuittance.paymentMethod})`
                  : `Versement reçu (${activeQuittance.paymentMethod})`,
                quantity: 1,
                unitPrice: activeQuittance.paidAmount,
                total: activeQuittance.paidAmount,
              },
            ],
            totalArticles: 1,
            total: activeQuittance.previousBalance,
            discount: 0,
            paymentMethod: activeQuittance.checkNumber
              ? `${activeQuittance.paymentMethod} N°${activeQuittance.checkNumber}`
              : activeQuittance.paymentMethod,
            paymentAmount: activeQuittance.paidAmount,
            balanceDue: activeQuittance.newBalance,
            sellerCode: activeQuittance.sellerCode,
            sellerName: activeQuittance.sellerName,
            signature: activeQuittance.signature || null,
            date: new Date(activeQuittance.createdAt).toLocaleDateString("fr-FR", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            }),
            time: new Date(activeQuittance.createdAt).toLocaleTimeString("fr-FR", {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
              hour12: false,
            }),
            footer: isAr
              ? "وصل استلام دفعة — شكراً لثقتكم"
              : "Quittance de Règlement — Merci de votre confiance",
          }}
        />
      )}
    </div>
  );
}
