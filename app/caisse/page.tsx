"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  RefreshCw,
  Printer,
  Share2,
  CheckCircle2,
  CreditCard,
  Banknote,
  History,
  UserCheck,
  Search,
} from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import VisitDelayBadge from "@/components/common/VisitDelayBadge";
import { toast } from "sonner";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getFinancialMovements } from "@/lib/actions/sales";
import {
  getClientsByAgency,
  recordSellerEncaissement,
} from "@/lib/actions/clients";
import type { FinancialMovement, Client } from "@/lib/types/sales";
import { formatAmount, formatPhone } from "@/lib/utils";
import { getWhatsAppUrl } from "@/lib/whatsapp";
import { Button } from "@/components/ui/button";
import ThermalReceipt from "@/components/print/ThermalReceipt";
import SignaturePad from "@/components/common/SignaturePad";
import { safeLocalStorageSetItem } from '@/lib/safe-storage'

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

export default function CaissePage() {
  const router = useRouter();
  const { agency, seller, isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [activeTab, setActiveTab] = useState<"RECOUVREMENT" | "JOURNAL">(
    "RECOUVREMENT"
  );
  const [viewMode, toggleViewMode] = useViewMode("caisse_journal", "cards");

  // Clients & Recouvrement State
  const [clients, setClients] = useState<Client[]>([]);
  const [loadingClients, setLoadingClients] = useState(true);
  const [clientSearch, setClientSearch] = useState("");
  const [selectedClientId, setSelectedClientId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"ESPECE" | "CHEQ/EFF">(
    "ESPECE"
  );
  const [paidAmountStr, setPaidAmountStr] = useState("");
  const [checkNumber, setCheckNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Quittances & Receipt Modal State
  const [quittances, setQuittances] = useState<LocalQuittanceRecord[]>([]);
  const [activeQuittance, setActiveQuittance] =
    useState<LocalQuittanceRecord | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);

  // Financial Movements Journal State
  const [movements, setMovements] = useState<FinancialMovement[]>([]);
  const [loadingMovements, setLoadingMovements] = useState(true);
  const todayIso = useMemo(() => new Date().toISOString().split("T")[0], []);
  const monthStartIso = useMemo(() => `${todayIso.slice(0, 8)}01`, [todayIso]);
  const [startDate, setStartDate] = useState(monthStartIso);
  const [endDate, setEndDate] = useState(todayIso);

  const loadClients = useCallback(() => {
    setLoadingClients(true);
    getClientsByAgency(
      agency?.code || agency?.name || agency?.id,
      seller?.seller_code
    )
      .then((list) => {
        // Sort debtors (balance > 0) first
        const sorted = [...list].sort(
          (a, b) => (b.balance || 0) - (a.balance || 0)
        );
        setClients(sorted);
      })
      .catch(() => {})
      .finally(() => setLoadingClients(false));
  }, [agency?.id, agency?.code, agency?.name, seller?.seller_code]);

  useEffect(() => {
    loadClients();
    try {
      const raw = localStorage.getItem(STORAGE_KEY_QUITTANCES);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setQuittances(parsed);
      }
    } catch {}
  }, [loadClients]);

  const fetchMovements = useCallback(async () => {
    setLoadingMovements(true);
    try {
      const data = await getFinancialMovements(startDate, endDate);
      setMovements(data);
    } catch {
      toast.error(isAr ? "فشل تحميل الحركات" : "Erreur de chargement");
    } finally {
      setLoadingMovements(false);
    }
  }, [startDate, endDate, isAr]);

  useEffect(() => {
    fetchMovements();
  }, [fetchMovements]);

  const filteredClients = useMemo(() => {
    if (!clientSearch.trim()) return clients;
    const q = clientSearch.trim().toLowerCase();
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        (c.phone && c.phone.includes(q))
    );
  }, [clients, clientSearch]);

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) || null,
    [clients, selectedClientId]
  );

  const previousBalance = selectedClient?.balance || 0;
  const paidAmount = Math.max(0, parseFloat(paidAmountStr) || 0);
  const newBalance = Math.max(
    0,
    Math.round((previousBalance - paidAmount) * 100) / 100
  );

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
    if (!selectedClient) {
      toast.error(isAr ? "يرجى اختيار الزبون" : "Veuillez sélectionner un client");
      return;
    }
    if (paidAmount <= 0) {
      toast.error(
        isAr ? "يرجى إدخال المبلغ المستلم" : "Veuillez saisir le montant encaissé"
      );
      return;
    }
    if (paymentMethod === "CHEQ/EFF" && !checkNumber.trim()) {
      toast.error(
        isAr ? "يرجى إدخال رقم الشيك" : "Veuillez saisir le numéro du chèque"
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await recordSellerEncaissement({
        clientId: selectedClient.id,
        clientCode: selectedClient.code,
        amount: paidAmount,
        paymentMethod,
        checkNumber: paymentMethod === "CHEQ/EFF" ? checkNumber.trim() : null,
        notes: notes.trim() || null,
        sellerCode: seller?.seller_code || "105",
      });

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

      const updatedQuittances = [newQuittance, ...quittances].slice(0, 100);
      setQuittances(updatedQuittances);
      try {
        safeLocalStorageSetItem(
          STORAGE_KEY_QUITTANCES,
          JSON.stringify(updatedQuittances)
        );
      } catch {}

      // Update client balance in local state immediately
      setClients((prev) =>
        prev.map((c) =>
          c.id === selectedClient.id ? { ...c, balance: newBalance } : c
        )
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
    <div className="flex min-h-screen flex-col bg-zinc-100">
      <PdaHeader
        actions={
          activeTab === "JOURNAL" ? (
            <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
          ) : undefined
        }
        bottomBar={
          <div className="max-w-lg mx-auto w-full px-3 py-1.5 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("RECOUVREMENT")}
              className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeTab === "RECOUVREMENT"
                  ? "bg-white text-[#004a99] shadow-xs"
                  : "text-sky-100 hover:bg-white/10 hover:text-white"
              }`}
            >
              {isAr ? "💳 تحصيل دفعة زبون" : "💳 Encaissement Client"}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("JOURNAL")}
              className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeTab === "JOURNAL"
                  ? "bg-white text-[#004a99] shadow-xs"
                  : "text-sky-100 hover:bg-white/10 hover:text-white"
              }`}
            >
              {isAr
                ? `📜 سجل الوصولات (${quittances.length})`
                : `📜 Journal & Quittances (${quittances.length})`}
            </button>
          </div>
        }
      />

      <main className="flex-1 overflow-auto p-3.5">
        <div className="mx-auto max-w-lg space-y-4">
          {activeTab === "RECOUVREMENT" ? (
            <>
              <form
                onSubmit={handleConfirmEncaissement}
                className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs space-y-4"
              >
                {/* Search & Select Client */}
                <div className="space-y-2">
                  <label className="flex items-center justify-between text-xs font-bold text-zinc-700">
                    <span>{isAr ? "اختيار الزبون:" : "Sélectionner le Client :"}</span>
                    <span className="text-[11px] text-emerald-700 font-normal">
                      {isAr
                        ? `${clients.filter((c) => (c.balance || 0) > 0).length} زبون مدين`
                        : `${clients.filter((c) => (c.balance || 0) > 0).length} clients débiteurs`}
                    </span>
                  </label>

                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      placeholder={
                        isAr
                          ? "بحث باسم الزبون أو الكود..."
                          : "Rechercher par nom ou code..."
                      }
                      className="w-full rounded-xl border border-zinc-200 bg-zinc-50 pl-8 pr-3 py-2 text-xs focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <select
                    value={selectedClientId}
                    onChange={(e) => {
                      setSelectedClientId(e.target.value);
                      const found = clients.find((c) => c.id === e.target.value);
                      if (found && (found.balance || 0) > 0) {
                        setPaidAmountStr(String(found.balance));
                      } else {
                        setPaidAmountStr("");
                      }
                    }}
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm font-semibold focus:border-blue-600 focus:outline-none"
                    required
                  >
                    <option value="">
                      {loadingClients
                        ? isAr
                          ? "جاري تحميل الزبائن..."
                          : "Chargement..."
                        : isAr
                        ? "-- اختر الزبون --"
                        : "-- Choisir un client --"}
                    </option>
                    {filteredClients.map((c) => (
                      <option key={c.id} value={c.id}>
                        #{c.code} — {c.name} ({formatAmount(c.balance || 0)} DH)
                      </option>
                    ))}
                  </select>
                </div>

                {/* Client Statement Summary Card (Relevé de Compte) */}
                {selectedClient && (
                  <div className="rounded-xl border border-blue-200 bg-gradient-to-br from-blue-50/80 to-indigo-50/50 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between border-b border-blue-200/60 pb-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <UserCheck className="h-4 w-4 text-blue-700" />
                        <span className="text-xs font-bold text-blue-950">
                          {selectedClient.name} (#{selectedClient.code})
                        </span>
                        <VisitDelayBadge client={selectedClient} isAr={isAr} compact />
                      </div>
                      <span className="text-[11px] font-mono text-zinc-500">
                        {formatPhone(selectedClient.phone)}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center font-mono">
                      <div className="rounded-lg bg-white p-2 border border-zinc-200/80">
                        <span className="text-[10px] font-sans text-zinc-400 block">
                          {isAr ? "الرصيد السابق" : "Ancien Solde"}
                        </span>
                        <span className="text-sm font-black text-rose-700">
                          {formatAmount(previousBalance)}
                        </span>
                      </div>
                      <div className="rounded-lg bg-white p-2 border border-emerald-200">
                        <span className="text-[10px] font-sans text-zinc-400 block">
                          {isAr ? "المؤدى اليوم" : "Montant Versé"}
                        </span>
                        <span className="text-sm font-black text-emerald-700">
                          -{formatAmount(paidAmount)}
                        </span>
                      </div>
                      <div className="rounded-lg bg-white p-2 border border-blue-200">
                        <span className="text-[10px] font-sans text-zinc-400 block">
                          {isAr ? "الرصيد الجديد" : "Nouveau Solde"}
                        </span>
                        <span className="text-sm font-black text-blue-800">
                          {formatAmount(newBalance)}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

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
                      <CreditCard className="h-4 w-4 text-blue-600" />
                      <span>{isAr ? "شيك / كمبيالة" : "Chèque / Effet"}</span>
                    </button>
                  </div>
                </div>

                {paymentMethod === "CHEQ/EFF" && (
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-zinc-700">
                      {isAr ? "رقم الشيك / الكمبيالة:" : "N° Chèque / Effet :"}
                    </label>
                    <input
                      type="text"
                      value={checkNumber}
                      onChange={(e) => setCheckNumber(e.target.value)}
                      placeholder={isAr ? "أدخل رقم الشيك..." : "N° de chèque..."}
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-mono focus:outline-none"
                      required
                    />
                  </div>
                )}

                {/* Paid Amount Input + Quick Presets */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-zinc-700">
                      {isAr
                        ? "المبلغ المستلم (بالدرهم DH):"
                        : "Montant Encaissé (DH) :"}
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
                          className="px-2 py-0.5 rounded bg-zinc-100 hover:bg-zinc-200 text-[11px] font-bold text-zinc-700"
                        >
                          50%
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaidAmountStr(String(previousBalance))}
                          className="px-2 py-0.5 rounded bg-emerald-100 hover:bg-emerald-200 text-[11px] font-bold text-emerald-800"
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
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-lg font-mono font-black text-emerald-700 focus:border-emerald-600 focus:outline-none"
                    required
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

                {/* Submit & Print Quittance Button */}
                <Button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2"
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
              </form>
            </>
          ) : (
            /* TAB 2: JOURNAL DES QUITTANCES & MOUVEMENTS */
            <div className="space-y-4">
              {/* Recent Quittances */}
              <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <h2 className="text-xs font-bold text-zinc-900">
                      {isAr
                        ? "وصولات التحصيل المسجلة (Quittances Clients)"
                        : "Quittances d'Encaissement Clients"}
                    </h2>
                  </div>
                  <span className="text-xs font-mono font-bold text-emerald-700">
                    {formatAmount(
                      quittances.reduce((s, q) => s + q.paidAmount, 0)
                    )}{" "}
                    DH
                  </span>
                </div>

                {quittances.length === 0 ? (
                  <p className="py-6 text-center text-xs text-zinc-400">
                    {isAr
                      ? "لا توجد وصولات تحصيل مسجلة بعد"
                      : "Aucune quittance enregistrée"}
                  </p>
                ) : viewMode === "table" ? (
                  <div className="overflow-x-auto max-h-80 rounded-xl border border-zinc-200">
                    <table className="w-full min-w-0 border-collapse text-xs">
                      <thead>
                        <tr className="bg-zinc-50 border-b border-zinc-200">
                          <th className="px-2 py-1.5 text-start text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الزبون / الوصل" : "Client"}</th>
                          <th className="px-2 py-1.5 text-end text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "المبلغ" : "Payé"}</th>
                          <th className="px-2 py-1.5 text-end text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "المتبقي" : "Reste"}</th>
                          <th className="px-1.5 py-1.5 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "طباعة" : "Act."}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100">
                        {quittances.map((q) => (
                          <tr key={q.id} className="hover:bg-zinc-50/70">
                            <td className="px-2 py-1.5 max-w-[130px]">
                              <p className="font-bold text-zinc-900 truncate">{q.clientName}</p>
                              <p className="text-[10px] font-mono text-zinc-400">{q.receiptNumber}</p>
                            </td>
                            <td className="px-2 py-1.5 text-end font-mono font-extrabold text-emerald-700 whitespace-nowrap">
                              +{formatAmount(q.paidAmount)}
                            </td>
                            <td className="px-2 py-1.5 text-end font-mono text-zinc-600 whitespace-nowrap">
                              {formatAmount(q.newBalance)}
                            </td>
                            <td className="px-1.5 py-1.5 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveQuittance(q);
                                  setShowReceiptModal(true);
                                }}
                                className="p-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 cursor-pointer"
                                title={isAr ? "طباعة الوصل" : "Imprimer Quittance"}
                              >
                                <Printer className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-100 max-h-80 overflow-y-auto">
                    {quittances.map((q) => (
                      <div
                        key={q.id}
                        className="py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-zinc-900 truncate">
                            {q.clientName}{" "}
                            <span className="font-mono text-zinc-400">
                              (#{q.clientCode})
                            </span>
                          </p>
                          <p className="text-[11px] text-zinc-500 font-mono">
                            {q.receiptNumber} •{" "}
                            {isAr ? "الرصيد المتبقي:" : "Reste:"}{" "}
                            {formatAmount(q.newBalance)} DH
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono font-black text-emerald-700 mr-1">
                            +{formatAmount(q.paidAmount)} DH
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveQuittance(q);
                              setShowReceiptModal(true);
                            }}
                            className="p-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700"
                            title={isAr ? "طباعة الوصل" : "Imprimer Quittance"}
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const msg = buildQuittanceWhatsAppMessage(q);
                              window.open(
                                getWhatsAppUrl(q.clientPhone, msg),
                                "_blank"
                              );
                            }}
                            className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
                            title={isAr ? "إرسال عبر واتساب" : "Partager via WhatsApp"}
                          >
                            <Share2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Financial Movements Filter & List */}
              <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <History className="h-4 w-4 text-blue-600" />
                    <h2 className="text-xs font-bold text-zinc-900">
                      {isAr ? "سجل حركات الصندوق" : "Mouvements de Caisse"}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={fetchMovements}
                    className="p-1.5 rounded-full hover:bg-zinc-100 text-blue-600"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="h-8 flex-1 rounded-lg border border-zinc-200 px-2 text-xs font-mono"
                  />
                  <span className="text-xs text-zinc-400">→</span>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="h-8 flex-1 rounded-lg border border-zinc-200 px-2 text-xs font-mono"
                  />
                </div>

                {loadingMovements ? (
                  <p className="py-6 text-center text-xs text-zinc-400">
                    {isAr ? "جاري التحميل..." : "Chargement..."}
                  </p>
                ) : movements.length === 0 ? (
                  <p className="py-6 text-center text-xs text-zinc-400">
                    {isAr ? "لا توجد حركات في هذه الفترة" : "Aucun mouvement trouvé"}
                  </p>
                ) : viewMode === "table" ? (
                  <div className="overflow-x-auto max-h-64 rounded-xl border border-zinc-200">
                    <table className="w-full min-w-0 border-collapse text-xs">
                      <thead>
                        <tr className="bg-zinc-50 border-b border-zinc-200">
                          <th className="px-2 py-1.5 text-start text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الوصف" : "Libellé"}</th>
                          <th className="px-1.5 py-1.5 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "التاريخ" : "Date"}</th>
                          <th className="px-2 py-1.5 text-end text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "المبلغ" : "Montant"}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100">
                        {movements.map((m) => (
                          <tr key={m.id} className="hover:bg-zinc-50/70">
                            <td className="px-2 py-1.5 max-w-[160px] truncate font-bold text-zinc-800">
                              {m.description ?? m.type.toUpperCase()}
                            </td>
                            <td className="px-1.5 py-1.5 text-center font-mono text-[10px] text-zinc-500 whitespace-nowrap">
                              {new Date(m.date).toLocaleDateString("fr-FR")}
                            </td>
                            <td className="px-2 py-1.5 text-end font-mono font-bold text-zinc-900 whitespace-nowrap">
                              {formatAmount(m.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-100 max-h-64 overflow-y-auto">
                    {movements.map((m) => (
                      <div key={m.id} className="py-2 text-xs">
                        <div className="flex items-center justify-between font-bold text-zinc-800">
                          <span>{m.description ?? m.type.toUpperCase()}</span>
                          <span className="font-mono">
                            {formatAmount(m.amount)} DH
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-zinc-400 mt-0.5 font-mono">
                          <span>
                            {new Date(m.date).toLocaleDateString("fr-FR")}
                          </span>
                          <span>Solde: {formatAmount(m.solde ?? 0)} DH</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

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
            date: new Date(activeQuittance.createdAt).toLocaleDateString(
              "fr-FR",
              {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
              }
            ),
            time: new Date(activeQuittance.createdAt).toLocaleTimeString(
              "fr-FR",
              {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
                hour12: false,
              }
            ),
            footer: isAr
              ? "وصل استلام دفعة — شكراً لثقتكم"
              : "Quittance de Règlement — Merci de votre confiance",
          }}
        />
      )}
    </div>
  );
}
