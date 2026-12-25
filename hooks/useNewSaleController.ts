"use client";

import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useViewMode } from "@/components/common/ViewModeToggle";
import {
  DEFAULT_RETURN_POLICY,
  RETURN_POLICY_CACHE_KEY,
  checkArticleExclusion,
  evaluateReturnRequest,
  getEffectiveSellerDailyCap,
  isGlobalOverrideActive,
  normalizeReturnPolicy,
  type ReturnMetricsContext,
  type ReturnPolicyConfig,
} from "@/lib/return-policy";
import { DEFAULT_EMBALLAGES } from "@/lib/user-emballages";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { formatAmount } from "@/lib/utils";
import type {
  Client,
  SaleExchangeItemInput,
  SaleItemInput,
  Invoice,
} from "@/lib/types/sales";
import type { TruckInventoryItem } from "@/lib/types/inventory";
import {
  getExchangeCatalogProducts,
  getTruckInventory,
} from "@/lib/actions/inventory";
import {
  getClientsByAgency,
  createQuickClient,
  getClientById,
  recordClientVisit,
  updateClientVisitSchedule,
  findClientByScanCode,
  getNearbyClients,
  getSellerSectorSchedule,
} from "@/lib/actions/clients";
import { getTodayLocalDate } from "@/lib/date-range";
import {
  getScheduledSectorsForDate,
  normalizeSectorKey,
  type SectorScheduleLike,
} from "@/lib/route-history-map";
import {
  evaluateClientVisitStatus,
  VISIT_FREQUENCY_OPTIONS,
  type VisitFrequencyCode,
  type DayOfWeek,
} from "@/lib/visit-scheduler";
import { createSale } from "@/lib/actions/sales";
import { isOnline, queueOfflineSale } from "@/lib/offline/syncManager"
import { logFieldAuditEvent } from "@/lib/audit/field-audit-reporter"
import type { BuildFieldAuditEventInput } from "@/lib/audit/field-audit-engine";
import { getPromotions, type PromotionRule } from "@/lib/actions/promotions";
import {
  evaluateCartPromotions,
  cachePromotionsLocally,
  getCachedPromotionsLocally,
  type AppliedPromoSummary,
} from "@/lib/promotions/promotionEngine";
import { evaluateClientCredit } from "@/lib/credit/creditManager";
import { saveClientOrderHistory } from "@/lib/sales/suggestedOrderEngine";
import { safeLocalStorageSetItem } from "@/lib/safe-storage";
import {
  computeCartGrossTotal,
  computeExchangeTotal,
  computeLineTotal,
  computeNetInvoiceTotal,
  computePaymentSettlement,
  computeUnitPrice,
  NEARBY_MAX_CLIENTS,
} from "@/lib/sales/sale-calculations";
import {
  getExpirySortPriority,
  lookupNearestExpiry,
  type NearestExpirySummary,
} from "@/lib/fefo-engine";
import {
  DEFAULT_DAILY_CHANGE_QUOTA_DH,
  DEFAULT_EXCHANGE_REASONS,
  EMPTY_CLIENT,
  NO_SALE_REASONS,
  POS_REMARQUES_CACHE_KEY,
  STORAGE_KEY_DAILY_EXCHANGES,
  type CartLine,
  type ExchangeCartLine,
  type PaymentInfo,
  type View,
} from "@/components/sales/sale-types";

const fmt = (n: number) => formatAmount(n);
const POS_NEAREST_EXPIRY_CACHE_KEY = "salges_pos_nearest_expiry_v1";

// Import fleet tracking engine constants and functions
import {
  NADOR_DEPOT_COORDS,
  DEFAULT_GEOFENCE_RADIUS_M,
  buildGpsPingEvent,
  evaluateGeofence,
} from "@/lib/fleet/fleet-tracking-engine";
import { recordFieldGpsPing } from "@/lib/fleet/gps-ping-reporter";

function logAudit(
  sellerCode: string,
  sellerName: string | null,
  agencyCode: string | null,
  input: Omit<BuildFieldAuditEventInput, "sellerCode" | "sellerName" | "agencyCode">
): void {
  logFieldAuditEvent({
    ...input,
    sellerCode,
    sellerName,
    agencyCode,
  });
}

export function useNewSaleController() {
  const router = useRouter();
  const { seller, agency } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [view, setView] = useState<View>("clients");

  /* Route params */
  const searchParams = useSearchParams();
  const urlClientId = searchParams.get("clientId");
  const scanClient = searchParams.get("scanClient") === "1";
  const directSale = searchParams.get("direct") === "1";
  const goCatalog = searchParams.get("goCatalog") === "1";
  const fromPreOrder = searchParams.get("fromPreOrder") === "1";

  /* Scanner & scan-resolution state */
  const [resolvingScan, setResolvingScan] = useState(false);
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);
  const [showClientBarcodeScanner, setShowClientBarcodeScanner] = useState(false);

  /* Client state (empty until the seller selects a client) */
  const [client, setClient] = useState<Client>(EMPTY_CLIENT);
  const hasSelectedClient = Boolean(
    client.id && client.id !== "divers" && client.name.trim().length > 0
  );

  const requireSelectedClient = useCallback((): boolean => {
    if (hasSelectedClient) return true;
    toast.warning(
      isAr
        ? "⚠️ يرجى اختيار الزبون أولاً قبل اختيار المنتوج"
        : "⚠️ Veuillez d'abord sélectionner un client avant de choisir un article"
    );
    setView("clients");
    return false;
  }, [hasSelectedClient, isAr]);

  /* Catalog state */
  const [products, setProducts] = useState<TruckInventoryItem[]>([]);
  const [exchangeCatalogProducts, setExchangeCatalogProducts] = useState<
    TruckInventoryItem[]
  >([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [catalogMode, setCatalogMode] = useState<"sale" | "exchange">("sale");
  const [priceType, setPriceType] = useState<string>("detail");
  const [showPrice, setShowPrice] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<"list" | "table" | "grid">("list");
  const [clientViewMode, toggleClientViewMode] = useViewMode(
    "sales_new_clients",
    "cards"
  );
  const [familyFilter, setFamilyFilter] = useState<string>("all");
  const [showFamDropdown, setShowFamDropdown] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTruckItem, setSelectedTruckItem] =
    useState<TruckInventoryItem | null>(null);
  const [selectedExchangeItem, setSelectedExchangeItem] =
    useState<TruckInventoryItem | null>(null);
  const [families, setFamilies] = useState<string[]>([]);
  const [nearestExpiryMap, setNearestExpiryMap] = useState<
    Record<string, NearestExpirySummary>
  >({});
  const [fefoSortActive, setFefoSortActive] = useState<boolean>(false);

  /* Client Picker state */
  const [clientsList, setClientsList] = useState<Client[]>([]);
  const [loadingClients, setLoadingClients] = useState(false);
  const [clientSearchText, setClientSearchText] = useState("");
  const [selectedSectorFilter, setSelectedSectorFilter] = useState("all");
  const [showClientEyeModal, setShowClientEyeModal] = useState(false);
  const [openSectors, setOpenSectors] = useState<string[]>([]);
  const [sortingByGps, setSortingByGps] = useState(false);
  const [todayScheduledSectorKeys, setTodayScheduledSectorKeys] = useState<
    Set<string>
  >(() => new Set());

  /* Visit Modal States */
  const [visitTab, setVisitTab] = useState<"record" | "schedule">("record");
  const [selectedVisitReason, setSelectedVisitReason] = useState<string>(
    NO_SALE_REASONS[0].labelAr
  );
  const [visitCustomNote, setVisitCustomNote] = useState<string>("");
  const [savingVisit, setSavingVisit] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [editFrequency, setEditFrequency] =
    useState<VisitFrequencyCode>("THREE_DAYS_MWF");
  const [editVisitDays, setEditVisitDays] = useState<DayOfWeek[]>([1, 3, 5]);

  useEffect(() => {
    if (client && client.id && client.id !== "divers") {
      setEditFrequency(
        (client.visit_frequency as VisitFrequencyCode) || "THREE_DAYS_MWF"
      );
      setEditVisitDays(
        Array.isArray(client.visit_days) && client.visit_days.length > 0
          ? (client.visit_days as DayOfWeek[])
          : [1, 3, 5]
      );
    }
  }, [client?.id, client?.visit_frequency, client?.visit_days]);

  const visitEvaluation = useMemo(() => {
    if (!client || !client.name || client.id === "divers") return null;
    return evaluateClientVisitStatus({
      lastVisitIso: client.last_visit_at,
      notesOrAddress: client.notes || client.address,
      sectorName: client.sector?.name,
      schedule: {
        frequency: editFrequency,
        customDays: editVisitDays,
      },
    });
  }, [
    client?.last_visit_at,
    client?.notes,
    client?.address,
    client?.sector?.name,
    editFrequency,
    editVisitDays,
  ]);

  const clientsListRef = useRef<Client[]>([]);
  useEffect(() => {
    clientsListRef.current = clientsList;
  }, [clientsList]);

  /* Option 1 — QR / barcode scan (searches the WHOLE client database) */
  const handleClientScan = useCallback(
    async (scanned: string) => {
      setShowClientBarcodeScanner(false);
      const raw = String(scanned || "").trim();
      if (!raw) return;

      const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();
      const strip = (v: unknown) =>
        norm(v).replace(/^c-/, "").replace(/^0+(?=\d)/, "");
      const key = norm(raw);
      const keyStripped = strip(raw);

      let found: Client | null =
        clientsList.find((c) =>
          [c.qr_code, c.code, c.id].some(
            (v) =>
              v != null &&
              String(v).trim() !== "" &&
              (norm(v) === key || strip(v) === keyStripped)
          )
        ) || null;

      if (!found) {
        setResolvingScan(true);
        try {
          found = await findClientByScanCode(raw);
        } catch {
          found = null;
        } finally {
          setResolvingScan(false);
        }
      }

      if (!found) {
        toast.error(
          isAr
            ? `لم يتم العثور على زبون بهذا الرمز (${raw})`
            : `Aucun client trouvé avec ce code (${raw})`
        );
        return;
      }

      if (found.shop_status === "FERME") {
        toast.warning(
          isAr
            ? "⚠️ هذا المحل مسجل كمغلق"
            : "⚠️ Ce magasin est marqué comme fermé"
        );
      }
      setClient(found);
      setPriceType(found.prix_type === "gros" ? "gros" : "detail");
      setView("catalog");
      toast.success(`✓ ${found.code} — ${found.name}`);
    },
    [clientsList, isAr]
  );

  const handleFrequencyChange = useCallback((freq: VisitFrequencyCode) => {
    const opt = VISIT_FREQUENCY_OPTIONS.find((o) => o.value === freq);
    setEditFrequency(freq);
    if (opt?.defaultDays) {
      setEditVisitDays(opt.defaultDays as DayOfWeek[]);
    }
  }, []);

  const toggleVisitDay = useCallback((day: DayOfWeek) => {
    setEditVisitDays((prev) => {
      const exists = prev.includes(day);
      let updated: DayOfWeek[];
      if (exists) {
        if (prev.length === 1) return prev;
        updated = prev.filter((d) => d !== day);
      } else {
        updated = [...prev, day].sort((a, b) => a - b) as DayOfWeek[];
      }
      setEditFrequency("CUSTOM_DAYS");
      return updated;
    });
  }, []);

  const handleSaveVisitSchedule = useCallback(async () => {
    if (!client || !client.id || client.id === "divers") {
      toast.error(
        isAr ? "يرجى اختيار زبون أولاً" : "Sélectionnez d'abord un client"
      );
      return;
    }
    setSavingSchedule(true);
    try {
      await updateClientVisitSchedule({
        clientId: client.id,
        visitFrequency: editFrequency,
        visitDays: editVisitDays,
      });
      setClient((prev) => ({
        ...prev,
        visit_frequency: editFrequency,
        visit_days: editVisitDays,
      }));
      setClientsList((prev) =>
        prev.map((c) =>
          c.id === client.id
            ? { ...c, visit_frequency: editFrequency, visit_days: editVisitDays }
            : c
        )
      );
      toast.success(
        isAr
          ? "تم تحديث نظام الزيارة للزبون بنجاح"
          : "Planning de visite mis à jour"
      );
    } catch {
      toast.error(isAr ? "فشل حفظ نظام الزيارة" : "Erreur de mise à jour");
    } finally {
      setSavingSchedule(false);
    }
  }, [client, editFrequency, editVisitDays, isAr]);

  const handleConfirmNoSaleVisit = useCallback(async () => {
    if (!client || !client.id || client.id === "divers") {
      toast.error(
        isAr ? "يرجى اختيار زبون أولاً" : "Sélectionnez d'abord un client"
      );
      return;
    }
    setSavingVisit(true);
    const reason = visitCustomNote.trim()
      ? `${selectedVisitReason}: ${visitCustomNote.trim()}`
      : selectedVisitReason;
    const nowIso = new Date().toISOString();

    try {
      await recordClientVisit({
        clientId: client.id,
        sellerId: seller?.id,
        agencyId: agency?.id,
        outcome: "NO_SALE",
        reasonAr: reason,
      });
      logAudit(
        seller?.seller_code || "UNKNOWN",
        seller?.full_name || null,
        agency?.code || null,
        {
          actionType: "CLIENT_EDITED",
          entityType: "client",
          entityId: client.id,
          summary: `Visite sans vente enregistrée (${reason})`,
          metadata: { outcome: "NO_SALE", reason },
        }
      );
      setClient((prev) => ({
        ...prev,
        last_visit_at: nowIso,
        last_visit_outcome: "NO_SALE",
        notes: reason,
      }));
      setClientsList((prev) =>
        prev.map((c) =>
          c.id === client.id
            ? {
                ...c,
                last_visit_at: nowIso,
                last_visit_outcome: "NO_SALE",
                notes: reason,
              }
            : c
        )
      );
      toast.success(
        isAr
          ? `✓ تم تسجيل زيارة الزبون (${reason})`
          : `Visite enregistrée (${reason})`
      );
      setShowClientEyeModal(false);
    } catch {
      toast.error(
        isAr ? "حدث خطأ أثناء حفظ الزيارة" : "Erreur d'enregistrement"
      );
    } finally {
      setSavingVisit(false);
    }
  }, [client, visitCustomNote, selectedVisitReason, seller?.id, agency?.id, isAr]);

  /* Cart & Checkout state */
  const [cart, setCart] = useState<CartLine[]>([]);
  const [exchangeCart, setExchangeCart] = useState<ExchangeCartLine[]>([]);
  const [exchangeReasons, setExchangeReasons] = useState(
    DEFAULT_EXCHANGE_REASONS
  );
  const [showCheckoutExchangePicker, setShowCheckoutExchangePicker] =
    useState(false);
  const [exchangePickerSearch, setExchangePickerSearch] = useState("");
  const [usedTodayExchangeDH, setUsedTodayExchangeDH] = useState(0);
  const [dailyExchangeQuotaDH, setDailyExchangeQuotaDH] = useState(
    DEFAULT_DAILY_CHANGE_QUOTA_DH
  );
  const [
    exchangeQuotaUnlockedBySupervisor,
    setExchangeQuotaUnlockedBySupervisor,
  ] = useState(false);
  const [showExchangeQuotaModal, setShowExchangeQuotaModal] = useState(false);
  const [exchangeSupervisorPin, setExchangeSupervisorPin] = useState("");
  const [exchangeSupervisorPinError, setExchangeSupervisorPinError] =
    useState(false);
  const [returnPolicy, setReturnPolicy] = useState<ReturnPolicyConfig>(
    DEFAULT_RETURN_POLICY
  );
  const [returnContext, setReturnContext] = useState<ReturnMetricsContext>({
    clientTotalSalesDH: 0,
    clientTotalReturnsDH: 0,
    clientMonthlyReturnsDH: 0,
    sellerDailyReturnsDH: 0,
  });
  const [payment, setPayment] = useState<PaymentInfo>({
    method: "ESPECE",
    regAmount: 0,
    checkNumber: "",
    dueDate: "",
  });
  const [showReceipt, setShowReceipt] = useState(false);
  const [lastInvoice, setLastInvoice] = useState<Invoice | null>(null);
  const [clientSignature, setClientSignature] = useState<string | null>(null);
  const [recentScannedLabel, setRecentScannedLabel] = useState<string | null>(
    null
  );
  const [cashGiven, setCashGiven] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  /* Promotions state */
  const [promotionRules, setPromotionRules] = useState<PromotionRule[]>([]);
  const [showPromotionsModal, setShowPromotionsModal] = useState(false);
  const [appliedPromos, setAppliedPromos] = useState<AppliedPromoSummary[]>([]);
  const [totalSavingsDH, setTotalSavingsDH] = useState<number>(0);

  /* Credit & Supervisor override state */
  const [creditUnlockedBySupervisor, setCreditUnlockedBySupervisor] =
    useState(false);
  const [showSupervisorModal, setShowSupervisorModal] = useState(false);

  /* الصناديق / حالة التغليف (per consigné emballage type, palettes excluded) */
  const consigneEmballages = useMemo(
    () =>
      DEFAULT_EMBALLAGES.filter(
        (e) =>
          e.typeEmballage === "CONSIGNE" &&
          e.active !== false &&
          e.inclusCalcul !== false &&
          e.code !== "252"
      ),
    []
  );
  const [emballageCounts, setEmballageCounts] = useState<
    Record<string, { d: number; r: number }>
  >(() => {
    const init: Record<string, { d: number; r: number }> = {};
    for (const e of consigneEmballages) init[e.code] = { d: 0, r: 0 };
    return init;
  });
  const boxesDelivered = useMemo(
    () =>
      Object.values(emballageCounts).reduce(
        (s, c) => s + (c as { d: number; r: number }).d,
        0
      ),
    [emballageCounts]
  );
  const boxesReturned = useMemo(
    () =>
      Object.values(emballageCounts).reduce(
        (s, c) => s + (c as { d: number; r: number }).r,
        0
      ),
    [emballageCounts]
  );
  const setEmballageCount = useCallback(
    (code: string, field: "d" | "r", value: number) =>
      setEmballageCounts((prev) => ({
        ...prev,
        [code]: { ...prev[code], [field]: Math.max(0, value) },
      })),
    []
  );
  const resetEmballageCounts = useCallback(
    () =>
      setEmballageCounts((prev) => {
        const next = { ...prev };
        for (const k of Object.keys(next)) next[k] = { d: 0, r: 0 };
        return next;
      }),
    []
  );

  /* Load promotions */
  useEffect(() => {
    getPromotions()
      .then((rules) => {
        setPromotionRules(rules);
        cachePromotionsLocally(rules);
      })
      .catch(() => {
        const cached = getCachedPromotionsLocally([]);
        setPromotionRules(cached);
      });
  }, []);

  /* Load products (truck inventory + full exchange catalog) */
  useEffect(() => {
    const sellerId = seller?.id || "11111111-1111-1111-1111-111111111105";
    setLoadingProducts(true);
    Promise.all([
      getTruckInventory(sellerId),
      getExchangeCatalogProducts(sellerId).catch(() => []),
    ])
      .then(([items, fullCat]) => {
        setProducts(items);
        setExchangeCatalogProducts(fullCat.length > 0 ? fullCat : items);
        const fams = Array.from(
          new Set(
            items
              .map((i) => i.product.category)
              .filter((c): c is string => !!c)
          )
        ).sort();
        setFamilies(fams);
      })
      .finally(() => setLoadingProducts(false));
  }, [seller?.id]);

  /* Load dynamic avarie motifs + seller daily change quota & usage */
  useEffect(() => {
    const mergeReasons = (motifs: unknown[]) => {
      const list = [...DEFAULT_EXCHANGE_REASONS];
      const seen = new Set(list.map((r) => r.id.toLowerCase()));
      for (const m of motifs) {
        const label = String(m || "").trim();
        if (!label || seen.has(label.toLowerCase())) continue;
        seen.add(label.toLowerCase());
        list.push({ id: label, labelAr: label, labelFr: label });
      }
      setExchangeReasons(list);
    };

    try {
      const cached = localStorage.getItem(POS_REMARQUES_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed?.motifsAvaries))
          mergeReasons(parsed.motifsAvaries);
      }

      const todayKey = new Date().toISOString().split("T")[0];
      const rawExch = localStorage.getItem(STORAGE_KEY_DAILY_EXCHANGES);
      if (rawExch) {
        const parsedExch = JSON.parse(rawExch);
        if (Array.isArray(parsedExch)) {
          const sumToday = parsedExch
            .filter((x: { dateKey?: string }) => x?.dateKey === todayKey)
            .reduce(
              (s: number, x: { valueDH?: number }) =>
                s + (Number(x?.valueDH) || 0),
              0
            );
          setUsedTodayExchangeDH(Math.round(sumToday * 100) / 100);
        }
      }

      const code = seller?.seller_code || "105";
      const customQuotaRaw = localStorage.getItem(
        `salges_user_quota_change_${code}`
      );
      if (customQuotaRaw && Number(customQuotaRaw) > 0) {
        setDailyExchangeQuotaDH(Number(customQuotaRaw));
      }
    } catch {
      // ignore
    }

    fetch("/api/sync-remarques")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success && Array.isArray(data.motifsAvaries)) {
          safeLocalStorageSetItem(
            POS_REMARQUES_CACHE_KEY,
            JSON.stringify({ motifsAvaries: data.motifsAvaries })
          );
          mergeReasons(data.motifsAvaries);
        }
      })
      .catch(() => {});

    try {
      const cachedPolicy = localStorage.getItem(RETURN_POLICY_CACHE_KEY);
      if (cachedPolicy) {
        const norm = normalizeReturnPolicy(JSON.parse(cachedPolicy));
        setReturnPolicy(norm);
        const cap = getEffectiveSellerDailyCap(
          norm,
          seller?.seller_code
        ).dailyCapDH;
        if (cap > 0) setDailyExchangeQuotaDH(cap);
      }
    } catch {
      // ignore
    }
  }, [seller?.seller_code]);

  /* Fetch authoritative return policy + client/seller context */
  useEffect(() => {
    let cancelled = false;
    const qs = new URLSearchParams();
    if (client.id) qs.set("clientId", client.id);
    if (client.code) qs.set("clientCode", client.code);
    if (seller?.seller_code) qs.set("sellerCode", seller.seller_code);
    if (seller?.id) qs.set("sellerId", seller.id);

    fetch(`/api/return-policy?${qs.toString()}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled || !json) return;
        if (json.policy) {
          const norm = normalizeReturnPolicy(json.policy);
          setReturnPolicy(norm);
          safeLocalStorageSetItem(
            RETURN_POLICY_CACHE_KEY,
            JSON.stringify(norm)
          );
          const cap = getEffectiveSellerDailyCap(
            norm,
            seller?.seller_code
          ).dailyCapDH;
          if (cap > 0) setDailyExchangeQuotaDH(cap);
        }
        if (json.context) {
          setReturnContext(json.context);
          if (Number(json.context.sellerDailyReturnsDH) > 0) {
            setUsedTodayExchangeDH((prev) =>
              Math.max(prev, Number(json.context.sellerDailyReturnsDH) || 0)
            );
          }
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [client.id, client.code, seller?.seller_code, seller?.id]);

  /* Load nearest DLC/FEFO expiry map (Offline-First via safe-storage cache + live API refresh) */
  useEffect(() => {
    let cancelled = false;
    try {
      const cachedRaw = localStorage.getItem(POS_NEAREST_EXPIRY_CACHE_KEY);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          setNearestExpiryMap(parsed as Record<string, NearestExpirySummary>);
        }
      }
    } catch {
      // ignore local cache read failures
    }

    fetch("/api/product-lots/nearest", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled || !json?.nearestByProduct || typeof json.nearestByProduct !== "object") {
          return;
        }
        const map = json.nearestByProduct as Record<string, NearestExpirySummary>;
        setNearestExpiryMap(map);
        safeLocalStorageSetItem(POS_NEAREST_EXPIRY_CACHE_KEY, JSON.stringify(map));
      })
      .catch(() => {
        // Offline-first fail-open: keep cached nearestExpiryMap
      });

    return () => {
      cancelled = true;
    };
  }, [seller?.seller_code]);

  /* Load clients & today's scheduled sectors for Client Picker view */
  useEffect(() => {
    let cancelled = false;
    const agId = agency?.id || "11111111-0000-0000-0000-000000000105";
    const agKey = agency?.code || agency?.name || agId;
    const ownerCode = seller?.seller_code || "";
    setLoadingClients(true);

    Promise.all([
      getClientsByAgency(agKey, seller?.seller_code).catch(() => []),
      ownerCode
        ? fetch(`/api/sync-sectors?ownerCode=${encodeURIComponent(ownerCode)}`, {
            cache: "no-store",
          })
            .then((r) => r.json())
            .catch(() => null)
        : Promise.resolve(null),
      getSellerSectorSchedule(seller?.seller_code, agKey).catch(() => ({})),
    ])
      .then(([list, secJson, serverScheduleMap]) => {
        if (cancelled) return;
        setClientsList(
          list.filter(
            (c) => c.shop_status !== "FERME" && c.is_active !== false
          )
        );

        const mergedSchedules: SectorScheduleLike[] = [];
        const seen = new Set<string>();
        if (Array.isArray(secJson?.customAffectations)) {
          for (const row of secJson.customAffectations) {
            if (!row?.secteur) continue;
            const k = normalizeSectorKey(row.secteur);
            if (!k || seen.has(k)) continue;
            seen.add(k);
            mergedSchedules.push(row);
          }
        }
        if (serverScheduleMap && typeof serverScheduleMap === "object") {
          for (const info of Object.values(serverScheduleMap)) {
            if (!info?.secteur) continue;
            const k = normalizeSectorKey(info.secteur);
            if (!k || seen.has(k)) continue;
            seen.add(k);
            mergedSchedules.push({
              secteur: info.secteur,
              lundi: info.lundi,
              mardi: info.mardi,
              mercredi: info.mercredi,
              jeudi: info.jeudi,
              vendredi: info.vendredi,
              samedi: info.samedi,
              dimanche: info.dimanche,
            });
          }
        }
        const todayNames = getScheduledSectorsForDate(
          getTodayLocalDate(),
          mergedSchedules
        );
        setTodayScheduledSectorKeys(
          new Set(todayNames.map((n) => normalizeSectorKey(n)))
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingClients(false);
      });

    return () => {
      cancelled = true;
    };
  }, [agency?.id, agency?.code, agency?.name, seller?.seller_code, view]);

  /* Load client from URL parameter */
  useEffect(() => {
    if (!urlClientId) return;
    let cancelled = false;
    getClientById(urlClientId).then((clientData) => {
      if (clientData && !cancelled) {
        if (
          clientData.shop_status === "FERME" ||
          clientData.is_active === false
        ) {
          toast.warning(
            isAr
              ? `⚠️ تنبيه: المحل "${clientData.name}" مصنف كمغلق نهائياً`
              : `⚠️ Attention : le magasin "${clientData.name}" est marqué fermé`
          );
        }
        setClient(clientData);
        if (goCatalog) setView("catalog");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [urlClientId, goCatalog, isAr]);

  useEffect(() => {
    if (!scanClient || hasSelectedClient) return;
    setShowClientBarcodeScanner(true);
  }, [scanClient, hasSelectedClient]);

  useEffect(() => {
    if (!fromPreOrder || products.length === 0) return;
    try {
      const raw = localStorage.getItem("salges_pending_preorder_conversion_v1");
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.items)) return;

      const nextCart: CartLine[] = [];
      for (const it of parsed.items) {
        const match = products.find(
          (inv) =>
            inv.product.id === it.productId ||
            inv.product.code === it.productCode
        );
        if (match) {
          nextCart.push({
            product: match.product,
            truckStock: match.stock,
            quantity: Number(it.quantity) || 1,
            unitPrice: Number(it.unitPrice) || match.product.pu,
            discount: 0,
          });
        }
      }
      if (nextCart.length > 0) {
        setCart(nextCart);
        setView("checkout");
        localStorage.removeItem("salges_pending_preorder_conversion_v1");
        toast.success(
          isAr
            ? `تم تحميل ${nextCart.length} أصناف من الطلبية المسبقة في السلة ✓`
            : `${nextCart.length} articles chargés depuis la pré-commande ✓`
        );
      }
    } catch {
      // ignore
    }
  }, [fromPreOrder, products, isAr]);

  /* Count of active catalog items with urgent FEFO status (EXPIRED / CRITICAL / WARNING) */
  const fefoUrgentCount = useMemo(() => {
    const source =
      catalogMode === "exchange" && exchangeCatalogProducts.length > 0
        ? exchangeCatalogProducts
        : products;
    let count = 0;
    for (const item of source) {
      if ((item.stock || 0) <= 0) continue;
      const exp = lookupNearestExpiry(
        nearestExpiryMap,
        item.product.code,
        item.product.ref
      );
      if (
        exp &&
        (exp.status === "EXPIRED" ||
          exp.status === "CRITICAL" ||
          exp.status === "WARNING")
      ) {
        count++;
      }
    }
    return count;
  }, [catalogMode, exchangeCatalogProducts, products, nearestExpiryMap]);

  /* Filtered products (with optional FEFO priority sorting) */
  const filteredProducts = useMemo(() => {
    let list =
      catalogMode === "exchange" && exchangeCatalogProducts.length > 0
        ? exchangeCatalogProducts
        : products;
    list = list.filter((i) => (i.stock || 0) > 0);
    if (familyFilter !== "all") {
      list = list.filter((i) => i.product.category === familyFilter);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter(
        (i) =>
          i.product.code.toLowerCase().includes(q) ||
          i.product.designation.toLowerCase().includes(q) ||
          (i.product.ref && i.product.ref.toLowerCase().includes(q))
      );
    }
    if (fefoSortActive) {
      return [...list].sort((a, b) => {
        const expA = lookupNearestExpiry(
          nearestExpiryMap,
          a.product.code,
          a.product.ref
        );
        const expB = lookupNearestExpiry(
          nearestExpiryMap,
          b.product.code,
          b.product.ref
        );
        const prioDiff =
          getExpirySortPriority(expA) - getExpirySortPriority(expB);
        if (prioDiff !== 0) return prioDiff;
        const daysA = expA ? expA.daysRemaining : 9999;
        const daysB = expB ? expB.daysRemaining : 9999;
        return daysA - daysB;
      });
    }
    return list;
  }, [
    catalogMode,
    exchangeCatalogProducts,
    products,
    familyFilter,
    searchQuery,
    fefoSortActive,
    nearestExpiryMap,
  ]);

  const filteredExchangePickerProducts = useMemo(() => {
    const source = (
      exchangeCatalogProducts.length > 0 ? exchangeCatalogProducts : products
    ).filter((i) => (i.stock || 0) > 0);
    const q = exchangePickerSearch.trim().toLowerCase();
    if (!q) return source.slice(0, 50);
    return source
      .filter(
        (i) =>
          i.product.code.toLowerCase().includes(q) ||
          i.product.designation.toLowerCase().includes(q) ||
          (i.product.ref && i.product.ref.toLowerCase().includes(q))
      )
      .slice(0, 50);
  }, [exchangeCatalogProducts, products, exchangePickerSearch]);

  /* Available sectors (today's scheduled sectors first) */
  const availableSectors = useMemo(() => {
    const s = new Set<string>();
    clientsList.forEach((c) => {
      if (c.sector?.name) s.add(c.sector.name);
    });
    return Array.from(s).sort((a, b) => {
      const aToday = todayScheduledSectorKeys.has(normalizeSectorKey(a))
        ? 0
        : 1;
      const bToday = todayScheduledSectorKeys.has(normalizeSectorKey(b))
        ? 0
        : 1;
      if (aToday !== bToday) return aToday - bToday;
      return a.localeCompare(b);
    });
  }, [clientsList, todayScheduledSectorKeys]);

  /* Filtered clients */
  const filteredClients = useMemo(() => {
    let list = clientsList;
    if (selectedSectorFilter !== "all") {
      list = list.filter((c) => c.sector?.name === selectedSectorFilter);
    }
    if (clientSearchText.trim()) {
      const q = clientSearchText.trim().toLowerCase();
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.code.toLowerCase().includes(q) ||
          (c.address && c.address.toLowerCase().includes(q)) ||
          (c.phone && c.phone.toLowerCase().includes(q)) ||
          (c.sector?.name && c.sector.name.toLowerCase().includes(q))
      );
    }
    return list;
  }, [clientsList, selectedSectorFilter, clientSearchText]);

  /* Cart & Exchange totals via pure calculation engine */
  const cartTotal = useMemo(() => computeCartGrossTotal(cart), [cart]);
  const cartArticles = useMemo(() => cart.length, [cart]);
  const exchangeTotal = useMemo(
    () => computeExchangeTotal(exchangeCart),
    [exchangeCart]
  );
  const netInvoiceTotal = useMemo(
    () => computeNetInvoiceTotal(cartTotal, exchangeTotal),
    [cartTotal, exchangeTotal]
  );

  const creditEvaluation = useMemo(
    () => evaluateClientCredit(client, netInvoiceTotal),
    [client, netInvoiceTotal]
  );

  useEffect(() => {
    if (payment.method === "ESPECE" && cashGiven !== "") {
      const num = Math.max(0, parseFloat(cashGiven) || 0);
      const { effectiveReg } = computePaymentSettlement(
        netInvoiceTotal,
        "ESPECE",
        num
      );
      setPayment((p) =>
        p.regAmount === effectiveReg ? p : { ...p, regAmount: effectiveReg }
      );
    }
  }, [netInvoiceTotal, payment.method, cashGiven]);

  const prevBoxBalance = client.casiers_balance || 0;
  const netBoxMvt = boxesDelivered - boxesReturned;
  const newCasierBalance = prevBoxBalance + netBoxMvt;

  /* Handlers */
  const handleSelectClient = useCallback((c: Client) => {
    const nextPriceType = c.prix_type === "gros" ? "gros" : "detail";
    setClient(c);
    setPriceType(nextPriceType);
    setCart((prev) =>
      prev.map((l) =>
        l.isPromo
          ? l
          : { ...l, unitPrice: computeUnitPrice(l.product.pu, nextPriceType) }
      )
    );
    setExchangeCart((prev) =>
      prev.map((l) => ({
        ...l,
        unitPrice: computeUnitPrice(l.product.pu, nextPriceType),
      }))
    );
    setCreditUnlockedBySupervisor(false);
    setView("catalog");
  }, []);

  const handleRefreshClients = useCallback(() => {
    setLoadingClients(true);
    const agId = agency?.id || "11111111-0000-0000-0000-000000000105";
    getClientsByAgency(agency?.code || agency?.name || agId, seller?.seller_code)
      .then((list) =>
        setClientsList(
          list.filter((c) => c.shop_status !== "FERME" && c.is_active !== false)
        )
      )
      .finally(() => setLoadingClients(false));
    toast.success(
      isAr ? "تم تحديث بيانات الزبائن" : "Données clients actualisées"
    );
  }, [agency?.id, agency?.code, agency?.name, seller?.seller_code, isAr]);

  const handleToggleSector = useCallback((sectorName: string) => {
    setOpenSectors((prev) =>
      prev.includes(sectorName)
        ? prev.filter((s) => s !== sectorName)
        : [...prev, sectorName]
    );
  }, []);

  const handleCreateQuickClient = useCallback(async () => {
    const c = await createQuickClient(agency?.id);
    logAudit(
      seller?.seller_code || "UNKNOWN",
      seller?.full_name || null,
      agency?.code || null,
      {
        actionType: "CLIENT_CREATED",
        entityType: "client",
        entityId: c?.id || null,
        summary: `Client divers créé (${c?.code || "divers"})`,
        metadata: { source: "pos_quick_client", client_code: c?.code || null },
      }
    );
    handleSelectClient(c);
    toast.success(
      isAr
        ? "تم اختيار زبون متنوع (#clients divers)"
        : "Client divers sélectionné (#clients divers)"
    );
  }, [agency?.id, agency?.code, seller?.seller_code, seller?.full_name, handleSelectClient, isAr]);

  /* GPS proximity sort */
  const handleSortByGps = useCallback(async () => {
    if (sortingByGps) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error(
        isAr
          ? "الموقع الجغرافي غير مدعوم في هذا الجهاز"
          : "Geolocalisation non supportee"
      );
      return;
    }
    setSortingByGps(true);
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 15000,
        })
      );
      const { latitude, longitude } = pos.coords;

      const haversine = (
        lat1: number,
        lng1: number,
        lat2: number,
        lng2: number
      ): number => {
        const R = 6371000;
        const dLat = ((lat2 - lat1) * Math.PI) / 180;
        const dLng = ((lng2 - lng1) * Math.PI) / 180;
        const a =
          Math.sin(dLat / 2) ** 2 +
          Math.cos((lat1 * Math.PI) / 180) *
            Math.cos((lat2 * Math.PI) / 180) *
            Math.sin(dLng / 2) ** 2;
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      };

      const localSorted = clientsListRef.current
        .filter((c) => c.latitude != null && c.longitude != null)
        .map((c) => ({
          client: c,
          distance: Math.round(
            haversine(latitude, longitude, c.latitude!, c.longitude!)
          ),
        }))
        .sort((a, b) => a.distance - b.distance);

      let results: { client: Client; distance: number }[] = [];
      try {
        results = await getNearbyClients({
          lat: latitude,
          lng: longitude,
          radiusMeters: 5000,
          limit: NEARBY_MAX_CLIENTS,
        });
      } catch {
        results = [];
      }

      const seen = new Set(results.map((r) => r.client.id));
      for (const r of localSorted) {
        if (results.length >= NEARBY_MAX_CLIENTS) break;
        if (seen.has(r.client.id)) continue;
        results.push(r);
        seen.add(r.client.id);
      }
      results = results.slice(0, NEARBY_MAX_CLIENTS);

      if (results.length === 0) {
        toast.warning(
          isAr
            ? "لم يتم العثور على زبائن بموقع محدد"
            : "Aucun client avec position trouvee"
        );
        return;
      }

      const sectors = Array.from(
        new Set(
          results
            .map((r) => r.client.sector?.name)
            .filter((s): s is string => !!s)
        )
      );
      setClientSearchText("");
      setSelectedSectorFilter("all");
      if (sectors.length > 0) setOpenSectors(sectors);

      toast.success(
        isAr
          ? `تم تحديد أقرب ${results.length} زبائن وفتح ${sectors.length} سكتور`
          : `${results.length} clients les plus proches — ${sectors.length} secteurs deplies`
      );
    } catch (err) {
      const code = (err as { code?: number })?.code;
      toast.error(
        code === 1
          ? isAr
            ? "تم رفض إذن الموقع الجغرافي — فعّل GPS"
            : "Permission de geolocalisation refusee — activez le GPS"
          : isAr
          ? "تعذر الحصول على موقعك الحالي"
          : "Impossible d'obtenir votre position actuelle"
      );
    } finally {
      setSortingByGps(false);
    }
  }, [sortingByGps, isAr]);

  /* Direct BL entry opens catalog immediately while still requiring client selection before item actions */
  const directOpenedRef = useRef(false);
  useEffect(() => {
    if (!directSale || directOpenedRef.current) return;
    directOpenedRef.current = true;
    setView("catalog");
  }, [directSale]);

  const applyPromotionsToCart = useCallback(
    (
      baseList: CartLine[],
      rules: PromotionRule[],
      inv: TruckInventoryItem[]
    ) => {
      const result = evaluateCartPromotions(baseList, rules, inv, isAr);
      if (result.hasNewPromoAdded) {
        toast.success(
          isAr
            ? "🎁 مبروك! تم تفعيل عرض مجاني دانون (Gratuité) في الفاتورة!"
            : "🎁 Bravo ! Gratuité Danone débloquée et ajoutée au ticket !"
        );
      }
      setAppliedPromos(result.appliedPromos);
      setTotalSavingsDH(result.totalSavingsDH);
      return result.updatedCart;
    },
    [isAr]
  );

  const handleToggleFefoSort = useCallback(() => {
    setFefoSortActive((v) => !v);
  }, []);

  const handleSelectCatalogItem = useCallback(
    (item: TruckInventoryItem) => {
      if (!requireSelectedClient()) return;
      if (catalogMode === "exchange") {
        setSelectedExchangeItem(item);
      } else {
        const exp = lookupNearestExpiry(
          nearestExpiryMap,
          item.product.code,
          item.product.ref
        );
        if (exp?.status === "EXPIRED") {
          toast.warning(
            isAr
              ? `⛔ تحذير صلاحية: المنتوج "${item.product.designation}" لديه دفعة منتهية الصلاحية (${exp.nearestDlcDate}) — تحقق من الدفعة قبل التسليم!`
              : `⛔ Alerte DLC : "${item.product.designation}" a un lot expiré (${exp.nearestDlcDate}) — vérifiez le lot avant livraison !`
          );
        }
        setSelectedTruckItem(item);
      }
    },
    [requireSelectedClient, catalogMode, nearestExpiryMap, isAr]
  );

  const handleOpenBarcodeScanner = useCallback(() => {
    if (!requireSelectedClient()) return;
    setShowBarcodeScanner(true);
  }, [requireSelectedClient]);

  const handleOpenCheckout = useCallback(() => {
    if (!requireSelectedClient()) return;
    setView("checkout");
  }, [requireSelectedClient]);

  const handleOpenCheckoutExchangePicker = useCallback(() => {
    if (!requireSelectedClient()) return;
    setExchangePickerSearch("");
    setShowCheckoutExchangePicker(true);
  }, [requireSelectedClient]);

  const handleAddToCart = useCallback(
    (item: TruckInventoryItem, qty: number, discount: number) => {
      if (item.product.optionCommande) {
        toast.error(
          isAr
            ? "هذا المنتوج مرهون بأمر توريد (Option Commande) ولا يمكن إضافته مباشرة إلى السلة."
            : "Ce produit est sous option commande et ne peut être ajouté directement au panier."
        );
        return;
      }
      if (!requireSelectedClient()) return;
      const exp = lookupNearestExpiry(
        nearestExpiryMap,
        item.product.code,
        item.product.ref
      );
      if (exp?.status === "EXPIRED") {
        toast.warning(
          isAr
            ? `⛔ تحذير: تم إدراج "${item.product.designation}" مع وجود دفعة منتهية (${exp.nearestDlcDate}) — تأكد من تسليم دفعة صالحة!`
            : `⛔ Attention : "${item.product.designation}" ajouté malgré un lot expiré (${exp.nearestDlcDate}) — vérifiez la DLC !`
        );
      }
      const up = computeUnitPrice(item.product.pu, priceType);
      setCart((prev) => {
        const existing = prev.find(
          (l) => l.product.id === item.product.id && !l.isPromo
        );
        let updatedList: CartLine[] = [];
        if (existing) {
          updatedList = prev.map((l) =>
            l.product.id === item.product.id && !l.isPromo
              ? { ...l, quantity: l.quantity + qty, discount }
              : l
          );
        } else {
          updatedList = [
            ...prev,
            {
              product: item.product,
              truckStock: item.stock,
              quantity: qty,
              discount,
              unitPrice: up,
            },
          ];
        }

        return applyPromotionsToCart(updatedList, promotionRules, products);
      });
      if (discount > 0) {
        logAudit(
          seller?.seller_code || "UNKNOWN",
          seller?.full_name || null,
          agency?.code || null,
          {
            actionType: "DISCOUNT_APPLIED",
            entityType: "cart",
            entityId: item.product.id,
            amount: computeLineTotal(qty, up, discount),
            summary: `Remise ${discount}% sur ${item.product.designation}`,
            metadata: {
              product_code: item.product.code,
              product_id: item.product.id,
              quantity: qty,
              discount_percent: discount,
              price_type: priceType,
            },
          }
        );
      }
      setSelectedTruckItem(null);
      toast.success(isAr ? "تمت الإضافة إلى السلة" : "Ajouté au panier");
    },
    [
      requireSelectedClient,
      priceType,
      isAr,
      applyPromotionsToCart,
      promotionRules,
      products,
      nearestExpiryMap,
    ]
  );

  const handleUpdateCartQty = useCallback(
    (productId: string, qty: number) => {
      setCart((prev) => {
        const updatedList = prev.map((l) =>
          l.product.id === productId && !l.isPromo ? { ...l, quantity: qty } : l
        );
        return applyPromotionsToCart(updatedList, promotionRules, products);
      });
    },
    [applyPromotionsToCart, promotionRules, products]
  );

  const handleRemoveFromCart = useCallback(
    (productId: string) => {
      setCart((prev) => {
        const updatedList = prev.filter((l) => l.product.id !== productId);
        return applyPromotionsToCart(updatedList, promotionRules, products);
      });
    },
    [applyPromotionsToCart, promotionRules, products]
  );

  const handleAddToExchangeCart = useCallback(
    (
      item: TruckInventoryItem,
      qty: number,
      unitPrice: number,
      reason: string,
      dlcDate?: string
    ) => {
      if (!requireSelectedClient()) return;
      const excl = checkArticleExclusion(
        {
          code: item.product.code,
          designation: item.product.designation,
          category: item.product.category,
        },
        returnPolicy
      );
      if (
        returnPolicy.enabled &&
        excl.excluded &&
        !isGlobalOverrideActive(returnPolicy)
      ) {
        toast.error(
          isAr
            ? `🚫 هذا المنتج (${item.product.designation}) مستثنى من الإرجاع افتراضياً — يتطلب تفعيل الاستثناء العام من Desktop`
            : `🚫 Article exclu du droit de retour : ${item.product.designation} (${excl.matchedRule}). Activez la dérogation globale sur Desktop.`
        );
        return;
      }
      setExchangeCart((prev) => {
        const idx = prev.findIndex((l) => l.product.id === item.product.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = {
            ...next[idx],
            quantity: qty,
            unitPrice,
            reason,
            dlcDate,
          };
          return next;
        }
        return [
          ...prev,
          {
            product: item.product,
            quantity: qty,
            unitPrice,
            reason,
            dlcDate,
          },
        ];
      });
      setSelectedExchangeItem(null);
      setShowCheckoutExchangePicker(false);
      toast.success(
        isAr
          ? `♻️ أضيف للتبديل (-${fmt(computeLineTotal(qty, unitPrice, 0))} DH)`
          : `♻️ Ajouté au Change (-${fmt(computeLineTotal(qty, unitPrice, 0))} DH)`
      );
    },
    [requireSelectedClient, isAr, returnPolicy]
  );

  const handleUpdateExchangeQty = useCallback(
    (productId: string, qty: number) => {
      setExchangeCart((prev) =>
        prev.map((l) =>
          l.product.id === productId ? { ...l, quantity: Math.max(1, qty) } : l
        )
      );
    },
    []
  );

  const handleRemoveFromExchangeCart = useCallback((productId: string) => {
    setExchangeCart((prev) => prev.filter((l) => l.product.id !== productId));
  }, []);

  const handleBarcodeScanned = useCallback(
    (barcode: string) => {
      if (!requireSelectedClient()) return;
      const cleanBarcode = barcode.trim().toLowerCase();
      const searchPool =
        catalogMode === "exchange" && exchangeCatalogProducts.length > 0
          ? exchangeCatalogProducts
          : products;
      const matched = searchPool.find((item) => {
        const c = item.product.code.toLowerCase();
        const r = (item.product.ref || "").toLowerCase();
        const id = item.product.id.toLowerCase();
        return (
          c === cleanBarcode ||
          r === cleanBarcode ||
          cleanBarcode.endsWith(c) ||
          c.endsWith(cleanBarcode) ||
          id === cleanBarcode
        );
      });

      if (matched) {
        if (catalogMode === "exchange") {
          const existing = exchangeCart.find(
            (l) => l.product.id === matched.product.id
          );
          const nextQty = (existing?.quantity || 0) + 1;
          const up =
            existing?.unitPrice ??
            computeUnitPrice(matched.product.pu, priceType);
          const reason =
            existing?.reason || exchangeReasons[0]?.id || "DLC / Périmé";
          handleAddToExchangeCart(
            matched,
            nextQty,
            up,
            reason,
            existing?.dlcDate
          );
          setRecentScannedLabel(`♻️ ${matched.product.designation}`);
        } else {
          handleAddToCart(matched, 1, 0);
          setRecentScannedLabel(`${matched.product.designation}`);
          toast.success(
            isAr
              ? `✓ أضيف للسلة: ${matched.product.designation} (+1)`
              : `✓ Ajouté au panier: ${matched.product.designation} (+1)`
          );
        }
      } else {
        toast.error(
          isAr
            ? `الباركود (${barcode}) غير موجود في القائمة`
            : `Code-barres (${barcode}) introuvable`
        );
      }
    },
    [
      catalogMode,
      exchangeCatalogProducts,
      products,
      exchangeCart,
      priceType,
      exchangeReasons,
      handleAddToExchangeCart,
      handleAddToCart,
      requireSelectedClient,
      isAr,
    ]
  );

  const handleUnlockExchangeQuota = useCallback(() => {
    setExchangeQuotaUnlockedBySupervisor(true);
    setExchangeSupervisorPin("");
    setExchangeSupervisorPinError(false);
    setShowExchangeQuotaModal(false);
  }, []);

  const handleCycleViewMode = useCallback(() => {
    setViewMode((m) =>
      m === "list" ? "table" : m === "table" ? "grid" : "list"
    );
  }, []);

  const clearCart = useCallback(() => {
    if (cart.length === 0) return
    logAudit(
      seller?.seller_code || "UNKNOWN",
      seller?.full_name || null,
      agency?.code || null,
      {
        actionType: "CART_CLEARED",
        entityType: "cart",
        amount: cartTotal,
        summary: `Panier vidé (${cart.length} article(s))`,
        metadata: {
          item_count: cart.length,
          items: cart.map((line) => ({
            product_code: line.product.code,
            quantity: line.quantity,
            discount: line.discount,
          })),
        },
      }
    );
    setCart([]);
  }, [cart, cartTotal, seller?.seller_code, seller?.full_name, agency?.code]);

  const handleValidateSale = useCallback(async () => {
    if (!seller?.id || cart.length === 0) return;
    if (!hasSelectedClient) {
      toast.error(
        isAr
          ? "يرجى اختيار الزبون أولاً قبل تأكيد الفاتورة"
          : "Veuillez d'abord sélectionner un client"
      );
      setView("clients");
      return;
    }

    // Strict P.Min Enforcement Check
    const invalidLine = cart.find((l) => {
      const minP = l.product.pu ? l.product.pu * 0.85 : 0;
      const net = l.unitPrice * (1 - l.discount / 100);
      return net < minP && l.discount < 100;
    });
    if (invalidLine) {
      toast.error(
        isAr
          ? `لا يمكن تسجيل الفاتورة: المنتج "${invalidLine.product.designation}" تحت الحد الأدنى للسعر!`
          : `Validation impossible: Le produit "${invalidLine.product.designation}" est sous le P.Min !`
      );
      return;
    }

    if (exchangeTotal > cartTotal + 0.001) {
      toast.error(
        isAr
          ? `قيمة التبديل (${fmt(exchangeTotal)} DH) تتجاوز إجمالي المبيعات (${fmt(cartTotal)} DH) — أضف المواد البديلة للفاتورة أو خفض كمية التبديل`
          : `Le Change (${fmt(exchangeTotal)} DH) dépasse le total vente (${fmt(cartTotal)} DH) — ajoutez des articles ou réduisez le change`
      );
      return;
    }

    if (exchangeCart.length > 0) {
      const policyCheck = evaluateReturnRequest({
        policy: returnPolicy,
        clientId: client.id || null,
        clientCode: client.code || null,
        sellerCode: seller?.seller_code || null,
        pendingReturnAmountDH: exchangeTotal,
        items: exchangeCart.map((ex) => ({
          code: ex.product.code,
          designation: ex.product.designation,
          category: ex.product.category,
          quantity: ex.quantity,
          amountDH: computeLineTotal(ex.quantity, ex.unitPrice, 0),
        })),
        context: {
          ...returnContext,
          sellerDailyReturnsDH: Math.max(
            usedTodayExchangeDH,
            returnContext.sellerDailyReturnsDH
          ),
        },
      });
      if (!policyCheck.allowed) {
        toast.error(
          policyCheck.violations
            .map((v) => (isAr ? v.messageAr : v.messageFr))
            .join(" — ")
        );
        return;
      }
    }

    if (
      exchangeCart.length > 0 &&
      usedTodayExchangeDH + exchangeTotal > dailyExchangeQuotaDH &&
      !exchangeQuotaUnlockedBySupervisor
    ) {
      setShowExchangeQuotaModal(true);
      toast.error(
        isAr
          ? `تجاوزت كوطا التبديل اليومية (${fmt(dailyExchangeQuotaDH)} DH) — يرجى إدخال كود المشرف`
          : `Plafond Change journalier (${fmt(dailyExchangeQuotaDH)} DH) dépassé — code superviseur requis`
      );
      return;
    }

    if (
      payment.method === "CREDIT" &&
      creditEvaluation.isBlocked &&
      !creditUnlockedBySupervisor
    ) {
      logAudit(
        seller.seller_code,
        seller.full_name,
        agency?.code || null,
        {
          actionType: "CREDIT_LIMIT_BLOCKED",
          entityType: "client",
          entityId: client.id || null,
          amount: netInvoiceTotal,
          summary: "Vente à crédit bloquée: plafond de crédit dépassé",
          metadata: {
            client_code: client.code || null,
            payment_method: payment.method,
            credit_status: creditEvaluation.status,
            current_balance: creditEvaluation.balance,
            credit_limit: creditEvaluation.creditLimit,
            new_balance_after_sale: creditEvaluation.newBalanceAfterSale,
            overdue_amount: creditEvaluation.overdueAmount,
          },
        }
      );
      setShowSupervisorModal(true);
      toast.error(
        isAr
          ? "البيع بالكريدي محظور لهذا الزبون (تجاوز السقف أو كاش فقط) — يستوجب إذن المشرف!"
          : "Vente à crédit bloquée (plafond dépassé ou client comptant) — code superviseur requis !"
      );
      return;
    }

    if (
      payment.method === "ESPECE" &&
      netInvoiceTotal > 0 &&
      payment.regAmount <= 0
    ) {
      toast.error(
        isAr ? "يرجى إدخال المبلغ المدفوع" : "Veuillez saisir le montant reçu"
      );
      return;
    }

    setSubmitting(true);
    const effectiveClientName = client.name || "#clients divers زبناء الشاحنة";
    try {
      const items: SaleItemInput[] = cart.map((l) => ({
        productId: l.product.id,
        quantity: l.quantity,
        packageCount: Math.ceil(l.quantity / (l.product.packaging_qty || 1)),
        unitPrice: l.unitPrice,
        discount: l.discount,
        totalLine: computeLineTotal(l.quantity, l.unitPrice, l.discount),
      }));

      const exchangeItemsPayload: SaleExchangeItemInput[] = exchangeCart.map(
        (ex) => ({
          productId: ex.product.id,
          code: ex.product.code,
          ref: ex.product.ref || null,
          designation: ex.product.designation,
          quantity: ex.quantity,
          unitPrice: ex.unitPrice,
          totalLine: computeLineTotal(ex.quantity, ex.unitPrice, 0),
          reason: ex.reason,
          dlcDate: ex.dlcDate || null,
        })
      );

      // Save client's order history for 1-click repeat & smart suggestions
      saveClientOrderHistory(
        client.id || "divers",
        client.code || "999",
        cart
          .filter((l) => !l.isPromo)
          .map((l) => ({
            productId: l.product.id,
            productCode: l.product.code,
            designation: l.product.designation,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
          }))
      );

      // Silently capture current GPS coordinates (max 1.5s wait)
      let gpsLat: number | undefined;
      let gpsLng: number | undefined;
      let geofenceStatus: "INSIDE" | "OUTSIDE" | "UNKNOWN" = "UNKNOWN";
      let geofenceDistanceM: number | null = null;
      if (typeof window !== "undefined" && "geolocation" in navigator) {
        try {
          const pos = await new Promise<GeolocationPosition>(
            (resolve, reject) => {
              navigator.geolocation.getCurrentPosition(resolve, reject, {
                timeout: 1500,
              });
            }
          );
          gpsLat = Number(pos.coords.latitude.toFixed(6));
          gpsLng = Number(pos.coords.longitude.toFixed(6));

          // Evaluate geofence against client coordinates if available
          if (client.id && client.id !== "divers" && client.latitude != null && client.longitude != null) {
            const geofenceResult = evaluateGeofence(
              gpsLat,
              gpsLng,
              client.latitude,
              client.longitude,
              DEFAULT_GEOFENCE_RADIUS_M
            );
            geofenceStatus = geofenceResult.status;
            geofenceDistanceM = geofenceResult.distanceMeters;

            // Record GPS ping event to fleet tracking
            const pingEvent = buildGpsPingEvent(
              seller?.seller_code || "UNKNOWN",
              seller?.full_name || "Unknown Seller",
              null, // vehicleId
              agency?.code || "",
              "SALE",
              gpsLat,
              gpsLng,
              {
                accuracy_m: null,
                speed_kmh: null,
                client_code: client.code || "",
                client_name: client.name || "",
                geofence_distance_m: geofenceDistanceM,
                geofence_status: geofenceStatus,
                source: "PDA",
                isOffline: false,
                recorded_at: new Date(),
              }
            );
            
            if (pingEvent) {
              recordFieldGpsPing(pingEvent);
            }
          }
        } catch {
          // GPS optional — never block sale
        }
      }

      const persistDailyExchangeLog = (invoiceNumberRef: string) => {
        if (exchangeItemsPayload.length === 0) return;
        try {
          const todayKey = new Date().toISOString().split("T")[0];
          const existingRaw = localStorage.getItem(STORAGE_KEY_DAILY_EXCHANGES);
          const existingList = existingRaw ? JSON.parse(existingRaw) : [];
          const nextEntry = {
            id: `ech-sale-${Date.now()}`,
            dateIso: new Date().toISOString(),
            dateKey: todayKey,
            sellerCode: seller.seller_code || "105",
            clientCode: client.code || "999",
            clientName: effectiveClientName,
            returnedCode: exchangeItemsPayload.map((e) => e.code).join(", "),
            returnedName: exchangeItemsPayload
              .map((e) => `${e.quantity}× ${e.designation || e.code}`)
              .join(" | "),
            returnedQty: exchangeItemsPayload.reduce(
              (s, e) => s + e.quantity,
              0
            ),
            replacementCode: invoiceNumberRef,
            replacementName: isAr ? "مخصوم من الفاتورة" : "Déduit de la facture",
            replacementQty: 0,
            valueDH: exchangeTotal,
            reason: exchangeItemsPayload.map((e) => e.reason).join(", "),
            source: "INVOICE_DEDUCTED",
          };
          const updated = [
            nextEntry,
            ...(Array.isArray(existingList) ? existingList : []),
          ].slice(0, 200);
          safeLocalStorageSetItem(
            STORAGE_KEY_DAILY_EXCHANGES,
            JSON.stringify(updated)
          );
          setUsedTodayExchangeDH(
            (prev) => Math.round((prev + exchangeTotal) * 100) / 100
          );
        } catch {
          // ignore localStorage errors
        }
      };

      const effectivePaidForNet =
        payment.method === "ESPECE"
          ? computePaymentSettlement(
              netInvoiceTotal,
              "ESPECE",
              payment.regAmount
            ).effectiveReg
          : payment.method === "CHEQ/EFF"
          ? payment.regAmount > 0
            ? computePaymentSettlement(
                netInvoiceTotal,
                "CHEQ/EFF",
                payment.regAmount
              ).effectiveReg
            : netInvoiceTotal
          : 0;

      if (!isOnline()) {
        const queueId = await queueOfflineSale({
          sellerId: seller.id,
          agencyId: agency?.id || "",
          clientId: client.id || "divers",
          clientName: effectiveClientName,
          clientCode: client.code || "999",
          items: items.map((it) => {
            const line = cart.find((l) => l.product.id === it.productId);
            return {
              productId: it.productId,
              productCode: line?.product.code || "",
              designation: line?.product.designation || "",
              quantity: it.quantity,
              unitPrice: it.unitPrice,
              discount: it.discount,
              totalLine: it.totalLine,
            };
          }),
          paymentMethod: payment.method,
          regAmount: effectivePaidForNet,
          discount: 0,
          grossTotal: cartTotal,
          exchangeTotal,
          exchangeItems: exchangeItemsPayload,
          total: netInvoiceTotal,
          checkNumber:
            payment.method === "CHEQ/EFF" ? payment.checkNumber || null : null,
          dueDate: payment.method === "CREDIT" ? null : payment.dueDate || null,
          signature: clientSignature || undefined,
          casiersDelivered: boxesDelivered,
          casiersReturned: boxesReturned,
          casiersBalanceAfter: newCasierBalance,
        });
        persistDailyExchangeLog(queueId);
        logAudit(
          seller.seller_code,
          seller.full_name,
          agency?.code || null,
          {
            actionType: "SALE_CREATED",
            entityType: "sale",
            entityId: queueId,
            amount: netInvoiceTotal,
            summary: `Vente enregistrée hors ligne ${queueId}`,
            isOffline: true,
            metadata: {
              client_code: client.code || "999",
              items_count: items.length,
              payment_method: payment.method,
              total: netInvoiceTotal,
              exchange_total: exchangeTotal,
            },
          }
        );
        if (client.id && client.id !== "divers") {
          recordClientVisit({
            clientId: client.id,
            sellerId: seller.id,
            agencyId: agency?.id,
            outcome: "SALE",
            gpsLat: gpsLat ?? null,
            gpsLng: gpsLng ?? null,
          }).catch(() => {});

          // Record PAYMENT GPS ping if payment was made and GPS was captured (offline)
          if (payment.method !== "CREDIT" && gpsLat !== undefined && gpsLng !== undefined) {
            const paymentPingEvent = buildGpsPingEvent(
              seller?.seller_code || "UNKNOWN",
              seller?.full_name || "Unknown Seller",
              null,
              agency?.code || "",
              "PAYMENT",
              gpsLat,
              gpsLng,
              {
                accuracy_m: null,
                speed_kmh: null,
                client_code: client.code || "",
                client_name: client.name || "",
                geofence_distance_m: geofenceDistanceM,
                geofence_status: geofenceStatus,
                source: "PDA",
                isOffline: true,
                recorded_at: new Date(),
              }
            );
            
            if (paymentPingEvent) {
              recordFieldGpsPing(paymentPingEvent);
            }
          }
        }
        toast.success(
          isAr
            ? "تم تسجيل المبيعة محلياً — ستتم المزامنة عند الاتصال"
            : "Vente enregistrée hors-ligne — synchronisation dès connexion"
        );
        clearCart();
        setClient(EMPTY_CLIENT);
        setExchangeCart([]);
        setCatalogMode("sale");
        setClientSignature(null);
        setCashGiven("");
        setAppliedPromos([]);
        setTotalSavingsDH(0);
        setCreditUnlockedBySupervisor(false);
        setExchangeQuotaUnlockedBySupervisor(false);
        resetEmballageCounts();
        setPayment({
          method: "ESPECE",
          regAmount: 0,
          checkNumber: "",
          dueDate: "",
        });
        setView("catalog");
      } else {
        const saleIdempotencyKey =
          typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : `sale-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const invoice = await createSale({
          sellerId: seller.id,
          clientId: client.id || "divers",
          items,
          paymentMethod: payment.method,
          regAmount: effectivePaidForNet,
          discount: 0,
          exchangeItems: exchangeItemsPayload,
          exchangeTotal,
          checkNumber:
            payment.method === "CHEQ/EFF" ? payment.checkNumber || null : null,
          dueDate: payment.method === "CREDIT" ? null : payment.dueDate || null,
          idempotencyKey: saleIdempotencyKey,
          signature: clientSignature || undefined,
          casiersDelivered: boxesDelivered,
          casiersReturned: boxesReturned,
          gpsLat: gpsLat ?? null,
          gpsLng: gpsLng ?? null,
        });
        logAudit(
          seller.seller_code,
          seller.full_name,
          agency?.code || null,
          {
            actionType: "SALE_CREATED",
            entityType: "sale",
            entityId: invoice.id || invoice.invoice_number,
            amount: netInvoiceTotal,
            summary: `Vente enregistrée ${invoice.invoice_number}`,
            metadata: {
              client_code: client.code || "999",
              items_count: items.length,
              payment_method: payment.method,
              total: netInvoiceTotal,
              exchange_total: exchangeTotal,
            },
          }
        );
        persistDailyExchangeLog(invoice.invoice_number);
        if (client.id && client.id !== "divers") {
          recordClientVisit({
            clientId: client.id,
            sellerId: seller.id,
            agencyId: agency?.id,
            outcome: "SALE",
            saleId: invoice?.id || undefined,
            gpsLat: gpsLat ?? null,
            gpsLng: gpsLng ?? null,
          }).catch(() => {});

          // Record PAYMENT GPS ping if payment was made and GPS was captured
          if (payment.method !== "CREDIT" && gpsLat !== undefined && gpsLng !== undefined) {
            const paymentPingEvent = buildGpsPingEvent(
              seller?.seller_code || "UNKNOWN",
              seller?.full_name || "Unknown Seller",
              null,
              agency?.code || "",
              "PAYMENT",
              gpsLat,
              gpsLng,
              {
                accuracy_m: null,
                speed_kmh: null,
                client_code: client.code || "",
                client_name: client.name || "",
                geofence_distance_m: geofenceDistanceM,
                geofence_status: geofenceStatus,
                source: "PDA",
                isOffline: false,
                recorded_at: new Date(),
              }
            );
            
            if (paymentPingEvent) {
              recordFieldGpsPing(paymentPingEvent);
            }
          }

          if (payment.method === "CREDIT") {
            fetch("/api/telegram/alert", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                title: `💳 Vente à Crédit Enregistrée — ${client.name}`,
                type: "VENTE_CREDIT",
                severity: (client.balance || 0) > 1000 ? "warning" : "info",
                agency: agency?.name || agency?.code || "-",
                user: seller.full_name || seller.seller_code,
                message: `Client: ${client.name} (#${client.code})\nMontant Brut: ${cartTotal.toFixed(2)} DH${exchangeTotal > 0 ? `\nChange Déduit: -${exchangeTotal.toFixed(2)} DH` : ""}\nNet Facture: ${netInvoiceTotal.toFixed(2)} DH\nAncien Solde: ${(client.balance || 0).toFixed(2)} DH\nNouveau Solde Est.: ${((client.balance || 0) + netInvoiceTotal).toFixed(2)} DH`,
              }),
            }).catch(() => {});
          }
        }
        setLastInvoice(invoice);
        setShowReceipt(true);
        clearCart();
        setClient(EMPTY_CLIENT);
        setExchangeCart([]);
        setCatalogMode("sale");
        setClientSignature(null);
        setCashGiven("");
        setAppliedPromos([]);
        setTotalSavingsDH(0);
        setCreditUnlockedBySupervisor(false);
        setExchangeQuotaUnlockedBySupervisor(false);
        resetEmballageCounts();
        setPayment({
          method: "ESPECE",
          regAmount: 0,
          checkNumber: "",
          dueDate: "",
        });
        setView("catalog");
      }
    } catch (e) {
      toast.error(
        e instanceof Error
          ? e.message
          : isAr
          ? "فشل تنفيذ العملية"
          : "Échec de l'opération"
      );
    } finally {
      setSubmitting(false);
    }
  }, [
    seller,
    client,
    cart,
    exchangeCart,
    exchangeTotal,
    cartTotal,
    netInvoiceTotal,
    usedTodayExchangeDH,
    dailyExchangeQuotaDH,
    exchangeQuotaUnlockedBySupervisor,
    returnPolicy,
    returnContext,
    creditEvaluation.isBlocked,
    creditUnlockedBySupervisor,
    boxesDelivered,
    boxesReturned,
    resetEmballageCounts,
    clearCart,
    newCasierBalance,
    payment,
    agency,
    clientSignature,
    hasSelectedClient,
    isAr,
  ]);

  return {
    router,
    seller,
    isAr,
    view,
    setView,
    urlClientId,
    scanClient,
    goCatalog,
    resolvingScan,
    showBarcodeScanner,
    setShowBarcodeScanner,
    showClientBarcodeScanner,
    setShowClientBarcodeScanner,
    client,
    hasSelectedClient,
    requireSelectedClient,
    products,
    loadingProducts,
    catalogMode,
    setCatalogMode,
    priceType,
    showPrice,
    setShowPrice,
    viewMode,
    handleCycleViewMode,
    clientViewMode,
    toggleClientViewMode,
    familyFilter,
    setFamilyFilter,
    showFamDropdown,
    setShowFamDropdown,
    searchQuery,
    setSearchQuery,
    selectedTruckItem,
    setSelectedTruckItem,
    selectedExchangeItem,
    setSelectedExchangeItem,
    families,
    nearestExpiryMap,
    fefoSortActive,
    fefoUrgentCount,
    handleToggleFefoSort,
    clientsList,
    loadingClients,
    clientSearchText,
    setClientSearchText,
    selectedSectorFilter,
    setSelectedSectorFilter,
    showClientEyeModal,
    setShowClientEyeModal,
    openSectors,
    handleToggleSector,
    sortingByGps,
    todayScheduledSectorKeys,
    visitTab,
    setVisitTab,
    selectedVisitReason,
    setSelectedVisitReason,
    visitCustomNote,
    setVisitCustomNote,
    savingVisit,
    savingSchedule,
    editFrequency,
    editVisitDays,
    visitEvaluation,
    handleClientScan,
    handleFrequencyChange,
    toggleVisitDay,
    handleSaveVisitSchedule,
    handleConfirmNoSaleVisit,
    cart,
    exchangeCart,
    exchangeReasons,
    showCheckoutExchangePicker,
    setShowCheckoutExchangePicker,
    exchangePickerSearch,
    setExchangePickerSearch,
    usedTodayExchangeDH,
    dailyExchangeQuotaDH,
    exchangeQuotaUnlockedBySupervisor,
    showExchangeQuotaModal,
    setShowExchangeQuotaModal,
    exchangeSupervisorPin,
    setExchangeSupervisorPin,
    exchangeSupervisorPinError,
    setExchangeSupervisorPinError,
    handleUnlockExchangeQuota,
    payment,
    setPayment,
    showReceipt,
    setShowReceipt,
    lastInvoice,
    setClientSignature,
    recentScannedLabel,
    cashGiven,
    setCashGiven,
    submitting,
    promotionRules,
    showPromotionsModal,
    setShowPromotionsModal,
    appliedPromos,
    totalSavingsDH,
    creditUnlockedBySupervisor,
    setCreditUnlockedBySupervisor,
    showSupervisorModal,
    setShowSupervisorModal,
    consigneEmballages,
    emballageCounts,
    setEmballageCount,
    prevBoxBalance,
    netBoxMvt,
    newCasierBalance,
    filteredProducts,
    filteredExchangePickerProducts,
    availableSectors,
    filteredClients,
    cartTotal,
    cartArticles,
    exchangeTotal,
    netInvoiceTotal,
    creditEvaluation,
    handleSelectClient,
    handleRefreshClients,
    handleCreateQuickClient,
    handleSortByGps,
    handleSelectCatalogItem,
    handleOpenBarcodeScanner,
    handleOpenCheckout,
    handleOpenCheckoutExchangePicker,
    handleAddToCart,
    handleUpdateCartQty,
    handleRemoveFromCart,
    handleAddToExchangeCart,
    handleUpdateExchangeQty,
    handleRemoveFromExchangeCart,
    handleBarcodeScanned,
    clearCart,
    handleValidateSale,
  };
}

export type NewSaleController = ReturnType<typeof useNewSaleController>;
