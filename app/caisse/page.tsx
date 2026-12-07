"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  RefreshCw,
  Printer,
  Share2,
  CheckCircle2,
  CreditCard,
  Banknote,
  History,
  Wallet,
} from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { toast } from "sonner";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getFinancialMovements } from "@/lib/actions/sales";
import type { FinancialMovement } from "@/lib/types/sales";
import { formatAmount } from "@/lib/utils";
import { getWhatsAppUrl } from "@/lib/whatsapp";
import ThermalReceipt from "@/components/print/ThermalReceipt";
import WhatsAppIcon from "@/components/common/WhatsAppIcon";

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

export default function CaisseTreasuryPage() {
  const { isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [viewMode, toggleViewMode] = useViewMode("caisse_journal", "cards");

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

  const loadQuittances = useCallback(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_QUITTANCES);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setQuittances(parsed);
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadQuittances();
  }, [loadQuittances]);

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
    if (isAuthenticated) void fetchMovements();
  }, [isAuthenticated, fetchMovements]);

  const cashTotal = useMemo(
    () =>
      quittances
        .filter((q) => q.paymentMethod === "ESPECE")
        .reduce((s, q) => s + Number(q.paidAmount || 0), 0),
    [quittances]
  );

  const chequeTotal = useMemo(
    () =>
      quittances
        .filter((q) => q.paymentMethod !== "ESPECE")
        .reduce((s, q) => s + Number(q.paidAmount || 0), 0),
    [quittances]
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

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-zinc-100 dark:bg-[#090d16]">
      <PdaHeader
        title={isAr ? "الخزينة المالية" : "Trésorerie & Caisse"}
        subtitle={
          isAr
            ? `${quittances.length} وصل • ${movements.length} حركة صندوق`
            : `${quittances.length} quittances • ${movements.length} mouvements`
        }
        code="CAISSE"
        backHref="/"
        maxWidthClass="max-w-lg"
        actions={
          <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
        }
      />

      <main className="flex-1 overflow-auto p-3.5">
        <div className="mx-auto max-w-lg space-y-4">
          {/* Treasury KPIs */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-zinc-900 p-3 shadow-2xs">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                <Banknote className="h-4 w-4 shrink-0" />
                <span>{isAr ? "تحصيل نقدي" : "Espèces"}</span>
              </div>
              <p className="text-lg font-black font-mono text-zinc-900 dark:text-zinc-100 mt-1">
                {formatAmount(cashTotal)} DH
              </p>
            </div>
            <div className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-zinc-900 p-3 shadow-2xs">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-blue-700 dark:text-blue-400">
                <CreditCard className="h-4 w-4 shrink-0" />
                <span>{isAr ? "شيكات / كمبيالات" : "Chèques / Effets"}</span>
              </div>
              <p className="text-lg font-black font-mono text-zinc-900 dark:text-zinc-100 mt-1">
                {formatAmount(chequeTotal)} DH
              </p>
            </div>
          </div>

          <Link
            href="/caisse/collection"
            className="w-full rounded-xl bg-[#0059b3] hover:bg-[#004a99] text-white font-bold py-2.5 px-3 text-xs flex items-center justify-center gap-2 shadow-xs"
          >
            <Wallet className="h-4 w-4" />
            <span>{isAr ? "فتح شاشة تحصيل الكريدي (قائمة الزبناء)" : "Ouvrir Recouvrement des Crédits"}</span>
          </Link>

          {/* Recent Quittances */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <h2 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  {isAr
                    ? "وصولات التحصيل المسجلة (Quittances Clients)"
                    : "Quittances d'Encaissement Clients"}
                </h2>
              </div>
              <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400">
                {formatAmount(quittances.reduce((s, q) => s + q.paidAmount, 0))} DH
              </span>
            </div>

            {quittances.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-400">
                {isAr
                  ? "لا توجد وصولات تحصيل مسجلة بعد"
                  : "Aucune quittance enregistrée"}
              </p>
            ) : viewMode === "table" ? (
              <div className="overflow-x-auto max-h-80 rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full min-w-0 border-collapse text-xs">
                  <thead>
                    <tr className="bg-zinc-50 dark:bg-zinc-800 border-b border-zinc-200 dark:border-zinc-700">
                      <th className="px-2 py-1.5 text-start text-[10px] font-bold text-zinc-500 uppercase">
                        {isAr ? "الزبون / الوصل" : "Client"}
                      </th>
                      <th className="px-2 py-1.5 text-end text-[10px] font-bold text-zinc-500 uppercase">
                        {isAr ? "المبلغ" : "Payé"}
                      </th>
                      <th className="px-2 py-1.5 text-end text-[10px] font-bold text-zinc-500 uppercase">
                        {isAr ? "المتبقي" : "Reste"}
                      </th>
                      <th className="px-1.5 py-1.5 text-center text-[10px] font-bold text-zinc-500 uppercase">
                        {isAr ? "طباعة" : "Act."}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {quittances.map((q) => (
                      <tr key={q.id} className="hover:bg-zinc-50/70">
                        <td className="px-2 py-1.5 max-w-[130px]">
                          <p className="font-bold text-zinc-900 dark:text-zinc-100 truncate">
                            {q.clientName}
                          </p>
                          <p className="text-[10px] font-mono text-zinc-400">
                            {q.receiptNumber}
                          </p>
                        </td>
                        <td className="px-2 py-1.5 text-end font-mono font-extrabold text-emerald-700 whitespace-nowrap">
                          +{formatAmount(q.paidAmount)}
                        </td>
                        <td className="px-2 py-1.5 text-end font-mono text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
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
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-80 overflow-y-auto">
                {quittances.map((q) => (
                  <div
                    key={q.id}
                    className="py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-zinc-900 dark:text-zinc-100 truncate">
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
                      <span className="font-mono font-black text-emerald-700 me-1">
                        +{formatAmount(q.paidAmount)} DH
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveQuittance(q);
                          setShowReceiptModal(true);
                        }}
                        className="p-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 cursor-pointer"
                        title={isAr ? "طباعة الوصل" : "Imprimer Quittance"}
                      >
                        <Printer className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const msg = buildQuittanceWhatsAppMessage(q);
                          window.open(getWhatsAppUrl(q.clientPhone, msg), "_blank");
                        }}
                        className="p-1.5 rounded-lg bg-[#25D366]/15 hover:bg-[#25D366]/25 text-[#25D366] cursor-pointer"
                        title={isAr ? "إرسال عبر واتساب" : "Partager via WhatsApp"}
                      >
                        <WhatsAppIcon className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Financial Movements Filter & List */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-blue-600" />
                <h2 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  {isAr ? "سجل حركات الصندوق" : "Mouvements de Caisse"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  loadQuittances();
                  void fetchMovements();
                }}
                className="p-1.5 rounded-full hover:bg-zinc-100 text-blue-600 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingMovements ? "animate-spin" : ""}`} />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-8 flex-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2 text-xs font-mono"
              />
              <span className="text-xs text-zinc-400">→</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-8 flex-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2 text-xs font-mono"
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
              <div className="overflow-x-auto max-h-64 rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full min-w-0 border-collapse text-xs">
                  <thead>
                    <tr className="bg-zinc-50 dark:bg-zinc-800 border-b border-zinc-200 dark:border-zinc-700">
                      <th className="px-2 py-1.5 text-start text-[10px] font-bold text-zinc-500 uppercase">
                        {isAr ? "الوصف" : "Libellé"}
                      </th>
                      <th className="px-1.5 py-1.5 text-center text-[10px] font-bold text-zinc-500 uppercase">
                        {isAr ? "التاريخ" : "Date"}
                      </th>
                      <th className="px-2 py-1.5 text-end text-[10px] font-bold text-zinc-500 uppercase">
                        {isAr ? "المبلغ" : "Montant"}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {movements.map((m) => (
                      <tr key={m.id} className="hover:bg-zinc-50/70">
                        <td className="px-2 py-1.5 max-w-[160px] truncate font-bold text-zinc-800 dark:text-zinc-200">
                          {m.description ?? m.type.toUpperCase()}
                        </td>
                        <td className="px-1.5 py-1.5 text-center font-mono text-[10px] text-zinc-500 whitespace-nowrap">
                          {new Date(m.date).toLocaleDateString("fr-FR")}
                        </td>
                        <td className="px-2 py-1.5 text-end font-mono font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                          {formatAmount(m.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-64 overflow-y-auto">
                {movements.map((m) => (
                  <div key={m.id} className="py-2 text-xs">
                    <div className="flex items-center justify-between font-bold text-zinc-800 dark:text-zinc-200">
                      <span>{m.description ?? m.type.toUpperCase()}</span>
                      <span className="font-mono">{formatAmount(m.amount)} DH</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-zinc-400 mt-0.5 font-mono">
                      <span>{new Date(m.date).toLocaleDateString("fr-FR")}</span>
                      <span>Solde: {formatAmount(m.solde ?? 0)} DH</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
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
