"use client";

import React, { useMemo } from "react";
import {
  Search,
  ScanBarcode,
  ShoppingBag,
  PackageX,
  Table2,
  LayoutGrid,
  List,
  ChevronRight,
} from "lucide-react";
import { toast } from "sonner";
import { formatAmount } from "@/lib/utils";
import type { TruckInventoryItem } from "@/lib/types/inventory";
import {
  computeUnitPrice,
  fmtCartonsUnits,
  fmtPu,
} from "@/lib/sales/sale-calculations";
import { CardboardBoxIcon, ProductIllustration } from "./ProductIllustration";
import type { CartLine, ExchangeCartLine } from "./sale-types";

const fmt = (n: number) => formatAmount(n);

/* ------------------------------------------------------------------ */
/*  Memoized Product Row / Card Components (PDA re-render protection) */
/*  Cleanly prepared with optional expiryBadge slot for DLC / FEFO.   */
/* ------------------------------------------------------------------ */

interface ProductCardProps {
  item: TruckInventoryItem;
  unitPrice: number;
  inCartQty: number;
  inExchangeQty: number;
  catalogMode: "sale" | "exchange";
  showPrice: boolean;
  hasSelectedClient: boolean;
  isAr: boolean;
  expiryBadge?: React.ReactNode;
  onSelect: (item: TruckInventoryItem) => void;
}

const ProductTableRow = React.memo(function ProductTableRow({
  item,
  unitPrice,
  inCartQty,
  inExchangeQty,
  catalogMode,
  showPrice,
  hasSelectedClient,
  expiryBadge,
  onSelect,
}: ProductCardProps) {
  return (
    <tr
      onClick={() => onSelect(item)}
      className={`cursor-pointer hover:bg-sky-50/40 dark:hover:bg-slate-800/60 ${
        !hasSelectedClient ? "opacity-60 " : ""
      }${
        catalogMode === "exchange" && inExchangeQty > 0
          ? "bg-rose-50/70 dark:bg-rose-950/30"
          : inCartQty > 0
          ? "bg-sky-50/80 dark:bg-sky-950/40"
          : ""
      }`}
    >
      <td className="px-2.5 py-2.5 max-w-[155px]">
        <p className="font-bold text-slate-900 dark:text-slate-100 truncate">
          <span className="font-mono text-[#0052ab] dark:text-sky-400">
            {item.product.code}
          </span>{" "}
          {item.product.designation}
        </p>
        <div className="flex items-center gap-1">
          <p className="text-[10px] text-slate-400">×{item.product.packaging_qty}</p>
          {expiryBadge}
        </div>
      </td>
      <td className="px-1.5 py-2.5 text-center font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
        {item.stock}
      </td>
      {showPrice && (
        <td className="px-1.5 py-2.5 text-end font-mono font-bold text-[#0284c7] dark:text-sky-400 whitespace-nowrap">
          {fmt(unitPrice)}
        </td>
      )}
      <td className="px-2 py-2.5 text-center whitespace-nowrap">
        {catalogMode === "exchange" ? (
          inExchangeQty > 0 ? (
            <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
              -{inExchangeQty}
            </span>
          ) : (
            <span className="text-slate-400 font-bold">-</span>
          )
        ) : inCartQty > 0 ? (
          <span className="rounded-full bg-[#0284c7] px-2 py-0.5 text-[10px] font-bold text-white">
            {inCartQty}
          </span>
        ) : (
          <span className="text-[#0284c7] font-bold">+</span>
        )}
      </td>
    </tr>
  );
});

const ProductListRow = React.memo(function ProductListRow({
  item,
  unitPrice,
  inCartQty,
  inExchangeQty,
  catalogMode,
  showPrice,
  hasSelectedClient,
  isAr,
  expiryBadge,
  onSelect,
}: ProductCardProps) {
  return (
    <div
      onClick={() => onSelect(item)}
      className={`flex items-center justify-between gap-3 rounded-2xl border bg-white dark:bg-slate-900 px-3.5 py-3 shadow-2xs cursor-pointer active:scale-[0.99] transition ${
        !hasSelectedClient ? "opacity-60 " : ""
      }${
        catalogMode === "exchange" && inExchangeQty > 0
          ? "border-rose-400 dark:border-rose-600 ring-1 ring-rose-300/60 bg-rose-50/40 dark:bg-rose-950/25"
          : inCartQty > 0
          ? "border-sky-400 dark:border-sky-600 ring-1 ring-sky-400/30 bg-sky-50/70 dark:bg-sky-950/30"
          : "border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
      }`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <ProductIllustration
          code={item.product.code}
          imageUrl={item.product.image_url}
          size="sm"
        />

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
            <span className="font-mono text-[#0052ab] dark:text-sky-400 me-1.5">
              {item.product.code}
            </span>
            {item.product.designation}
          </p>
          {showPrice && (
            <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
              <span className="font-mono font-bold text-[#0284c7] dark:text-sky-400">
                {isAr ? "الثمن:" : "PU:"} {fmtPu(unitPrice)}
              </span>
              {" • "}
              <span>
                {isAr ? "الستوك:" : "Stock:"}{" "}
                {fmtCartonsUnits(item.stock, item.product.packaging_qty, isAr)}
              </span>
              {item.product.ref ? ` • ${item.product.ref}` : ""}
            </p>
          )}
          {expiryBadge && <div className="mt-1">{expiryBadge}</div>}
        </div>
      </div>

      <div className="shrink-0 flex items-center gap-2">
        {inExchangeQty > 0 && (
          <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-bold text-white">
            -{inExchangeQty}
          </span>
        )}
        {inCartQty > 0 && (
          <span className="rounded-full bg-[#0284c7] px-2.5 py-0.5 text-xs font-bold text-white">
            ✓ {inCartQty}
          </span>
        )}
        <CardboardBoxIcon className="h-7 w-7" />
      </div>
    </div>
  );
});

const ProductGridCard = React.memo(function ProductGridCard({
  item,
  unitPrice,
  inCartQty,
  inExchangeQty,
  catalogMode,
  showPrice,
  hasSelectedClient,
  isAr,
  expiryBadge,
  onSelect,
}: ProductCardProps) {
  return (
    <div
      onClick={() => onSelect(item)}
      className={`flex flex-col items-center rounded-2xl border bg-white dark:bg-slate-900 p-3 shadow-2xs cursor-pointer transition ${
        !hasSelectedClient ? "opacity-60 " : ""
      }${
        catalogMode === "exchange" && inExchangeQty > 0
          ? "border-rose-400 dark:border-rose-600 ring-1 ring-rose-300/60 bg-rose-50/40 dark:bg-rose-950/25"
          : inCartQty > 0
          ? "border-sky-400 dark:border-sky-600 ring-2 ring-sky-400/35 bg-sky-50/70 dark:bg-sky-950/30"
          : "border-slate-200/90 dark:border-slate-800"
      }`}
    >
      <div className="my-1 flex h-24 w-full items-center justify-center relative">
        <ProductIllustration
          code={item.product.code}
          imageUrl={item.product.image_url}
          size="lg"
        />
        {inCartQty > 0 && (
          <span className="absolute top-1 end-1 rounded-full bg-[#0284c7] px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
            ✓ {inCartQty}
          </span>
        )}
        {inExchangeQty > 0 && (
          <span className="absolute top-1 start-1 rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm">
            -{inExchangeQty}
          </span>
        )}
      </div>

      <p className="mt-1 w-full truncate text-center text-xs font-bold text-slate-900 dark:text-slate-100">
        <span className="font-mono text-[#0052ab] dark:text-sky-400">
          {item.product.code}
        </span>{" "}
        {item.product.designation}
      </p>

      {expiryBadge && <div className="mt-1">{expiryBadge}</div>}

      {showPrice && (
        <p className="mt-0.5 text-xs font-semibold text-slate-600 dark:text-slate-400 text-center">
          {isAr ? "الثمن:" : "PU:"}{" "}
          <span className="text-[#0284c7] dark:text-sky-400 font-mono font-bold">
            {fmt(unitPrice)}
          </span>
        </p>
      )}

      <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate w-full text-center">
        {isAr ? "الستوك:" : "Stock:"}{" "}
        {fmtCartonsUnits(item.stock, item.product.packaging_qty, isAr)}
      </p>

      <div className="mt-1.5 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
        <CardboardBoxIcon className="h-4 w-4" />
        <span>× {item.product.packaging_qty}</span>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSelect(item);
        }}
        className={`mt-2.5 w-full rounded-xl py-2 text-center text-xs font-bold text-white shadow-2xs transition cursor-pointer ${
          catalogMode === "exchange"
            ? "bg-rose-600 hover:bg-rose-700"
            : "bg-[#0284c7] hover:bg-[#0369a1]"
        }`}
      >
        {catalogMode === "exchange"
          ? inExchangeQty > 0
            ? `${isAr ? "في التبديل" : "Change"} (-${inExchangeQty})`
            : isAr
            ? "إضافة للتبديل (-)"
            : "Déduire (-)"
          : inCartQty > 0
          ? `${isAr ? "في السلة" : "Panier"} (${inCartQty})`
          : isAr
          ? "إضافة (Ajouter)"
          : "Ajouter"}
      </button>
    </div>
  );
});

/* ------------------------------------------------------------------ */
/*  SaleProductCatalog                                                */
/* ------------------------------------------------------------------ */

export interface SaleProductCatalogProps {
  clientHeaderSlot: React.ReactNode;
  catalogMode: "sale" | "exchange";
  onCatalogModeChange: (mode: "sale" | "exchange") => void;
  familyFilter: string;
  onFamilyFilterChange: (fam: string) => void;
  showFamDropdown: boolean;
  onToggleFamDropdown: () => void;
  onCloseFamDropdown: () => void;
  families: string[];
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  showPrice: boolean;
  onToggleShowPrice: () => void;
  viewMode: "list" | "table" | "grid";
  onCycleViewMode: () => void;
  loadingProducts: boolean;
  filteredProducts: TruckInventoryItem[];
  priceType: string;
  cart: CartLine[];
  exchangeCart: ExchangeCartLine[];
  cartArticles: number;
  exchangeTotal: number;
  netInvoiceTotal: number;
  hasSelectedClient: boolean;
  isAr: boolean;
  requireSelectedClient: () => boolean;
  onGoToClients: () => void;
  onOpenBarcodeScanner: () => void;
  onSelectItem: (item: TruckInventoryItem) => void;
  onOpenCheckout: () => void;
  fefoSortActive?: boolean;
  onToggleFefoSort?: () => void;
  fefoUrgentCount?: number;
  renderExpiryBadge?: (item: TruckInventoryItem) => React.ReactNode;
}

export function SaleProductCatalog({
  clientHeaderSlot,
  catalogMode,
  onCatalogModeChange,
  familyFilter,
  onFamilyFilterChange,
  showFamDropdown,
  onToggleFamDropdown,
  onCloseFamDropdown,
  families,
  searchQuery,
  onSearchQueryChange,
  showPrice,
  onToggleShowPrice,
  viewMode,
  onCycleViewMode,
  loadingProducts,
  filteredProducts,
  priceType,
  cart,
  exchangeCart,
  cartArticles,
  exchangeTotal,
  netInvoiceTotal,
  hasSelectedClient,
  isAr,
  requireSelectedClient,
  onGoToClients,
  onOpenBarcodeScanner,
  onSelectItem,
  onOpenCheckout,
  fefoSortActive = false,
  onToggleFefoSort,
  fefoUrgentCount = 0,
  renderExpiryBadge,
}: SaleProductCatalogProps) {
  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of cart) {
      if (!map.has(line.product.id)) {
        map.set(line.product.id, line.quantity);
      }
    }
    return map;
  }, [cart]);

  const exchangeQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of exchangeCart) {
      if (!map.has(line.product.id)) {
        map.set(line.product.id, line.quantity);
      }
    }
    return map;
  }, [exchangeCart]);

  return (
    <>
      {/* ========== CLIENT BAR + FILTER BAR ========== */}
      <div className="shrink-0 px-3 pt-2.5 pb-2 space-y-2 bg-[#f3f6fa] dark:bg-[#0b1120]">
        {clientHeaderSlot}

        {/* YOCOM Sales vs Exchange (التبديل) Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/80 dark:bg-slate-800 p-1">
          <button
            type="button"
            onClick={() => onCatalogModeChange("sale")}
            className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              catalogMode === "sale"
                ? "bg-white dark:bg-slate-900 text-[#0052ab] dark:text-sky-400 shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>{isAr ? `البيع (${cartArticles})` : `Vente (${cartArticles})`}</span>
          </button>
          <button
            type="button"
            onClick={() => onCatalogModeChange("exchange")}
            className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              catalogMode === "exchange"
                ? "bg-rose-600 text-white shadow-xs"
                : "text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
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
          <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-[11px] font-semibold text-rose-800 dark:text-rose-200">
            {isAr
              ? "وضع التبديل (Change): اختر المواد التالفة أو المنتهية الصلاحية لخصم قيمتها مباشرة من إجمالي الفاتورة."
              : "Mode Change : sélectionnez les produits avariés/périmés pour les déduire directement de la facture."}
          </div>
        )}

        {/* Quick FEFO Priority Sort/Filter Button */}
        {onToggleFefoSort && (
          <button
            type="button"
            onClick={onToggleFefoSort}
            className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer shadow-2xs active:scale-[0.99] ${
              fefoSortActive
                ? "bg-amber-600 border-amber-700 text-white"
                : fefoUrgentCount > 0
                ? "bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 hover:bg-amber-100/70"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50"
            }`}
          >
            <span className="truncate">
              {isAr
                ? "⚡ FEFO (أولوية التصريف)"
                : "⚡ FEFO (Priorité DLC)"}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-extrabold ${
                fefoSortActive
                  ? "bg-white/20 text-white"
                  : fefoUrgentCount > 0
                  ? "bg-red-600 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
              }`}
            >
              {fefoUrgentCount}
            </span>
          </button>
        )}

        {/* Filter & View Bar: [FAM] [🔍 Article + Scan] [Prix Switch] [View Mode] */}
        <div className="flex items-center gap-1.5">
          {/* FAM Button */}
          <div className="relative">
            <button
              type="button"
              onClick={onToggleFamDropdown}
              className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 shadow-2xs cursor-pointer flex items-center justify-center text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <span>
                {familyFilter === "all"
                  ? isAr
                    ? "العائلة"
                    : "FAM"
                  : familyFilter.slice(0, 5)}
              </span>
            </button>

            {showFamDropdown && (
              <div className="absolute start-0 top-full z-40 mt-1 w-48 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-1 shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    onFamilyFilterChange("all");
                    onCloseFamDropdown();
                  }}
                  className={`block w-full px-3.5 py-2 text-start text-xs font-semibold hover:bg-sky-50 dark:hover:bg-slate-800 ${
                    familyFilter === "all"
                      ? "bg-sky-100 dark:bg-sky-950/60 text-sky-900 dark:text-sky-300 font-bold"
                      : "text-slate-700 dark:text-slate-200"
                  }`}
                >
                  {isAr ? "جميع العائلات" : "Toutes les familles (FAM)"}
                </button>
                {families.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => {
                      onFamilyFilterChange(f);
                      onCloseFamDropdown();
                    }}
                    className={`block w-full px-3.5 py-2 text-start text-xs font-semibold hover:bg-sky-50 dark:hover:bg-slate-800 ${
                      familyFilter === f
                        ? "bg-sky-100 dark:bg-sky-950/60 text-sky-900 dark:text-sky-300 font-bold"
                        : "text-slate-700 dark:text-slate-200"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 🔍 Article Input Box + 📷 Barcode Camera Scanner */}
          <div className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 shadow-2xs flex items-center justify-between gap-1.5 focus-within:border-sky-500">
            <div className="flex items-center gap-1.5 flex-1 min-w-0">
              <Search className="h-4 w-4 text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder={isAr ? "بحث عن مادة..." : "Article..."}
                className="w-full bg-transparent text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                if (!requireSelectedClient()) return;
                onOpenBarcodeScanner();
              }}
              className="p-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 text-sky-700 dark:text-sky-300 transition active:scale-95 cursor-pointer shrink-0 border border-sky-200 dark:border-sky-800"
              title={
                isAr ? "مسح باركود المنتج بالكاميرا" : "Scanner code-barres par caméra"
              }
            >
              <ScanBarcode className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Prix Toggle Switch */}
          <button
            type="button"
            onClick={onToggleShowPrice}
            className={`h-10 px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer select-none transition shrink-0 ${
              showPrice
                ? "bg-sky-50 dark:bg-sky-950/50 border-sky-300 dark:border-sky-700 text-[#0052ab] dark:text-sky-300"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400"
            }`}
            title={isAr ? "إظهار / إخفاء السعر والستوك" : "Afficher / Masquer Prix"}
          >
            <span>{isAr ? "السعر" : "Prix"}</span>
            <span
              className={`h-2.5 w-2.5 rounded-full transition ${
                showPrice ? "bg-[#0284c7]" : "bg-slate-300 dark:bg-slate-600"
              }`}
            />
          </button>

          {/* List / Table / Grid Toggle Button */}
          <button
            type="button"
            onClick={onCycleViewMode}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0052ab] dark:bg-sky-600 text-white shadow-2xs hover:bg-[#003d82] dark:hover:bg-sky-500 active:scale-95 transition cursor-pointer"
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
              <Table2 className="h-4 w-4" />
            ) : viewMode === "table" ? (
              <LayoutGrid className="h-4 w-4" />
            ) : (
              <List className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* ========== PRODUCTS LIST / GRID AREA ========== */}
      <div className="flex-1 overflow-y-auto px-3 pt-1 pb-24">
        {!hasSelectedClient && (
          <div
            onClick={onGoToClients}
            className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2.5 text-xs font-bold text-amber-900 dark:text-amber-200 cursor-pointer hover:bg-amber-100/70 transition"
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
          <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            {isAr ? "جاري تحميل المواد..." : "Chargement des articles..."}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            {isAr ? "لا توجد مواد مطابقة" : "Aucun article trouvé"}
          </div>
        ) : viewMode === "table" ? (
          /* ========== COMPACT TABLE VIEW ========== */
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-x-auto">
            <table className="w-full min-w-0 border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700">
                  <th className="px-2.5 py-2.5 text-start text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                    {isAr ? "المنتج" : "Produit"}
                  </th>
                  <th className="px-1.5 py-2.5 text-center text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                    {isAr ? "الستوك" : "Stock"}
                  </th>
                  {showPrice && (
                    <th className="px-1.5 py-2.5 text-end text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                      PU
                    </th>
                  )}
                  <th className="px-2 py-2.5 text-center text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                    {isAr ? "سلة" : "Panier"}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredProducts.map((item) => (
                  <ProductTableRow
                    key={item.id}
                    item={item}
                    unitPrice={computeUnitPrice(item.product.pu, priceType)}
                    inCartQty={cartQtyMap.get(item.product.id) ?? 0}
                    inExchangeQty={exchangeQtyMap.get(item.product.id) ?? 0}
                    catalogMode={catalogMode}
                    showPrice={showPrice}
                    hasSelectedClient={hasSelectedClient}
                    isAr={isAr}
                    expiryBadge={renderExpiryBadge?.(item)}
                    onSelect={onSelectItem}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : viewMode === "list" ? (
          /* ========== LIST VIEW ========== */
          <div className="space-y-2">
            {filteredProducts.map((item) => (
              <ProductListRow
                key={item.id}
                item={item}
                unitPrice={computeUnitPrice(item.product.pu, priceType)}
                inCartQty={cartQtyMap.get(item.product.id) ?? 0}
                inExchangeQty={exchangeQtyMap.get(item.product.id) ?? 0}
                catalogMode={catalogMode}
                showPrice={showPrice}
                hasSelectedClient={hasSelectedClient}
                isAr={isAr}
                expiryBadge={renderExpiryBadge?.(item)}
                onSelect={onSelectItem}
              />
            ))}
          </div>
        ) : (
          /* ========== 2-COLUMN GRID VIEW ========== */
          <div className="grid grid-cols-2 gap-2.5">
            {filteredProducts.map((item) => (
              <ProductGridCard
                key={item.id}
                item={item}
                unitPrice={computeUnitPrice(item.product.pu, priceType)}
                inCartQty={cartQtyMap.get(item.product.id) ?? 0}
                inExchangeQty={exchangeQtyMap.get(item.product.id) ?? 0}
                catalogMode={catalogMode}
                showPrice={showPrice}
                hasSelectedClient={hasSelectedClient}
                isAr={isAr}
                expiryBadge={renderExpiryBadge?.(item)}
                onSelect={onSelectItem}
              />
            ))}
          </div>
        )}
      </div>

      {/* ========== BOTTOM STICKY CART CARD ========== */}
      <div className="fixed bottom-0 left-0 right-0 max-w-lg mx-auto z-30 p-3 bg-gradient-to-t from-[#f3f6fa] via-[#f3f6fa]/95 dark:from-[#0b1120] dark:via-[#0b1120]/95 to-transparent">
        <button
          type="button"
          onClick={() => {
            if (!requireSelectedClient()) return;
            if (cart.length > 0) {
              onOpenCheckout();
            } else if (exchangeCart.length > 0) {
              onCatalogModeChange("sale");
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
          className="w-full rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 shadow-lg flex items-center justify-between gap-2 cursor-pointer hover:border-sky-400 active:scale-[0.99] transition"
        >
          <div className="flex items-center gap-2">
            <span className="flex h-9 min-w-[36px] px-2 items-center justify-center rounded-xl bg-[#0284c7] text-base font-extrabold font-mono text-white">
              {cartArticles}
            </span>
            {exchangeTotal > 0 && (
              <span className="rounded-full bg-rose-100 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800 px-2 py-0.5 text-[11px] font-bold font-mono text-rose-700 dark:text-rose-300">
                -{fmt(exchangeTotal)} DH
              </span>
            )}
          </div>
          <div className="text-end">
            <span className="text-sm font-extrabold text-slate-900 dark:text-slate-100 block leading-tight">
              {exchangeTotal > 0
                ? isAr
                  ? `الصافي: ${fmt(netInvoiceTotal)} DH`
                  : `Net: ${fmt(netInvoiceTotal)} DH`
                : cart.length > 0
                ? isAr
                  ? `متابعة السلة (${fmt(netInvoiceTotal)} DH)`
                  : `Panier (${fmt(netInvoiceTotal)} DH)`
                : isAr
                ? "مواد في السلة"
                : "articles dans le panier"}
            </span>
            {exchangeTotal > 0 && cart.length === 0 && (
              <span className="text-[10px] text-rose-600 dark:text-rose-400 font-semibold block">
                {isAr ? "أضف مواد البيع لخصم التبديل" : "Ajoutez des articles à vendre"}
              </span>
            )}
          </div>
          <ChevronRight
            className={`h-5 w-5 text-slate-400 shrink-0 ${isAr ? "rotate-180" : ""}`}
          />
        </button>
      </div>
    </>
  );
}

export default SaleProductCatalog;
