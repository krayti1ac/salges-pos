"use client";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  RefreshCw,
  AlertTriangle,
  ShieldAlert,
  CheckCircle2,
  Calendar,
  Lock,
  History,
} from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { toast } from "sonner";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import {
  getClientsForSelect,
  getProductsForSelect,
  createExchange,
} from "@/lib/actions/operations";
import { formatAmount } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import SupervisorOverrideModal from "@/components/credit/SupervisorOverrideModal";
import ReturnPolicyBanner from "@/components/returns/ReturnPolicyBanner";
import { safeLocalStorageSetItem } from '@/lib/safe-storage'
import {
  DEFAULT_RETURN_POLICY,
  RETURN_POLICY_CACHE_KEY,
  evaluateReturnRequest,
  getEffectiveSellerDailyCap,
  normalizeReturnPolicy,
  type ReturnMetricsContext,
  type ReturnPolicyConfig,
} from "@/lib/return-policy";

type Client = {
  id: string;
  code: string;
  name: string;
  balance?: number;
};

type Product = {
  id: string;
  code: string;
  designation: string;
  pu: number;
};

interface LocalExchangeLogItem {
  id: string;
  dateIso: string;
  dateKey: string;
  sellerCode: string;
  clientCode: string;
  clientName: string;
  returnedCode: string;
  returnedName: string;
  returnedQty: number;
  replacementCode: string;
  replacementName: string;
  replacementQty: number;
  valueDH: number;
  reason: string;
  dlcDate?: string;
}

const DAILY_CHANGE_QUOTA_DH = 300; // Plafond journalier par défaut (300 DH)
const STORAGE_KEY_EXCHANGES = "salges_daily_exchanges_v1";
const POS_REMARQUES_CACHE_KEY = "salges_pos_remarques_cache";

const DANONE_AVARIE_REASONS = [
  {
    id: "DLC / Périmé",
    labelAr: "انتهاء تاريخ الصلاحية (DLC / Périmé)",
    labelFr: "DLC dépassée / Produit périmé",
  },
  {
    id: "Gonflage / Bombage",
    labelAr: "انتفاخ العلبة (Gonflage / Bombage)",
    labelFr: "Gonflage / Bombage du pot",
  },
  {
    id: "Casse Transport",
    labelAr: "كسر أو تلف أثناء النقل (Casse)",
    labelFr: "Casse / Écrasement transport",
  },
  {
    id: "Défaut Opercule",
    labelAr: "عيب في الغطاء أو تسرب (Opercule / Fuite)",
    labelFr: "Défaut d'opercule / Fuite",
  },
  {
    id: "Chaîne de Froid",
    labelAr: "مشكلة برودة / تكتل (Chaîne de froid)",
    labelFr: "Rupture chaîne de froid / Caillage",
  },
];

export default function ExchangesPage() {
  const router = useRouter();
  const { agency, seller, isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [clients, setClients] = useState<Client[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [viewMode, toggleViewMode] = useViewMode("exchanges", "cards");

  const [clientId, setClientId] = useState("");
  const [returnedProductId, setReturnedProductId] = useState("");
  const [returnedQty, setReturnedQty] = useState(1);
  const [isIdenticalExchange, setIsIdenticalExchange] = useState(true);
  const [replacementProductId, setReplacementProductId] = useState("");
  const [replacementQty, setReplacementQty] = useState(1);
  const [reason, setReason] = useState(DANONE_AVARIE_REASONS[0].id);
  const [avarieReasons, setAvarieReasons] = useState(DANONE_AVARIE_REASONS);
  const [dlcDate, setDlcDate] = useState("");

  useEffect(() => {
    const mergeReasons = (motifs: unknown[]) => {
      const list = [...DANONE_AVARIE_REASONS];
      const seen = new Set(list.map((r) => r.id.toLowerCase()));
      for (const m of motifs) {
        const label = String(m || "").trim();
        if (!label || seen.has(label.toLowerCase())) continue;
        seen.add(label.toLowerCase());
        list.push({ id: label, labelAr: label, labelFr: label });
      }
      setAvarieReasons(list);
    };

    try {
      const cached = localStorage.getItem(POS_REMARQUES_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed?.motifsAvaries)) mergeReasons(parsed.motifsAvaries);
      }
    } catch {
      // ignore
    }

    fetch("/api/sync-remarques")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success && Array.isArray(data.motifsAvaries)) {
          safeLocalStorageSetItem(POS_REMARQUES_CACHE_KEY, JSON.stringify({ motifsAvaries: data.motifsAvaries }));
          mergeReasons(data.motifsAvaries);
        }
      })
      .catch(() => {});
  }, []);

  // Daily Quota & Return Policy State (Rules 1..5 synced from Desktop)
  const [todayLogs, setTodayLogs] = useState<LocalExchangeLogItem[]>([]);
  const [quotaUnlockedBySupervisor, setQuotaUnlockedBySupervisor] = useState(false);
  const [showSupervisorModal, setShowSupervisorModal] = useState(false);
  const [returnPolicy, setReturnPolicy] = useState<ReturnPolicyConfig>(DEFAULT_RETURN_POLICY);
  const [returnContext, setReturnContext] = useState<ReturnMetricsContext>({
    clientTotalSalesDH: 0,
    clientTotalReturnsDH: 0,
    clientMonthlyReturnsDH: 0,
    sellerDailyReturnsDH: 0,
  });

  useEffect(() => {
    try {
      const cached = localStorage.getItem(RETURN_POLICY_CACHE_KEY);
      if (cached) setReturnPolicy(normalizeReturnPolicy(JSON.parse(cached)));
    } catch {
      // ignore
    }
  }, []);

  const todayKey = useMemo(() => new Date().toISOString().split("T")[0], []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_EXCHANGES);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setTodayLogs(
            parsed.filter(
              (item: LocalExchangeLogItem) =>
                item.dateKey === todayKey &&
                (!seller?.seller_code || item.sellerCode === seller.seller_code)
            )
          );
        }
      }
    } catch {
      // ignore
    }
  }, [todayKey, seller?.seller_code]);

  useEffect(() => {
    Promise.all([
      getClientsForSelect(
        agency?.code || agency?.name || agency?.id,
        seller?.seller_code
      ),
      getProductsForSelect(),
    ])
      .then(([clientsData, productsData]) => {
        setClients(clientsData);
        setProducts(productsData);
      })
      .catch(() =>
        toast.error(isAr ? "فشل تحميل البيانات" : "Erreur de chargement")
      )
      .finally(() => setLoading(false));
  }, [agency?.id, agency?.code, agency?.name, seller?.seller_code, isAr]);

  // Keep replacement product synced when 1:1 Identical Exchange is checked
  useEffect(() => {
    if (isIdenticalExchange) {
      setReplacementProductId(returnedProductId);
      setReplacementQty(returnedQty);
    }
  }, [isIdenticalExchange, returnedProductId, returnedQty]);

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === clientId),
    [clients, clientId]
  );

  useEffect(() => {
    let cancelled = false;
    const qs = new URLSearchParams();
    if (clientId) qs.set("clientId", clientId);
    if (selectedClient?.code) qs.set("clientCode", selectedClient.code);
    if (seller?.seller_code) qs.set("sellerCode", seller.seller_code);
    if (seller?.id) qs.set("sellerId", seller.id);

    fetch(`/api/return-policy?${qs.toString()}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled || !json) return;
        if (json.policy) {
          const norm = normalizeReturnPolicy(json.policy);
          setReturnPolicy(norm);
          safeLocalStorageSetItem(RETURN_POLICY_CACHE_KEY, JSON.stringify(norm));
        }
        if (json.context) setReturnContext(json.context);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [clientId, selectedClient?.code, seller?.seller_code, seller?.id]);
  const returnedProduct = useMemo(
    () => products.find((p) => p.id === returnedProductId),
    [products, returnedProductId]
  );
  const replacementProduct = useMemo(
    () => products.find((p) => p.id === replacementProductId),
    [products, replacementProductId]
  );

  // Financial Valuation & Quota Calculation
  const currentReturnValueDH = useMemo(
    () => (returnedProduct ? returnedProduct.pu * returnedQty : 0),
    [returnedProduct, returnedQty]
  );
  const currentReplacementValueDH = useMemo(
    () => (replacementProduct ? replacementProduct.pu * replacementQty : 0),
    [replacementProduct, replacementQty]
  );

  const localConsumedTodayDH = useMemo(
    () => todayLogs.reduce((sum, item) => sum + item.valueDH, 0),
    [todayLogs]
  );

  const effectiveSellerCapDH = useMemo(
    () =>
      getEffectiveSellerDailyCap(returnPolicy, seller?.seller_code).dailyCapDH ||
      DAILY_CHANGE_QUOTA_DH,
    [returnPolicy, seller?.seller_code]
  );

  const consumedTodayDH = Math.max(
    localConsumedTodayDH,
    returnContext.sellerDailyReturnsDH
  );

  const returnEvaluation = useMemo(
    () =>
      evaluateReturnRequest({
        policy: returnPolicy,
        clientId: clientId || null,
        clientCode: selectedClient?.code || null,
        sellerCode: seller?.seller_code || null,
        pendingReturnAmountDH: currentReturnValueDH,
        items: returnedProduct
          ? [
              {
                code: returnedProduct.code,
                designation: returnedProduct.designation,
                quantity: returnedQty,
                amountDH: currentReturnValueDH,
              },
            ]
          : [],
        context: {
          ...returnContext,
          sellerDailyReturnsDH: consumedTodayDH,
        },
      }),
    [
      returnPolicy,
      clientId,
      selectedClient?.code,
      seller?.seller_code,
      currentReturnValueDH,
      returnedProduct,
      returnedQty,
      returnContext,
      consumedTodayDH,
    ]
  );

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }
  const projectedTotalDH = consumedTodayDH + currentReturnValueDH;
  const quotaUsagePercent = Math.min(
    100,
    effectiveSellerCapDH > 0
      ? Math.round((consumedTodayDH / effectiveSellerCapDH) * 100)
      : 0
  );
  const isQuotaExceeded =
    currentReturnValueDH > 0 && projectedTotalDH > effectiveSellerCapDH;

  const executeExchange = async () => {
    if (!selectedClient || !returnedProduct || !replacementProduct) return;
    setSubmitting(true);
    try {
      const fullReason = dlcDate
        ? `${reason} (DLC: ${dlcDate})`
        : reason || "DLC / Périmé";

      const result = await createExchange({
        clientId,
        clientCode: selectedClient.code,
        returnedProductId,
        returnedProductCode: returnedProduct.code,
        returnedProductName: returnedProduct.designation,
        returnedQty,
        replacementProductId,
        replacementQty,
        returnValueDH: currentReturnValueDH,
        reason: fullReason,
        sellerId: seller?.id,
      });

      if (result.success) {
        const newLog: LocalExchangeLogItem = {
          id: `ech-${Date.now()}`,
          dateIso: new Date().toISOString(),
          dateKey: todayKey,
          sellerCode: seller?.seller_code || "105",
          clientCode: selectedClient.code,
          clientName: selectedClient.name,
          returnedCode: returnedProduct.code,
          returnedName: returnedProduct.designation,
          returnedQty,
          replacementCode: replacementProduct.code,
          replacementName: replacementProduct.designation,
          replacementQty,
          valueDH: currentReturnValueDH,
          reason,
          dlcDate: dlcDate || undefined,
        };

        const updatedToday = [newLog, ...todayLogs];
        setTodayLogs(updatedToday);
        try {
          const existingRaw = localStorage.getItem(STORAGE_KEY_EXCHANGES);
          const existingList = existingRaw ? JSON.parse(existingRaw) : [];
          safeLocalStorageSetItem(
            STORAGE_KEY_EXCHANGES,
            JSON.stringify([newLog, ...existingList].slice(0, 150))
          );
        } catch {}

        // Send Telegram alert if quota was exceeded
        if (projectedTotalDH > DAILY_CHANGE_QUOTA_DH) {
          fetch("/api/telegram/alert", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: `⚠️ Dépassement Quota Change / Avaries — ${
                seller?.full_name || seller?.seller_code || "Vendeur"
              }`,
              type: "QUOTA_CHANGE_AVARIE",
              severity: "warning",
              agency: agency?.name || agency?.code || "-",
              user: seller?.full_name || seller?.seller_code || "-",
              message: `Client: ${selectedClient.name} (#${selectedClient.code})\nProduit repris: ${returnedProduct.designation} x${returnedQty} (${formatAmount(currentReturnValueDH)} DH)\nMotif: ${fullReason}\nCumul Change Jour: ${formatAmount(projectedTotalDH)} DH / Plafond: ${formatAmount(DAILY_CHANGE_QUOTA_DH)} DH`,
            }),
          }).catch(() => {});
        }

        toast.success(
          isAr
            ? `تم تسجيل التبديل بنجاح (${formatAmount(currentReturnValueDH)} DH)`
            : `Change validé avec succès (${formatAmount(currentReturnValueDH)} DH)`
        );
        setReturnedProductId("");
        setReturnedQty(1);
        setReplacementProductId("");
        setReplacementQty(1);
        setDlcDate("");
        setQuotaUnlockedBySupervisor(false);
      } else {
        toast.error(
          result.error || (isAr ? "فشل تسجيل التبديل" : "Échec de l'opération")
        );
      }
    } catch {
      toast.error(isAr ? "فشل تسجيل التبديل" : "Échec de l'opération");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId) {
      toast.error(isAr ? "يرجى اختيار الزبون" : "Veuillez choisir un client");
      return;
    }
    if (!returnedProductId) {
      toast.error(
        isAr
          ? "يرجى اختيار المنتج المرتجع"
          : "Veuillez choisir le produit retourné"
      );
      return;
    }
    if (!replacementProductId) {
      toast.error(
        isAr
          ? "يرجى اختيار المنتج البديل"
          : "Veuillez choisir le produit de remplacement"
      );
      return;
    }
    if (returnedQty <= 0 || replacementQty <= 0) {
      toast.error(
        isAr
          ? "الكميات يجب أن تكون أكبر من صفر"
          : "Les quantités doivent être supérieures à 0"
      );
      return;
    }

    if (!returnEvaluation.allowed) {
      toast.error(
        returnEvaluation.violations
          .map((v) => (isAr ? v.messageAr : v.messageFr))
          .join(" — ")
      );
      return;
    }

    if (isQuotaExceeded && !quotaUnlockedBySupervisor) {
      setShowSupervisorModal(true);
      return;
    }

    await executeExchange();
  };

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]">
      <PdaHeader
        actions={<ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />}
      />

      <main className="flex-1 overflow-auto p-3.5">
        <div className="mx-auto max-w-lg space-y-4">
          {/* Live Return Policy Status (Rules 1..5 synced from Desktop) */}
          <ReturnPolicyBanner evaluation={returnEvaluation} />

          {/* Daily Change Quota Gauge Card */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert
                  className={`h-4 w-4 ${
                    consumedTodayDH >= effectiveSellerCapDH
                      ? "text-rose-600"
                      : consumedTodayDH >= effectiveSellerCapDH * 0.7
                      ? "text-amber-600"
                      : "text-emerald-600"
                  }`}
                />
                <span className="text-xs font-bold text-zinc-800">
                  {isAr
                    ? "سقف التبديل اليومي المسموح به (Quota Change)"
                    : "Plafond Change Journalier Autorisé"}
                </span>
              </div>
              <span className="font-mono text-xs font-black text-zinc-900">
                {formatAmount(consumedTodayDH)} / {formatAmount(effectiveSellerCapDH)} DH
              </span>
            </div>

            <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-100">
              <div
                className={`h-full transition-all duration-300 ${
                  quotaUsagePercent >= 100
                    ? "bg-rose-600"
                    : quotaUsagePercent >= 70
                    ? "bg-amber-500"
                    : "bg-emerald-600"
                }`}
                style={{ width: `${quotaUsagePercent}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] text-zinc-500">
              <span>
                {isAr
                  ? `عمليات التبديل اليوم: ${todayLogs.length}`
                  : `Échanges du jour: ${todayLogs.length}`}
              </span>
              <span className="font-semibold">
                {isAr
                  ? `المتبقي المسموح: ${formatAmount(
                      Math.max(0, effectiveSellerCapDH - consumedTodayDH)
                    )} DH`
                  : `Reste autorisé: ${formatAmount(
                      Math.max(0, effectiveSellerCapDH - consumedTodayDH)
                    )} DH`}
              </span>
            </div>
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "جاري تحميل البيانات..." : "Chargement..."}
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs space-y-4"
            >
              {/* Client Selection */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-zinc-700">
                  {isAr ? "الزبون" : "Client"}
                </label>
                <select
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-zinc-50/60 px-3 py-2.5 text-sm font-medium focus:border-blue-600 focus:bg-white focus:outline-none"
                  required
                >
                  <option value="">
                    {isAr ? "-- اختر الزبون --" : "-- Choisir le client --"}
                  </option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      #{c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Returned Product (Avarie) */}
              <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-rose-900">
                    {isAr
                      ? "1. المنتج المرتجع التالف / المنتهي الصلاحية"
                      : "1. Produit Retourné (Avarié / Périmé)"}
                  </label>
                  {returnedProduct && (
                    <span className="font-mono text-xs font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full">
                      {formatAmount(currentReturnValueDH)} DH
                    </span>
                  )}
                </div>

                <select
                  value={returnedProductId}
                  onChange={(e) => setReturnedProductId(e.target.value)}
                  className="w-full rounded-lg border border-rose-300 bg-white px-3 py-2 text-sm focus:outline-none"
                  required
                >
                  <option value="">
                    {isAr ? "-- اختر المنتج التالف --" : "-- Choisir le produit --"}
                  </option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.designation} ({formatAmount(p.pu)} DH)
                    </option>
                  ))}
                </select>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs font-semibold text-zinc-700">
                    {isAr ? "الكمية المرتجعة (بالوحدة):" : "Quantité reprise :"}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setReturnedQty((q) => Math.max(1, q - 1))}
                      className="h-8 w-8 rounded-lg border border-zinc-300 bg-white font-bold text-zinc-700 hover:bg-zinc-100"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min="1"
                      value={returnedQty}
                      onChange={(e) =>
                        setReturnedQty(Math.max(1, parseInt(e.target.value) || 1))
                      }
                      className="h-8 w-16 rounded-lg border border-zinc-300 bg-white text-center font-mono text-sm font-bold"
                    />
                    <button
                      type="button"
                      onClick={() => setReturnedQty((q) => q + 1)}
                      className="h-8 w-8 rounded-lg border border-zinc-300 bg-white font-bold text-zinc-700 hover:bg-zinc-100"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* 1:1 Identical Exchange Toggle */}
              <label className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50/50 px-3 py-2 cursor-pointer">
                <div className="flex items-center gap-2">
                  <RefreshCw className="h-4 w-4 text-blue-600" />
                  <span className="text-xs font-bold text-blue-950">
                    {isAr
                      ? "تبديل مطابق (نفس المنتج ونفس الكمية 1:1)"
                      : "Échange identique (Même produit & quantité 1:1)"}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={isIdenticalExchange}
                  onChange={(e) => setIsIdenticalExchange(e.target.checked)}
                  className="h-4 w-4 accent-blue-600"
                />
              </label>

              {/* Replacement Product (if not 1:1 identical) */}
              {!isIdenticalExchange && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-emerald-900">
                      {isAr
                        ? "2. المنتج البديل المسلّم للزبون"
                        : "2. Produit de Remplacement Livré"}
                    </label>
                    {replacementProduct && (
                      <span className="font-mono text-xs font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                        {formatAmount(currentReplacementValueDH)} DH
                      </span>
                    )}
                  </div>

                  <select
                    value={replacementProductId}
                    onChange={(e) => setReplacementProductId(e.target.value)}
                    className="w-full rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm focus:outline-none"
                    required
                  >
                    <option value="">
                      {isAr ? "-- اختر المنتج البديل --" : "-- Choisir le produit --"}
                    </option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} — {p.designation} ({formatAmount(p.pu)} DH)
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs font-semibold text-zinc-700">
                      {isAr ? "الكمية البديلة:" : "Quantité livrée :"}
                    </span>
                    <input
                      type="number"
                      min="1"
                      value={replacementQty}
                      onChange={(e) =>
                        setReplacementQty(Math.max(1, parseInt(e.target.value) || 1))
                      }
                      className="h-8 w-20 rounded-lg border border-zinc-300 bg-white px-2 text-center font-mono text-sm font-bold"
                    />
                  </div>
                </div>
              )}

              {/* Reason & DLC Date */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-zinc-700">
                    {isAr ? "سبب التلف" : "Motif d'Avarie"}
                  </label>
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold focus:outline-none"
                  >
                    {avarieReasons.map((r) => (
                      <option key={r.id} value={r.id}>
                        {isAr ? r.labelAr : r.labelFr}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="flex items-center gap-1 text-xs font-bold text-zinc-700">
                    <Calendar className="h-3.5 w-3.5 text-zinc-500" />
                    <span>
                      {isAr
                        ? "تاريخ انتهاء الصلاحية (DLC)"
                        : "Date de Péremption (DLC)"}
                    </span>
                  </label>
                  <input
                    type="date"
                    value={dlcDate}
                    onChange={(e) => setDlcDate(e.target.value)}
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-mono focus:outline-none"
                  />
                </div>
              </div>

              {/* Quota Exceeded Warning Banner */}
              {isQuotaExceeded && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold">
                      {isAr
                        ? "تنبيه: هذه العملية تتجاوز سقف التبديل اليومي المسموح به!"
                        : "Alerte : Cet échange dépasse le plafond journalier autorisé !"}
                    </p>
                    <p className="text-[11px] opacity-90">
                      {isAr
                        ? `الإجمالي بعد العملية سيصل إلى ${formatAmount(
                            projectedTotalDH
                          )} DH (السقف: ${formatAmount(
                            DAILY_CHANGE_QUOTA_DH
                          )} DH). يتطلب كود المشرف للموافقة.`
                        : `Le cumul atteindra ${formatAmount(
                            projectedTotalDH
                          )} DH (Plafond: ${formatAmount(
                            DAILY_CHANGE_QUOTA_DH
                          )} DH). Code superviseur requis.`}
                    </p>
                  </div>
                </div>
              )}

              {/* Submit Button */}
              <Button
                type="submit"
                disabled={submitting}
                className={`w-full py-3.5 text-sm font-bold text-white shadow-sm flex items-center justify-center gap-2 ${
                  isQuotaExceeded && !quotaUnlockedBySupervisor
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-[#1e3a8a] hover:bg-[#1e3a8a]/90"
                }`}
              >
                {isQuotaExceeded && !quotaUnlockedBySupervisor ? (
                  <>
                    <Lock className="h-4 w-4" />
                    <span>
                      {isAr
                        ? "طلب موافقة المشرف وتأكيد التبديل"
                        : "Débloquer (Code Superviseur) & Valider"}
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      {submitting
                        ? isAr
                          ? "جاري الحفظ..."
                          : "En cours..."
                        : isAr
                        ? "تأكيد وحفظ عملية التبديل (Valider le Change)"
                        : "Valider le Change"}
                    </span>
                  </>
                )}
              </Button>
            </form>
          )}

          {/* Today's Exchanges History */}
          {todayLogs.length > 0 && (
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-blue-600" />
                  <h2 className="text-xs font-bold text-zinc-900">
                    {isAr
                      ? "سجل تبديلات اليوم (Historique Change du Jour)"
                      : "Historique Change du Jour"}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} variant="inline" />
                  <span className="text-xs font-mono font-bold text-rose-700">
                    {formatAmount(consumedTodayDH)} DH
                  </span>
                </div>
              </div>

              {viewMode === "table" ? (
                <div className="overflow-x-auto max-h-60 rounded-xl border border-zinc-200">
                  <table className="w-full min-w-0 border-collapse text-xs">
                    <thead>
                      <tr className="bg-zinc-50 border-b border-zinc-200">
                        <th className="px-2 py-1.5 text-start text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الزبون" : "Client"}</th>
                        <th className="px-2 py-1.5 text-start text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "المنتج" : "Produit"}</th>
                        <th className="px-1.5 py-1.5 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الكمية" : "Qté"}</th>
                        <th className="px-2 py-1.5 text-end text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "القيمة" : "Val."}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {todayLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-rose-50/40">
                          <td className="px-2 py-1.5 max-w-[110px]">
                            <p className="font-bold text-zinc-800 truncate">{log.clientName}</p>
                            <p className="text-[10px] font-mono text-zinc-400">#{log.clientCode}</p>
                          </td>
                          <td className="px-2 py-1.5 max-w-[120px]">
                            <p className="truncate text-zinc-700 font-medium">{log.returnedName}</p>
                            <p className="text-[10px] text-rose-600 truncate">{log.reason}</p>
                          </td>
                          <td className="px-1.5 py-1.5 text-center font-mono font-bold text-zinc-800 whitespace-nowrap">
                            {log.returnedQty}
                          </td>
                          <td className="px-2 py-1.5 text-end font-mono font-bold text-rose-700 whitespace-nowrap">
                            {formatAmount(log.valueDH)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="divide-y divide-zinc-100 max-h-60 overflow-y-auto">
                  {todayLogs.map((log) => (
                    <div
                      key={log.id}
                      className="py-2 flex items-center justify-between text-xs"
                    >
                      <div className="min-w-0 pr-2">
                        <p className="font-bold text-zinc-800 truncate">
                          {log.clientName}{" "}
                          <span className="font-mono text-zinc-400">
                            (#{log.clientCode})
                          </span>
                        </p>
                        <p className="text-[11px] text-zinc-600 truncate">
                          {log.returnedName} × {log.returnedQty} —{" "}
                          <span className="text-rose-600 font-medium">
                            {log.reason}
                          </span>
                          {log.dlcDate ? ` (DLC: ${log.dlcDate})` : ""}
                        </p>
                      </div>
                      <div className="text-right shrink-0 font-mono">
                        <span className="font-bold text-rose-700">
                          {formatAmount(log.valueDH)} DH
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Supervisor Override Modal for Quota Breach */}
      <SupervisorOverrideModal
        open={showSupervisorModal}
        onClose={() => setShowSupervisorModal(false)}
        clientName={selectedClient?.name || "Client"}
        evaluation={{
          status: "OVER_LIMIT",
          canSellOnCredit: false,
          isBlocked: true,
          balance: consumedTodayDH,
          creditLimit: DAILY_CHANGE_QUOTA_DH,
          newBalanceAfterSale: projectedTotalDH,
          overdueAmount: Math.max(0, projectedTotalDH - DAILY_CHANGE_QUOTA_DH),
          reasonAr: `تجاوز سقف التبديل اليومي المسموح به (${formatAmount(
            projectedTotalDH
          )} DH / ${formatAmount(DAILY_CHANGE_QUOTA_DH)} DH)`,
          reasonFr: `Dépassement du plafond Change journalier (${formatAmount(
            projectedTotalDH
          )} DH / ${formatAmount(DAILY_CHANGE_QUOTA_DH)} DH)`,
          badgeColor: "rose",
        }}
        isAr={isAr}
        onUnlockCredit={() => {
          setQuotaUnlockedBySupervisor(true);
          setShowSupervisorModal(false);
          executeExchange();
        }}
        onSwitchToCash={() => setShowSupervisorModal(false)}
      />
    </div>
  );
}
