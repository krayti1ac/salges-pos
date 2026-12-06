"use client";

import { Suspense, useEffect, useMemo, useState, useCallback, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Search,
  Eye,
  LayoutGrid,
  CheckCircle2,
  X,
  MapPin,
  Image as ImageIcon,
  Landmark,
  Calendar,
  Clock,
  FileCheck,
  AlertTriangle,
  CalendarDays,
  ShoppingBag,
  Store,
  ChevronRight,
  Share2,
  ScanBarcode,
  Gift,
  Sparkles,
  ShieldAlert,
  KeyRound,
  Lock,
  Ban,
  Boxes,
  PackageX,
  Plus,
  RefreshCw,
  Navigation,
  Loader2,
  Users,
  List,
  Table2,
} from "lucide-react";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { toast } from "sonner";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { formatAmount, formatPhone } from "@/lib/utils";
import type {
  Client,
  PaymentMethod,
  SaleExchangeItemInput,
  SaleItemInput,
  Invoice,
} from "@/lib/types/sales";
import type { Product, TruckInventoryItem } from "@/lib/types/inventory";
import { getExchangeCatalogProducts, getTruckInventory } from "@/lib/actions/inventory";
import {
  getClientsByAgency,
  createQuickClient,
  getClientById,
  recordClientVisit,
  updateClientVisitSchedule,
  findClientByScanCode,
  getNearbyClients,
} from "@/lib/actions/clients";
import {
  evaluateClientVisitStatus,
  VISIT_FREQUENCY_OPTIONS,
  DAY_NAMES_AR,
  DAY_NAMES_FR,
  type VisitFrequencyCode,
  type DayOfWeek,
} from "@/lib/visit-scheduler";
import {
  createSale,
  getClientLastProductPurchase,
  type ClientLastProductPurchase,
} from "@/lib/actions/sales";
import { isOnline, queueOfflineSale } from "@/lib/offline/syncManager";
import {
  printViaWebBluetooth,
  openPrintWindow,
} from "@/lib/print/thermalPrinter";
import type { ThermalReceiptData } from "@/lib/print/thermalPrinter";
import SignaturePad from "@/components/common/SignaturePad";
import {
  buildInvoiceWhatsAppMessage,
  getWhatsAppUrl,
} from "@/lib/whatsapp";
import FastBarcodeScanner from "@/components/common/FastBarcodeScanner";
import QrScanner from "@/components/qr-scanner";
import ActivePromotionsModal from "@/components/promotions/ActivePromotionsModal";
import { getPromotions, type PromotionRule } from "@/lib/actions/promotions";
import {
  evaluateCartPromotions,
  cachePromotionsLocally,
  getCachedPromotionsLocally,
  type AppliedPromoSummary,
} from "@/lib/promotions/promotionEngine";
import {
  evaluateClientCredit,
  verifySupervisorOverridePin,
} from "@/lib/credit/creditManager";
import SupervisorOverrideModal from "@/components/credit/SupervisorOverrideModal";
import { saveClientOrderHistory, getClientOrderHistory } from "@/lib/sales/suggestedOrderEngine";
import { safeLocalStorageSetItem } from "@/lib/safe-storage";

const NO_SALE_REASONS = [
  { id: "closed", labelAr: "المحل مغلق", labelFr: "Magasin fermé" },
  { id: "has_stock", labelAr: "لديه مخزون كافٍ", labelFr: "Stock suffisant" },
  { id: "fridge_broken", labelAr: "ثلاجة معطلة", labelFr: "Frigo en panne" },
  { id: "owner_absent", labelAr: "غياب صاحب المحل", labelFr: "Propriétaire absent" },
  { id: "payment_issue", labelAr: "رصيد معلق / تأجيل الدفع", labelFr: "Problème de crédit" },
  { id: "no_demand", labelAr: "لا رغبة في الشراء اليوم", labelFr: "Pas de besoin" },
];

/* ------------------------------------------------------------------ */
/*  types & helpers                                                   */
/* ------------------------------------------------------------------ */

function calculateChangeBreakdown(change: number): { value: number; count: number }[] {
  const denominations = [200, 100, 50, 20, 10, 5, 2, 1, 0.5];
  const result: { value: number; count: number }[] = [];
  let remaining = Math.round(change * 100) / 100;
  for (const d of denominations) {
    if (remaining >= d) {
      const count = Math.floor(remaining / d);
      remaining = Math.round((remaining - count * d) * 100) / 100;
      result.push({ value: d, count });
    }
  }
  return result;
}

type View = "location" | "catalog" | "clients" | "checkout";

interface CartLine {
  product: TruckInventoryItem["product"];
  truckStock: number;
  quantity: number;
  discount: number;
  unitPrice: number;
  isPromo?: boolean;
  promoRuleId?: string;
  promoTitle?: string;
}

interface ExchangeCartLine {
  product: Product;
  quantity: number;
  unitPrice: number;
  discount?: number;
  reason: string;
  dlcDate?: string;
}

const DEFAULT_DAILY_CHANGE_QUOTA_DH = 300;
const STORAGE_KEY_DAILY_EXCHANGES = "salges_daily_exchanges_v1";
const POS_REMARQUES_CACHE_KEY = "salges_pos_remarques_cache";
const DEFAULT_EXCHANGE_REASONS = [
  { id: "DLC / Périmé", labelAr: "منتهي الصلاحية (DLC / Périmé)", labelFr: "DLC dépassée / Périmé" },
  { id: "Gonflage / Bombage", labelAr: "انتفاخ العلبة (Gonflage)", labelFr: "Gonflage / Bombage" },
  { id: "Casse Transport", labelAr: "كسر / تلف (Casse)", labelFr: "Casse / Écrasé" },
  { id: "Défaut Opercule", labelAr: "ثقب الغطاء / تسرب (Opercule)", labelFr: "Défaut opercule / Fuite" },
  { id: "Chaîne de Froid", labelAr: "مشكلة برودة (Chaîne froid)", labelFr: "Rupture chaîne de froid" },
];

interface PaymentInfo {
  method: PaymentMethod;
  regAmount: number;
  checkNumber: string;
  dueDate: string;
}

const fmt = (n: number) => formatAmount(n);

const fmtPu = (n: number) => {
  const rounded4 = Math.round(n * 10000) / 10000;
  const str = rounded4.toString();
  const parts = str.split(".");
  if (!parts[1]) return `${parts[0]},00`;
  if (parts[1].length === 1) return `${parts[0]},${parts[1]}0`;
  return `${parts[0]},${parts[1]}`;
};

const UNIT_PRICE = (p: Product, priceType: string) =>
  priceType === "gros" && p.pu ? Math.round(p.pu * 0.9 * 10000) / 10000 : p.pu;

const TOTAL_LINE = (qty: number, unitPrice: number, discount: number) =>
  Math.round(qty * unitPrice * (1 - discount / 100) * 100) / 100;

/* Nearby-client search (client identification option 2) */
const NEARBY_BASE_RADIUS_M = 150;
const NEARBY_MAX_RADIUS_M = 300;
const NEARBY_MAX_CLIENTS = 3;
/** Small search radius, widened only when the phone's GPS accuracy is poor (never beyond 300 m). */
const nearbyRadiusFor = (accuracyM?: number | null) =>
  Math.min(NEARBY_MAX_RADIUS_M, Math.max(NEARBY_BASE_RADIUS_M, Math.round(Number(accuracyM) || 0)));

/** Splits a quantity in units into "cartons + units" (e.g. 29 / x12 → 2 صندوق 5 حبة). */
const fmtCartonsUnits = (totalUnits: number, packSize: number, isAr: boolean) => {
  const pack = packSize > 1 ? packSize : 1;
  const total = Math.max(0, Math.round(Number(totalUnits) || 0));
  const c = Math.floor(total / pack);
  const u = total % pack;
  if (pack <= 1) return isAr ? `${total} حبة` : `${total} U`;
  return isAr ? `${c} صندوق ${u} حبة` : `${c} Colis ${u} U`;
};

/** Fresh milk (حليب طري / Lait pasteurisé) detection — only these products show the client's last invoice. */
const isFreshMilkProduct = (p: Pick<Product, "code" | "designation">) => {
  const des = String(p.designation || "").trim();
  return (
    String(p.code || "").trim() === "1010" ||
    /^LP\s/i.test(des) ||
    /حليب\s*طري|lait\s*frais|pasteuris/i.test(des)
  );
};

/* ------------------------------------------------------------------ */
/*  Realistic Product Packaging & 3D Cardboard Box SVGs               */
/* ------------------------------------------------------------------ */

function CardboardBoxIcon({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* Back flaps */}
      <path d="M32 10L54 20L32 30L10 20L32 10Z" fill="#d9a05b" />
      <path d="M10 20L4 14L26 5L32 10L10 20Z" fill="#e6b576" />
      <path d="M54 20L60 14L38 5L32 10L54 20Z" fill="#c88d47" />
      {/* Left body */}
      <path d="M10 20V46L32 56V30L10 20Z" fill="#c68b45" />
      {/* Right body */}
      <path d="M54 20V46L32 56V30L54 20Z" fill="#a56c2a" />
      {/* Front open flaps */}
      <path d="M10 20L32 30L24 38L4 27L10 20Z" fill="#e3b171" />
      <path d="M54 20L32 30L40 38L60 27L54 20Z" fill="#d49b56" />
    </svg>
  );
}

function ProductIllustration({
  code,
  imageUrl,
  size = "sm",
}: {
  code: string;
  imageUrl?: string | null;
  size?: "sm" | "lg";
}) {
  const dim = size === "lg" ? "h-24 w-20" : "h-14 w-12";

  if (imageUrl) {
    return (
      <div className={`flex items-center justify-center ${dim} shrink-0 overflow-hidden`}>
        <img
          src={imageUrl}
          alt={code}
          className="h-full w-full object-contain drop-shadow-2xs"
        />
      </div>
    );
  }

  if (code === "1010") {
    // Salim Lait Frais tall blue/green carton
    return (
      <div className={`flex items-center justify-center ${dim} shrink-0`}>
        <div className="h-full w-7 rounded-xs border border-sky-900/30 bg-gradient-to-b from-[#0b4f9f] via-white to-[#4caf50] flex flex-col items-center justify-between py-1 px-0.5 shadow-2xs">
          <span className="text-[7px] font-black text-white leading-none">
            Salim
          </span>
          <span className="text-[6px] font-extrabold text-sky-900 bg-white/90 px-0.5 rounded-2xs leading-tight text-center">
            LAIT FRAIS
          </span>
          <span className="text-[6px] font-bold text-white leading-none">
            47cl
          </span>
        </div>
      </div>
    );
  }

  if (code === "1030") {
    // Blédilait Croissance pouch
    return (
      <div className={`flex items-center justify-center ${dim} shrink-0`}>
        <div className="h-full w-full rounded-md border border-teal-700/30 bg-gradient-to-b from-[#2f7d6d] via-[#eef7f5] to-[#cde7e1] flex flex-col items-center justify-between p-1 shadow-2xs">
          <span className="text-[6px] font-bold text-white bg-amber-600 px-1 rounded-full">
            blédina
          </span>
          <span className="text-[8px] font-black text-sky-900 leading-none">
            Blédilait
          </span>
          <span className="text-[6px] font-bold text-rose-600 leading-none">
            CROISSANCE
          </span>
        </div>
      </div>
    );
  }

  if (code === "1040" || code === "1050") {
    // Salim 1L / 1/2L Entier blue/green carton
    const isHalf = code === "1050";
    return (
      <div className={`flex items-center justify-center ${dim} shrink-0`}>
        <div
          className={`${
            isHalf ? "h-4/5 w-7" : "h-full w-8"
          } rounded-xs border border-sky-600/30 bg-gradient-to-b from-[#0288d1] via-[#e1f5fe] to-[#2e7d32] flex flex-col items-center justify-between py-1 px-0.5 shadow-2xs`}
        >
          <span className="text-[7px] font-black text-white leading-none">
            Salim
          </span>
          <div className="h-3 w-3 rounded-full bg-white/90 border border-emerald-500" />
          <span className="text-[6px] font-bold text-white leading-none">
            {isHalf ? "1/2L" : "1L"}
          </span>
        </div>
      </div>
    );
  }

  if (code === "1070") {
    // Twin Danone Max bottles
    return (
      <div className={`flex items-center justify-center gap-0.5 ${dim} shrink-0`}>
        <div className="h-full w-5 rounded-t-md rounded-b-xs border border-sky-800/30 bg-gradient-to-b from-sky-800 via-white to-rose-500 flex flex-col items-center justify-between py-1">
          <span className="text-[5px] font-black text-white">DANONE</span>
          <span className="text-[6px] font-black text-rose-600">MAX</span>
          <span className="text-[5px] text-white font-bold">250g</span>
        </div>
        <div className="h-full w-5 rounded-t-md rounded-b-xs border border-sky-800/30 bg-gradient-to-b from-sky-800 via-white to-amber-400 flex flex-col items-center justify-between py-1">
          <span className="text-[5px] font-black text-white">DANONE</span>
          <span className="text-[6px] font-black text-rose-600">MAX</span>
          <span className="text-[5px] text-sky-900 font-bold">250g</span>
        </div>
      </div>
    );
  }

  if (code === "1072") {
    // Danone Max 440G carton
    return (
      <div className={`flex items-center justify-center ${dim} shrink-0`}>
        <div className="h-full w-8 rounded-xs border border-blue-900/30 bg-gradient-to-b from-[#1e3a8a] via-white to-rose-100 flex flex-col items-center justify-between py-1 px-0.5 shadow-2xs">
          <span className="text-[7px] font-black text-white leading-none">
            دانون
          </span>
          <span className="text-[7px] font-extrabold text-rose-600 leading-none">
            ماكس
          </span>
          <span className="text-[6px] font-bold text-blue-900 leading-none">
            440G
          </span>
        </div>
      </div>
    );
  }

  // Default dairy product illustration
  return (
    <div className={`flex items-center justify-center ${dim} shrink-0`}>
      <div className="h-full w-8 rounded-xs border border-sky-700/30 bg-gradient-to-b from-[#0284c7] via-white to-[#bae6fd] flex flex-col items-center justify-between py-1 px-0.5 shadow-2xs">
        <span className="text-[6px] font-black text-white leading-none">
          SALGES
        </span>
        <span className="text-[7px] font-extrabold text-sky-900 leading-none">
          {code}
        </span>
        <span className="text-[5px] font-bold text-sky-800 leading-none">
          FRAIS
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Quantity Modal                                                    */
/* ------------------------------------------------------------------ */

interface QuantityModalProps {
  item: TruckInventoryItem | null;
  priceType: string;
  isAr: boolean;
  clientId?: string | null;
  clientCode?: string | null;
  onClose: () => void;
  onAddToCart: (item: TruckInventoryItem, qty: number, discount: number) => void;
}

function QuantityModal({
  item,
  priceType,
  isAr,
  clientId,
  clientCode,
  onClose,
  onAddToCart,
}: QuantityModalProps) {
  /* Cartons & units are typed separately; empty string = 0 (kept invisible until the seller types). */
  const [cartonsInput, setCartonsInput] = useState("");
  const [unitsInput, setUnitsInput] = useState("");
  const [discount, setDiscount] = useState(0);
  const [lastPurchase, setLastPurchase] = useState<ClientLastProductPurchase | null>(null);
  const [loadingLastPurchase, setLoadingLastPurchase] = useState(false);
  const [qtyDisplayMode, setQtyDisplayMode] = useState<'caisses_qte' | 'unites'>('caisses_qte');
  const unitsInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (item) {
      setCartonsInput("");
      setUnitsInput("");
      setDiscount(0);
      setQtyDisplayMode('caisses_qte');
    }
  }, [item]);

  /* Fresh milk only: fetch the quantity of this product in the selected client's last invoice */
  const isFreshMilk = item ? isFreshMilkProduct(item.product) : false;
  useEffect(() => {
    setLastPurchase(null);
    if (!item || !isFreshMilk || (!clientId && !clientCode)) return;
    let cancelled = false;

    const productId = item.product.id;
    const productCode = item.product.code;

    /* Local (offline) history saved on this PDA */
    const localHit = (() => {
      const orders = getClientOrderHistory(clientId, clientCode);
      for (const o of orders) {
        const lines = (o.items || []).filter(
          (it) => it.productId === productId || (productCode && it.productCode === productCode)
        );
        if (lines.length > 0) {
          const quantity = lines.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
          const unitPrice = Number(lines[0].unitPrice) || 0;
          return {
            invoiceNumber: "",
            date: o.dateIso,
            quantity,
            unitPrice,
            total: Math.round(quantity * unitPrice * 100) / 100,
          } as ClientLastProductPurchase;
        }
      }
      return null;
    })();
    if (localHit) setLastPurchase(localHit);

    setLoadingLastPurchase(true);
    getClientLastProductPurchase({ clientId, clientCode, productId, productCode })
      .then((serverHit) => {
        if (cancelled || !serverHit) return;
        setLastPurchase((prev) =>
          !prev || String(serverHit.date) >= String(prev.date) ? serverHit : prev
        );
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingLastPurchase(false);
      });

    return () => {
      cancelled = true;
    };
  }, [item, isFreshMilk, clientId, clientCode]);

  if (!item) return null;

  const up = UNIT_PRICE(item.product, priceType);
  const maxUnits = Math.max(0, item.stock);
  const packSize = item.product.packaging_qty > 1 ? item.product.packaging_qty : 1;
  const cartons = Math.max(0, parseInt(cartonsInput) || 0);
  const units = Math.max(0, parseInt(unitsInput) || 0);
  const qty = qtyDisplayMode === 'unites'
    ? Math.min(maxUnits, units)
    : Math.min(maxUnits, cartons * packSize + units);
  const totalLine = TOTAL_LINE(qty, up, discount);

  const canSubmit =
    qty > 0 &&
    !(discount > 0 && up * (1 - discount / 100) < (item.product.pu ? item.product.pu * 0.85 : 0));

  const handleCartonsChange = (raw: string) => {
    const digits = raw.replace(/[^\d]/g, "");
    if (digits === "") {
      setCartonsInput("");
      return;
    }
    const c = Math.min(parseInt(digits) || 0, Math.floor(maxUnits / packSize));
    setCartonsInput(c > 0 ? String(c) : "");
    const remaining = maxUnits - c * packSize;
    if (units > remaining) setUnitsInput(remaining > 0 ? String(remaining) : "");
  };

  const handleUnitsChange = (raw: string) => {
    const digits = raw.replace(/[^\d]/g, "");
    if (digits === "") {
      setUnitsInput("");
      return;
    }
    const maxAllowed = qtyDisplayMode === 'unites' ? maxUnits : Math.max(0, maxUnits - cartons * packSize);
    const u = Math.min(parseInt(digits) || 0, maxAllowed);
    setUnitsInput(String(u));
  };

  const submitOnEnter = (e: { key: string; preventDefault: () => void }) => {
    if (e.key === "Enter" && canSubmit) {
      e.preventDefault();
      onAddToCart(item, qty, discount);
    }
  };

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="max-w-sm"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          unitsInputRef.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle className="text-base font-bold">
            {item.product.code} {item.product.designation}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <p className="text-xs text-zinc-600">
            {isAr ? "الستوك المتوفر :" : "Stock :"}{" "}
            <span className="font-bold">{fmtCartonsUnits(item.stock, packSize, isAr)}</span>
            &nbsp;|&nbsp;{isAr ? "الثمن :" : "PU :"} {fmtPu(up)}
            &nbsp;|&nbsp;{isAr ? "التعبئة :" : "Colisage :"} x{" "}
            {item.product.packaging_qty}
          </p>

          {isFreshMilk && (clientId || clientCode) && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
              <span className="font-semibold">
                {isAr ? "آخر فاتورة للزبون :" : "Dernière facture client :"}
              </span>{" "}
              {lastPurchase ? (
                <>
                  <span className="font-bold">
                    {fmtCartonsUnits(lastPurchase.quantity, packSize, isAr)}
                  </span>{" "}
                  ({lastPurchase.quantity} {isAr ? "حبة" : "U"}) — {fmt(lastPurchase.total)} DH
                  {lastPurchase.date && (
                    <span className="block text-[11px] text-emerald-700">
                      {new Date(lastPurchase.date).toLocaleDateString("fr-FR")}
                      {lastPurchase.invoiceNumber ? ` — ${lastPurchase.invoiceNumber}` : ""}
                    </span>
                  )}
                </>
              ) : loadingLastPurchase ? (
                <span className="text-emerald-700">…</span>
              ) : (
                <span className="text-zinc-500">{isAr ? "لا توجد" : "Aucune"}</span>
              )}
            </div>
          )}

          {/* Display Mode Toggle: Caisses/Qté vs Unités Seules */}
          <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-blue-200 shadow-2xs">
            <button
              type="button"
              onClick={() => setQtyDisplayMode('caisses_qte')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                qtyDisplayMode === 'caisses_qte'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
              title={isAr ? "التحويل التلقائي للكمية الإجمالية إلى صناديق كاملة ووحدات مفككة" : "Conversion automatique du stock total en Caisses complètes et Unités en vrac"}
            >
              📦 {isAr ? "صناديق / كمية" : "Caisses / Qté"}
            </button>
            <button
              type="button"
              onClick={() => setQtyDisplayMode('unites')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                qtyDisplayMode === 'unites'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              🔢 {isAr ? "وحدات فقط" : "Unités Seules"}
            </button>
          </div>

          {qtyDisplayMode === 'caisses_qte' && packSize > 1 && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs font-semibold text-zinc-600">
                  {isAr
                    ? `الصناديق (× ${item.product.packaging_qty})`
                    : `Colis (× ${item.product.packaging_qty})`}
                </label>
                <Input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={cartonsInput}
                  onChange={(e) => handleCartonsChange(e.target.value)}
                  onKeyDown={submitOnEnter}
                  className="mt-1 h-9 rounded border border-zinc-300 bg-white px-3 text-sm font-bold"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-zinc-600">
                  {isAr ? "عدد الوحدات" : "Unités"}
                </label>
                <Input
                  ref={unitsInputRef}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={unitsInput}
                  onChange={(e) => handleUnitsChange(e.target.value)}
                  onKeyDown={submitOnEnter}
                  className="mt-1 h-9 rounded border border-zinc-300 bg-white px-3 text-sm font-bold"
                />
              </div>
            </div>
          )}

          {qtyDisplayMode === 'unites' && (
            <div>
              <label className="text-xs font-semibold text-zinc-600">
                {isAr ? "الكمية بالوحدات" : "Quantité en unités"}
              </label>
              <Input
                ref={unitsInputRef}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={unitsInput}
                onChange={(e) => handleUnitsChange(e.target.value)}
                onKeyDown={submitOnEnter}
                className="mt-1 h-9 rounded border border-zinc-300 bg-white px-3 text-sm font-bold"
              />
            </div>
          )}

          {qty > 0 && (
            <p className="text-center text-xs font-semibold text-zinc-600">
              {isAr ? "الكمية :" : "Quantité :"} {qty} {isAr ? "حبة" : "U"} (
              {fmtCartonsUnits(qty, packSize, isAr)})
            </p>
          )}

          <div>
            <label className="text-xs font-semibold text-zinc-600">
              {isAr ? "نسبة التخفيض %" : "Remise %"}
            </label>
            <Input
              type="number"
              min={0}
              max={100}
              value={discount}
              onChange={(e) =>
                setDiscount(
                  Math.min(100, Math.max(0, parseInt(e.target.value) || 0))
                )
              }
              className="mt-1 h-9 rounded border border-zinc-300 bg-white px-3 text-sm"
            />
          </div>

          {/* P.Min Security Guard Indicator */}
          {(() => {
            const effectivePu = up * (1 - discount / 100);
            const pMin = item.product.pu ? Math.round(item.product.pu * 0.85 * 100) / 100 : 0;
            const isBelowPMin = discount > 0 && effectivePu < pMin;
            if (isBelowPMin) {
              return (
                <div className="rounded bg-red-100 border border-red-300 p-2 text-center text-xs font-bold text-red-700 animate-pulse">
                  {isAr
                    ? `⚠️ تنبيه: السعر بعد التخفيض (${effectivePu.toFixed(2)} DH) أقل من الحد الأدنى المسموح به (${pMin.toFixed(2)} DH) !`
                    : `⚠️ Attention: Prix net (${effectivePu.toFixed(2)} DH) sous le P.Min (${pMin.toFixed(2)} DH) !`}
                </div>
              );
            }
            return null;
          })()}

          <div className="rounded-lg bg-sky-50 border border-sky-200 px-3 py-2 text-center text-sm font-bold text-sky-900">
            {isAr ? "المجموع :" : "Total :"} {fmt(totalLine)} DH
          </div>
        </div>

        <DialogFooter className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="flex-1"
          >
            {isAr ? "إلغاء" : "Annuler"}
          </Button>
          <Button
            type="button"
            disabled={
              qty <= 0 ||
              (discount > 0 &&
                up * (1 - discount / 100) <
                  (item.product.pu ? item.product.pu * 0.85 : 0))
            }
            onClick={() => onAddToCart(item, qty, discount)}
            className="flex-1 bg-[#2196f3] text-white hover:bg-[#1e88e5] disabled:opacity-50"
          >
            {isAr ? "إضافة" : "Ajouter"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/*  Exchange (Change / التبديل) Quantity Modal                         */
/* ------------------------------------------------------------------ */

interface ExchangeQuantityModalProps {
  item: TruckInventoryItem | null;
  existingLine?: ExchangeCartLine;
  priceType: string;
  reasons: Array<{ id: string; labelAr: string; labelFr: string }>;
  isAr: boolean;
  onClose: () => void;
  onSave: (item: TruckInventoryItem, qty: number, unitPrice: number, reason: string, dlcDate?: string) => void;
  onRemove?: (productId: string) => void;
}

function ExchangeQuantityModal({
  item,
  existingLine,
  priceType,
  reasons,
  isAr,
  onClose,
  onSave,
  onRemove,
}: ExchangeQuantityModalProps) {
  const [qty, setQty] = useState(1);
  const [unitPriceStr, setUnitPriceStr] = useState("0");
  const [reason, setReason] = useState(reasons[0]?.id || "DLC / Périmé");
  const [dlcDate, setDlcDate] = useState("");
  const [qtyDisplayMode, setQtyDisplayMode] = useState<'caisses_qte' | 'unites'>('caisses_qte');

  useEffect(() => {
    if (item) {
      const defaultPu = existingLine
        ? existingLine.unitPrice
        : UNIT_PRICE(item.product, priceType);
      setQty(existingLine ? existingLine.quantity : 1);
      setUnitPriceStr(String(defaultPu || 0));
      setReason(existingLine?.reason || reasons[0]?.id || "DLC / Périmé");
      setDlcDate(existingLine?.dlcDate || "");
      setQtyDisplayMode('caisses_qte');
    }
  }, [item, existingLine, priceType, reasons]);

  if (!item) return null;

  const packSize = Math.max(1, item.product.packaging_qty || 1);
  const cartons = Math.floor(qty / packSize);
  const parsedPu = Math.max(0, parseFloat(unitPriceStr) || 0);
  const lineTotal = Math.round(qty * parsedPu * 100) / 100;

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-rose-800 flex items-center gap-2">
            <PackageX className="h-5 w-5 text-rose-600 shrink-0" />
            <span className="truncate">
              {item.product.code} {item.product.designation}
            </span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <p className="text-xs text-zinc-600">
            {isAr ? "تبديل مخصوم من الفاتورة" : "Change déduit de la facture"}
            &nbsp;|&nbsp;{isAr ? "التعبئة :" : "Colisage :"} x {packSize}
          </p>

          {/* Display Mode Toggle: Caisses/Qté vs Unités Seules */}
          <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-rose-200 shadow-2xs">
            <button
              type="button"
              onClick={() => setQtyDisplayMode('caisses_qte')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                qtyDisplayMode === 'caisses_qte'
                  ? 'bg-rose-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
              title={isAr ? "التحويل التلقائي للكمية الإجمالية إلى صناديق كاملة ووحدات مفككة" : "Conversion automatique du stock total en Caisses complètes et Unités en vrac"}
            >
              📦 {isAr ? "صناديق / كمية" : "Caisses / Qté"}
            </button>
            <button
              type="button"
              onClick={() => setQtyDisplayMode('unites')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                qtyDisplayMode === 'unites'
                  ? 'bg-rose-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              🔢 {isAr ? "وحدات فقط" : "Unités Seules"}
            </button>
          </div>

          {qtyDisplayMode === 'caisses_qte' && packSize > 1 ? (
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-zinc-600">
                  {isAr ? `الصناديق (×${packSize})` : `Colis (×${packSize})`}
                </label>
                <Input
                  type="number"
                  min={0}
                  value={cartons}
                  onChange={(e) => {
                    const c = Math.max(0, parseInt(e.target.value) || 0);
                    const rem = qty % packSize;
                    setQty(Math.max(1, c * packSize + rem));
                  }}
                  className="mt-1 h-9 rounded border border-zinc-300 bg-white px-2.5 text-sm font-bold"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zinc-600">
                  {isAr ? "الوحدات" : "Unités"}
                </label>
                <Input
                  type="number"
                  min={0}
                  value={qty % packSize}
                  onChange={(e) => {
                    const u = Math.max(0, parseInt(e.target.value) || 0);
                    setQty(Math.max(1, cartons * packSize + u));
                  }}
                  className="mt-1 h-9 rounded border border-zinc-300 bg-white px-2.5 text-sm font-bold text-rose-700"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zinc-600">
                  {isAr ? "ثمن الوحدة" : "PU (DH)"}
                </label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={unitPriceStr}
                  onChange={(e) => setUnitPriceStr(e.target.value)}
                  className="mt-1 h-9 rounded border border-zinc-300 bg-white px-2.5 text-sm font-mono font-bold"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-zinc-600">
                  {isAr ? "الكمية بالوحدات" : "Quantité en unités"}
                </label>
                <Input
                  type="number"
                  min={1}
                  value={qty}
                  onChange={(e) => setQty(Math.max(1, parseInt(e.target.value) || 1))}
                  className="mt-1 h-9 rounded border border-zinc-300 bg-white px-2.5 text-sm font-bold text-rose-700"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zinc-600">
                  {isAr ? "ثمن الوحدة" : "PU (DH)"}
                </label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={unitPriceStr}
                  onChange={(e) => setUnitPriceStr(e.target.value)}
                  className="mt-1 h-9 rounded border border-zinc-300 bg-white px-2.5 text-sm font-mono font-bold"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-zinc-600 block">
              {isAr ? "سبب التلف / الإرجاع (Motif):" : "Motif d'avarie :"}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {reasons.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setReason(r.id)}
                  className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition ${
                    reason === r.id
                      ? "border-rose-600 bg-rose-50 text-rose-800"
                      : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                  }`}
                >
                  {isAr ? r.labelAr : r.labelFr}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-zinc-600 block">
              {isAr ? "تاريخ انتهاء الصلاحية DLC (اختياري):" : "Date DLC (optionnel) :"}
            </label>
            <Input
              type="date"
              value={dlcDate}
              onChange={(e) => setDlcDate(e.target.value)}
              className="mt-1 h-8 rounded border border-zinc-300 bg-white px-2.5 text-xs font-mono"
            />
          </div>

          <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-center text-sm font-bold text-rose-800">
            {isAr ? "قيمة التبديل المخصومة :" : "Déduction Change :"} -{fmt(lineTotal)} DH
          </div>
        </div>

        <DialogFooter className="flex gap-2">
          {existingLine && onRemove && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onRemove(item.product.id);
                onClose();
              }}
              className="border-rose-300 text-rose-700 hover:bg-rose-50"
            >
              {isAr ? "حذف" : "Retirer"}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="flex-1"
          >
            {isAr ? "إلغاء" : "Annuler"}
          </Button>
          <Button
            type="button"
            disabled={qty <= 0}
            onClick={() => onSave(item, qty, parsedPu, reason, dlcDate || undefined)}
            className="flex-1 bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {existingLine
              ? isAr ? "تحديث التبديل" : "Mettre à jour"
              : isAr ? "إضافة للفاتورة (-)" : "Déduire (-)"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/*  Main Vente Client Component                                       */
/* ------------------------------------------------------------------ */

const EMPTY_CLIENT: Client = {
  id: "",
  agency_id: "",
  sector_id: null,
  code: "",
  name: "",
  phone: null,
  ice: null,
  address: null,
  balance: 0,
  prix_type: "detail",
  notes: null,
  is_active: true,
  created_at: "",
  updated_at: "",
};

function VenteClientInner() {
  const router = useRouter();
  const { seller, agency, login } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [view, setView] = useState<View>("location");

  /* Route params (declared early so the GPS effects below can read them) */
  const searchParams = useSearchParams();
  const urlClientId = searchParams.get("clientId");
  const scanClient = searchParams.get("scanClient") === "1";
  const directSale = searchParams.get("direct") === "1";
  const goCatalog = searchParams.get("goCatalog") === "1";
  const fromPreOrder = searchParams.get("fromPreOrder") === "1";

  /* Client identification entry screen (3 independent options: scan / nearby GPS / manual) */
  const [geoError, setGeoError] = useState<string | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoRequestId, setGeoRequestId] = useState(0);
  const [geoAccuracy, setGeoAccuracy] = useState<number | null>(null);
  const [nearbyClients, setNearbyClients] = useState<{ client: Client; distance: number }[]>([]);
  const [nearbySearched, setNearbySearched] = useState(false);
  const [showNearbyList, setShowNearbyList] = useState(false);
  const [matchedClient, setMatchedClient] = useState<Client | null>(null);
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
    setView("location");
    return false;
  }, [hasSelectedClient, isAr]);

  /* Catalog state */
  const [products, setProducts] = useState<TruckInventoryItem[]>([]);
  const [exchangeCatalogProducts, setExchangeCatalogProducts] = useState<TruckInventoryItem[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [catalogMode, setCatalogMode] = useState<"sale" | "exchange">("sale");
  const [priceType, setPriceType] = useState<string>("detail");
  const [showPrice, setShowPrice] = useState<boolean>(true); // Prix toggle switch (Photo 1 = ON, Photo 3 = OFF)
  const [viewMode, setViewMode] = useState<"list" | "table" | "grid">("list");
  const [clientViewMode, toggleClientViewMode] = useViewMode("sales_new_clients", "cards");
  const [familyFilter, setFamilyFilter] = useState<string>("all");
  const [showFamDropdown, setShowFamDropdown] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTruckItem, setSelectedTruckItem] =
    useState<TruckInventoryItem | null>(null);
  const [selectedExchangeItem, setSelectedExchangeItem] =
    useState<TruckInventoryItem | null>(null);
  const [families, setFamilies] = useState<string[]>([]);

  /* Client Picker (Photo 4) state */
  const [clientsList, setClientsList] = useState<Client[]>([]);
  const [loadingClients, setLoadingClients] = useState(false);
  const [clientSearchText, setClientSearchText] = useState("");
  const [selectedSectorFilter, setSelectedSectorFilter] = useState("all");
  const [showClientEyeModal, setShowClientEyeModal] = useState(false);
  const [openSectors, setOpenSectors] = useState<string[]>([]);
  const [sortingByGps, setSortingByGps] = useState(false);

  /* Visit Modal States (زر العين الأحمر لتحديد الزيارة) */
  const [visitTab, setVisitTab] = useState<"record" | "schedule">("record");
  const [selectedVisitReason, setSelectedVisitReason] = useState<string>(NO_SALE_REASONS[0].labelAr);
  const [visitCustomNote, setVisitCustomNote] = useState<string>("");
  const [savingVisit, setSavingVisit] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [editFrequency, setEditFrequency] = useState<VisitFrequencyCode>("THREE_DAYS_MWF");
  const [editVisitDays, setEditVisitDays] = useState<DayOfWeek[]>([1, 3, 5]);

  useEffect(() => {
    if (client && client.id && client.id !== "divers") {
      setEditFrequency((client.visit_frequency as VisitFrequencyCode) || "THREE_DAYS_MWF");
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
  }, [client?.last_visit_at, client?.notes, client?.address, client?.sector?.name, editFrequency, editVisitDays]);

  /* ------------------------------------------------------------------ */
  /*  Option 2 — nearest clients from the seller's phone position        */
  /*  (max 3 clients, small radius only — far clients are never shown)   */
  /* ------------------------------------------------------------------ */
  const clientsListRef = useRef<Client[]>([]);
  useEffect(() => {
    clientsListRef.current = clientsList;
  }, [clientsList]);

  /* Auto-start the GPS search every time the entry screen opens */
  useEffect(() => {
    if (view === "location" && !directSale && !scanClient && !goCatalog) setGeoRequestId((n) => n + 1);
  }, [view, directSale, scanClient]);

  useEffect(() => {
    if (view !== "location" || geoRequestId === 0 || directSale || scanClient || goCatalog) return;
    let cancelled = false;

    setGeoLoading(true);
    setGeoError(null);
    setNearbyClients([]);
    setNearbySearched(false);

    const haversine = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
      const R = 6371000;
      const dLat = ((lat2 - lat1) * Math.PI) / 180;
      const dLng = ((lng2 - lng1) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
      return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    /* Offline fallback: search in the seller's already-loaded client list */
    const localNearby = (lat: number, lng: number, radius: number) =>
      clientsListRef.current
        .filter((c) => c.latitude != null && c.longitude != null && c.shop_status !== "FERME")
        .map((c) => ({ client: c, distance: Math.round(haversine(lat, lng, c.latitude!, c.longitude!)) }))
        .filter((r) => r.distance <= radius)
        .sort((a, b) => a.distance - b.distance)
        .slice(0, NEARBY_MAX_CLIENTS);

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoError(isAr ? "الموقع الجغرافي غير مدعوم في هذا الجهاز" : "Géolocalisation non supportée");
      setGeoLoading(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        if (cancelled) return;
        const { latitude, longitude, accuracy } = pos.coords;
        const acc = Math.round(accuracy || 0);
        setGeoAccuracy(acc);
        const radius = nearbyRadiusFor(acc);

        let results: { client: Client; distance: number }[] = [];
        try {
          results = await getNearbyClients({
            lat: latitude,
            lng: longitude,
            radiusMeters: radius,
            limit: NEARBY_MAX_CLIENTS,
          });
        } catch {
          results = [];
        }
        if (results.length === 0) results = localNearby(latitude, longitude, radius);
        if (cancelled) return;
        setNearbyClients(results);
        setNearbySearched(true);
        setGeoLoading(false);
      },
      (err) => {
        if (cancelled) return;
        const msg =
          err.code === err.PERMISSION_DENIED
            ? isAr
              ? "تم رفض إذن الموقع الجغرافي — فعّل الموقع (GPS) للمتصفح"
              : "Permission de géolocalisation refusée — activez le GPS"
            : err.code === err.POSITION_UNAVAILABLE
            ? isAr
              ? "الموقع غير متاح حالياً"
              : "Position non disponible"
            : err.code === err.TIMEOUT
            ? isAr
              ? "انتهت مهلة الحصول على الموقع"
              : "Délai d'attente dépassé"
            : isAr
            ? "خطأ في الحصول على الموقع"
            : "Erreur de géolocalisation";
        setGeoError(msg);
        setGeoLoading(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 }
    );

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, geoRequestId]);

  /* ------------------------------------------------------------------ */
  /*  Option 1 — QR / barcode scan (searches the WHOLE client database,  */
  /*  even clients not affected to this seller on the desktop app)       */
  /* ------------------------------------------------------------------ */
  const handleClientScan = useCallback(
    async (scanned: string) => {
      setShowClientBarcodeScanner(false);
      const raw = String(scanned || "").trim();
      if (!raw) return;

      const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();
      const strip = (v: unknown) => norm(v).replace(/^c-/, "").replace(/^0+(?=\d)/, "");
      const key = norm(raw);
      const keyStripped = strip(raw);

      let found: Client | null =
        clientsList.find((c) =>
          [c.qr_code, c.code, c.id].some(
            (v) => v != null && String(v).trim() !== "" && (norm(v) === key || strip(v) === keyStripped)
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
        toast.warning(isAr ? "⚠️ هذا المحل مسجل كمغلق" : "⚠️ Ce magasin est marqué comme fermé");
      }
      setClient(found);
      setPriceType(found.prix_type === "gros" ? "gros" : "detail");
      setView("catalog");
      toast.success(`✓ ${found.code} — ${found.name}`);
    },
    [clientsList, isAr]
  );

  const handleFrequencyChange = (freq: VisitFrequencyCode) => {
    const opt = VISIT_FREQUENCY_OPTIONS.find((o) => o.value === freq);
    setEditFrequency(freq);
    if (opt?.defaultDays) {
      setEditVisitDays(opt.defaultDays as DayOfWeek[]);
    }
  };

  const toggleVisitDay = (day: DayOfWeek) => {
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
  };

  const handleSaveVisitSchedule = async () => {
    if (!client || !client.id || client.id === "divers") {
      toast.error(isAr ? "يرجى اختيار زبون أولاً" : "Sélectionnez d'abord un client");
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
      toast.success(isAr ? "تم تحديث نظام الزيارة للزبون بنجاح" : "Planning de visite mis à jour");
    } catch {
      toast.error(isAr ? "فشل حفظ نظام الزيارة" : "Erreur de mise à jour");
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleConfirmNoSaleVisit = async () => {
    if (!client || !client.id || client.id === "divers") {
      toast.error(isAr ? "يرجى اختيار زبون أولاً" : "Sélectionnez d'abord un client");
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
      toast.error(isAr ? "حدث خطأ أثناء حفظ الزيارة" : "Erreur d'enregistrement");
    } finally {
      setSavingVisit(false);
    }
  };

  /* Cart & Checkout state */
  const [cart, setCart] = useState<CartLine[]>([]);
  const [exchangeCart, setExchangeCart] = useState<ExchangeCartLine[]>([]);
  const [exchangeReasons, setExchangeReasons] = useState(DEFAULT_EXCHANGE_REASONS);
  const [showCheckoutExchangePicker, setShowCheckoutExchangePicker] = useState(false);
  const [exchangePickerSearch, setExchangePickerSearch] = useState("");
  const [usedTodayExchangeDH, setUsedTodayExchangeDH] = useState(0);
  const [dailyExchangeQuotaDH, setDailyExchangeQuotaDH] = useState(DEFAULT_DAILY_CHANGE_QUOTA_DH);
  const [exchangeQuotaUnlockedBySupervisor, setExchangeQuotaUnlockedBySupervisor] = useState(false);
  const [showExchangeQuotaModal, setShowExchangeQuotaModal] = useState(false);
  const [exchangeSupervisorPin, setExchangeSupervisorPin] = useState("");
  const [exchangeSupervisorPinError, setExchangeSupervisorPinError] = useState(false);
  const [returnPolicy, setReturnPolicy] = useState<ReturnPolicyConfig>(DEFAULT_RETURN_POLICY);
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
  const [recentScannedLabel, setRecentScannedLabel] = useState<string | null>(null);
  const [cashGiven, setCashGiven] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  /* Promotions state */
  const [promotionRules, setPromotionRules] = useState<PromotionRule[]>([]);
  const [showPromotionsModal, setShowPromotionsModal] = useState(false);
  const [appliedPromos, setAppliedPromos] = useState<AppliedPromoSummary[]>([]);
  const [totalSavingsDH, setTotalSavingsDH] = useState<number>(0);

  /* Credit & Supervisor override state */
  const [creditUnlockedBySupervisor, setCreditUnlockedBySupervisor] = useState(false);
  const [showSupervisorModal, setShowSupervisorModal] = useState(false);

  /* Casiers / Packaging state */
  const [casiersDelivered, setCasiersDelivered] = useState<number>(0);
  const [casiersReturned, setCasiersReturned] = useState<number>(0);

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
        if (Array.isArray(parsed?.motifsAvaries)) mergeReasons(parsed.motifsAvaries);
      }

      const todayKey = new Date().toISOString().split("T")[0];
      const rawExch = localStorage.getItem(STORAGE_KEY_DAILY_EXCHANGES);
      if (rawExch) {
        const parsedExch = JSON.parse(rawExch);
        if (Array.isArray(parsedExch)) {
          const sumToday = parsedExch
            .filter((x: any) => x?.dateKey === todayKey)
            .reduce((s: number, x: any) => s + (Number(x?.valueDH) || 0), 0);
          setUsedTodayExchangeDH(Math.round(sumToday * 100) / 100);
        }
      }

      const code = seller?.seller_code || "105";
      const customQuotaRaw = localStorage.getItem(`salges_user_quota_change_${code}`);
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
        const cap = getEffectiveSellerDailyCap(norm, seller?.seller_code).dailyCapDH;
        if (cap > 0) setDailyExchangeQuotaDH(cap);
      }
    } catch {
      // ignore
    }
  }, [seller?.seller_code]);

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
          safeLocalStorageSetItem(RETURN_POLICY_CACHE_KEY, JSON.stringify(norm));
          const cap = getEffectiveSellerDailyCap(norm, seller?.seller_code).dailyCapDH;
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

  /* Load clients for Client Picker view (Photo 4) */
  useEffect(() => {
    const agId = agency?.id || "11111111-0000-0000-0000-000000000105";
    setLoadingClients(true);
    getClientsByAgency(agency?.code || agency?.name || agId, seller?.seller_code)
      .then((list) =>
        setClientsList(list.filter((c) => c.shop_status !== "FERME" && c.is_active !== false))
      )
      .finally(() => setLoadingClients(false));
  }, [agency?.id, agency?.code, agency?.name, seller?.seller_code, view]);

  useEffect(() => {
    if (!urlClientId) return;
    let cancelled = false;
    getClientById(urlClientId).then((clientData) => {
      if (clientData && !cancelled) {
        if (clientData.shop_status === "FERME" || clientData.is_active === false) {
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
  }, [urlClientId, goCatalog]);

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

  /* Filtered products (supports both Vente truck stock & full Change catalog) — only items with remaining stock */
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
    return list;
  }, [catalogMode, exchangeCatalogProducts, products, familyFilter, searchQuery]);

  const filteredExchangePickerProducts = useMemo(() => {
    const source = (exchangeCatalogProducts.length > 0 ? exchangeCatalogProducts : products).filter(
      (i) => (i.stock || 0) > 0
    );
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

  /* Available sectors from clientsList */
  const availableSectors = useMemo(() => {
    const s = new Set<string>();
    clientsList.forEach((c) => {
      if (c.sector?.name) s.add(c.sector.name);
    });
    return Array.from(s);
  }, [clientsList]);

  /* Filtered clients for Photo 4 view */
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

  /* Cart & Exchange totals */
  const cartTotal = useMemo(
    () =>
      Math.round(
        cart.reduce(
          (s, l) => s + TOTAL_LINE(l.quantity, l.unitPrice, l.discount),
          0
        ) * 100
      ) / 100,
    [cart]
  );
  const cartArticles = useMemo(() => cart.length, [cart]);

  const exchangeTotal = useMemo(
    () =>
      Math.round(
        exchangeCart.reduce(
          (s, l) => s + TOTAL_LINE(l.quantity, l.unitPrice, 0),
          0
        ) * 100
      ) / 100,
    [exchangeCart]
  );

  const netInvoiceTotal = useMemo(
    () => Math.max(0, Math.round((cartTotal - exchangeTotal) * 100) / 100),
    [cartTotal, exchangeTotal]
  );

  const creditEvaluation = useMemo(() => {
    return evaluateClientCredit(client, netInvoiceTotal);
  }, [client, netInvoiceTotal]);

  useEffect(() => {
    if (payment.method === "ESPECE" && cashGiven !== "") {
      const num = Math.max(0, parseFloat(cashGiven) || 0);
      const capped = Math.min(num, netInvoiceTotal);
      setPayment((p) => (p.regAmount === capped ? p : { ...p, regAmount: capped }));
    }
  }, [netInvoiceTotal, payment.method, cashGiven]);

  const suggestedCasiers = useMemo(() => {
    return Math.ceil(
      cart.reduce((sum, l) => sum + l.quantity / (l.product.packaging_qty || 24), 0)
    );
  }, [cart]);

  useEffect(() => {
    setCasiersDelivered(suggestedCasiers);
  }, [suggestedCasiers]);

  const prevCasierBalance = client.casiers_balance || 0;
  const netCasierMvt = casiersDelivered - casiersReturned;
  const newCasierBalance = prevCasierBalance + netCasierMvt;

  /* Handlers */
  const handleSelectClient = useCallback((c: Client) => {
    const nextPriceType = c.prix_type === "gros" ? "gros" : "detail";
    setClient(c);
    setPriceType(nextPriceType);
    setCart((prev) =>
      prev.map((l) =>
        l.isPromo ? l : { ...l, unitPrice: UNIT_PRICE(l.product, nextPriceType) }
      )
    );
    setExchangeCart((prev) =>
      prev.map((l) => ({ ...l, unitPrice: UNIT_PRICE(l.product, nextPriceType) }))
    );
    setCreditUnlockedBySupervisor(false);
    setView("catalog");
  }, []);

  const handleCreateQuickClient = useCallback(async () => {
    const c = await createQuickClient(agency?.id);
    handleSelectClient(c);
    toast.success(
      isAr
        ? "تم اختيار زبون متنوع (#clients divers)"
        : "Client divers sélectionné (#clients divers)"
    );
  }, [agency?.id, handleSelectClient, isAr]);

  /* Trier par proximite GPS : trouver le client le plus proche (max 3) et
     deplier tous les secteurs contenant ces clients. */
  const handleSortByGps = useCallback(async () => {
    if (sortingByGps) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error(
        isAr ? "الموقع الجغرافي غير مدعوم في هذا الجهاز" : "Geolocalisation non supportee"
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

      const haversine = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
        const R = 6371000;
        const dLat = ((lat2 - lat1) * Math.PI) / 180;
        const dLng = ((lng2 - lng1) * Math.PI) / 180;
        const a =
          Math.sin(dLat / 2) ** 2 +
          Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      };

      /* Base locale : tous les clients charges, tries par distance. */
      const localSorted = clientsListRef.current
        .filter((c) => c.latitude != null && c.longitude != null)
        .map((c) => ({
          client: c,
          distance: Math.round(haversine(latitude, longitude, c.latitude!, c.longitude!)),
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

      /* Completer avec les clients locaux jusqu'a 3 au maximum. */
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
          isAr ? "لم يتم العثور على زبائن بموقع محدد" : "Aucun client avec position trouvee"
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
      /* Afficher tous les clients pour ne pas masquer les secteurs cibles. */
      setClientSearchText("");
      setSelectedSectorFilter("all");
      if (sectors.length > 0) setOpenSectors(sectors);

      toast.success(
        isAr
          ? `تم تحديد أقرب ${results.length} زبائن وفتح ${sectors.length} قطاع`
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

  /* Vente Directe BL : ouvrir directement l'écran de vente (sans l'écran GPS
     de localisation) en sélectionnant automatiquement le client divers. */
  useEffect(() => {
    if (!directSale || hasSelectedClient) return;
    let cancelled = false;
    createQuickClient(agency?.id)
      .then((c) => {
        if (cancelled) return;
        handleSelectClient(c);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [directSale, hasSelectedClient, agency?.id, handleSelectClient]);

  const applyPromotionsToCart = useCallback(
    (baseList: CartLine[], rules: PromotionRule[], inv: TruckInventoryItem[]) => {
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

  const handleAddToCart = useCallback(
    (item: TruckInventoryItem, qty: number, discount: number) => {
      if (!requireSelectedClient()) return;
      setCart((prev) => {
        const existing = prev.find((l) => l.product.id === item.product.id && !l.isPromo);
        const up = UNIT_PRICE(item.product, priceType);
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
      setSelectedTruckItem(null);
      toast.success(isAr ? "تمت الإضافة إلى السلة" : "Ajouté au panier");
    },
    [requireSelectedClient, priceType, isAr, applyPromotionsToCart, promotionRules, products]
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
    (item: TruckInventoryItem, qty: number, unitPrice: number, reason: string, dlcDate?: string) => {
      if (!requireSelectedClient()) return;
      const excl = checkArticleExclusion(
        {
          code: item.product.code,
          designation: item.product.designation,
          category: item.product.category,
        },
        returnPolicy
      );
      if (returnPolicy.enabled && excl.excluded && !isGlobalOverrideActive(returnPolicy)) {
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
          ? `♻️ أضيف للتبديل (-${fmt(Math.round(qty * unitPrice * 100) / 100)} DH)`
          : `♻️ Ajouté au Change (-${fmt(Math.round(qty * unitPrice * 100) / 100)} DH)`
      );
    },
    [requireSelectedClient, isAr, returnPolicy]
  );

  const handleUpdateExchangeQty = useCallback((productId: string, qty: number) => {
    setExchangeCart((prev) =>
      prev.map((l) => (l.product.id === productId ? { ...l, quantity: Math.max(1, qty) } : l))
    );
  }, []);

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
      // Search matching product in active catalog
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
          const existing = exchangeCart.find((l) => l.product.id === matched.product.id);
          const nextQty = (existing?.quantity || 0) + 1;
          const up = existing?.unitPrice ?? UNIT_PRICE(matched.product, priceType);
          const reason = existing?.reason || exchangeReasons[0]?.id || "DLC / Périmé";
          handleAddToExchangeCart(matched, nextQty, up, reason, existing?.dlcDate);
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
          amountDH: Math.round(ex.quantity * ex.unitPrice * 100) / 100,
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

    if (payment.method === "CREDIT" && creditEvaluation.isBlocked && !creditUnlockedBySupervisor) {
      setShowSupervisorModal(true);
      toast.error(
        isAr
          ? "البيع بالدين محظور لهذا الزبون (تجاوز السقف أو كاش فقط) — يستوجب إذن المشرف!"
          : "Vente à crédit bloquée (plafond dépassé ou client comptant) — code superviseur requis !"
      );
      return;
    }

    if (payment.method === "ESPECE" && netInvoiceTotal > 0 && payment.regAmount <= 0) {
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
        totalLine: TOTAL_LINE(l.quantity, l.unitPrice, l.discount),
      }));

      const exchangeItemsPayload: SaleExchangeItemInput[] = exchangeCart.map((ex) => ({
        productId: ex.product.id,
        code: ex.product.code,
        ref: ex.product.ref || null,
        designation: ex.product.designation,
        quantity: ex.quantity,
        unitPrice: ex.unitPrice,
        totalLine: TOTAL_LINE(ex.quantity, ex.unitPrice, 0),
        reason: ex.reason,
        dlcDate: ex.dlcDate || null,
      }));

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
      if (typeof window !== "undefined" && "geolocation" in navigator) {
        try {
          const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 1500 });
          });
          gpsLat = Number(pos.coords.latitude.toFixed(6));
          gpsLng = Number(pos.coords.longitude.toFixed(6));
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
            returnedQty: exchangeItemsPayload.reduce((s, e) => s + e.quantity, 0),
            replacementCode: invoiceNumberRef,
            replacementName: isAr ? "مخصوم من الفاتورة" : "Déduit de la facture",
            replacementQty: 0,
            valueDH: exchangeTotal,
            reason: exchangeItemsPayload.map((e) => e.reason).join(", "),
            source: "INVOICE_DEDUCTED",
          };
          const updated = [nextEntry, ...(Array.isArray(existingList) ? existingList : [])].slice(0, 200);
          safeLocalStorageSetItem(STORAGE_KEY_DAILY_EXCHANGES, JSON.stringify(updated));
          setUsedTodayExchangeDH((prev) => Math.round((prev + exchangeTotal) * 100) / 100);
        } catch {
          // ignore localStorage errors
        }
      };

      const effectivePaidForNet =
        payment.method === "ESPECE"
          ? Math.min(payment.regAmount, netInvoiceTotal)
          : payment.method === "CHEQ/EFF"
          ? payment.regAmount > 0
            ? Math.min(payment.regAmount, netInvoiceTotal)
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
          casiersDelivered,
          casiersReturned,
          casiersBalanceAfter: newCasierBalance,
        });
        persistDailyExchangeLog(queueId);
        if (client.id && client.id !== "divers") {
          recordClientVisit({
            clientId: client.id,
            sellerId: seller.id,
            agencyId: agency?.id,
            outcome: "SALE",
            gpsLat: gpsLat ?? null,
            gpsLng: gpsLng ?? null,
          }).catch(() => {});
        }
        toast.success(
          isAr
            ? "تم تسجيل المبيعة محلياً — ستتم المزامنة عند الاتصال"
            : "Vente enregistrée hors-ligne — synchronisation dès connexion"
        );
        setCart([]);
        setClient(EMPTY_CLIENT);
        setExchangeCart([]);
        setCatalogMode("sale");
        setClientSignature(null);
        setCashGiven("");
        setAppliedPromos([]);
        setTotalSavingsDH(0);
        setCreditUnlockedBySupervisor(false);
        setExchangeQuotaUnlockedBySupervisor(false);
        setCasiersDelivered(0);
        setCasiersReturned(0);
        setPayment({
          method: "ESPECE",
          regAmount: 0,
          checkNumber: "",
          dueDate: "",
        });
        setView("catalog");
      } else {
        const saleIdempotencyKey = typeof crypto !== "undefined" && crypto.randomUUID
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
          casiersDelivered,
          casiersReturned,
          gpsLat: gpsLat ?? null,
          gpsLng: gpsLng ?? null,
        });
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

          // Alert management if sale is on credit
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
        setCart([]);
        setClient(EMPTY_CLIENT);
        setExchangeCart([]);
        setCatalogMode("sale");
        setClientSignature(null);
        setCashGiven("");
        setAppliedPromos([]);
        setTotalSavingsDH(0);
        setCreditUnlockedBySupervisor(false);
        setExchangeQuotaUnlockedBySupervisor(false);
        setCasiersDelivered(0);
        setCasiersReturned(0);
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
    casiersDelivered,
    casiersReturned,
    newCasierBalance,
    payment,
    agency,
    clientSignature,
    hasSelectedClient,
    isAr,
  ]);

  const paymentMethodLabel = (m: PaymentMethod) => {
    if (!isAr) return m;
    if (m === "ESPECE") return "نقداً";
    if (m === "CHEQ/EFF") return "شيك / كمبيالة";
    return "كريدي (آجل)";
  };

  /* ---------------- Receipt Modal ---------------- */
  const buildReceiptData = (): ThermalReceiptData | null => {
    if (!lastInvoice) return null;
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
      invoiceNumber: lastInvoice.invoice_number,
      header: "SALGES — Distribution & POS",
      clientCode: lastInvoice.client.code,
      clientName: lastInvoice.client.name,
      items: lastInvoice.items.map((it) => ({
        code: it.product?.code || it.product_id,
        designation: it.product?.designation || "",
        quantity: it.quantity,
        unitPrice: it.unit_price,
        total: it.total,
      })),
      totalArticles: lastInvoice.items.reduce((s, it) => s + it.quantity, 0),
      exchangeItems: (lastInvoice.exchange_items || []).map((ex) => ({
        code: ex.code,
        designation: ex.designation,
        quantity: ex.quantity,
        unitPrice: ex.unit_price,
        total: ex.total,
        reason: ex.reason,
      })),
      grossTotal: lastInvoice.gross_total ?? lastInvoice.total + Number(lastInvoice.exchange_total || 0),
      exchangeTotal: Number(lastInvoice.exchange_total || 0),
      total: lastInvoice.total,
      discount: lastInvoice.discount,
      paymentMethod: lastInvoice.payment_method,
      paymentAmount: lastInvoice.reg_amount,
      balanceDue: lastInvoice.balance_due,
      sellerCode: lastInvoice.seller.seller_code,
      sellerName: lastInvoice.seller.full_name,
      casiersDelivered: lastInvoice.casiers_delivered,
      casiersReturned: lastInvoice.casiers_returned,
      casiersBalance: lastInvoice.casiers_balance_after,
      date: dateStr,
      time: timeStr,
      signature: lastInvoice.signature || null,
      footer: isAr
        ? "SALGES — شكراً لثقتكم"
        : "SALGES — Merci de votre confiance",
    };
  };

  const handlePrintBluetooth = async () => {
    const data = buildReceiptData();
    if (!data) return;
    try {
      await printViaWebBluetooth(data);
      toast.success(isAr ? "تم الإرسال للطابعة" : "Envoyé à l'imprimante");
    } catch {
      toast.error(isAr ? "فشل الطباعة" : "Échec de l'impression");
    }
  };

  const handlePrintWindow = () => {
    const data = buildReceiptData();
    if (!data) return;
    openPrintWindow(data);
  };

  const handleShareWhatsApp = () => {
    if (!lastInvoice) return;
    const msg = buildInvoiceWhatsAppMessage(lastInvoice, isAr);
    const url = getWhatsAppUrl(lastInvoice.client.phone, msg);
    window.open(url, "_blank");
  };

  const renderReceipt = () => {
    if (!lastInvoice) return null;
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
    return (
      <Dialog open={showReceipt} onOpenChange={setShowReceipt}>
        <DialogContent className="max-w-[360px] font-pda">
          <DialogHeader>
            <DialogTitle className="text-center text-lg font-bold">
              {isAr ? "وصل تسليم SALGES" : "Bon de Livraison SALGES"}
            </DialogTitle>
          </DialogHeader>

          <div className="rounded border border-zinc-300 bg-white p-4 text-xs leading-tight">
            <p className="text-center font-bold">
              {isAr ? "** نسخة وصل **" : "**Duplicata**"}
            </p>
            <p className="text-center font-bold">SALGES.COM</p>
            <p className="text-center">
              {isAr ? "رقم :" : "N :"} {lastInvoice.invoice_number}
            </p>
            <p className="text-center">
              {isAr ? "الزبون :" : "Client :"} {lastInvoice.client.name}
            </p>
            <p className="text-center">
              {isAr ? "الرمز :" : "Code:"} {lastInvoice.client.code}
            </p>
            <hr className="my-2 border-zinc-300" />
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-zinc-300">
                  <th className="pb-1 pr-2">
                    {isAr ? "المنتج" : "Désignation"}
                  </th>
                  <th className="pb-1 pr-2 text-center">
                    {isAr ? "الكمية" : "QT"}
                  </th>
                  <th className="pb-1 text-right">{isAr ? "الثمن" : "*PU"}</th>
                </tr>
              </thead>
              <tbody>
                {lastInvoice.items.map((it) => (
                  <tr key={it.id}>
                    <td className="py-0.5 pr-2">
                      {it.product?.designation ?? it.product_id}
                    </td>
                    <td className="py-0.5 pr-2 text-center">{it.quantity}</td>
                    <td className="py-0.5 text-right">{fmt(it.unit_price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <hr className="my-2 border-zinc-300" />
            {(lastInvoice.exchange_items && lastInvoice.exchange_items.length > 0) || (lastInvoice.exchange_total || 0) > 0 ? (
              <div className="mb-2 rounded border border-rose-200 bg-rose-50/60 p-2 text-[11px] text-rose-800">
                <p className="font-bold mb-1">
                  {isAr ? "♻️ التبديل / التوالف المخصومة (-):" : "♻️ Change / Avaries déduits (-):"}
                </p>
                {(lastInvoice.exchange_items || []).map((ex) => (
                  <div key={ex.id} className="flex justify-between gap-1">
                    <span className="truncate">{ex.designation} ({ex.reason})</span>
                    <span className="shrink-0 font-bold font-mono">
                      -{ex.quantity} × {fmt(ex.unit_price)} = -{fmt(ex.total)}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
            {(lastInvoice.exchange_total || 0) > 0 && (
              <div className="space-y-0.5 text-center text-xs mb-1">
                <p className="text-zinc-600 font-semibold">
                  {isAr ? "المجموع قبل التبديل :" : "Total Brut :"}{" "}
                  {fmt(lastInvoice.gross_total ?? lastInvoice.total + Number(lastInvoice.exchange_total || 0))} DH
                </p>
                <p className="text-rose-700 font-bold">
                  {isAr ? "قيمة التبديل المخصومة :" : "Change Déduit :"}{" "}
                  -{fmt(lastInvoice.exchange_total || 0)} DH
                </p>
              </div>
            )}
            <p className="text-center font-bold text-base">
              {(lastInvoice.exchange_total || 0) > 0
                ? `${isAr ? "الصافي للأداء :" : "Net à Payer :"} ${fmt(lastInvoice.total)} DH`
                : `${isAr ? "المجموع :" : "Total :"} ${fmt(lastInvoice.total)}`}
            </p>
            {(lastInvoice.casiers_delivered !== undefined || lastInvoice.casiers_returned !== undefined || lastInvoice.casiers_balance_after !== undefined) && (
              <div className="mt-2 pt-1.5 border-t border-dashed border-zinc-300 text-[11px] text-zinc-700 bg-blue-50/50 p-1.5 rounded">
                <p className="font-bold text-center text-blue-900 mb-0.5">
                  {isAr ? "📦 الصناديق البلاستيكية" : "📦 Emballages & Casiers"}
                </p>
                <div className="flex justify-between font-mono text-[11px]">
                  <span>{isAr ? "مسلّمة:" : "Livrés:"} <strong>{lastInvoice.casiers_delivered ?? 0}</strong></span>
                  <span>{isAr ? "مسترجعة:" : "Rendus:"} <strong>{lastInvoice.casiers_returned ?? 0}</strong></span>
                  <span>{isAr ? "الرصيد:" : "Solde:"} <strong className="text-blue-700">{lastInvoice.casiers_balance_after ?? 0}</strong></span>
                </div>
              </div>
            )}
            <p className="mt-2">
              {isAr ? "البائع :" : "Vendeur :"}{" "}
              {lastInvoice.seller.seller_code}
            </p>
            <p>
              {dateStr} {timeStr}
            </p>
            {lastInvoice.signature && (
              <div className="mt-2 pt-2 border-t border-dashed border-zinc-300 text-center">
                <p className="text-[10px] text-zinc-500 font-semibold mb-1">
                  {isAr ? "توقيع الزبون (إلكتروني)" : "Émargement Client (Digital)"}
                </p>
                <img
                  src={lastInvoice.signature}
                  alt="Signature"
                  className="mx-auto max-h-12 border border-zinc-200 rounded bg-white p-0.5 object-contain"
                />
              </div>
            )}
          </div>

          <DialogFooter className="grid grid-cols-2 gap-2 sm:flex">
            <Button
              type="button"
              onClick={handlePrintBluetooth}
              className="flex items-center justify-center gap-1.5 rounded bg-sky-700 px-3 py-2 text-xs font-bold text-white"
            >
              Bluetooth
            </Button>
            <Button
              type="button"
              onClick={handlePrintWindow}
              className="flex items-center justify-center gap-1.5 rounded bg-zinc-800 px-3 py-2 text-xs font-bold text-white"
            >
              58mm / 80mm
            </Button>
            <Button
              type="button"
              onClick={handleShareWhatsApp}
              className="flex items-center justify-center gap-1.5 rounded bg-[#25D366] hover:bg-[#20bd5a] px-3 py-2 text-xs font-bold text-white shadow-2xs"
            >
              <Share2 className="h-3.5 w-3.5" />
              WhatsApp
            </Button>
            <Button
              type="button"
              onClick={() => setShowReceipt(false)}
              className="flex items-center justify-center gap-1.5 rounded bg-green-600 px-3 py-2 text-xs font-bold text-white"
            >
              <CheckCircle2 className="h-4 w-4" />
              {isAr ? "موافق" : "OK"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  };

  /* ================================================================== */
/*  VIEW 0: GEOLOCATION ENTRY - trois options indépendantes            */
/*  1. Scan QR/barcode  2. Les 3 clients les plus proches (GPS)  3.   */
/*  sélection manuelle                                                */
/* ================================================================== */
  if (view === "location") {
    /* Vente Directe BL : pas de passage par l'écran GPS, on charge le client divers. */
    if ((directSale || goCatalog) && !hasSelectedClient) {
      return (
        <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-gradient-to-b from-sky-50 via-white to-emerald-50">
          <PdaHeader title={isAr ? "بيع مباشر" : "Vente Directe"} code="BL" backHref="/" maxWidthClass="max-w-md" />
          <main className="flex-1 flex flex-col items-center justify-center gap-3 p-4 max-w-md mx-auto w-full">
            <div className="h-12 w-12 rounded-full border-4 border-sky-500 border-t-transparent animate-spin" />
            <p className="text-sm text-zinc-600">
              {isAr ? "جاري فتح شاشة البيع..." : "Ouverture de l'écran de vente..."}
            </p>
          </main>
        </div>
      );
    }

    /* Vente Directe BL (scan) : ouvrir directement le scanner de code client
       (comme l'option 1) puis aller à l'écran de vente, sans passer par le GPS. */
    if (scanClient && !hasSelectedClient && (showClientBarcodeScanner || resolvingScan)) {
      return (
        <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-gradient-to-b from-sky-50 via-white to-emerald-50">
          <PdaHeader
            title={isAr ? "مسح كود الزبون" : "Scanner le code client"}
            code="BL"
            onBack={() => setShowClientBarcodeScanner(false)}
            maxWidthClass="max-w-md"
          />
          {resolvingScan && (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 p-4">
              <div className="h-12 w-12 rounded-full border-4 border-sky-500 border-t-transparent animate-spin" />
              <p className="text-sm text-zinc-600">
                {isAr ? "جاري البحث عن الزبون..." : "Recherche du client..."}
              </p>
            </div>
          )}
          <QrScanner
            open={showClientBarcodeScanner}
            onClose={() => setShowClientBarcodeScanner(false)}
            onScan={handleClientScan}
          />
        </div>
      );
    }
    return (
      <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-gradient-to-b from-sky-50 via-white to-emerald-50">
        <PdaHeader
          title={isAr ? "تحديد موقع البيع" : "Localisation de Vente"}
          subtitle={
            isAr
              ? "اختر الزبون عبر أحد الخيارات الثلاثة"
              : "Choisissez le client via l'une des trois options"
          }
          code="GPS"
          backHref="/"
          maxWidthClass="max-w-md"
          actions={
            <button
              type="button"
              onClick={() => {
                setView("clients");
                setShowNearbyList(true);
              }}
              className={POS_HEADER_ICON_BTN_CLASS}
              title={isAr ? "اختيار يدوي" : "Choix manuel"}
            >
              <X className="h-4 w-4" />
            </button>
          }
        />

        {/* Main Content - 3 options indépendantes */}
        <main className="flex-1 overflow-auto p-4 max-w-md mx-auto w-full space-y-4">

          {/* Option 1 : Scan QR / Barcode client */}
          <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <ScanBarcode className="h-5 w-5 text-sky-600 shrink-0" />
              <span className="font-bold text-zinc-900 text-sm">
                {isAr ? "الخيار 1: مسح باركود الزبون" : "Option 1 : Scanner le client"}
              </span>
            </div>
            <Button
              type="button"
              onClick={() => setShowBarcodeScanner(true)}
              className="w-full rounded-xl bg-[#0059b3] hover:bg-[#004a99] text-white font-bold py-3 shadow-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              <ScanBarcode className="h-5 w-5" />
              <span>{isAr ? "مسح رمز الاستجابة السريعة / الباركود" : "Scanner QR Code / Barcode"}</span>
            </Button>
            <p className="text-[11px] text-zinc-500 mt-2 text-center">
              {isAr ? "امسح الرمز الملصق على نافذة المحل أو بطاقة الزبون" : "Scannez le QR affiché en vitrine ou sur la carte client"}
            </p>
          </section>

          {/* Option 2 : Les 3 clients les plus proches (GPS du téléphone) */}
          <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <MapPin className="h-5 w-5 text-sky-600 shrink-0" />
              <span className="font-bold text-zinc-900 text-sm">
                {isAr ? "الخيار 2: أقرب ثلاث زبائن من موقعك" : "Option 2 : Les 3 clients les plus proches"}
              </span>
            </div>
            {geoLoading ? (
              <div className="flex flex-col items-center justify-center min-h-[180px] space-y-3">
                <div className="h-16 w-16 rounded-full border-4 border-sky-200 flex items-center justify-center">
                  <div className="h-12 w-12 rounded-full border-4 border-sky-500 border-t-transparent animate-spin" />
                </div>
                <p className="text-sm text-zinc-600">
                  {isAr ? "جاري تحديد موقعك..." : "Localisation en cours..."}
                </p>
                <p className="text-xs text-zinc-500">
                  {isAr ? "يتم البحث عن أقرب الزبائن تلقائياً" : "Recherche des clients à proximité..."}
                </p>
              </div>
            ) : geoError ? (
              <div className="flex flex-col items-center justify-center min-h-[180px] space-y-3 text-center">
                <div className="h-12 w-12 rounded-full bg-amber-100 flex items-center justify-center">
                  <AlertTriangle className="h-6 w-6 text-amber-600" />
                </div>
                <p className="text-sm text-amber-700 font-semibold">{geoError}</p>
                <Button
                  type="button"
                  onClick={() => {
                    setGeoError(null);
                    setGeoLoading(true);
                  }}
                  className="w-full max-w-xs bg-[#0059b3] hover:bg-[#004a99] text-white font-bold py-2.5 rounded-xl"
                >
                  {isAr ? "إعادة المحاولة" : "Réessayer"}
                </Button>
              </div>
            ) : matchedClient ? (
              <div className="space-y-3">
                <p className="text-sm text-emerald-700 font-semibold">
                  {isAr ? "تم العثور على الزبون تلقائياً!" : "Client détecté automatiquement !"}
                </p>
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-emerald-50 flex items-center justify-center">
                      <Landmark className="h-5 w-5 text-emerald-600" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-zinc-900 truncate">{matchedClient.name}</p>
                      <p className="text-xs text-zinc-500 truncate">
                        {matchedClient.sector?.name || (isAr ? "بدون قطاع" : "Sans secteur")}
                      </p>
                      <p className="text-xs font-mono text-sky-600">{matchedClient.code}</p>
                    </div>
                  </div>
                </div>
                <Button
                  type="button"
                  onClick={() => {
                    setClient(matchedClient);
                    setPriceType(matchedClient.prix_type === "gros" ? "gros" : "detail");
                    setView("catalog");
                  }}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-xl flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{isAr ? "تحديد هذا الزبون" : "Sélectionner ce client"}</span>
                </Button>
              </div>
            ) : nearbyClients.length > 0 ? (
              <>
                <p className="text-sm text-zinc-600">
                  {isAr ? "أقرب الزبائن من موقع هاتفك" : "Clients les plus proches de votre position"}
                </p>
                <div className="space-y-2 max-h-[52vh] overflow-y-auto">
                  {nearbyClients.map((c, index) => (
                    <button
                      key={c.client.id}
                      type="button"
                      onClick={() => {
                        setClient(c.client);
                        setPriceType(c.client.prix_type === "gros" ? "gros" : "detail");
                        setView("catalog");
                      }}
                      className="w-full rounded-xl border border-zinc-200/90 bg-white p-3 shadow-sm flex items-center gap-3 cursor-pointer active:scale-[0.99] transition hover:bg-zinc-50"
                    >
                      <div className="h-9 w-9 shrink-0 rounded-lg bg-sky-50 flex items-center justify-center text-sky-600 font-bold">
                        {index + 1}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="font-semibold text-zinc-900 truncate">{c.client.name}</p>
                        <p className="text-xs text-zinc-500 truncate">
                          {c.client.sector?.name || (isAr ? "بدون قطاع" : "Sans secteur")}
                        </p>
                        <p className="text-xs font-mono text-sky-600">{c.client.code}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-bold text-emerald-700">
                          {isAr ? "اختر" : "Choisir"}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
                {nearbySearched && nearbyClients.length === 0 && (
                  <p className="text-[11px] text-zinc-500 text-center mt-2">
                    {isAr ? "لا يوجد زبائن بالقرب من موقعك" : "Aucun client à proximité"}
                  </p>
                )}
              </>
            ) : (
              <div className="flex flex-col items-center justify-center min-h-[160px] space-y-3 text-center">
                <MapPin className="h-10 w-10 text-sky-400" />
                <p className="text-sm text-zinc-600">
                  {isAr ? "اضغط لبدء تحديد الموقع" : "Appuyez pour détecter votre position"}
                </p>
                <Button
                  type="button"
                  onClick={() => {
                    setGeoError(null);
                    setGeoLoading(true);
                    setShowNearbyList(false);
                  }}
                  className="w-full max-w-xs bg-[#0059b3] hover:bg-[#004a99] text-white font-bold py-2.5 rounded-xl"
                >
                  {isAr ? "بدء تحديد الموقع" : "Démarrer la localisation"}
                </Button>
              </div>
            )}
          </section>

          {/* Option 3 : Sélection manuelle */}
          <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <Users className="h-5 w-5 text-zinc-600 shrink-0" />
              <span className="font-bold text-zinc-900 text-sm">
                {isAr ? "الخيار 3: الاختيار اليدوي" : "Option 3 : Sélection manuelle"}
              </span>
            </div>
            <Button
              type="button"
              onClick={() => {
                setView("clients");
                setShowNearbyList(true);
              }}
              className="w-full rounded-xl border-2 border-zinc-300 bg-[#1e3a8a] hover:bg-[#15306d] text-white font-bold py-3 shadow-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              <MapPin className="h-5 w-5" />
              <span>{isAr ? "الاختيار اليدوي للقطاع والزبون" : "Sélection manuelle secteur / client"}</span>
            </Button>
          </section>

          <QrScanner
            open={showBarcodeScanner}
            onClose={() => setShowBarcodeScanner(false)}
            onScan={(code) => {
              const found = clientsList.find(
                (c) => c.code === code || c.qr_code === code
              );
              if (found) {
                setClient(found);
                setPriceType(found.prix_type === "gros" ? "gros" : "detail");
                setView("catalog");
                toast.success(isAr ? "تم العثور على الزبون!" : "Client trouvé !");
              } else {
                toast.error(isAr ? "لم يتم العثور على زبون بهذا الباركود" : "Aucun client trouvé avec ce code-barres");
              }
              setShowBarcodeScanner(false);
            }}
          />
        </main>
      </div>
    );
  }

  /* ================================================================== */
  /*  VIEW 1: FULL-SCREEN CLIENT PICKER (Matches Photo 4)               */
  /* ================================================================== */
  if (view === "clients") {
    return (
      <div dir="ltr" className="flex min-h-screen flex-col bg-[#eef1f4]">
        <PdaHeader
          title={isAr ? "اختيار الزبون" : "Sélection du Client"}
          subtitle={
            isAr
              ? `${clientsList.length} زبون نشط`
              : `${clientsList.length} clients actifs`
          }
          code="CLI"
          onBack={() => setView("catalog")}
          maxWidthClass="max-w-md"
          actions={
            <div className="flex items-center gap-1.5">
              <ViewModeToggle viewMode={clientViewMode} onToggle={() => toggleClientViewMode()} isAr={isAr} />
              <button
                type="button"
                onClick={() => {
                  setLoadingClients(true);
                  const agId = agency?.id || "11111111-0000-0000-0000-000000000105";
                  getClientsByAgency(agency?.code || agency?.name || agId, seller?.seller_code)
                    .then((list) =>
                      setClientsList(list.filter((c) => c.shop_status !== "FERME" && c.is_active !== false))
                    )
                    .finally(() => setLoadingClients(false));
                  toast.success(isAr ? "تم تحديث بيانات الزبائن" : "Données clients actualisées");
                }}
                disabled={loadingClients}
                className={POS_HEADER_ICON_BTN_CLASS}
                title={isAr ? "تحديث قائمة الزبائن" : "Actualiser liste clients"}
              >
                <RefreshCw className={`h-4 w-4 ${loadingClients ? "animate-spin" : ""}`} />
              </button>
            </div>
          }
        />
        <div className="max-w-md mx-auto w-full flex flex-1 flex-col min-h-0">

          {/* Search & Sector Filter Area (Matches Photo 4 / media_1792861246477_bc5e66fa.jpg) */}
          <div className="p-2.5 space-y-2 bg-[#eef1f4]">
            {/* Row 1: Blue SCAN Button + Search Input */}
            <div className="flex items-stretch gap-2">
              <button
                type="button"
                onClick={() => setShowClientBarcodeScanner(true)}
                className="w-24 shrink-0 rounded-xl bg-[#0059b3] hover:bg-[#004a99] text-white font-semibold text-sm shadow-xs flex items-center justify-center cursor-pointer"
              >
                {isAr ? "مسح QR" : "SCAN"}
              </button>

              <div className="flex-1 rounded-xl border border-zinc-200/90 bg-white px-3.5 py-2.5 shadow-2xs flex items-center gap-2.5">
                <Search className="h-4 w-4 text-zinc-700 shrink-0 stroke-[2.2]" />
                <input
                  type="text"
                  value={clientSearchText}
                  onChange={(e) => setClientSearchText(e.target.value)}
                  placeholder={isAr ? "الاسم، العنوان، القطاع..." : "Nom, Adr, Sect"}
                  className="w-full text-sm text-zinc-800 placeholder:text-zinc-600 outline-none bg-transparent"
                />
              </div>
            </div>

            {/* Row 2: Gray MapPin Button + Secteurs Selector with bottom border */}
            <div className="flex items-stretch gap-2">
              <button
                type="button"
                onClick={handleSortByGps} disabled={sortingByGps} className="w-24 shrink-0 rounded-xl bg-[#9ca5ad] hover:bg-[#8b949c] text-white/75 py-2.5 flex items-center justify-center shadow-2xs cursor-pointer disabled:opacity-60"
              >
                <MapPin className="h-5 w-5 fill-white/60 text-[#9ca5ad]" />
              </button>

              <div className="flex-1 rounded-xl border border-zinc-200/90 bg-white px-3.5 pt-2 pb-2.5 shadow-2xs flex items-center">
                <select
                  value={selectedSectorFilter}
                  onChange={(e) => setSelectedSectorFilter(e.target.value)}
                  className="w-full border-b border-zinc-600 pb-1 text-sm text-zinc-700 bg-transparent outline-none appearance-none cursor-pointer"
                >
                  <option value="all">{isAr ? "جميع القطاعات" : "Secteurs"}</option>
                  {availableSectors.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Client Cards List grouped by Sector (Photo 4) */}
          <div className="flex-1 overflow-y-auto px-2.5 pb-6 space-y-2">
            {loadingClients ? (
              <p className="py-10 text-center text-sm text-zinc-500">
                {isAr ? "جاري تحميل الزبناء..." : "Chargement des clients..."}
              </p>
            ) : filteredClients.length === 0 ? (
              <p className="py-10 text-center text-sm text-zinc-500">
                {isAr ? "لا يوجد زبناء" : "Aucun client trouvé"}
              </p>
            ) : clientViewMode === "table" ? (
              <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-x-auto">
                <table className="w-full min-w-0 border-collapse text-xs">
                  <thead>
                    <tr className="bg-zinc-50 border-b border-zinc-200">
                      <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الزبون" : "Client"}</th>
                      <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "السكتور" : "Secteur"}</th>
                      <th className="px-2 py-2 text-end text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الرصيد" : "Solde"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {filteredClients.map((c) => (
                      <tr
                        key={c.id}
                        onClick={() => handleSelectClient(c)}
                        className="cursor-pointer hover:bg-sky-50/60"
                      >
                        <td className="px-2 py-2 max-w-[160px]">
                          <p className="font-bold text-zinc-900 truncate">
                            <span className="font-mono text-[#0059b3]">#{c.code}</span> {c.name}
                          </p>
                          {c.phone && <p className="text-[10px] font-mono text-zinc-400">{c.phone}</p>}
                        </td>
                        <td className="px-2 py-2 text-[11px] text-zinc-600 truncate max-w-[100px]">
                          {c.sector?.name || "-"}
                        </td>
                        <td className="px-2 py-2 text-end font-mono font-bold text-zinc-800 whitespace-nowrap">
                          {Number(c.balance || 0).toFixed(0)} DH
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <>
                {(() => {
                  const bySector = new Map<string, Client[]>();
                  filteredClients.forEach((c) => {
                    const sectorName = c.sector?.name || (isAr ? "بدون قطاع" : "Sans secteur");
                    const bucket = bySector.get(sectorName) || [];
                    bucket.push(c);
                    bySector.set(sectorName, bucket);
                  });
                  return Array.from(bySector.entries()).map(([sectorName, items]) => {
                    const isOpen = openSectors.includes(sectorName);
                    return (
                      <section key={sectorName} className="space-y-1">
                        {/* Sector Header Card - Clickable to expand/collapse */}
                        <div
                          onClick={() =>
                            setOpenSectors((prev) =>
                              prev.includes(sectorName)
                                ? prev.filter((s) => s !== sectorName)
                                : [...prev, sectorName]
                            )
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-zinc-200/80 bg-gradient-to-r from-zinc-50 via-slate-50/50 to-zinc-100 shadow-sm flex items-center justify-between gap-2 cursor-pointer transition hover:bg-zinc-100/50"
                        >
                          <div className="flex items-center gap-2">
                            <Landmark className="w-4 h-4 text-[#e66712] shrink-0" />
                            <span className="text-xs font-bold text-[#5b4a3b] truncate">
                              {sectorName}
                            </span>
                            <span className="text-[10px] font-mono text-zinc-500 bg-white px-1.5 py-0.5 rounded border border-zinc-200">
                              {items.length}
                            </span>
                          </div>
                          <span
                            className={`text-[10px] font-medium bg-orange-50/50 px-1.5 py-0.5 rounded border border-orange-200 transition-transform ${
                              isOpen ? "rotate-180" : ""
                            }`}
                          >
                            {isOpen ? (isAr ? "طيّ" : "Réduire") : (isAr ? "توسيع" : "Développer")}
                          </span>
                        </div>

                        {/* Clients within this sector - only visible when expanded */}
                        {isOpen && (
                          <div className="space-y-1">
                            {items.map((c) => (
                              <div
                                key={c.id}
                                onClick={() => handleSelectClient(c)}
                                className="rounded-xl border border-zinc-200/90 bg-white p-2.5 shadow-2xs flex items-center gap-3.5 cursor-pointer active:scale-[0.99] transition"
                              >
                                {/* Left Gray Image Placeholder Square */}
                                <div className="h-16 w-16 shrink-0 rounded-lg bg-[#dfe3e8] flex items-center justify-center text-zinc-800">
                                  <ImageIcon className="h-6 w-6 stroke-[2]" />
                                </div>

                                {/* Right Client Info */}
                                <div className="min-w-0 flex-1 space-y-1">
                                  {/* Bright Green Highlight Strip with Client Name */}
                                  <div className="bg-[#10a310] px-2 py-0.5">
                                    <p className="truncate text-[15px] font-semibold text-zinc-950 leading-tight">
                                      {c.name}
                                    </p>
                                  </div>

                                  {/* Note / Address Line (dir="auto" aligns pure Arabic right & Latin left) */}
                                  <p
                                    dir="auto"
                                    className="truncate text-[13px] text-[#8c7a6b] px-0.5 leading-snug"
                                  >
                                    {c.notes || c.address || c.code}
                                  </p>

                                  {/* Credit Status & Debt Badges */}
                                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                    {c.is_cash_only && (
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
                                        <Ban className="h-2.5 w-2.5" />
                                        {isAr ? "كاش فقط" : "Comptant"}
                                      </span>
                                    )}
                                    {c.is_credit_blocked && (
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
                                        <Lock className="h-2.5 w-2.5" />
                                        {isAr ? "دين محظور" : "Bloqué"}
                                      </span>
                                    )}
                                    {c.balance > 0 ? (
                                      <span
                                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                                          c.credit_limit && c.balance > c.credit_limit
                                            ? "bg-rose-100 text-rose-800 border border-rose-300"
                                            : "bg-amber-100 text-amber-800 border border-amber-300"
                                        }`}
                                      >
                                        <ShieldAlert className="h-2.5 w-2.5" />
                                        {isAr ? `دين: ${fmt(c.balance)} DH` : `Solde: ${fmt(c.balance)} DH`}
                                      </span>
                                    ) : (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                        {isAr ? "خالص ✓" : "À jour ✓"}
                                      </span>
                                    )}
                                    {c.credit_limit ? (
                                      <span className="text-[10px] text-zinc-500 font-mono">
                                        {isAr ? `سقف: ${c.credit_limit} DH` : `Plafond: ${c.credit_limit} DH`}
                                      </span>
                                    ) : null}
                                  </div>

                                  {/* Phone Line */}
                                  <div className="flex items-center gap-2 text-[13px] pt-0.5">
                                    <span className="font-medium text-zinc-800 shrink-0">
                                      {formatPhone(c.phone)}
                                    </span>
                                  </div>

                                  {/* Visit Status Badge */}
                                  <div className="flex items-center gap-1 px-2 py-0.75 rounded-lg text-xs font-bold border">
                                    {c.shop_status === "FERME" ? (
                                      <span className="bg-rose-100 text-rose-700 border-rose-200 flex items-center gap-1">
                                        <Lock className="h-3 w-3" />
                                        <span>{isAr ? "مغلق" : "Fermé"}</span>
                                      </span>
                                    ) : c.last_visit_outcome ? (
                                      <span className="bg-emerald-100 text-emerald-700 border-emerald-200 flex items-center gap-1">
                                        <CheckCircle2 className="h-3 w-3" />
                                        <span>{isAr ? "تمت الزيارة" : "Visité"}</span>
                                      </span>
                                    ) : c.last_visit_at ? (
                                      <span className="bg-amber-100 text-amber-700 border-amber-200 flex items-center gap-1">
                                        <Clock className="h-3 w-3" />
                                        <span>{isAr ? "زار سابقًا" : "Déjà visité"}</span>
                                      </span>
                                    ) : (
                                      <span className="bg-slate-100 text-slate-500 border-slate-200 flex items-center gap-1">
                                        <Clock className="h-3 w-3 text-slate-400" />
                                        <span>{isAr ? "غير مبرمج" : "Non prévu"}</span>
                                      </span>
                                     )}
                                   </div>
                                 </div>
                               </div>
                            ))}
                          </div>
                        )}
                      </section>
                    );
                  });
                })()}
              </>
            )}
          </div>
        </div>

        <QrScanner
          open={showClientBarcodeScanner}
          onClose={() => setShowClientBarcodeScanner(false)}
          onScan={handleClientScan}
        />
      </div>
    );
  }

  /* ================================================================== */
  /*  VIEW 2: CHECKOUT / PANIER                                         */
  /* ================================================================== */
  if (view === "checkout") {
    return (
      <div dir="ltr" className="flex min-h-screen flex-col bg-[#f2f4f7]">
        <PdaHeader
          title={isAr ? "سلة المشتريات" : "Panier & Validation"}
          subtitle={hasSelectedClient ? client.name : undefined}
          code="BL"
          onBack={() => setView("catalog")}
          maxWidthClass="max-w-md"
        />
        <div className="max-w-md mx-auto w-full flex flex-1 flex-col min-h-0 bg-white">

          <div className="flex-1 space-y-2 overflow-auto p-3">
            {cart.map((line) => {
              const totalLine = TOTAL_LINE(
                line.quantity,
                line.unitPrice,
                line.discount
              );
              return (
                <div
                  key={line.product.id}
                  className={`flex items-center gap-3 rounded-xl border p-3 shadow-2xs ${
                    line.isPromo
                      ? "border-emerald-300 bg-emerald-50/60 dark:bg-emerald-950/20"
                      : "border-zinc-200 bg-white"
                  }`}
                >
                  <ProductIllustration
                    code={line.product.code}
                    imageUrl={line.product.image_url}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="truncate text-sm font-bold text-zinc-900">
                        {line.product.code} {line.product.designation}
                      </p>
                      {line.isPromo && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                          <Gift className="h-2.5 w-2.5" />
                          {isAr ? "مجاني" : "GRATUIT"}
                        </span>
                      )}
                    </div>
                    {line.isPromo ? (
                      <p className="text-xs text-emerald-700 font-semibold mt-0.5">
                        {line.quantity} × 0,00 DH = <span className="font-bold">0,00 DH</span>{" "}
                        <span className="text-[11px] text-zinc-500 font-normal">
                          ({line.promoTitle || (isAr ? "عرض ترويجي" : "Promo")})
                        </span>
                      </p>
                    ) : (
                      <p className="text-xs text-zinc-600">
                        {line.quantity} × {fmtPu(line.unitPrice)}{" "}
                        {line.discount > 0 ? `(-${line.discount}%)` : ""} ={" "}
                        <span className="font-bold text-sky-700">
                          {fmt(totalLine)} DH
                        </span>
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {line.isPromo ? (
                      <span className="px-2 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-xs font-bold font-mono border border-emerald-200">
                        +{line.quantity}
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateCartQty(
                              line.product.id,
                              Math.max(1, line.quantity - 1)
                            )
                          }
                          className="h-7 w-7 rounded border border-zinc-300 text-xs font-bold hover:bg-zinc-100"
                        >
                          -
                        </button>
                        <span className="w-8 text-center text-sm font-bold">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateCartQty(
                              line.product.id,
                              Math.min(line.truckStock, line.quantity + 1)
                            )
                          }
                          className="h-7 w-7 rounded border border-zinc-300 text-xs font-bold hover:bg-zinc-100"
                        >
                          +
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveFromCart(line.product.id)}
                      className="ml-1 h-7 w-7 rounded bg-red-50 text-red-600 hover:bg-red-100"
                      title={isAr ? "حذف" : "Supprimer"}
                    >
                      <X className="mx-auto h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}

            {/* In-Sale Exchange (التبديل / Change déduit de la facture) - Anti-Card-itis clean dividers */}
            <div className="pt-2 border-t border-rose-200">
              <div className="flex items-center justify-between py-1.5">
                <div className="flex items-center gap-2">
                  <PackageX className="h-4 w-4 text-rose-600 shrink-0" />
                  <span className="text-xs font-bold text-rose-900">
                    {isAr ? "التبديل المخصوم من الفاتورة (Change)" : "Change / Avaries déduits (-)"}
                  </span>
                  {exchangeCart.length > 0 && (
                    <span className="text-xs font-mono font-bold text-rose-700">
                      (-{fmt(exchangeTotal)} DH)
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setExchangePickerSearch("");
                    setShowCheckoutExchangePicker(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{isAr ? "إضافة تبديل" : "+ Change"}</span>
                </button>
              </div>

              {exchangeCart.length === 0 ? (
                <p className="text-[11px] text-zinc-400 pb-1">
                  {isAr
                    ? "لا توجد مواد تبديل بهذه الفاتورة — اضغط (+ إضافة تبديل) لخصمها مباشرة من الإجمالي."
                    : "Aucun article en change — cliquez (+ Change) pour déduire du total."}
                </p>
              ) : (
                <div className="divide-y divide-rose-100 border-y border-rose-200 bg-rose-50/40">
                  {exchangeCart.map((ex) => {
                    const lineTot = TOTAL_LINE(ex.quantity, ex.unitPrice, 0);
                    return (
                      <div key={ex.product.id} className="flex items-center justify-between gap-2 px-2 py-2">
                        <div
                          className="min-w-0 flex-1 cursor-pointer"
                          onClick={() =>
                            setSelectedExchangeItem({
                              id: `ex-edit-${ex.product.id}`,
                              seller_id: seller?.id || "",
                              product_id: ex.product.id,
                              stock: 0,
                              product: ex.product,
                            })
                          }
                        >
                          <p className="truncate text-xs font-bold text-zinc-900">
                            {ex.product.code} {ex.product.designation}
                          </p>
                          <p className="text-[11px] text-rose-700">
                            -{ex.quantity} × {fmtPu(ex.unitPrice)} ={" "}
                            <span className="font-bold">-{fmt(lineTot)} DH</span>
                            <span className="text-zinc-500"> • {ex.reason}</span>
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleUpdateExchangeQty(ex.product.id, ex.quantity - 1)}
                            className="h-7 w-7 rounded border border-rose-200 bg-white text-xs font-bold hover:bg-rose-50"
                          >
                            -
                          </button>
                          <span className="w-7 text-center text-xs font-bold text-rose-800">
                            {ex.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleUpdateExchangeQty(ex.product.id, ex.quantity + 1)}
                            className="h-7 w-7 rounded border border-rose-200 bg-white text-xs font-bold hover:bg-rose-50"
                          >
                            +
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveFromExchangeCart(ex.product.id)}
                            className="ml-1 h-7 w-7 rounded bg-red-50 text-red-600 hover:bg-red-100"
                            title={isAr ? "حذف" : "Supprimer"}
                          >
                            <X className="mx-auto h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {exchangeCart.length > 0 && (
                <div className="mt-1 flex items-center justify-between text-[10px] text-zinc-500 font-mono">
                  <span>
                    {isAr ? "كوطا التبديل اليومية:" : "Quota Change jour:"}{" "}
                    <strong
                      className={
                        usedTodayExchangeDH + exchangeTotal > dailyExchangeQuotaDH
                          ? "text-rose-600"
                          : "text-zinc-700"
                      }
                    >
                      {fmt(usedTodayExchangeDH + exchangeTotal)} / {fmt(dailyExchangeQuotaDH)} DH
                    </strong>
                  </span>
                  {exchangeQuotaUnlockedBySupervisor && (
                    <span className="text-emerald-700 font-bold">
                      {isAr ? "مفعل بإذن المشرف ✓" : "Débloqué Superviseur ✓"}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-3 border-t border-zinc-200 bg-zinc-50 p-3">
            {totalSavingsDH > 0 && (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 flex items-center justify-between text-emerald-900 shadow-2xs">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-emerald-600" />
                  <div>
                    <p className="text-xs font-bold">
                      {isAr ? "وفورات العروض والمجانيات:" : "Économies promotions & gratuités:"}
                    </p>
                    <p className="text-[11px] text-emerald-700">
                      {appliedPromos
                        .map((p) => `+${p.freeQuantity} ${p.rewardDesignation.split("(")[0].trim()}`)
                        .join(" • ")}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-mono font-black text-emerald-700">
                  +{fmt(totalSavingsDH)} DH
                </span>
              </div>
            )}
            {exchangeTotal > 0 && (
              <div className="divide-y divide-zinc-200 border-b border-zinc-200 text-xs">
                <div className="flex items-center justify-between py-1.5 text-zinc-600">
                  <span className="font-medium">
                    {isAr ? "المجموع قبل التبديل (Total Brut) :" : "Total Brut :"}
                  </span>
                  <span className="font-mono font-bold text-zinc-800">{fmt(cartTotal)} DH</span>
                </div>
                <div className="flex items-center justify-between py-1.5 text-rose-700">
                  <span className="font-semibold">
                    {isAr ? "قيمة التبديل المخصومة (Change) :" : "Change Déduit (-) :"}
                  </span>
                  <span className="font-mono font-bold">-{fmt(exchangeTotal)} DH</span>
                </div>
              </div>
            )}
            {exchangeTotal > cartTotal + 0.001 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">
                {isAr
                  ? `⚠️ قيمة التبديل (${fmt(exchangeTotal)} DH) تتجاوز إجمالي المبيعات — أضف مواد بديلة للفاتورة.`
                  : `⚠️ Le Change (${fmt(exchangeTotal)} DH) dépasse le Total Brut — ajoutez des articles.`}
              </div>
            )}
            <div className="flex items-center justify-between rounded-lg bg-zinc-200 px-4 py-2">
              <span className="text-sm font-semibold text-zinc-700">
                {exchangeTotal > 0
                  ? isAr
                    ? "الصافي للأداء (Net à Payer) :"
                    : "Net à Payer :"
                  : isAr
                  ? "المجموع :"
                  : "Total :"}
              </span>
              <span className="text-lg font-bold text-red-600">
                {fmt(netInvoiceTotal)} DH
              </span>
            </div>

            <div className="flex gap-2">
              {(["ESPECE", "CHEQ/EFF", "CREDIT"] as PaymentMethod[]).map(
                (m) => {
                  const isBlockedCredit = m === "CREDIT" && creditEvaluation.isBlocked && !creditUnlockedBySupervisor;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        if (isBlockedCredit) {
                          setShowSupervisorModal(true);
                          return;
                        }
                        setPayment((p) => ({ ...p, method: m }));
                      }}
                      className={`flex-1 flex items-center justify-center gap-1 rounded-lg border-2 px-2 py-2 text-xs font-bold transition cursor-pointer ${
                        payment.method === m
                          ? "border-[#2196f3] bg-sky-50 text-[#0b57d0]"
                          : isBlockedCredit
                          ? "border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100/60"
                          : "border-zinc-200 bg-white text-zinc-600"
                      }`}
                    >
                      {isBlockedCredit ? (
                        <span className="flex items-center gap-1">
                          <Lock className="h-3 w-3 text-rose-600" />
                          <span>{paymentMethodLabel(m)}</span>
                        </span>
                      ) : (
                        <span>
                          {payment.method === m ? "☑" : "☐"} {paymentMethodLabel(m)}
                        </span>
                      )}
                    </button>
                  );
                }
              )}
            </div>

            {/* Supervisor Override Active Banner */}
            {payment.method === "CREDIT" && creditUnlockedBySupervisor && (
              <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-2.5 text-xs text-emerald-900 flex items-center justify-between shadow-2xs">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span className="font-bold">
                    {isAr ? "تم فك حظر الدين استثنائياً بإذن المشرف ✓" : "Déblocage exceptionnel validé par Superviseur ✓"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCreditUnlockedBySupervisor(false);
                    setPayment((p) => ({ ...p, method: "ESPECE" }));
                  }}
                  className="text-[11px] underline text-zinc-600 hover:text-zinc-900"
                >
                  {isAr ? "إلغاء" : "Annuler"}
                </button>
              </div>
            )}

            {payment.method === "CREDIT" && (
              <div
                className={`rounded-lg border p-2.5 text-xs flex items-start gap-2 shadow-2xs ${
                  creditEvaluation.isBlocked
                    ? "border-rose-300 bg-rose-50 text-rose-900"
                    : client.balance > 0
                    ? "border-amber-300 bg-amber-50 text-amber-900"
                    : "border-blue-200 bg-blue-50 text-blue-900"
                }`}
              >
                <ShieldAlert
                  className={`h-4 w-4 shrink-0 mt-0.5 ${
                    creditEvaluation.isBlocked
                      ? "text-rose-600"
                      : client.balance > 0
                      ? "text-amber-600"
                      : "text-blue-600"
                  }`}
                />
                <div>
                  <p className="font-bold">
                    {creditEvaluation.isBlocked
                      ? (isAr ? "تنبيه تجاوز السقف / الحظر:" : "Alerte Dépassement Plafond :")
                      : client.balance > 0
                      ? (isAr ? "تنبيه: الزبون عليه دين سابق!" : "Attention: Client avec solde impayé!")
                      : (isAr ? "بيع بالدين (كريدي)" : "Vente à Crédit")}
                  </p>
                  <p className="mt-0.5 text-[11px] opacity-90 leading-relaxed">
                    {isAr
                      ? `الرصيد السابق: ${fmt(client.balance)} DH — سقف الائتمان: ${
                          client.credit_limit ? `${fmt(client.credit_limit)} DH` : "غير محدد"
                        } — إجمالي الدين سيصبح: ${fmt(client.balance + netInvoiceTotal)} DH.`
                      : `Solde actuel: ${fmt(client.balance)} DH — Plafond: ${
                          client.credit_limit ? `${fmt(client.credit_limit)} DH` : "Non défini"
                        } — Nouveau solde: ${fmt(client.balance + netInvoiceTotal)} DH.`}
                  </p>
                </div>
              </div>
            )}

            {payment.method === "ESPECE" && (
              <div className="space-y-2 rounded-xl bg-white border border-zinc-200 p-3 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-bold text-zinc-700">
                  <span>{isAr ? "المبلغ المستلم من الزبون نقداً:" : "Espèces reçues du client :"}</span>
                  <span className="text-[11px] text-zinc-500 font-normal font-mono">
                    {isAr ? `المطلوب: ${fmt(netInvoiceTotal)} DH` : `Dû: ${fmt(netInvoiceTotal)} DH`}
                  </span>
                </div>

                <div className="flex gap-2">
                  <Input
                    type="number"
                    placeholder={isAr ? "المبلغ المستلم (مثلاً 200)" : "Montant reçu (ex: 200)"}
                    value={cashGiven}
                    onChange={(e) => {
                      const valStr = e.target.value;
                      setCashGiven(valStr);
                      const num = parseFloat(valStr) || 0;
                      setPayment((p) => ({
                        ...p,
                        regAmount: Math.min(num, netInvoiceTotal),
                      }));
                    }}
                    className="h-10 flex-1 rounded-lg border border-zinc-300 bg-white px-3 font-mono text-base font-bold text-zinc-900"
                    step="0.01"
                  />
                  <Button
                    type="button"
                    className="h-10 rounded-lg bg-orange-500 hover:bg-orange-600 px-3.5 text-xs font-bold text-white shadow-2xs cursor-pointer"
                    onClick={() => {
                      setCashGiven(String(netInvoiceTotal));
                      setPayment((p) => ({ ...p, regAmount: netInvoiceTotal }));
                    }}
                  >
                    {isAr ? "المبلغ بالضبط" : "Exact"}
                  </Button>
                </div>

                {/* Quick denomination buttons */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10px] text-zinc-400">{isAr ? "فئات سريعة:" : "Raccourcis:"}</span>
                  {[
                    Math.ceil(netInvoiceTotal / 10) * 10,
                    Math.ceil(netInvoiceTotal / 50) * 50,
                    100,
                    200,
                  ]
                    .filter((val, idx, arr) => val >= netInvoiceTotal && arr.indexOf(val) === idx && val > 0)
                    .map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setCashGiven(String(preset));
                          setPayment((p) => ({ ...p, regAmount: Math.min(preset, netInvoiceTotal) }));
                        }}
                        className="px-2 py-0.5 rounded-md border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-[11px] font-bold text-zinc-700 shadow-2xs transition active:scale-95 cursor-pointer font-mono"
                      >
                        {preset} DH
                      </button>
                    ))}
                </div>

                {/* Dynamic Change Calculator Box */}
                {parseFloat(cashGiven) > netInvoiceTotal && (
                  <div className="mt-2 rounded-xl border border-emerald-300 bg-emerald-50/90 p-2.5 text-emerald-950 shadow-2xs animate-in fade-in slide-in-from-top-1">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="text-base leading-none">💰</span>
                        <span className="text-xs font-bold text-emerald-900">
                          {isAr ? "الباقي الواجب إرجاعه للزبون (الصرف):" : "Monnaie à rendre :"}
                        </span>
                      </div>
                      <span className="text-base font-black font-mono text-emerald-700">
                        {fmt(parseFloat(cashGiven) - netInvoiceTotal)} DH
                      </span>
                    </div>

                    {/* Breakdown of notes & coins */}
                    <div className="mt-1.5 pt-1.5 border-t border-emerald-200/80 flex flex-wrap items-center gap-1 text-[10px]">
                      <span className="text-emerald-700 font-medium">
                        {isAr ? "الفئات المقترحة للصرف:" : "Détail conseillé:"}
                      </span>
                      {calculateChangeBreakdown(parseFloat(cashGiven) - netInvoiceTotal).map((den) => (
                        <span
                          key={den.value}
                          className="px-1.5 py-0.5 rounded bg-white border border-emerald-300 font-bold text-emerald-900 font-mono shadow-2xs"
                        >
                          {den.count} × {den.value} DH
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {parseFloat(cashGiven) > 0 && parseFloat(cashGiven) < netInvoiceTotal && (
                  <div className="mt-1.5 rounded-lg border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900 flex items-center justify-between font-mono">
                    <span>{isAr ? "باقي مسجل كدين:" : "Reste dû (Crédit) :"}</span>
                    <span className="font-bold text-rose-600">{fmt(netInvoiceTotal - parseFloat(cashGiven))} DH</span>
                  </div>
                )}
              </div>
            )}

            {payment.method === "CHEQ/EFF" && (
              <div className="space-y-2">
                <Input
                  placeholder={isAr ? "رقم الشيك" : "N° Chèque"}
                  value={payment.checkNumber}
                  onChange={(e) =>
                    setPayment((p) => ({ ...p, checkNumber: e.target.value }))
                  }
                  className="h-9 rounded border border-zinc-300 bg-white px-3 text-sm"
                />
                <Input
                  type="date"
                  value={payment.dueDate}
                  onChange={(e) =>
                    setPayment((p) => ({ ...p, dueDate: e.target.value }))
                  }
                  className="h-9 rounded border border-zinc-300 bg-white px-3 text-sm"
                />
              </div>
            )}

            {/* Emballages & Casiers Danone Widget */}
            <div className="rounded-xl border border-blue-200 dark:border-blue-900/50 bg-gradient-to-br from-blue-50/70 to-indigo-50/50 dark:from-blue-950/20 dark:to-zinc-900 p-3.5 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Boxes className="h-4 w-4 text-blue-600 shrink-0" />
                  <h3 className="text-xs font-bold text-blue-900 dark:text-blue-200">
                    {isAr ? "الصناديق البلاستيكية" : "Emballages & Casiers Danone"}
                  </h3>
                </div>
                <span className="text-[11px] font-mono font-bold text-blue-800 bg-blue-100/80 px-2 py-0.5 rounded-full border border-blue-200">
                  {isAr ? `الرصيد السابق: ${prevCasierBalance}` : `Solde initial: ${prevCasierBalance}`}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {/* Livrés */}
                <div className="p-2 bg-white dark:bg-zinc-800 rounded-xl border border-zinc-200 dark:border-zinc-700 space-y-1">
                  <label className="text-[10px] text-zinc-500 font-bold block uppercase">
                    {isAr ? "مسلّمة للمحل" : "Casiers Livrés"}
                  </label>
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setCasiersDelivered((v) => Math.max(0, v - 1))}
                      className="h-7 w-7 rounded bg-zinc-100 dark:bg-zinc-700 text-xs font-bold hover:bg-zinc-200"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min="0"
                      value={casiersDelivered}
                      onChange={(e) => setCasiersDelivered(Math.max(0, parseInt(e.target.value) || 0))}
                      className="w-12 text-center font-mono font-bold text-sm bg-transparent border-0 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setCasiersDelivered((v) => v + 1)}
                      className="h-7 w-7 rounded bg-zinc-100 dark:bg-zinc-700 text-xs font-bold hover:bg-zinc-200"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Restitués / Rendus */}
                <div className="p-2 bg-white dark:bg-zinc-800 rounded-xl border border-zinc-200 dark:border-zinc-700 space-y-1">
                  <label className="text-[10px] text-zinc-500 font-bold block uppercase">
                    {isAr ? "مسترجعة فارغة" : "Casiers Rendus"}
                  </label>
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setCasiersReturned((v) => Math.max(0, v - 1))}
                      className="h-7 w-7 rounded bg-zinc-100 dark:bg-zinc-700 text-xs font-bold hover:bg-zinc-200"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min="0"
                      value={casiersReturned}
                      onChange={(e) => setCasiersReturned(Math.max(0, parseInt(e.target.value) || 0))}
                      className="w-12 text-center font-mono font-bold text-sm bg-transparent border-0 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setCasiersReturned((v) => v + 1)}
                      className="h-7 w-7 rounded bg-zinc-100 dark:bg-zinc-700 text-xs font-bold hover:bg-zinc-200"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* Net Result */}
              <div className="flex items-center justify-between text-xs pt-0.5 px-1 text-zinc-600 dark:text-zinc-300">
                <span>
                  {isAr ? "الفارق بهذه الزيارة:" : "Mouvement net:"}
                  <strong className="font-mono ml-1">{netCasierMvt > 0 ? `+${netCasierMvt}` : netCasierMvt}</strong>
                </span>
                <span className="font-bold text-blue-900 dark:text-blue-200">
                  {isAr ? "الرصيد الجديد:" : "Nouveau solde:"}{" "}
                  <strong className="font-mono text-sm underline text-blue-700 dark:text-blue-400">
                    {newCasierBalance} {isAr ? "صندوق" : "casiers"}
                  </strong>
                </span>
              </div>
            </div>

            {/* Signature émargement client */}
            <div className="pt-1">
              <SignaturePad
                onSave={setClientSignature}
                onClear={() => setClientSignature(null)}
                isAr={isAr}
                height={100}
              />
            </div>

            <Button
              type="button"
              disabled={submitting}
              onClick={handleValidateSale}
              className="h-12 w-full rounded-xl bg-[#2196f3] text-base font-bold text-white hover:bg-[#1e88e5] disabled:opacity-60"
            >
              {submitting
                ? isAr
                  ? "جاري الحفظ..."
                  : "En cours..."
                : isAr
                ? "تأكيد البيع (Valider)"
                : "Validé"}
            </Button>
          </div>
        </div>

        {/* Inline Exchange Picker Modal inside Checkout */}
        <Dialog open={showCheckoutExchangePicker} onOpenChange={setShowCheckoutExchangePicker}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="text-sm font-bold text-rose-800 flex items-center gap-2">
                <PackageX className="h-4 w-4 text-rose-600" />
                <span>{isAr ? "اختر مادة التبديل (Change)" : "Ajouter un produit au Change"}</span>
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 rounded-lg border border-zinc-300 bg-zinc-50 px-2.5 py-1.5">
                <Search className="h-4 w-4 text-zinc-500 shrink-0" />
                <input
                  type="text"
                  value={exchangePickerSearch}
                  onChange={(e) => setExchangePickerSearch(e.target.value)}
                  placeholder={isAr ? "بحث بالكود أو اسم المنتج..." : "Code ou désignation..."}
                  className="w-full bg-transparent text-xs text-zinc-900 outline-none"
                />
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-zinc-200 border border-zinc-200 rounded-lg">
                {filteredExchangePickerProducts.map((item) => {
                  const up = UNIT_PRICE(item.product, priceType);
                  const existing = exchangeCart.find((l) => l.product.id === item.product.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedExchangeItem(item)}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-rose-50 cursor-pointer transition"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-zinc-900">
                          {item.product.code} {item.product.designation}
                        </p>
                        <p className="text-[11px] text-zinc-500 font-mono">
                          PU: {fmtPu(up)} DH • ×{item.product.packaging_qty}
                        </p>
                      </div>
                      {existing ? (
                        <span className="shrink-0 rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white">
                          -{existing.quantity}
                        </span>
                      ) : (
                        <span className="shrink-0 text-xs font-bold text-rose-600">+</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <ExchangeQuantityModal
          item={selectedExchangeItem}
          existingLine={
            selectedExchangeItem
              ? exchangeCart.find((l) => l.product.id === selectedExchangeItem.product.id)
              : undefined
          }
          priceType={priceType}
          reasons={exchangeReasons}
          isAr={isAr}
          onClose={() => setSelectedExchangeItem(null)}
          onSave={handleAddToExchangeCart}
          onRemove={handleRemoveFromExchangeCart}
        />

        {/* Daily Change Quota Supervisor Override Modal */}
        <Dialog open={showExchangeQuotaModal} onOpenChange={setShowExchangeQuotaModal}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="text-sm font-bold text-rose-700 flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-rose-600" />
                <span>
                  {isAr ? "تجاوز سقف التبديل اليومي" : "Dépassement Quota Change Journalier"}
                </span>
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3 text-xs">
              <p className="text-zinc-600">
                {isAr
                  ? `كوطا التبديل اليومية المسموحة: ${fmt(dailyExchangeQuotaDH)} DH — الإجمالي بعد هذه الفاتورة سيصبح ${fmt(usedTodayExchangeDH + exchangeTotal)} DH.`
                  : `Quota journalier autorisé : ${fmt(dailyExchangeQuotaDH)} DH — Cumul estimé : ${fmt(usedTodayExchangeDH + exchangeTotal)} DH.`}
              </p>
              <Input
                type="password"
                value={exchangeSupervisorPin}
                onChange={(e) => {
                  setExchangeSupervisorPin(e.target.value);
                  setExchangeSupervisorPinError(false);
                }}
                placeholder={isAr ? "أدخل كود المشرف (PIN)..." : "Code PIN Superviseur..."}
                className="font-mono text-center tracking-widest font-bold"
                maxLength={6}
              />
              {exchangeSupervisorPinError && (
                <p className="text-rose-600 font-bold">
                  {isAr ? "رمز المشرف غير صحيح!" : "Code Superviseur invalide !"}
                </p>
              )}
            </div>
            <DialogFooter className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowExchangeQuotaModal(false)}
                className="flex-1"
              >
                {isAr ? "إلغاء" : "Annuler"}
              </Button>
              <Button
                type="button"
                onClick={() => {
                  if (verifySupervisorOverridePin(exchangeSupervisorPin)) {
                    setExchangeQuotaUnlockedBySupervisor(true);
                    setExchangeSupervisorPin("");
                    setExchangeSupervisorPinError(false);
                    setShowExchangeQuotaModal(false);
                    toast.success(
                      isAr ? "تم فتح سقف التبديل بإذن المشرف ✓" : "Quota Change débloqué ✓"
                    );
                  } else {
                    setExchangeSupervisorPinError(true);
                  }
                }}
                className="flex-1 bg-rose-600 text-white hover:bg-rose-700"
              >
                {isAr ? "تأكيد التفويض" : "Débloquer"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <SupervisorOverrideModal
          open={showSupervisorModal}
          onClose={() => setShowSupervisorModal(false)}
          evaluation={creditEvaluation}
          clientName={client.name || "#clients divers"}
          onUnlockCredit={() => {
            setCreditUnlockedBySupervisor(true);
            setPayment((p) => ({ ...p, method: "CREDIT" }));
            setShowSupervisorModal(false);
            toast.success(
              isAr
                ? "تم فك حظر الدين استثنائياً بإذن المشرف ✓"
                : "Crédit débloqué exceptionnellement ✓"
            );
          }}
          onSwitchToCash={() => {
            setPayment((p) => ({ ...p, method: "ESPECE", regAmount: netInvoiceTotal }));
            setCashGiven(String(netInvoiceTotal));
            setShowSupervisorModal(false);
          }}
          isAr={isAr}
        />

        {renderReceipt()}
      </div>
    );
  }

  /* ================================================================== */
  /*  VIEW 3: VENTE CLIENT CATALOG (Matches Photos 1, 3, and 5)         */
  /* ================================================================== */
  return (
    <div dir="ltr" className="flex h-screen flex-col bg-[#f2f4f7]">
      <PdaHeader
        title={isAr ? "بيع للزبون" : "Vente Client"}
        subtitle={hasSelectedClient ? `${client.name} (#${client.code})` : undefined}
        backHref="/"
        maxWidthClass="max-w-md"
      />
      <div className="max-w-md mx-auto w-full flex flex-1 flex-col min-h-0 bg-[#f2f4f7] relative">

        {/* ========== CLIENT BAR + FILTER BAR ========== */}
        <div className="shrink-0 px-2.5 pt-2.5 pb-1.5 space-y-2 bg-[#f2f4f7]">
          {/* Row 1: Client Underline Box + Orange Eye + Dark User + Dark UserPlus (Matches Photos 1, 3, 5) */}
          <div className="flex items-center gap-3">
            <div
              onClick={() => setView("clients")}
              className={`flex-1 rounded-xl border px-3.5 pt-3.5 pb-2.5 shadow-2xs cursor-pointer transition ${
                !hasSelectedClient
                  ? "border-amber-400 bg-amber-50/40"
                  : "border-zinc-200/90 bg-white"
              }`}
            >
              <div className="border-b border-zinc-600 min-h-[20px] text-sm font-bold text-zinc-900 truncate flex items-center justify-between gap-1">
                {hasSelectedClient ? (
                  <span className="truncate">{client.name}</span>
                ) : (
                  <span className="truncate text-amber-700 font-semibold text-xs">
                    {isAr
                      ? "اضغط هنا لاختيار الزبون أولاً..."
                      : "Sélectionnez d'abord un client..."}
                  </span>
                )}
                {creditEvaluation.isBlocked && (
                  <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
                    <Lock className="h-2.5 w-2.5" />
                    {isAr ? "محظور ائتمانياً" : "Crédit Bloqué"}
                  </span>
                )}
              </div>
            </div>

            {/* Red Eye Icon for Visite */}
            <button
              type="button"
              onClick={() => setShowClientEyeModal(true)}
              className="flex h-10 w-10 items-center justify-center text-[#e53935] hover:bg-red-50 active:scale-95 rounded-full transition cursor-pointer"
              title={isAr ? "تحديد ومتابعة الزيارة" : "Définir / Enregistrer la visite"}
            >
              <Eye className="h-6 w-6 stroke-[2.3]" />
            </button>

            {/* Dark User Icon (BTN CLIENT -> media_1792861296303_e8976b3b.png) -> Opens Full-Screen Client Picker */}
            <button
              type="button"
              onClick={() => setView("clients")}
              className="flex h-10 w-10 items-center justify-center text-[#1f262d] hover:bg-zinc-200/70 active:scale-95 rounded-full transition cursor-pointer"
              title={isAr ? "اختيار الزبون" : "Sélectionner un client"}
            >
              <svg
                viewBox="0 0 24 24"
                className="h-6 w-6 fill-[#1f262d]"
                aria-hidden="true"
              >
                <circle cx="12" cy="7.5" r="4.2" />
                <path d="M4 19.5c0-3.6 3.6-5.8 8-5.8s8 2.2 8 5.8v.8H4v-.8z" />
              </svg>
            </button>

            {/* Dark UserPlus Icon (+👤 -> media_1792861340506_6477950a.png) -> Opens Ajouter Client (/clients/new) */}
            <button
              type="button"
              onClick={() => router.push("/clients/new")}
              className="flex h-10 w-10 items-center justify-center text-[#1f262d] hover:bg-zinc-200/70 active:scale-95 rounded-full transition cursor-pointer"
              title={isAr ? "إضافة زبون" : "Ajouter Client"}
            >
              <svg
                viewBox="0 0 24 24"
                className="h-6 w-6 fill-[#1f262d]"
                aria-hidden="true"
              >
                <circle cx="14" cy="7.5" r="3.8" />
                <path d="M7 19.5c0-3.2 3.1-5.2 7-5.2s7 2 7 5.2v.8H7v-.8z" />
                <path
                  d="M4.5 8v5M2 10.5h5"
                  stroke="#1f262d"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </svg>
            </button>

            {/* Blue Barcode Scanner Button - Quick access to camera scanner (only if seller has assigned clients) */}
            {clientsList.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (!requireSelectedClient()) return;
                  setShowClientBarcodeScanner(true);
                }}
                className="flex h-10 w-10 items-center justify-center bg-[#2196f3] text-white hover:bg-[#1e88e5] active:scale-95 rounded-full shadow-md transition cursor-pointer"
                title={isAr ? "مسح باركود / QR الزبون" : "Scanner Code-barres / QR Client"}
              >
                <ScanBarcode className="h-5 w-5" />
              </button>
            )}
          </div>

          {/* Row Danone Active Promotions Banner */}
          <button
            type="button"
            onClick={() => setShowPromotionsModal(true)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-gradient-to-r from-amber-500/15 via-orange-500/20 to-amber-500/15 border border-amber-300 dark:border-amber-700/60 text-amber-900 dark:text-amber-200 text-xs font-bold transition hover:bg-amber-100/60 active:scale-[0.99] shadow-2xs"
          >
            <span className="flex items-center gap-2">
              <span className="p-1 rounded-lg bg-amber-500 text-white shadow-xs">
                <Gift className="h-3.5 w-3.5 animate-pulse" />
              </span>
              <span>
                {isAr
                  ? "🎁 عروض ومجانيات دانون السارية اليوم (اضغط للمعاينة)"
                  : "🎁 Promotions & Gratuités Danone du jour"}
              </span>
            </span>
            <span className="flex items-center gap-1.5 text-[11px] bg-amber-600 text-white px-2 py-0.5 rounded-full font-mono shadow-xs">
              <Sparkles className="h-3 w-3" />
              <span>{promotionRules.filter((r) => r.isActive).length} {isAr ? "عروض" : "promos"}</span>
            </span>
          </button>

          {/* YOCOM Sales vs Exchange (التبديل) Mode Switcher */}
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-200/80 p-1">
            <button
              type="button"
              onClick={() => setCatalogMode("sale")}
              className={`py-1.5 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                catalogMode === "sale"
                  ? "bg-white text-[#1565c0] shadow-xs"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span>{isAr ? `البيع (${cartArticles})` : `Vente (${cartArticles})`}</span>
            </button>
            <button
              type="button"
              onClick={() => setCatalogMode("exchange")}
              className={`py-1.5 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                catalogMode === "exchange"
                  ? "bg-rose-600 text-white shadow-xs"
                  : "text-rose-700 hover:bg-rose-50"
              }`}
            >
              <PackageX className="h-3.5 w-3.5" />
              <span className="truncate">
                {isAr ? "التبديل" : "Change"}
                {exchangeTotal > 0 ? ` (-${fmt(exchangeTotal)} DH)` : ""}
              </span>
            </button>
          </div>

          {catalogMode === "exchange" && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-semibold text-rose-800">
              {isAr
                ? "♻️ وضع التبديل (Change): اختر المواد التالفة أو المنتهية الصلاحية لخصم قيمتها مباشرة من إجمالي الفاتورة."
                : "♻️ Mode Change : sélectionnez les produits avariés/périmés pour les déduire directement de la facture."}
            </div>
          )}

          {/* Row 2: [FAM] [🔍 Article] [Prix Toggle Switch] [Blue Grid Button] (Matches Photos 1, 3, 5) */}
          <div className="flex items-center gap-2">
            {/* FAM Button */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowFamDropdown((v) => !v)}
                className="rounded-xl border border-zinc-200/90 bg-white px-3 py-2.5 shadow-2xs cursor-pointer"
              >
                <span className="block border-b border-zinc-600 px-1 pb-0.5 text-sm font-medium text-zinc-800">
                  {familyFilter === "all" ? (isAr ? "العائلة" : "FAM") : familyFilter.slice(0, 4)}
                </span>
              </button>

              {showFamDropdown && (
                <div className="absolute left-0 top-full z-40 mt-1 w-44 rounded-xl border border-zinc-200 bg-white py-1 shadow-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setFamilyFilter("all");
                      setShowFamDropdown(false);
                    }}
                    className={`block w-full px-3.5 py-2 text-left text-xs font-semibold hover:bg-sky-50 ${
                      familyFilter === "all"
                        ? "bg-sky-100 text-sky-900 font-bold"
                        : "text-zinc-700"
                    }`}
                  >
                    {isAr ? "جميع العائلات" : "Toutes les familles (FAM)"}
                  </button>
                  {families.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => {
                        setFamilyFilter(f);
                        setShowFamDropdown(false);
                      }}
                      className={`block w-full px-3.5 py-2 text-left text-xs font-semibold hover:bg-sky-50 ${
                        familyFilter === f
                          ? "bg-sky-100 text-sky-900 font-bold"
                          : "text-zinc-700"
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 🔍 Article Input Box + 📷 Barcode Camera Scanner */}
            <div className="flex-1 rounded-xl border border-zinc-200/90 bg-white px-2.5 py-1.5 shadow-2xs flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 border-b border-zinc-600 pb-0.5 flex-1 min-w-0">
                <Search className="h-4 w-4 text-zinc-700 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isAr ? "بحث عن مادة..." : "Article"}
                  className="w-full bg-transparent text-sm text-zinc-900 placeholder:text-zinc-700 outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!requireSelectedClient()) return;
                  setShowBarcodeScanner(true);
                }}
                className="p-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 transition active:scale-95 cursor-pointer shrink-0 border border-sky-200"
                title={isAr ? "مسح باركود المنتج بالكاميرا" : "Scanner code-barres par caméra"}
              >
                <ScanBarcode className="h-4 w-4" />
              </button>
            </div>

            {/* Prix Toggle Switch (Photo 1 = ON Blue, Photo 3 = OFF Gray) */}
            <div
              onClick={() => setShowPrice((v) => !v)}
              className="flex items-center gap-2 px-1 cursor-pointer select-none"
              title={
                isAr ? "إظهار / إخفاء السعر والستوك" : "Afficher / Masquer Prix"
              }
            >
              <span className="text-xs font-semibold text-zinc-800">
                {isAr ? "السعر" : "Prix"}
              </span>
              <div
                className={`relative h-5 w-10 rounded-full transition-colors ${
                  showPrice ? "bg-[#90caf9]" : "bg-zinc-400"
                }`}
              >
                <span
                  className={`absolute top-1/2 -translate-y-1/2 h-6 w-6 rounded-full shadow-xs transition-all ${
                    showPrice
                      ? "right-0 bg-[#1565c0]"
                      : "left-0 bg-[#555555]"
                  }`}
                />
              </div>
            </div>

            {/* Blue Circle List / Table / Grid Toggle Button */}
            <button
              type="button"
              onClick={() =>
                setViewMode((m) =>
                  m === "list" ? "table" : m === "table" ? "grid" : "list"
                )
              }
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#2b8cbe] text-white shadow-xs hover:bg-[#2378a4] active:scale-95 transition cursor-pointer"
              title={
                viewMode === "list"
                  ? isAr
                    ? "عرض كجدول"
                    : "Vue Tableau"
                  : viewMode === "table"
                  ? isAr
                    ? "عرض الشبكة"
                    : "Vue Grille"
                  : isAr
                  ? "عرض القائمة"
                  : "Vue Liste"
              }
            >
              {viewMode === "list" ? (
                <Table2 className="h-5 w-5" />
              ) : viewMode === "table" ? (
                <LayoutGrid className="h-5 w-5" />
              ) : (
                <List className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>

        {/* ========== PRODUCTS LIST / GRID AREA ========== */}
        <div className="flex-1 overflow-y-auto px-2.5 pt-1 pb-24">
          {!hasSelectedClient && (
            <div
              onClick={() => setView("clients")}
              className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 cursor-pointer hover:bg-amber-100/70 transition"
            >
              <span>
                {isAr
                  ? "⚠️ لا يمكن اختيار المنتوج إلا بعد اختيار أحد الزبائن"
                  : "⚠️ Sélectionnez d'abord un client pour choisir les produits"}
              </span>
              <span className="shrink-0 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-extrabold text-white">
                {isAr ? "اختيار الزبون" : "Choisir"}
              </span>
            </div>
          )}
          {loadingProducts ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "جاري تحميل المواد..." : "Chargement des articles..."}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "لا توجد مواد مطابقة" : "Aucun article trouvé"}
            </div>
          ) : viewMode === "table" ? (
            /* ========== COMPACT TABLE VIEW ========== */
            <div className="bg-white rounded-2xl border border-zinc-200/90 shadow-2xs overflow-x-auto">
              <table className="w-full min-w-0 border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200">
                    <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "المنتج" : "Produit"}</th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الستوك" : "Stock"}</th>
                    {showPrice && (
                      <th className="px-1.5 py-2 text-end text-[10px] font-bold text-zinc-500 uppercase">PU</th>
                    )}
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "سلة" : "Panier"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredProducts.map((item) => {
                    const up = UNIT_PRICE(item.product, priceType);
                    const inCart = cart.find((l) => l.product.id === item.product.id);
                    const inExchange = exchangeCart.find((l) => l.product.id === item.product.id);
                    return (
                      <tr
                        key={item.id}
                        onClick={() => {
                          if (!requireSelectedClient()) return;
                          if (catalogMode === "exchange") {
                            setSelectedExchangeItem(item);
                          } else {
                            setSelectedTruckItem(item);
                          }
                        }}
                        className={`cursor-pointer hover:bg-sky-50/40 ${!hasSelectedClient ? "opacity-60 " : ""}${
                          catalogMode === "exchange" && inExchange
                            ? "bg-rose-50/70"
                            : inCart
                            ? "bg-[#e7f3ff]"
                            : ""
                        }`}
                      >
                        <td className="px-2 py-2 max-w-[155px]">
                          <p className="font-bold text-zinc-900 truncate">
                            <span className="font-mono text-[#0059b3]">{item.product.code}</span>{" "}
                            {item.product.designation}
                          </p>
                          <p className="text-[10px] text-zinc-400">x{item.product.packaging_qty}</p>
                        </td>
                        <td className="px-1.5 py-2 text-center font-mono text-[11px] font-semibold text-zinc-700 whitespace-nowrap">
                          {item.stock}
                        </td>
                        {showPrice && (
                          <td className="px-1.5 py-2 text-end font-mono font-bold text-[#2196f3] whitespace-nowrap">
                            {fmt(up)}
                          </td>
                        )}
                        <td className="px-1.5 py-2 text-center whitespace-nowrap">
                          {catalogMode === "exchange" ? (
                            inExchange ? (
                              <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                -{inExchange.quantity}
                              </span>
                            ) : (
                              <span className="text-zinc-400 font-bold">-</span>
                            )
                          ) : inCart ? (
                            <span className="rounded-full bg-[#2196f3] px-2 py-0.5 text-[10px] font-bold text-white">
                              {inCart.quantity}
                            </span>
                          ) : (
                            <span className="text-[#2196f3] font-bold">+</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : viewMode === "list" ? (
            /* ========== LIST VIEW (Matches Photos 1 & 3) ========== */
            <div className="space-y-2.5">
              {filteredProducts.map((item) => {
                const up = UNIT_PRICE(item.product, priceType);
                const inCart = cart.find(
                  (l) => l.product.id === item.product.id
                );
                const inExchange = exchangeCart.find(
                  (l) => l.product.id === item.product.id
                );
                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      if (!requireSelectedClient()) return;
                      if (catalogMode === "exchange") {
                        setSelectedExchangeItem(item);
                      } else {
                        setSelectedTruckItem(item);
                      }
                    }}
                    className={`flex items-center justify-between gap-3 rounded-xl border bg-white px-3.5 py-3 shadow-2xs cursor-pointer active:scale-[0.99] transition ${
                      !hasSelectedClient ? "opacity-60 " : ""
                    }${
                      catalogMode === "exchange" && inExchange
                        ? "border-rose-500 ring-1 ring-rose-300"
                        : inCart
                        ? "border-[#2196f3] ring-1 ring-[#2196f3]/30 bg-[#e7f3ff]"
                        : "border-zinc-200/80"
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1 relative">
                      <ProductIllustration
                        code={item.product.code}
                        imageUrl={item.product.image_url}
                        size="sm"
                      />
                      {inCart && (
                        <span className="absolute right-0 rounded-full bg-[#2196f3] px-2 py-0.5 text-[10px] font-bold text-white shadow-md">
                          ✓ {inCart.quantity}
                        </span>
                      )}

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-semibold text-zinc-900">
                          {item.product.code}&nbsp;&nbsp;
                          {item.product.designation}
                        </p>
                        {/* Show PU / Stock / Ref when Prix toggle is ON (Photo 1), hide when OFF (Photo 3) */}
                        {showPrice && (
                          <p className="mt-1 text-xs font-medium text-[#7c6f64] truncate">
                            {isAr ? "الثمن :" : "PU :"} {fmtPu(up)}{" "}
                            {isAr ? "الستوك :" : "Stock :"}{" "}
                            {fmtCartonsUnits(item.stock, item.product.packaging_qty, isAr)}{" "}
                            {isAr ? "المرجع :" : "Ref :"}{" "}
                            {item.product.ref || ""}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-1.5">
                      {inExchange && (
                        <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">
                          -{inExchange.quantity}
                        </span>
                      )}
                      {inCart && (
                        <span className="rounded-full bg-[#2196f3] px-2 py-0.5 text-xs font-bold text-white">
                          {inCart.quantity}
                        </span>
                      )}
                      <CardboardBoxIcon className="h-7 w-7" />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* ========== 2-COLUMN GRID VIEW (Matches Photo 5 & media_1792862934923_6632e2df.jpg) ========== */
            <div className="grid grid-cols-2 gap-2.5">
              {filteredProducts.map((item) => {
                const up = UNIT_PRICE(item.product, priceType);
                const inCart = cart.find(
                  (l) => l.product.id === item.product.id
                );
                const inExchange = exchangeCart.find(
                  (l) => l.product.id === item.product.id
                );
                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      if (!requireSelectedClient()) return;
                      if (catalogMode === "exchange") {
                        setSelectedExchangeItem(item);
                      } else {
                        setSelectedTruckItem(item);
                      }
                    }}
                    className={`flex flex-col items-center rounded-xl border bg-white p-3 shadow-2xs cursor-pointer transition ${
                      !hasSelectedClient ? "opacity-60 " : ""
                    }${
                      catalogMode === "exchange" && inExchange
                        ? "border-rose-500 ring-1 ring-rose-300"
                        : inCart
                        ? "border-[#2196f3] ring-2 ring-[#2196f3]/40 bg-[#e7f3ff]"
                        : "border-zinc-200/80"
                    }`}
                  >
                    <div className="my-1 flex h-24 w-full items-center justify-center relative">
                      <ProductIllustration
                        code={item.product.code}
                        imageUrl={item.product.image_url}
                        size="lg"
                      />
                      {inCart && (
                        <span className="absolute top-1 right-1 rounded-full bg-[#2196f3] px-2 py-0.5 text-[10px] font-bold text-white shadow-md">
                          ✓ {inCart.quantity}
                        </span>
                      )}
                      {inExchange && (
                        <span className="absolute top-1 right-1 rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-md">
                          -{inExchange.quantity}
                        </span>
                      )}
                    </div>

                    <p className="mt-1 w-full truncate text-center text-sm font-semibold text-zinc-900">
                      {item.product.code}&nbsp;{item.product.designation}
                    </p>

                    {/* When Prix switch is ON (media_1792862934923_6632e2df.jpg), show PU: 3,70 in blue */}
                    {showPrice && (
                      <p className="mt-0.5 text-sm font-semibold text-zinc-600 text-center">
                        {isAr ? "الثمن:" : "PU:"}{" "}
                        <span className="text-[#2196f3] font-bold">
                          {fmt(up)}
                        </span>
                      </p>
                    )}

                    <p className="mt-0.5 text-[11px] font-medium text-[#8d7b68] truncate w-full text-center">
                      {isAr ? "الستوك :" : "Stock :"}{" "}
                      {fmtCartonsUnits(item.stock, item.product.packaging_qty, isAr)}{" "}
                      {isAr ? "المرجع :" : "Ref :"} {item.product.ref || ""}
                    </p>

                    <div className="mt-1.5 flex items-center justify-center gap-1.5 text-xs font-semibold text-zinc-800">
                      <CardboardBoxIcon className="h-5 w-5" />
                      <span>x {item.product.packaging_qty}</span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!requireSelectedClient()) return;
                        if (catalogMode === "exchange") {
                          setSelectedExchangeItem(item);
                        } else {
                          setSelectedTruckItem(item);
                        }
                      }}
                      className={`mt-2.5 w-full rounded-lg py-2 text-center text-sm font-semibold text-white shadow-2xs transition cursor-pointer ${
                        catalogMode === "exchange"
                          ? "bg-rose-600 hover:bg-rose-700"
                          : "bg-[#2196f3] hover:bg-[#1e88e5]"
                      }`}
                    >
                      {catalogMode === "exchange"
                        ? inExchange
                          ? `${isAr ? "في التبديل" : "Change"} (-${inExchange.quantity})`
                          : isAr
                          ? "إضافة للتبديل (-)"
                          : "Déduire (-)"
                        : inCart
                        ? `${isAr ? "في السلة" : "Panier"} (${inCart.quantity})`
                        : isAr
                        ? "إضافة (Ajouter)"
                        : "Ajouter"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ========== BOTTOM STICKY CART CARD (Matches Photos 1, 3, 5) ========== */}
        <div className="fixed bottom-0 left-0 right-0 max-w-md mx-auto z-30 p-2.5 bg-gradient-to-t from-[#f2f4f7] via-[#f2f4f7] to-transparent">
          <button
            type="button"
            onClick={() => {
              if (!requireSelectedClient()) return;
              if (cart.length > 0) {
                setView("checkout");
              } else if (exchangeCart.length > 0) {
                setCatalogMode("sale");
                toast.info(
                  isAr
                    ? "أضف مواد المبيعات للفاتورة ليتم خصم التبديل منها"
                    : "Ajoutez les articles vendus pour déduire le Change de la facture"
                );
              } else {
                toast.info(
                  isAr
                    ? "السلة فارغة — اضغط على أي مادة لإضافتها"
                    : "Le panier est vide — touchez un article pour l'ajouter"
                );
              }
            }}
            className="w-full rounded-2xl border border-zinc-200/90 bg-white px-5 py-3.5 shadow-md flex items-center justify-between gap-2 cursor-pointer active:scale-[0.99] transition"
          >
            <div className="flex items-center gap-2">
              <span className="text-2xl font-medium text-[#2196f3]">
                {cartArticles}
              </span>
              {exchangeTotal > 0 && (
                <span className="rounded-full bg-rose-100 border border-rose-200 px-2 py-0.5 text-[11px] font-bold font-mono text-rose-700">
                  -{fmt(exchangeTotal)} DH
                </span>
              )}
            </div>
            <div className="text-right">
              <span className="text-base font-medium text-zinc-800 block leading-tight">
                {exchangeTotal > 0
                  ? isAr
                    ? `الصافي: ${fmt(netInvoiceTotal)} DH`
                    : `Net: ${fmt(netInvoiceTotal)} DH`
                  : isAr
                  ? "مواد في السلة"
                  : "articles dans le panier"}
              </span>
              {exchangeTotal > 0 && cart.length === 0 && (
                <span className="text-[10px] text-rose-600 font-semibold block">
                  {isAr ? "أضف مواد البيع لخصم التبديل" : "Ajoutez des articles à vendre"}
                </span>
              )}
            </div>
            <ChevronRight className="h-5 w-5 text-zinc-400 shrink-0" />
          </button>
        </div>

        {/* ========== QUANTITY MODAL ========== */}
        <QuantityModal
          item={selectedTruckItem}
          priceType={priceType}
          isAr={isAr}
          clientId={hasSelectedClient ? client.id : null}
          clientCode={hasSelectedClient ? client.code : null}
          onClose={() => setSelectedTruckItem(null)}
          onAddToCart={handleAddToCart}
        />

        <ExchangeQuantityModal
          item={selectedExchangeItem}
          existingLine={
            selectedExchangeItem
              ? exchangeCart.find((l) => l.product.id === selectedExchangeItem.product.id)
              : undefined
          }
          priceType={priceType}
          reasons={exchangeReasons}
          isAr={isAr}
          onClose={() => setSelectedExchangeItem(null)}
          onSave={handleAddToExchangeCart}
          onRemove={handleRemoveFromExchangeCart}
        />

        {/* ========== CLIENT VISIT MODAL (زر العين الأحمر لتحديد ومتابعة الزيارة) ========== */}
        {showClientEyeModal && (
          <div
            dir={isAr ? "rtl" : "ltr"}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 animate-in fade-in duration-200"
          >
            <div className="bg-white rounded-2xl w-full max-w-sm max-h-[92vh] overflow-hidden shadow-2xl border border-zinc-200 flex flex-col">
              {/* Header */}
              <div className="bg-gradient-to-r from-red-600 via-rose-600 to-red-700 text-white p-3.5 flex items-center justify-between shrink-0 shadow-xs">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
                    <Eye className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm leading-tight flex items-center gap-1.5">
                      <span>{isAr ? "تحديد ومتابعة الزيارة" : "Gestion de la Visite"}</span>
                    </h3>
                    <p className="text-[11px] text-rose-100 opacity-90 truncate max-w-[210px]">
                      {client.name || (isAr ? "لم يتم تحديد زبون" : "Aucun client")} {client.code ? `(#${client.code})` : ""}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowClientEyeModal(false)}
                  className="w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center cursor-pointer transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              {!client.name || client.id === "divers" ? (
                <div className="p-6 text-center space-y-4">
                  <div className="w-14 h-14 mx-auto rounded-full bg-red-50 text-red-600 flex items-center justify-center shadow-inner">
                    <Eye className="w-7 h-7" />
                  </div>
                  <div>
                    <h4 className="font-bold text-zinc-800 text-sm">
                      {isAr ? "لم يتم اختيار زبون بعد" : "Aucun client sélectionné"}
                    </h4>
                    <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
                      {isAr
                        ? "يرجى اختيار زبون أولاً من قائمة الزبائن لتسجيل زيارة ميدانية أو تحديد جدول ومواعيد الزيارات"
                        : "Veuillez d'abord sélectionner un client pour définir ou enregistrer sa visite"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowClientEyeModal(false);
                      setView("clients");
                    }}
                    className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-xs cursor-pointer shadow-xs transition active:scale-[0.98]"
                  >
                    {isAr ? "اختيار زبون الآن" : "Sélectionner un client"}
                  </button>
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 text-xs text-zinc-800">
                  {/* Client Summary & Current Visit Status Banner */}
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <Store className="w-4 h-4 text-zinc-600 shrink-0" />
                        <span className="font-bold text-zinc-900 text-xs truncate max-w-[190px]">
                          {client.name}
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold text-zinc-600 bg-white border border-zinc-200 px-2 py-0.5 rounded-md">
                        #{client.code}
                      </span>
                    </div>

                    {/* Status Badge */}
                    <div className="pt-1 flex items-center gap-2">
                      {visitEvaluation?.status === "VISITED_TODAY" ? (
                        <div className="flex-1 bg-emerald-100/80 border border-emerald-300 text-emerald-900 px-2.5 py-1.5 rounded-lg flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <div>
                            <span className="font-bold block text-[11px]">
                              {isAr ? "تمت الزيارة اليوم (أخضر)" : "Visité aujourd'hui"}
                            </span>
                            <span className="text-[10px] text-emerald-700">
                              {client.last_visit_outcome === "SALE"
                                ? isAr ? "مع عملية بيع BL" : "Avec vente"
                                : client.notes || (isAr ? "زيارة موثقة" : "Visite enregistrée")}
                            </span>
                          </div>
                        </div>
                      ) : visitEvaluation?.status === "OVERDUE" ? (
                        <div className="flex-1 bg-red-100/90 border border-red-300 text-red-900 px-2.5 py-1.5 rounded-lg flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                          <div>
                            <span className="font-bold block text-[11px]">
                              {isAr
                                ? `متأخر عن الزيارة (منذ ${visitEvaluation.daysSinceLastVisit} يوم)`
                                : `Visite en retard (${visitEvaluation.daysSinceLastVisit} j)`}
                            </span>
                            <span className="text-[10px] text-red-700">
                              {isAr ? "يتطلب زيارة عاجلة" : "Visite requise"}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex-1 bg-blue-50 border border-blue-200 text-blue-900 px-2.5 py-1.5 rounded-lg flex items-center gap-2">
                          <Clock className="w-4 h-4 text-blue-600 shrink-0" />
                          <div>
                            <span className="font-bold block text-[11px]">
                              {visitEvaluation?.statusLabelAr || (isAr ? "مبرمج للزيارة" : "Programmé")}
                            </span>
                            <span className="text-[10px] text-blue-700">
                              {client.sector?.name || (isAr ? "قطاع الزبون" : "Secteur")}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Quick details row */}
                    <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-600 pt-1">
                      <div>
                        <span className="text-zinc-500">{isAr ? "الرصيد: " : "Solde: "}</span>
                        <strong className={client.balance > 0 ? "text-rose-600 font-bold" : "text-zinc-900"}>
                          {fmt(client.balance)} DH {client.balance > 0 && "⚠️"}
                        </strong>
                      </div>
                      <div>
                        <span className="text-zinc-500">{isAr ? "التسعيرة: " : "Tarif: "}</span>
                        <strong className="text-zinc-900">
                          {priceType === "gros" ? (isAr ? "جملة" : "Gros") : (isAr ? "تقسيط" : "Détail")}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* Sub Tabs Selector */}
                  <div className="flex rounded-xl bg-zinc-100 p-1 border border-zinc-200">
                    <button
                      type="button"
                      onClick={() => setVisitTab("record")}
                      className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5 ${
                        visitTab === "record"
                          ? "bg-white text-zinc-900 shadow-xs"
                          : "text-zinc-600 hover:text-zinc-900"
                      }`}
                    >
                      <FileCheck className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{isAr ? "تسجيل زيارة" : "Enregistrer"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisitTab("schedule")}
                      className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5 ${
                        visitTab === "schedule"
                          ? "bg-white text-zinc-900 shadow-xs"
                          : "text-zinc-600 hover:text-zinc-900"
                      }`}
                    >
                      <CalendarDays className="w-3.5 h-3.5 text-blue-600" />
                      <span>{isAr ? "تحديد المواعيد" : "Fréquence"}</span>
                    </button>
                  </div>

                  {/* TAB 1: RECORD VISIT */}
                  {visitTab === "record" && (
                    <div className="space-y-3 animate-in fade-in duration-150">
                      {/* Direct Sale Option */}
                      <button
                        type="button"
                        onClick={() => {
                          setShowClientEyeModal(false);
                          toast.info(
                            isAr
                              ? "متابعة البيع (سيتم توثيق الزيارة تلقائياً كـ بيع ناجح)"
                              : "Vente directe sélectionnée"
                          );
                        }}
                        className="w-full p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-950 flex items-center justify-between text-right cursor-pointer transition shadow-2xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                            <ShoppingBag className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="font-bold block text-xs text-emerald-950">
                              {isAr ? "متابعة البيع الآن (فاتورة BL)" : "Visite avec Vente (BL)"}
                            </span>
                            <span className="text-[10px] text-emerald-700">
                              {isAr ? "توثيق الزيارة كـ (بيع ناجح أخضر)" : "Enregistrer comme vente réussie"}
                            </span>
                          </div>
                        </div>
                        <ChevronRight className={`w-4 h-4 text-emerald-600 shrink-0 ${isAr ? "rotate-180" : ""}`} />
                      </button>

                      <div className="flex items-center gap-2 text-zinc-400 py-0.5">
                        <div className="flex-1 h-px bg-zinc-200" />
                        <span className="text-[10px] font-medium text-zinc-500">
                          {isAr ? "أو تسجيل زيارة بدون بيع" : "Ou visite sans vente"}
                        </span>
                        <div className="flex-1 h-px bg-zinc-200" />
                      </div>

                      {/* Reasons Grid */}
                      <div className="space-y-1.5">
                        <label className="font-bold text-zinc-700 block text-[11px]">
                          {isAr ? "سبب عدم الشراء / عدم البيع:" : "Motif de non-achat:"}
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          {NO_SALE_REASONS.map((r) => (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => setSelectedVisitReason(r.labelAr)}
                              className={`p-2 rounded-lg border text-right transition flex items-center justify-between cursor-pointer text-[11px] leading-tight ${
                                selectedVisitReason === r.labelAr
                                  ? "border-red-600 bg-red-50 text-red-950 font-bold shadow-2xs"
                                  : "border-zinc-200 hover:bg-zinc-50 text-zinc-700"
                              }`}
                            >
                              <span className="truncate">{isAr ? r.labelAr : r.labelFr}</span>
                              {selectedVisitReason === r.labelAr && (
                                <CheckCircle2 className="w-3.5 h-3.5 text-red-600 shrink-0 ml-1" />
                              )}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Custom Note */}
                      <div className="space-y-1">
                        <label className="text-[11px] text-zinc-600 block">
                          {isAr ? "ملاحظة إضافية (اختياري):" : "Note additionnelle:"}
                        </label>
                        <input
                          type="text"
                          value={visitCustomNote}
                          onChange={(e) => setVisitCustomNote(e.target.value)}
                          placeholder={isAr ? "مثال: يطلب الزيارة غداً صباحاً..." : "Observation..."}
                          className="w-full px-2.5 py-1.5 border border-zinc-300 rounded-lg text-xs outline-none focus:border-red-500 bg-white"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={savingVisit}
                        onClick={handleConfirmNoSaleVisit}
                        className="w-full py-2.5 rounded-xl bg-zinc-900 hover:bg-black disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition active:scale-[0.99]"
                      >
                        {savingVisit ? (
                          <Clock className="w-4 h-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        )}
                        <span>{isAr ? "تأكيد تسجيل الزيارة (أخضر)" : "Valider la visite"}</span>
                      </button>
                    </div>
                  )}

                  {/* TAB 2: SCHEDULE & FREQUENCY */}
                  {visitTab === "schedule" && (
                    <div className="space-y-3 animate-in fade-in duration-150">
                      {/* Frequency Dropdown */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-zinc-700 text-[11px] font-semibold">
                          <span>{isAr ? "نظام وتكرار الزيارة:" : "Fréquence de visite:"}</span>
                          <span className="text-blue-600 font-normal">
                            {editVisitDays.length} {isAr ? "أيام أسبوعياً" : "j/sem"}
                          </span>
                        </div>
                        <select
                          value={editFrequency}
                          onChange={(e) => handleFrequencyChange(e.target.value as VisitFrequencyCode)}
                          className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-2 text-xs text-zinc-800 outline-none focus:border-blue-500 cursor-pointer"
                        >
                          {VISIT_FREQUENCY_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {isAr ? opt.labelAr : opt.labelFr}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Weekly Day Pills */}
                      <div className="space-y-1.5">
                        <label className="text-[11px] text-zinc-700 font-semibold block">
                          {isAr ? "أيام الزيارة المحددة في الأسبوع:" : "Jours programmés:"}
                        </label>
                        <div className="grid grid-cols-3 gap-1.5">
                          {([1, 2, 3, 4, 5, 6] as DayOfWeek[]).map((day) => {
                            const isSelected = editVisitDays.includes(day);
                            return (
                              <button
                                key={day}
                                type="button"
                                onClick={() => toggleVisitDay(day)}
                                className={`py-2 px-1.5 rounded-lg border text-center transition cursor-pointer text-xs flex items-center justify-center gap-1 ${
                                  isSelected
                                    ? "bg-blue-600 border-blue-600 text-white font-bold shadow-2xs"
                                    : "bg-zinc-50 border-zinc-200 text-zinc-700 hover:bg-zinc-100"
                                }`}
                              >
                                {isSelected && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                                <span>{isAr ? DAY_NAMES_AR[day] : DAY_NAMES_FR[day]}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={savingSchedule}
                        onClick={handleSaveVisitSchedule}
                        className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition active:scale-[0.99]"
                      >
                        {savingSchedule ? (
                          <Clock className="w-4 h-4 animate-spin" />
                        ) : (
                          <Calendar className="w-4 h-4" />
                        )}
                        <span>{isAr ? "حفظ وتحديث نظام الزيارة" : "Enregistrer la fréquence"}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Modal Footer */}
              <div className="p-3 bg-zinc-50 border-t border-zinc-200 flex justify-end shrink-0">
                <button
                  type="button"
                  onClick={() => setShowClientEyeModal(false)}
                  className="px-4 py-2 rounded-xl bg-white border border-zinc-300 hover:bg-zinc-100 text-zinc-700 font-semibold text-xs cursor-pointer transition"
                >
                  {isAr ? "إغلاق" : "Fermer"}
                </button>
              </div>
            </div>
          </div>
        )}

        <ActivePromotionsModal
          open={showPromotionsModal}
          onClose={() => setShowPromotionsModal(false)}
          promotions={promotionRules}
          isAr={isAr}
        />

        <SupervisorOverrideModal
          open={showSupervisorModal}
          onClose={() => setShowSupervisorModal(false)}
          evaluation={creditEvaluation}
          clientName={client.name || "#clients divers"}
          onUnlockCredit={() => {
            setCreditUnlockedBySupervisor(true);
            setPayment((p) => ({ ...p, method: "CREDIT" }));
            setShowSupervisorModal(false);
            toast.success(
              isAr
                ? "تم فك حظر الدين استثنائياً بإذن المشرف ✓"
                : "Crédit débloqué exceptionnellement ✓"
            );
          }}
          onSwitchToCash={() => {
            setPayment((p) => ({ ...p, method: "ESPECE", regAmount: netInvoiceTotal }));
            setCashGiven(String(netInvoiceTotal));
            setShowSupervisorModal(false);
          }}
          isAr={isAr}
        />

<FastBarcodeScanner
          open={showBarcodeScanner}
          onClose={() => setShowBarcodeScanner(false)}
          onScan={handleBarcodeScanned}
          isAr={isAr}
          recentScanLabel={recentScannedLabel}
        />

        {/* Client Barcode Scanner - for scanning client QR/barcode to change/select client */}
        <QrScanner
          open={showClientBarcodeScanner}
          onClose={() => setShowClientBarcodeScanner(false)}
          onScan={handleClientScan}
        />

        {renderReceipt()}
      </div>
    </div>
  );
}

export default function VenteClientPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-[#f2f4f7]">
          <p className="text-sm text-zinc-500">...</p>
        </div>
      }
    >
      <VenteClientInner />
    </Suspense>
  );
}
