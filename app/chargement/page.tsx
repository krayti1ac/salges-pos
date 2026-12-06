"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Truck,
  Package,
  Search,
  CheckCircle2,
  XCircle,
  ArrowUpDown,
  RotateCcw,
  Plus,
  Minus,
  Calendar,
  BarChart3,
  Send,
  AlertCircle,
  Check,
  Hash,
  Save,
  RefreshCw,
  Eye,
  Edit3,
} from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getTruckInventory } from "@/lib/actions/inventory";
import { submitPosChargement } from "@/lib/actions/operations";
import type { TruckInventoryItem } from "@/lib/types/inventory";
import { formatAmount } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { safeLocalStorageSetItem, safeLocalStorageGetItem } from "@/lib/safe-storage";

const CHARGEMENT_REQUEST_STORAGE_KEY = "salges_chargement_request_v1";

interface LoadingRequestItem {
  productId?: string;
  code: string;
  designation: string;
  pu: number;
  packagingQty: number;
  casiers: number;
  units: number;
  totalValue: number;
}

interface LoadingRequest {
  id: string;
  sellerId: string;
  sellerCode: string;
  sellerName: string;
  agencyCode: string;
  agencyName?: string;
  targetDate: string;
  totalCasiers: number;
  totalValueDH: number;
  items: LoadingRequestItem[];
  status: "EN_ATTENTE_MAGASINIER" | "PREPAREE_DEPOT" | "CHARGEE" | "REFUSEE";
  createdAt: string;
  updatedAt?: string;
}

export default function ChargementRequestPage() {
  const { seller, isAuthenticated, agency } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";
  const router = useRouter();

  const [items, setItems] = useState<TruckInventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [requestItems, setRequestItems] = useState<LoadingRequestItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [lastSubmitted, setLastSubmitted] = useState<string | null>(null);
  const [existingRequest, setExistingRequest] = useState<LoadingRequest | null>(null);

  const today = new Date().toISOString().split("T")[0];
  const tomorrow = new Date(Date.now() + 86400000).toISOString().split("T")[0];
  const [targetDate, setTargetDate] = useState(tomorrow);

  useEffect(() => {
    if (!seller?.id) return;
    getTruckInventory(seller.id)
      .then((data) => {
        setItems(data);
        loadSavedRequest();
      })
      .catch(() => toast.error(isAr ? "فشل تحميل المخزون" : "Échec du chargement du stock"))
      .finally(() => setLoading(false));
  }, [seller?.id, isAr]);

  const loadSavedRequest = async () => {
    try {
      const savedRaw = safeLocalStorageGetItem(CHARGEMENT_REQUEST_STORAGE_KEY);
      if (savedRaw) {
        const saved = JSON.parse(savedRaw);
        if (saved && saved.targetDate === targetDate && saved.items) {
          setRequestItems(saved.items);
          if (saved.serverRequest) {
            setExistingRequest(saved.serverRequest);
          }
        }
      }
    } catch {
      // ignore
    }
  };

  const saveLocalRequest = useCallback(() => {
    try {
      const requestData = {
        targetDate,
        sellerCode: seller?.seller_code || "",
        sellerName: seller?.full_name || "",
        items: requestItems,
        updatedAt: new Date().toISOString(),
      };
      safeLocalStorageSetItem(CHARGEMENT_REQUEST_STORAGE_KEY, JSON.stringify(requestData));
    } catch {
      // ignore
    }
  }, [targetDate, seller, requestItems]);

  useEffect(() => {
    saveLocalRequest();
  }, [requestItems, targetDate, saveLocalRequest]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.product.code.toLowerCase().includes(q) ||
        it.product.designation.toLowerCase().includes(q)
    );
  }, [items, searchQuery]);

  const totalRequestedValue = useMemo(
    () =>
      requestItems.reduce(
        (sum, it) => sum + (it.casiers * it.packagingQty + it.units) * it.pu,
        0
      ),
    [requestItems]
  );

  const totalRequestedCasiers = useMemo(
    () => requestItems.reduce((sum, it) => sum + it.casiers, 0),
    [requestItems]
  );

  const handleUpdateQuantity = (code: string, field: "casiers" | "units", delta: number) => {
    setRequestItems((prev) => {
      const existing = prev.find((r) => r.code === code);
      const item = items.find((i) => i.product.code === code);
      if (!item) return prev;

      const pack = item.product.packaging_qty > 1 ? item.product.packaging_qty : 1;
      const stockUnits = item.stock;
      const maxCasiers = Math.floor(stockUnits / pack);
      const maxUnits = stockUnits % pack;

      if (existing) {
        let newValue = (existing[field] || 0) + delta;
        if (field === "casiers") {
          newValue = Math.max(0, Math.min(newValue, maxCasiers + (existing.casiers > maxCasiers ? 1 : 0)));
        } else {
          newValue = Math.max(0, Math.min(newValue, pack - 1));
        }

        const next = prev.map((r) =>
          r.code === code ? { ...r, [field]: newValue } : r
        );
        return next.filter((r) => r.casiers > 0 || r.units > 0);
      } else {
        if (delta <= 0) return prev;
        const newCasiers = field === "casiers" ? Math.min(delta, maxCasiers) : 0;
        const newUnits = field === "units" ? Math.min(delta, maxUnits) : 0;
        if (newCasiers === 0 && newUnits === 0) return prev;
        return [
          ...prev,
          {
            productId: item.product.id,
            code: item.product.code,
            designation: item.product.designation,
            pu: item.product.pu,
            packagingQty: pack,
            casiers: newCasiers,
            units: newUnits,
            totalValue: (newCasiers * pack + newUnits) * item.product.pu,
          },
        ];
      }
    });
  };

  const handleDirectInput = (code: string, field: "casiers" | "units", value: string) => {
    const numValue = Math.max(0, parseInt(value || "0", 10) || 0);
    const item = items.find((i) => i.product.code === code);
    if (!item) return;

    const pack = item.product.packaging_qty > 1 ? item.product.packaging_qty : 1;
    const stockUnits = item.stock;
    const maxCasiers = Math.floor(stockUnits / pack);
    const maxUnits = stockUnits % pack;

    setRequestItems((prev) => {
      const existing = prev.find((r) => r.code === code);
      if (existing) {
        let clampedValue = numValue;
        if (field === "casiers") {
          clampedValue = Math.min(clampedValue, maxCasiers + (existing.casiers > maxCasiers ? 1 : 0));
        } else {
          clampedValue = Math.min(clampedValue, pack - 1);
        }
        const next = prev.map((r) =>
          r.code === code ? { ...r, [field]: clampedValue } : r
        );
        return next.filter((r) => r.casiers > 0 || r.units > 0);
      } else {
        if (numValue === 0) return prev;
        const newCasiers = field === "casiers" ? Math.min(numValue, maxCasiers) : 0;
        const newUnits = field === "units" ? Math.min(numValue, maxUnits) : 0;
        if (newCasiers === 0 && newUnits === 0) return prev;
        return [
          ...prev,
          {
            productId: item.product.id,
            code: item.product.code,
            designation: item.product.designation,
            pu: item.product.pu,
            packagingQty: pack,
            casiers: newCasiers,
            units: newUnits,
            totalValue: (newCasiers * pack + newUnits) * item.product.pu,
          },
        ];
      }
    });
  };

  const handleRemoveItem = (code: string) => {
    setRequestItems((prev) => prev.filter((r) => r.code !== code));
  };

  const handleClearAll = () => {
    setRequestItems([]);
    toast.info(isAr ? "تم مسح جميع الأصناف" : "Tous les articles effacés");
  };

  const handleLoadStock = () => {
    const fullRequest: LoadingRequestItem[] = items.map((it) => {
      const pack = it.product.packaging_qty > 1 ? it.product.packaging_qty : 1;
      const stockUnits = it.stock;
      const stockCasiers = Math.floor(stockUnits / pack);
      const stockRemainingUnits = stockUnits % pack;
      return {
        productId: it.product.id,
        code: it.product.code,
        designation: it.product.designation,
        pu: it.product.pu,
        packagingQty: pack,
        casiers: stockCasiers,
        units: stockRemainingUnits,
        totalValue: stockUnits * it.product.pu,
      };
    }).filter((r) => r.casiers > 0 || r.units > 0);
    setRequestItems(fullRequest);
    toast.success(isAr ? "تم تحميل كامل الستوك" : "Stock complet chargé");
  };

  const handleSubmitRequest = async () => {
    if (!seller?.id || !seller?.seller_code || requestItems.length === 0) {
      toast.error(isAr ? "لا توجد أصناف للإرسال" : "Aucun article à envoyer");
      return;
    }

    setSubmitting(true);
    try {
      const requestId = `REQ-${seller.seller_code}-${targetDate.replace(/-/g, '')}-${Date.now().toString(36).toUpperCase()}`;
      const request: LoadingRequest = {
        id: requestId,
        sellerId: seller.id,
        sellerCode: seller.seller_code,
        sellerName: seller.full_name || "",
        agencyCode: agency?.id || "",
        agencyName: agency?.name || "",
        targetDate,
        totalCasiers: totalRequestedCasiers,
        totalValueDH: totalRequestedValue,
        items: requestItems,
        status: "EN_ATTENTE_MAGASINIER",
        createdAt: new Date().toISOString(),
      };

      const res = await fetch("/api/sync-loading-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestItem: request }),
      });

      if (!res.ok) throw new Error("Failed to submit");

      const savedRaw = safeLocalStorageGetItem(CHARGEMENT_REQUEST_STORAGE_KEY);
      let savedData: any = {};
      if (savedRaw) {
        try { savedData = JSON.parse(savedRaw); } catch {}
      }
      savedData.serverRequest = request;
      safeLocalStorageSetItem(CHARGEMENT_REQUEST_STORAGE_KEY, JSON.stringify(savedData));
      setExistingRequest(request);

      toast.success(isAr ? "تم إرسال طلب الشحن بنجاح ✓" : "Demande de chargement envoyée ✓");
      setLastSubmitted(new Date().toLocaleTimeString("fr-FR"));
    } catch (err) {
      console.error("Failed to submit loading request:", err);
      toast.error(isAr ? "فشل إرسال الطلب" : "Échec de l'envoi de la demande");
    } finally {
      setSubmitting(false);
    }
  };

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-blue-50">
      <PdaHeader
        title={isAr ? "طلب الشحن المقبل" : "Demande de Chargement Prochain"}
        subtitle={
          isAr
            ? "طلب الستوك للشحن القادم (J+1)"
            : "Demande de stock pour le chargement prochain (J+1)"
        }
        code={seller ? seller.seller_code : undefined}
        bottomBar={
          <div className="max-w-lg mx-auto w-full px-3 py-1.5 flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <div className="text-end">
                <p className="text-[10px] text-sky-100/80 font-semibold">
                  {isAr ? "القيمة الإجمالية" : "Valeur totale"}
                </p>
                <p className="text-xs font-extrabold font-mono text-amber-300">
                  {formatAmount(totalRequestedValue)}
                </p>
              </div>
              <div className="text-end ml-2">
                <p className="text-[10px] text-sky-100/80 font-semibold">
                  {isAr ? "عدد الصناديق" : "Nb casiers"}
                </p>
                <p className="text-xs font-extrabold font-mono text-amber-300">
                  {totalRequestedCasiers}
                </p>
              </div>
            </div>
            <Button
              type="button"
              onClick={handleSubmitRequest}
              disabled={submitting || requestItems.length === 0}
              className="bg-sky-500 hover:bg-sky-400 text-white font-bold text-[11px] h-8 px-2.5 rounded-xl flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {submitting
                  ? isAr
                    ? "جاري الإرسال..."
                    : "Envoi..."
                  : isAr
                  ? "إرسال الطلب"
                  : "Envoyer la demande"}
              </span>
            </Button>
          </div>
        }
      />

      <main className="flex-1 overflow-auto pb-32">
        <div className="mx-auto max-w-lg p-3 space-y-3">
          <div className="flex items-center gap-2 bg-white rounded-xl border border-blue-200 px-3 py-2 shadow-2xs">
            <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
            <label className="text-xs font-semibold text-blue-800 shrink-0">
              {isAr ? "تاريخ الشحن:" : "Date chargement:"}
            </label>
            <input
              type="date"
              value={targetDate}
              onChange={(e) => {
                setTargetDate(e.target.value);
                loadSavedRequest();
              }}
              min={today}
              className="w-full text-xs bg-transparent outline-none text-zinc-800 font-mono"
            />
          </div>

          <div className="flex items-center gap-2 bg-white rounded-xl border border-blue-200 px-3 py-2 shadow-2xs">
            <Search className="w-4 h-4 text-blue-600 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isAr ? "بحث برمز أو اسم المنتج..." : "Rechercher code ou désignation..."}
              className="w-full text-xs bg-transparent outline-none text-zinc-800"
            />
          </div>

          {existingRequest && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-amber-600" />
                  <span className="text-xs font-bold text-amber-800">
                    {isAr ? "لديك طلب سابق لهذا التاريخ" : "Vous avez une demande précédente pour cette date"}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono shrink-0 bg-amber-100 text-amber-800">
                  {existingRequest.status === "EN_ATTENTE_MAGASINIER" && (isAr ? "بانتظار" : "En attente")}
                  {existingRequest.status === "PREPAREE_DEPOT" && (isAr ? "مجهزة" : "Préparée")}
                  {existingRequest.status === "CHARGEE" && (isAr ? "مشحونة" : "Chargée")}
                  {existingRequest.status === "REFUSEE" && (isAr ? "مرفوضة" : "Refusée")}
                </span>
              </div>
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "جاري تحميل المخزون..." : "Chargement du stock..."}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500 bg-white rounded-xl border border-zinc-200">
              {isAr ? "لا توجد أصناف مطابقة" : "Aucun article en stock"}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredItems.map((item) => {
                const requested = requestItems.find((r) => r.code === item.product.code);
                const pack = item.product.packaging_qty > 1 ? item.product.packaging_qty : 1;
                const stockUnits = item.stock;
                const stockCasiers = Math.floor(stockUnits / pack);
                const stockRemainingUnits = stockUnits % pack;
                const reqCasiers = requested?.casiers || 0;
                const reqUnits = requested?.units || 0;
                const isInRequest = !!requested;

                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-3 bg-white shadow-2xs transition ${
                      isInRequest ? "border-blue-300 bg-blue-50/50" : "border-zinc-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.product.code)}
                        className={`p-1 rounded transition ${
                          isInRequest
                            ? "bg-red-100 text-red-600"
                            : "text-zinc-400 hover:bg-zinc-100 hover:text-red-600"
                        }`}
                        aria-label={isAr ? "حذف من الطلب" : "Retirer de la demande"}
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                      <p className="text-xs font-bold text-zinc-900 truncate flex-1">
                        <span className="font-mono text-[#0059b3] mr-1">
                          {item.product.code}
                        </span>
                        {item.product.designation}
                      </p>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono shrink-0 bg-blue-100 text-blue-800">
                        {stockUnits} {isAr ? "وحدة" : "U"}
                      </span>
                    </div>

                    <div className="mt-2 grid grid-cols-4 gap-2 items-center text-xs">
                      <div className="bg-zinc-50 rounded-lg p-1.5 border border-zinc-200 col-span-1">
                        <span className="text-[10px] text-zinc-500 block">
                          {isAr ? "الستوك النظري" : "Théorique"}
                        </span>
                        <span className="font-mono font-bold text-zinc-800">
                          {stockCasiers}C + {stockRemainingUnits}U
                        </span>
                      </div>

                      {pack > 1 ? (
                        <div className="col-span-1">
                          <label className="text-[10px] font-semibold text-zinc-600 block">
                            {isAr ? `صناديق (${pack}U)` : `Casiers (${pack}U)`}
                          </label>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => handleUpdateQuantity(item.product.code, "casiers", -1)}
                              disabled={reqCasiers <= 0}
                              className="w-8 h-8 rounded-lg border border-zinc-300 hover:bg-zinc-100 disabled:opacity-30 flex items-center justify-center"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={stockCasiers + (reqCasiers > stockCasiers ? 1 : 0)}
                              value={reqCasiers}
                              onChange={(e) => handleDirectInput(item.product.code, "casiers", e.target.value)}
                              onBlur={(e) => handleDirectInput(item.product.code, "casiers", e.target.value)}
                              className="flex-1 rounded-lg border border-blue-400 px-1 py-1 text-xs font-mono font-bold text-center bg-blue-50/40 outline-none"
                            />
                            <button
                              onClick={() => handleUpdateQuantity(item.product.code, "casiers", 1)}
                              disabled={reqCasiers >= stockCasiers + (reqCasiers > stockCasiers ? 1 : 0)}
                              className="w-8 h-8 rounded-lg border border-zinc-300 hover:bg-zinc-100 disabled:opacity-30 flex items-center justify-center"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="col-span-1 text-[10px] text-zinc-400 text-center">
                          {isAr ? "بيع بالوحدة" : "Par unité"}
                        </div>
                      )}

                      <div className="col-span-1">
                        <label className="text-[10px] font-semibold text-zinc-600 block">
                          {pack > 1
                            ? isAr
                              ? "+ وحدات مفردة"
                              : "+ Unités"
                            : isAr
                            ? "الكمية المطلوبة"
                            : "Qté Demandée"}
                        </label>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleUpdateQuantity(item.product.code, "units", -1)}
                            disabled={reqUnits <= 0}
                            className="w-8 h-8 rounded-lg border border-zinc-300 hover:bg-zinc-100 disabled:opacity-30 flex items-center justify-center"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={pack > 1 ? pack - 1 : stockUnits}
                            value={pack > 1 ? reqUnits : reqCasiers}
                            onChange={(e) => handleDirectInput(item.product.code, "units", e.target.value)}
                            onBlur={(e) => handleDirectInput(item.product.code, "units", e.target.value)}
                            className="flex-1 rounded-lg border border-amber-400 px-1 py-1 text-xs font-mono font-bold text-center bg-amber-50/40 outline-none"
                          />
                          <button
                            onClick={() => handleUpdateQuantity(item.product.code, "units", 1)}
                            disabled={pack > 1 ? reqUnits >= pack - 1 : reqCasiers >= stockUnits}
                            className="w-8 h-8 rounded-lg border border-zinc-300 hover:bg-zinc-100 disabled:opacity-30 flex items-center justify-center"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="col-span-1 bg-blue-50 rounded-lg p-1.5 border border-blue-200">
                        <span className="text-[10px] text-blue-700 block">
                          {isAr ? "قيمة الطلب" : "Valeur demande"}
                        </span>
                        <span className="font-mono font-bold text-blue-800">
                          {formatAmount((reqCasiers * pack + reqUnits) * item.product.pu)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {(requestItems.length > 0 || loading) && (
            <div className="rounded-xl border border-blue-200 bg-white p-3 shadow-2xs space-y-2 sticky bottom-0">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-700">{isAr ? "إجمالي الطلب" : "Total demande"}</span>
                <span className="font-mono text-sm font-extrabold text-blue-800">{formatAmount(totalRequestedValue)}</span>
              </div>
              <div className="border-t border-zinc-100 pt-2 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-600">{isAr ? "عدد الصناديق" : "Nb casiers"}</span>
                  <span className="font-mono font-bold text-zinc-800">{totalRequestedCasiers}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-600">{isAr ? "عدد الأصناف" : "Nb articles"}</span>
                  <span className="font-mono font-bold text-zinc-800">{requestItems.length}</span>
                </div>
              </div>
              <div className="flex gap-2 mt-2 pt-2 border-t border-zinc-100">
                <button
                  onClick={handleLoadStock}
                  className="flex-1 py-1.5 px-2.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer text-blue-700 bg-blue-50 border border-blue-300 shadow-xs"
                >
                  <Package className="w-3.5 h-3.5" />
                  <span>{isAr ? "تحميل الستوك كاملاً" : "Charger tout le stock"}</span>
                </button>
                <button
                  onClick={handleClearAll}
                  className="flex-1 py-1.5 px-2.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer text-red-700 bg-red-50 border border-red-300 shadow-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isAr ? "مسح الكل" : "Tout effacer"}</span>
                </button>
              </div>
              {lastSubmitted && (
                <div className="text-[10px] text-green-700 text-center">
                  {isAr ? "آخر إرسال:" : "Dernier envoi:"} {lastSubmitted}
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}