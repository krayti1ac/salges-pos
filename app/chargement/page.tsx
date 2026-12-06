"use client";

import { Suspense, useEffect, useState, useMemo, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  Truck,
  Package,
  Search,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Plus,
  Minus,
  Calendar,
  Send,
  RefreshCw,
  Clock,
  Sparkles,
  ClipboardList,
  Edit3,
  MessageSquare,
} from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getProductsForSelect, getTruckInventory } from "@/lib/actions/inventory";
import { getPreOrders } from "@/lib/actions/operations";
import { formatAmount } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { safeLocalStorageSetItem, safeLocalStorageGetItem } from "@/lib/safe-storage";

const CHARGEMENT_DRAFT_KEY = "salges_chargement_draft_v2";
const LOCAL_PREORDERS_KEY = "salges_pre_orders_v1";

interface CatalogEntry {
  id: string;
  code: string;
  designation: string;
  pu: number;
  packagingQty: number;
  truckStockUnits: number;
}

interface LoadingRequestLine {
  productId?: string;
  code: string;
  designation: string;
  pu: number;
  packagingQty: number;
  requestedCasiers: number;
  requestedUnits: number;
  approvedCasiers?: number;
  approvedUnits?: number;
  casiers: number;
  units: number;
  totalValue: number;
}

interface LoadingRequestRecord {
  id: string;
  sellerId: string;
  sellerCode: string;
  sellerName: string;
  agencyCode: string;
  agencyName?: string;
  targetDate: string;
  requestedTotalCasiers?: number;
  requestedTotalValueDH?: number;
  approvedTotalCasiers?: number;
  approvedTotalValueDH?: number;
  totalCasiers: number;
  totalValueDH: number;
  items: LoadingRequestLine[];
  status: "EN_ATTENTE_MAGASINIER" | "PREPAREE_DEPOT" | "CHARGEE" | "REFUSEE";
  notes?: string;
  adminNote?: string;
  approvedAt?: string;
  approvedBy?: string;
  createdAt: string;
  updatedAt?: string;
}

function formatDateTimeLabel(iso: string | undefined, isAr: boolean): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(isAr ? "ar-MA" : "fr-FR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ChargementContent() {
  const { seller, isAuthenticated, agency } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";
  const searchParams = useSearchParams();

  const initialTab = searchParams.get("tab") === "history" ? "history" : "request";
  const [activeTab, setActiveTab] = useState<"request" | "history">(initialTab);
  const [viewMode, toggleViewMode] = useViewMode("chargement_prep", "cards");

  const today = useMemo(() => new Date().toISOString().split("T")[0], []);
  const tomorrow = useMemo(
    () => new Date(Date.now() + 86400000).toISOString().split("T")[0],
    []
  );
  const [targetDate, setTargetDate] = useState(tomorrow);
  const [editingRequestId, setEditingRequestId] = useState<string | null>(null);
  const [sellerNote, setSellerNote] = useState("");

  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  // Map of productCode -> { casiers, units }
  const [qtyMap, setQtyMap] = useState<Record<string, { casiers: number; units: number }>>({});
  const [submitting, setSubmitting] = useState(false);

  const [sentRequests, setSentRequests] = useState<LoadingRequestRecord[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);

  useEffect(() => {
    if (searchParams.get("tab") === "history") {
      setActiveTab("history");
    }
  }, [searchParams]);

  const fetchSentRequests = useCallback(async () => {
    setLoadingRequests(true);
    try {
      const res = await fetch("/api/sync-loading-requests", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        const all: LoadingRequestRecord[] = Array.isArray(json?.requests) ? json.requests : [];
        const myCode = String(seller?.seller_code || "").trim();
        const filtered = myCode
          ? all.filter((r) => !r.sellerCode || String(r.sellerCode).trim() === myCode)
          : all;
        setSentRequests(filtered);
      }
    } catch {
      // keep existing state when offline
    } finally {
      setLoadingRequests(false);
    }
  }, [seller?.seller_code]);

  useEffect(() => {
    let mounted = true;
    setLoadingCatalog(true);
    Promise.all([
      getProductsForSelect().catch(() => []),
      seller?.id ? getTruckInventory(seller.id).catch(() => []) : Promise.resolve([]),
    ])
      .then(([prods, inv]) => {
        if (!mounted) return;
        const stockByCode = new Map<string, number>();
        const byCode = new Map<string, CatalogEntry>();

        inv.forEach((it) => {
          stockByCode.set(it.product.code, it.stock);
          const pack = it.product.packaging_qty && it.product.packaging_qty > 1 ? it.product.packaging_qty : 1;
          byCode.set(it.product.code, {
            id: it.product.id,
            code: it.product.code,
            designation: it.product.designation,
            pu: Number(it.product.pu || 0),
            packagingQty: pack,
            truckStockUnits: Number(it.stock || 0),
          });
        });

        (prods as any[]).forEach((p) => {
          const code = String(p.code || "").trim();
          if (!code) return;
          const pack = p.packaging_qty && p.packaging_qty > 1 ? Number(p.packaging_qty) : 1;
          if (!byCode.has(code)) {
            byCode.set(code, {
              id: String(p.id || code),
              code,
              designation: String(p.designation || code),
              pu: Number(p.pu || 0),
              packagingQty: pack,
              truckStockUnits: stockByCode.get(code) ?? 0,
            });
          }
        });

        setCatalog(Array.from(byCode.values()));
      })
      .finally(() => {
        if (mounted) setLoadingCatalog(false);
      });

    return () => {
      mounted = false;
    };
  }, [seller?.id]);

  // Restore local draft for targetDate
  useEffect(() => {
    try {
      const raw = safeLocalStorageGetItem(CHARGEMENT_DRAFT_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.targetDate === targetDate && parsed.qtyMap) {
        setQtyMap(parsed.qtyMap);
        if (typeof parsed.sellerNote === "string") setSellerNote(parsed.sellerNote);
      }
    } catch {
      // ignore
    }
  }, [targetDate]);

  useEffect(() => {
    try {
      safeLocalStorageSetItem(
        CHARGEMENT_DRAFT_KEY,
        JSON.stringify({ targetDate, qtyMap, sellerNote })
      );
    } catch {
      // ignore
    }
  }, [targetDate, qtyMap, sellerNote]);

  useEffect(() => {
    void fetchSentRequests();
    const onRefresh = () => void fetchSentRequests();
    const onVis = () => {
      if (document.visibilityState === "visible") void fetchSentRequests();
    };
    window.addEventListener("online", onRefresh);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("online", onRefresh);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [fetchSentRequests]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (c) =>
        c.code.toLowerCase().includes(q) || c.designation.toLowerCase().includes(q)
    );
  }, [catalog, searchQuery]);

  const requestLines = useMemo<LoadingRequestLine[]>(() => {
    const out: LoadingRequestLine[] = [];
    catalog.forEach((item) => {
      const entry = qtyMap[item.code];
      if (!entry) return;
      const cas = Math.max(0, Number(entry.casiers || 0));
      const un = Math.max(0, Number(entry.units || 0));
      if (cas === 0 && un === 0) return;
      const totalUnits = item.packagingQty > 1 ? cas * item.packagingQty + un : cas + un;
      out.push({
        productId: item.id,
        code: item.code,
        designation: item.designation,
        pu: item.pu,
        packagingQty: item.packagingQty,
        requestedCasiers: item.packagingQty > 1 ? cas : 0,
        requestedUnits: item.packagingQty > 1 ? un : totalUnits,
        casiers: item.packagingQty > 1 ? cas : 0,
        units: item.packagingQty > 1 ? un : totalUnits,
        totalValue: Number((totalUnits * item.pu).toFixed(2)),
      });
    });
    return out;
  }, [catalog, qtyMap]);

  const summary = useMemo(() => {
    const totalCasiers = requestLines.reduce((acc, l) => acc + l.requestedCasiers, 0);
    const totalUnits = requestLines.reduce(
      (acc, l) =>
        acc + (l.packagingQty > 1 ? l.requestedCasiers * l.packagingQty + l.requestedUnits : l.requestedUnits),
      0
    );
    const totalValueDH = requestLines.reduce((acc, l) => acc + l.totalValue, 0);
    return { totalCasiers, totalUnits, totalValueDH, count: requestLines.length };
  }, [requestLines]);

  const setItemQty = (code: string, field: "casiers" | "units", value: number, pack: number) => {
    const safeVal = Math.max(0, Math.floor(value || 0));
    setQtyMap((prev) => {
      const cur = prev[code] || { casiers: 0, units: 0 };
      const nextCas = field === "casiers" ? Math.min(999, safeVal) : cur.casiers;
      const nextUn =
        field === "units"
          ? pack > 1
            ? Math.min(pack - 1, safeVal)
            : Math.min(9999, safeVal)
          : cur.units;
      if (nextCas === 0 && nextUn === 0) {
        const clone = { ...prev };
        delete clone[code];
        return clone;
      }
      return { ...prev, [code]: { casiers: nextCas, units: nextUn } };
    });
  };

  const handleAutoSuggest = async () => {
    const preOrderNeedsByCode: Record<string, number> = {};
    try {
      const raw = safeLocalStorageGetItem(LOCAL_PREORDERS_KEY);
      const localList = raw ? JSON.parse(raw) : [];
      const remote = await getPreOrders().catch(() => []);
      const all = [...(Array.isArray(localList) ? localList : []), ...(Array.isArray(remote) ? remote : [])];
      all
        .filter((po: any) => po && po.status !== "CONVERTED")
        .forEach((po: any) => {
          (po.items || []).forEach((it: any) => {
            const match = catalog.find(
              (c) => c.id === it.productId || c.code === it.productCode
            );
            if (match) {
              preOrderNeedsByCode[match.code] =
                (preOrderNeedsByCode[match.code] || 0) + (Number(it.quantity) || 0);
            }
          });
        });
    } catch {
      // ignore
    }

    const nextMap: Record<string, { casiers: number; units: number }> = {};
    catalog.slice(0, 15).forEach((c, idx) => {
      const pack = c.packagingQty > 1 ? c.packagingQty : 12;
      const preUnits = preOrderNeedsByCode[c.code] || 0;
      const targetUnits = (idx < 5 ? 12 : 6) * pack + preUnits;
      const neededUnits = Math.max(0, targetUnits - c.truckStockUnits);
      const neededCas = Math.ceil(neededUnits / pack);
      if (neededCas > 0) {
        nextMap[c.code] = {
          casiers: c.packagingQty > 1 ? neededCas : 0,
          units: c.packagingQty > 1 ? 0 : neededCas * pack,
        };
      }
    });

    setQtyMap(nextMap);
    toast.success(
      isAr
        ? "تم احتساب اقتراح الشحن المقبل حسب متبقي الشاحنة وطلبيات الزبناء ✨"
        : "Proposition calculée selon le reste camion et les commandes clients ✨"
    );
  };

  const handleClearAll = () => {
    setQtyMap({});
    setEditingRequestId(null);
    setSellerNote("");
    toast.info(isAr ? "تم تفريغ قائمة التحضير" : "Sélection réinitialisée");
  };

  const handleEditPendingRequest = (req: LoadingRequestRecord) => {
    const next: Record<string, { casiers: number; units: number }> = {};
    (req.items || []).forEach((ln) => {
      const reqCas = Number(ln.requestedCasiers ?? ln.casiers ?? 0);
      const reqUn = Number(ln.requestedUnits ?? ln.units ?? 0);
      if (reqCas > 0 || reqUn > 0) {
        next[ln.code] = { casiers: reqCas, units: reqUn };
      }
    });
    setTargetDate(req.targetDate);
    setQtyMap(next);
    setSellerNote(req.notes || "");
    setEditingRequestId(req.id);
    setActiveTab("request");
    toast.info(
      isAr
        ? "يمكنك تعديل الكميات المطلوبة وإعادة إرسالها للمكتب"
        : "Modifiez les quantités demandées puis renvoyez au bureau"
    );
  };

  const handleSubmitRequest = async () => {
    if (!seller?.seller_code || requestLines.length === 0) {
      toast.error(
        isAr
          ? "يرجى تحديد الكميات المطلوبة للشحن أولاً"
          : "Veuillez saisir au moins un article à charger"
      );
      return;
    }

    setSubmitting(true);
    try {
      const existingPendingForDate = sentRequests.find(
        (r) => r.targetDate === targetDate && r.status === "EN_ATTENTE_MAGASINIER"
      );
      const requestId =
        editingRequestId ||
        existingPendingForDate?.id ||
        `CHRG-${seller.seller_code}-${targetDate}`;
      const nowIso = new Date().toISOString();

      const requestRecord: LoadingRequestRecord = {
        id: requestId,
        sellerId: seller.id || "",
        sellerCode: seller.seller_code,
        sellerName: seller.full_name || seller.seller_code,
        agencyCode: agency?.code || agency?.id || "",
        agencyName: agency?.name || "",
        targetDate,
        requestedTotalCasiers: summary.totalCasiers,
        requestedTotalValueDH: Number(summary.totalValueDH.toFixed(2)),
        totalCasiers: summary.totalCasiers,
        totalValueDH: Number(summary.totalValueDH.toFixed(2)),
        items: requestLines,
        status: "EN_ATTENTE_MAGASINIER",
        notes: sellerNote.trim() || undefined,
        createdAt: existingPendingForDate?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const res = await fetch("/api/sync-loading-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestItem: requestRecord }),
      });

      if (!res.ok) throw new Error("Sync failed");

      setEditingRequestId(null);
      await fetchSentRequests();
      setActiveTab("history");
      toast.success(
        isAr
          ? `تم إرسال طلب الشحن المقبل (${summary.totalCasiers} صندوق) إلى نسخة المكتب بنجاح ✓`
          : `Demande de chargement (${summary.totalCasiers} casiers) envoyée au bureau ✓`
      );
    } catch {
      toast.error(
        isAr
          ? "تعذر إرسال طلب الشحن، تحقق من الاتصال بالشبكة"
          : "Échec de l'envoi de la demande au bureau"
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-slate-100">
      <PdaHeader
        actions={
          <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
        }
        bottomBar={
          <div className="max-w-lg mx-auto w-full px-3 py-1.5 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("request")}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                activeTab === "request"
                  ? "bg-white text-indigo-800 shadow-2xs"
                  : "text-sky-100 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              <span>{isAr ? "طلب الشحن المقبل" : "Nouvelle Demande"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("history");
                void fetchSentRequests();
              }}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                activeTab === "history"
                  ? "bg-white text-emerald-800 shadow-2xs"
                  : "text-sky-100 hover:bg-white/10 hover:text-white"
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>
                {isAr ? "ما طُلب وما قُبل شحنه" : "Demandé vs Accepté"} ({sentRequests.length})
              </span>
            </button>
          </div>
        }
      />

      <main className="flex-1 overflow-auto pb-28">
        <div className="mx-auto max-w-lg p-3 space-y-3">
          {activeTab === "request" && (
            <>
              {/* Date + Quick Actions Card */}
              <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 via-white to-sky-50 p-3.5 shadow-xs space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <Calendar className="w-4 h-4 text-indigo-700 shrink-0" />
                    <label className="text-xs font-extrabold text-indigo-950 shrink-0">
                      {isAr ? "تاريخ الشحن:" : "Date chargement:"}
                    </label>
                    <input
                      type="date"
                      value={targetDate}
                      min={today}
                      onChange={(e) => setTargetDate(e.target.value)}
                      className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-mono font-bold text-zinc-900 outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleAutoSuggest()}
                    className="shrink-0 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1.5 text-[11px] font-bold flex items-center gap-1 shadow-xs cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{isAr ? "اقتراح ذكي" : "Auto J+1"}</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl bg-white border border-indigo-100 p-2 text-center">
                    <span className="text-[10px] text-zinc-500 font-bold block">
                      {isAr ? "الأصناف المطلوبة" : "Articles"}
                    </span>
                    <span className="text-sm font-extrabold font-mono text-indigo-800">
                      {summary.count}
                    </span>
                  </div>
                  <div className="rounded-xl bg-white border border-indigo-100 p-2 text-center">
                    <span className="text-[10px] text-zinc-500 font-bold block">
                      {isAr ? "الصناديق المطلوبة" : "Casiers"}
                    </span>
                    <span className="text-sm font-extrabold font-mono text-indigo-800">
                      {summary.totalCasiers}
                    </span>
                  </div>
                  <div className="rounded-xl bg-white border border-indigo-100 p-2 text-center">
                    <span className="text-[10px] text-zinc-500 font-bold block">
                      {isAr ? "قيمة الشحن" : "Valeur"}
                    </span>
                    <span className="text-xs font-extrabold font-mono text-emerald-700">
                      {formatAmount(summary.totalValueDH)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-2 bg-white rounded-xl border border-zinc-200 px-3 py-2 flex-1">
                    <Search className="w-4 h-4 text-indigo-600 shrink-0" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={
                        isAr ? "بحث برمز أو اسم المنتج..." : "Rechercher code ou article..."
                      }
                      className="w-full text-xs bg-transparent outline-none text-zinc-800"
                    />
                  </div>
                  {summary.count > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] font-bold text-rose-700 flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{isAr ? "مسح" : "RAZ"}</span>
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  value={sellerNote}
                  onChange={(e) => setSellerNote(e.target.value)}
                  placeholder={
                    isAr
                      ? "ملاحظة اختيارية للمكتب حول الشحن المقبل..."
                      : "Note optionnelle pour le bureau..."
                  }
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-800 outline-none"
                />
              </div>

              {/* Catalog Input List / Table */}
              {loadingCatalog ? (
                <div className="py-12 text-center text-xs font-bold text-zinc-500 bg-white rounded-2xl border border-zinc-200">
                  {isAr ? "جاري تحميل قائمة المنتجات والستوك..." : "Chargement du catalogue..."}
                </div>
              ) : filteredCatalog.length === 0 ? (
                <div className="py-12 text-center text-xs font-bold text-zinc-500 bg-white rounded-2xl border border-zinc-200">
                  {isAr ? "لا توجد أصناف مطابقة للبحث" : "Aucun article correspondant"}
                </div>
              ) : viewMode === "table" ? (
                <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-zinc-50 border-b border-zinc-200">
                        <th className="px-2.5 py-2 text-start text-[10px] font-bold text-zinc-500">
                          {isAr ? "المنتج" : "Article"}
                        </th>
                        <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500">
                          {isAr ? "المتبقي" : "Reste"}
                        </th>
                        <th className="px-2 py-2 text-center text-[10px] font-bold text-indigo-700">
                          {isAr ? "صناديق مطلوبة" : "Casiers"}
                        </th>
                        <th className="px-2 py-2 text-center text-[10px] font-bold text-amber-700">
                          {isAr ? "وحدات" : "Unités"}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {filteredCatalog.map((item) => {
                        const cur = qtyMap[item.code] || { casiers: 0, units: 0 };
                        const active = cur.casiers > 0 || cur.units > 0;
                        return (
                          <tr key={item.code} className={active ? "bg-indigo-50/50" : ""}>
                            <td className="px-2.5 py-2 max-w-[150px]">
                              <p className="font-bold text-zinc-900 truncate">
                                <span className="font-mono text-indigo-700">{item.code}</span>{" "}
                                {item.designation}
                              </p>
                              <p className="text-[10px] text-zinc-400 font-mono">
                                ×{item.packagingQty}U · {formatAmount(item.pu)}
                              </p>
                            </td>
                            <td className="px-1.5 py-2 text-center font-mono text-[11px] text-zinc-600">
                              {item.truckStockUnits}U
                            </td>
                            <td className="px-2 py-2 text-center">
                              {item.packagingQty > 1 ? (
                                <input
                                  type="number"
                                  min={0}
                                  value={cur.casiers || ""}
                                  placeholder="0"
                                  onChange={(e) =>
                                    setItemQty(
                                      item.code,
                                      "casiers",
                                      parseInt(e.target.value || "0", 10) || 0,
                                      item.packagingQty
                                    )
                                  }
                                  className="w-14 rounded-lg border border-indigo-300 bg-white py-1 text-center font-mono text-xs font-extrabold"
                                />
                              ) : (
                                <span className="text-[10px] text-zinc-400">—</span>
                              )}
                            </td>
                            <td className="px-2 py-2 text-center">
                              <input
                                type="number"
                                min={0}
                                value={cur.units || ""}
                                placeholder="0"
                                onChange={(e) =>
                                  setItemQty(
                                    item.code,
                                    "units",
                                    parseInt(e.target.value || "0", 10) || 0,
                                    item.packagingQty
                                  )
                                }
                                className="w-14 rounded-lg border border-amber-300 bg-white py-1 text-center font-mono text-xs font-extrabold"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredCatalog.map((item) => {
                    const cur = qtyMap[item.code] || { casiers: 0, units: 0 };
                    const active = cur.casiers > 0 || cur.units > 0;
                    const stockCas =
                      item.packagingQty > 1
                        ? Math.floor(item.truckStockUnits / item.packagingQty)
                        : 0;
                    const stockUn =
                      item.packagingQty > 1
                        ? item.truckStockUnits % item.packagingQty
                        : item.truckStockUnits;

                    return (
                      <div
                        key={item.code}
                        className={`rounded-2xl border p-3 bg-white shadow-2xs transition ${
                          active ? "border-indigo-300 bg-indigo-50/40" : "border-zinc-200"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-zinc-900 truncate">
                              <span className="font-mono text-indigo-700">{item.code}</span>{" "}
                              {item.designation}
                            </p>
                            <p className="text-[10px] text-zinc-500 font-mono mt-0.5">
                              {isAr ? "المتبقي بالشاحنة:" : "Reste camion:"}{" "}
                              <b>
                                {item.packagingQty > 1
                                  ? `${stockCas}C + ${stockUn}U`
                                  : `${stockUn}U`}
                              </b>{" "}
                              · {isAr ? "التعبئة:" : "Colisage:"} {item.packagingQty}U
                            </p>
                          </div>
                          {active && (
                            <button
                              type="button"
                              onClick={() =>
                                setQtyMap((p) => {
                                  const c = { ...p };
                                  delete c[item.code];
                                  return c;
                                })
                              }
                              className="p-1 rounded-lg bg-rose-50 text-rose-600 cursor-pointer"
                              aria-label={isAr ? "حذف" : "Retirer"}
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        <div className="mt-2 grid grid-cols-2 gap-2">
                          {item.packagingQty > 1 && (
                            <div className="rounded-xl border border-indigo-100 bg-white p-1.5">
                              <span className="text-[10px] font-bold text-indigo-800 block text-center mb-1">
                                {isAr
                                  ? `الصناديق المطلوبة (${item.packagingQty}U)`
                                  : `Casiers (${item.packagingQty}U)`}
                              </span>
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setItemQty(
                                      item.code,
                                      "casiers",
                                      cur.casiers - 1,
                                      item.packagingQty
                                    )
                                  }
                                  className="w-7 h-7 rounded-lg border border-zinc-300 bg-zinc-50 flex items-center justify-center cursor-pointer"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <input
                                  type="number"
                                  min={0}
                                  value={cur.casiers || ""}
                                  placeholder="0"
                                  onChange={(e) =>
                                    setItemQty(
                                      item.code,
                                      "casiers",
                                      parseInt(e.target.value || "0", 10) || 0,
                                      item.packagingQty
                                    )
                                  }
                                  className="w-14 rounded-lg border border-indigo-300 py-1 text-center font-mono text-xs font-extrabold bg-white"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setItemQty(
                                      item.code,
                                      "casiers",
                                      cur.casiers + 1,
                                      item.packagingQty
                                    )
                                  }
                                  className="w-7 h-7 rounded-lg border border-zinc-300 bg-zinc-50 flex items-center justify-center cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          )}

                          <div
                            className={`rounded-xl border border-amber-100 bg-white p-1.5 ${
                              item.packagingQty <= 1 ? "col-span-2" : ""
                            }`}
                          >
                            <span className="text-[10px] font-bold text-amber-800 block text-center mb-1">
                              {item.packagingQty > 1
                                ? isAr
                                  ? "+ وحدات مفردة"
                                  : "+ Unités"
                                : isAr
                                ? "الوحدات المطلوبة"
                                : "Unités demandées"}
                            </span>
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setItemQty(
                                    item.code,
                                    "units",
                                    cur.units - 1,
                                    item.packagingQty
                                  )
                                }
                                className="w-7 h-7 rounded-lg border border-zinc-300 bg-zinc-50 flex items-center justify-center cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <input
                                type="number"
                                min={0}
                                value={cur.units || ""}
                                placeholder="0"
                                onChange={(e) =>
                                  setItemQty(
                                    item.code,
                                    "units",
                                    parseInt(e.target.value || "0", 10) || 0,
                                    item.packagingQty
                                  )
                                }
                                className="w-14 rounded-lg border border-amber-300 py-1 text-center font-mono text-xs font-extrabold bg-white"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setItemQty(
                                    item.code,
                                    "units",
                                    cur.units + 1,
                                    item.packagingQty
                                  )
                                }
                                className="w-7 h-7 rounded-lg border border-zinc-300 bg-zinc-50 flex items-center justify-center cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Sticky Submit Footer */}
              <div className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur border-t border-indigo-200 p-3 shadow-lg z-20">
                <div className="mx-auto max-w-lg flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-extrabold text-indigo-950 truncate">
                      {summary.totalCasiers} {isAr ? "صندوق" : "cas."} ·{" "}
                      {formatAmount(summary.totalValueDH)}
                    </p>
                    <p className="text-[10px] text-zinc-500">
                      {isAr ? `لتاريخ الشحن: ${targetDate}` : `Chargement du ${targetDate}`}
                    </p>
                  </div>
                  <Button
                    type="button"
                    disabled={submitting || summary.count === 0}
                    onClick={() => void handleSubmitRequest()}
                    className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs px-4 py-2.5 flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      {submitting
                        ? isAr
                          ? "جاري الإرسال..."
                          : "Envoi..."
                        : editingRequestId
                        ? isAr
                          ? "تحديث الطلب للمكتب"
                          : "Mettre à jour"
                        : isAr
                        ? "إرسال لنسخة المكتب"
                        : "Envoyer au bureau"}
                    </span>
                  </Button>
                </div>
              </div>
            </>
          )}

          {/* TAB 2: History & Requested vs Approved Comparison */}
          {activeTab === "history" && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-emerald-200 bg-white p-3.5 shadow-2xs flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-extrabold text-zinc-900">
                    {isAr
                      ? "متابعة ما طلبه البائع وما تم قبول شحنه بالمكتب"
                      : "Suivi des quantités demandées vs acceptées"}
                  </h2>
                  <p className="text-[10px] text-zinc-500 mt-0.5">
                    {isAr
                      ? "تظهر هنا التعديلات المعتمدة من المكتب حسب الستوك والتوزيع وتاريخ قبولها"
                      : "Affiche les ajustements du dépôt et l'horodatage d'acceptation"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchSentRequests()}
                  disabled={loadingRequests}
                  className="shrink-0 rounded-xl bg-sky-50 border border-sky-200 px-3 py-1.5 text-[11px] font-extrabold text-sky-800 flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingRequests ? "animate-spin" : ""}`} />
                  <span>{isAr ? "تحديث" : "Actualiser"}</span>
                </button>
              </div>

              {sentRequests.length === 0 ? (
                <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center space-y-2">
                  <Package className="w-8 h-8 text-zinc-300 mx-auto" />
                  <p className="text-xs font-bold text-zinc-600">
                    {isAr
                      ? "لم تقم بإرسال أي طلب شحن مقبل بعد"
                      : "Aucune demande de chargement envoyée pour le moment"}
                  </p>
                </div>
              ) : (
                sentRequests.map((req) => {
                  const isApproved =
                    req.status === "PREPAREE_DEPOT" || req.status === "CHARGEE";
                  const isRefused = req.status === "REFUSEE";
                  const approvalTimestamp = req.approvedAt || (isApproved ? req.updatedAt : undefined);

                  const reqTotalCas =
                    req.requestedTotalCasiers ??
                    (req.items || []).reduce(
                      (s, l) => s + Number(l.requestedCasiers ?? l.casiers ?? 0),
                      0
                    );
                  const reqTotalVal =
                    req.requestedTotalValueDH ??
                    (req.items || []).reduce((s, l) => {
                      const pack = l.packagingQty > 1 ? l.packagingQty : 1;
                      const rCas = Number(l.requestedCasiers ?? l.casiers ?? 0);
                      const rUn = Number(l.requestedUnits ?? (l.packagingQty > 1 ? 0 : l.units) ?? 0);
                      const units = l.packagingQty > 1 ? rCas * pack + rUn : rUn || rCas;
                      return s + units * Number(l.pu || 0);
                    }, 0);

                  const appTotalCas = isRefused
                    ? 0
                    : req.approvedTotalCasiers ??
                      (isApproved
                        ? (req.items || []).reduce(
                            (s, l) => s + Number(l.approvedCasiers ?? l.casiers ?? 0),
                            0
                          )
                        : 0);
                  const appTotalVal = isRefused
                    ? 0
                    : req.approvedTotalValueDH ??
                      (isApproved ? Number(req.totalValueDH || 0) : 0);

                  return (
                    <div
                      key={req.id}
                      className="rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-xs space-y-3"
                    >
                      {/* Request Header */}
                      <div className="flex items-start justify-between gap-2 border-b border-zinc-100 pb-2.5">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-extrabold text-indigo-950">
                              {isAr ? `شحن يوم ${req.targetDate}` : `Chargement du ${req.targetDate}`}
                            </span>
                            <span className="font-mono text-[10px] text-zinc-400">#{req.id}</span>
                          </div>
                          <p className="text-[10px] text-zinc-500 mt-0.5">
                            {isAr ? "تاريخ الطلب:" : "Demandé le:"}{" "}
                            <span className="font-mono">
                              {formatDateTimeLabel(req.createdAt, isAr)}
                            </span>
                          </p>
                        </div>

                        <span
                          className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold ${
                            req.status === "CHARGEE"
                              ? "bg-emerald-100 text-emerald-800"
                              : req.status === "PREPAREE_DEPOT"
                              ? "bg-sky-100 text-sky-800"
                              : req.status === "REFUSEE"
                              ? "bg-rose-100 text-rose-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {req.status === "CHARGEE"
                            ? isAr
                              ? "تم قبول وشحن الحمولة ✓"
                              : "Chargée & Validée ✓"
                            : req.status === "PREPAREE_DEPOT"
                            ? isAr
                              ? "تم قبول الشحن بالمكتب ✓"
                              : "Acceptée au bureau ✓"
                            : req.status === "REFUSEE"
                            ? isAr
                              ? "مرفوض من المكتب"
                              : "Refusée"
                            : isAr
                            ? "بانتظار قبول المكتب"
                            : "En attente bureau"}
                        </span>
                      </div>

                      {/* Approval Timestamp Banner (متى تم قبول شحنه) */}
                      <div
                        className={`rounded-xl px-3 py-2 text-[11px] flex items-center gap-2 border ${
                          isApproved
                            ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                            : isRefused
                            ? "bg-rose-50 border-rose-200 text-rose-900"
                            : "bg-amber-50 border-amber-200 text-amber-900"
                        }`}
                      >
                        {isApproved ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          {isApproved ? (
                            <p className="font-bold">
                              {isAr ? "تاريخ ووقت قبول الشحن:" : "Accepté pour chargement le:"}{" "}
                              <span className="font-mono font-extrabold">
                                {formatDateTimeLabel(approvalTimestamp, isAr)}
                              </span>
                            </p>
                          ) : isRefused ? (
                            <p className="font-bold">
                              {isAr ? "تم رفض طلب الشحن بتاريخ:" : "Refusé le:"}{" "}
                              <span className="font-mono">
                                {formatDateTimeLabel(req.updatedAt || req.approvedAt, isAr)}
                              </span>
                            </p>
                          ) : (
                            <p className="font-bold">
                              {isAr
                                ? "لم يتم قبول الشحن بعد — قيد المعالجة والتوزيع بنسخة المكتب"
                                : "En cours d'examen et de répartition au bureau"}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Admin Note if present */}
                      {req.adminNote && (
                        <div className="rounded-xl bg-sky-50 border border-sky-200 px-3 py-2 text-[11px] text-sky-950 flex items-start gap-2">
                          <MessageSquare className="w-3.5 h-3.5 text-sky-700 mt-0.5 shrink-0" />
                          <div>
                            <span className="font-extrabold">
                              {isAr ? "ملاحظة المكتب:" : "Note du bureau:"}{" "}
                            </span>
                            <span>{req.adminNote}</span>
                          </div>
                        </div>
                      )}

                      {/* Summary Comparison Boxes: ما طلبه البائع vs ما تم قبول شحنه */}
                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-2.5">
                          <span className="text-[10px] font-bold text-indigo-800 block">
                            {isAr ? "ما طلبه البائع" : "Demandé par vendeur"}
                          </span>
                          <p className="text-xs font-extrabold font-mono text-indigo-950 mt-0.5">
                            {reqTotalCas} {isAr ? "صندوق" : "Cas."}
                          </p>
                          <p className="text-[10px] font-mono text-indigo-700">
                            {formatAmount(reqTotalVal)}
                          </p>
                        </div>

                        <div
                          className={`rounded-xl border p-2.5 ${
                            isApproved
                              ? "border-emerald-200 bg-emerald-50/60"
                              : isRefused
                              ? "border-rose-200 bg-rose-50/60"
                              : "border-zinc-200 bg-zinc-50"
                          }`}
                        >
                          <span className="text-[10px] font-bold text-zinc-700 block">
                            {isAr ? "ما تم قبول شحنه" : "Accepté au chargement"}
                          </span>
                          {isApproved || isRefused ? (
                            <>
                              <p className="text-xs font-extrabold font-mono text-emerald-900 mt-0.5">
                                {appTotalCas} {isAr ? "صندوق" : "Cas."}
                              </p>
                              <p className="text-[10px] font-mono text-emerald-700">
                                {formatAmount(appTotalVal)}
                              </p>
                            </>
                          ) : (
                            <p className="text-[11px] font-bold text-amber-700 mt-1">
                              {isAr ? "بانتظار القبول" : "En attente"}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Line-by-line Comparison */}
                      {viewMode === "table" ? (
                        <div className="overflow-x-auto rounded-xl border border-zinc-200">
                          <table className="w-full text-[11px] border-collapse">
                            <thead>
                              <tr className="bg-zinc-50 border-b border-zinc-200">
                                <th className="px-2 py-1.5 text-start font-bold text-zinc-600">
                                  {isAr ? "المنتج" : "Article"}
                                </th>
                                <th className="px-2 py-1.5 text-center font-bold text-indigo-700">
                                  {isAr ? "ما طُلب" : "Demandé"}
                                </th>
                                <th className="px-2 py-1.5 text-center font-bold text-emerald-700">
                                  {isAr ? "ما قُبل شحنه" : "Accepté"}
                                </th>
                                <th className="px-2 py-1.5 text-center font-bold text-zinc-600">
                                  {isAr ? "الفرق" : "Écart"}
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-100">
                              {(req.items || []).map((ln, idx) => {
                                const pack = ln.packagingQty > 1 ? ln.packagingQty : 1;
                                const rCas = Number(ln.requestedCasiers ?? ln.casiers ?? 0);
                                const rUn = Number(
                                  ln.requestedUnits ?? (pack > 1 ? 0 : ln.units) ?? 0
                                );
                                const aCas = isRefused
                                  ? 0
                                  : Number(ln.approvedCasiers ?? ln.casiers ?? 0);
                                const aUn = isRefused
                                  ? 0
                                  : Number(
                                      ln.approvedUnits ?? (pack > 1 ? 0 : ln.units) ?? 0
                                    );
                                const reqTotalU = pack > 1 ? rCas * pack + rUn : rUn || rCas;
                                const appTotalU = pack > 1 ? aCas * pack + aUn : aUn || aCas;
                                const diffCas = aCas - rCas;
                                const diffU = appTotalU - reqTotalU;

                                return (
                                  <tr key={`${req.id}-${ln.code}-${idx}`}>
                                    <td className="px-2 py-1.5 max-w-[135px]">
                                      <p className="font-bold text-zinc-900 truncate">
                                        <span className="font-mono text-indigo-700">
                                          {ln.code}
                                        </span>{" "}
                                        {ln.designation}
                                      </p>
                                    </td>
                                    <td className="px-2 py-1.5 text-center font-mono font-bold text-indigo-800 whitespace-nowrap">
                                      {pack > 1 ? `${rCas}C${rUn > 0 ? `+${rUn}U` : ""}` : `${reqTotalU}U`}
                                    </td>
                                    <td className="px-2 py-1.5 text-center font-mono font-extrabold whitespace-nowrap">
                                      {isApproved || isRefused ? (
                                        <span
                                          className={
                                            appTotalU === 0
                                              ? "text-rose-700"
                                              : diffU !== 0
                                              ? "text-amber-700"
                                              : "text-emerald-700"
                                          }
                                        >
                                          {pack > 1
                                            ? `${aCas}C${aUn > 0 ? `+${aUn}U` : ""}`
                                            : `${appTotalU}U`}
                                        </span>
                                      ) : (
                                        <span className="text-zinc-400">—</span>
                                      )}
                                    </td>
                                    <td className="px-2 py-1.5 text-center whitespace-nowrap">
                                      {!isApproved && !isRefused ? (
                                        <span className="text-[10px] text-amber-700 font-bold">
                                          {isAr ? "قيد الانتظار" : "Attente"}
                                        </span>
                                      ) : diffU === 0 ? (
                                        <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-extrabold">
                                          {isAr ? "مطابق ✓" : "Conforme"}
                                        </span>
                                      ) : (
                                        <span className="rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 text-[10px] font-extrabold font-mono">
                                          {pack > 1
                                            ? `${diffCas > 0 ? "+" : ""}${diffCas}C`
                                            : `${diffU > 0 ? "+" : ""}${diffU}U`}
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {(req.items || []).map((ln, idx) => {
                            const pack = ln.packagingQty > 1 ? ln.packagingQty : 1;
                            const rCas = Number(ln.requestedCasiers ?? ln.casiers ?? 0);
                            const rUn = Number(
                              ln.requestedUnits ?? (pack > 1 ? 0 : ln.units) ?? 0
                            );
                            const aCas = isRefused
                              ? 0
                              : Number(ln.approvedCasiers ?? ln.casiers ?? 0);
                            const aUn = isRefused
                              ? 0
                              : Number(ln.approvedUnits ?? (pack > 1 ? 0 : ln.units) ?? 0);
                            const reqTotalU = pack > 1 ? rCas * pack + rUn : rUn || rCas;
                            const appTotalU = pack > 1 ? aCas * pack + aUn : aUn || aCas;
                            const diffU = appTotalU - reqTotalU;

                            return (
                              <div
                                key={`${req.id}-card-${ln.code}-${idx}`}
                                className="rounded-xl border border-zinc-100 bg-zinc-50/70 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="font-bold text-zinc-900 truncate">
                                    <span className="font-mono text-indigo-700">{ln.code}</span>{" "}
                                    {ln.designation}
                                  </p>
                                  <div className="flex items-center gap-3 mt-0.5 text-[11px] font-mono">
                                    <span className="text-indigo-700">
                                      {isAr ? "المطلوب:" : "Demandé:"}{" "}
                                      <b>
                                        {pack > 1
                                          ? `${rCas}C${rUn > 0 ? `+${rUn}U` : ""}`
                                          : `${reqTotalU}U`}
                                      </b>
                                    </span>
                                    <span className="text-emerald-800">
                                      {isAr ? "المقبول:" : "Accepté:"}{" "}
                                      <b>
                                        {isApproved || isRefused
                                          ? pack > 1
                                            ? `${aCas}C${aUn > 0 ? `+${aUn}U` : ""}`
                                            : `${appTotalU}U`
                                          : "—"}
                                      </b>
                                    </span>
                                  </div>
                                </div>
                                {isApproved || isRefused ? (
                                  diffU === 0 ? (
                                    <span className="shrink-0 rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-extrabold">
                                      {isAr ? "مطابق ✓" : "OK ✓"}
                                    </span>
                                  ) : (
                                    <span className="shrink-0 rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 text-[10px] font-extrabold">
                                      {isAr ? "معدّل بالمكتب" : "Ajusté"}
                                    </span>
                                  )
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {req.status === "EN_ATTENTE_MAGASINIER" && (
                        <button
                          type="button"
                          onClick={() => handleEditPendingRequest(req)}
                          className="w-full rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 py-2 text-xs font-extrabold text-indigo-800 flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{isAr ? "تعديل الكميات المطلوبة" : "Modifier ma demande"}</span>
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export default function ChargementRequestPage() {
  return (
    <Suspense fallback={<div className="flex h-screen items-center justify-center" />}>
      <ChargementContent />
    </Suspense>
  );
}
