"use client";

import { useEffect, useRef, useState } from "react";
import { PackageX, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { formatAmount } from "@/lib/utils";
import type { TruckInventoryItem } from "@/lib/types/inventory";
import {
  getClientLastProductPurchase,
  type ClientLastProductPurchase,
} from "@/lib/actions/sales";
import { getClientOrderHistory } from "@/lib/sales/suggestedOrderEngine";
import { useSeller } from "@/lib/context/SellerContext";
import {
  computeColisageUnits,
  computeLineTotal,
  computeUnitPrice,
  fmtCartonsUnits,
  fmtPu,
  isFreshMilkProduct,
} from "@/lib/sales/sale-calculations";
import type { ExchangeCartLine } from "./sale-types";

const fmt = (n: number) => formatAmount(n);

/* ------------------------------------------------------------------ */
/*  Sale Quantity & Colisage Modal                                     */
/* ------------------------------------------------------------------ */

export interface SaleQuantityModalProps {
  item: TruckInventoryItem | null;
  priceType: string;
  isAr: boolean;
  clientId?: string | null;
  clientCode?: string | null;
  onClose: () => void;
  onAddToCart: (item: TruckInventoryItem, qty: number, discount: number) => void;
}

export function SaleQuantityModal({
  item,
  priceType,
  isAr,
  clientId,
  clientCode,
  onClose,
  onAddToCart,
}: SaleQuantityModalProps) {
  const { canPerform } = useSeller();
  /* Cartons & units are typed separately; empty string = 0 (kept invisible until the seller types). */
  const [cartonsInput, setCartonsInput] = useState("");
  const [unitsInput, setUnitsInput] = useState("");
  const [discount, setDiscount] = useState(0);
  const [lastPurchase, setLastPurchase] = useState<ClientLastProductPurchase | null>(null);
  const [loadingLastPurchase, setLoadingLastPurchase] = useState(false);
  const [qtyDisplayMode, setQtyDisplayMode] = useState<"caisses_qte" | "unites">("caisses_qte");
  const unitsInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (item) {
      setCartonsInput("");
      setUnitsInput("");
      setDiscount(0);
      setQtyDisplayMode("caisses_qte");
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

    /* Local (offline) history saved on this Mobile */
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

  const up = computeUnitPrice(item.product.pu, priceType);
  const maxUnits = Math.max(0, item.stock);
  const packSize = item.product.packaging_qty > 1 ? item.product.packaging_qty : 1;
  const cartons = Math.max(0, parseInt(cartonsInput) || 0);
  const units = Math.max(0, parseInt(unitsInput) || 0);
  const qty =
    qtyDisplayMode === "unites"
      ? Math.min(maxUnits, units)
      : Math.min(maxUnits, computeColisageUnits(cartons, units, packSize));
  const totalLine = computeLineTotal(qty, up, discount);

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
    const maxAllowed =
      qtyDisplayMode === "unites" ? maxUnits : Math.max(0, maxUnits - cartons * packSize);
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
            &nbsp;|&nbsp;{isAr ? "التعبئة :" : "التغليف :"} x{" "}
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
              onClick={() => setQtyDisplayMode("caisses_qte")}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                qtyDisplayMode === "caisses_qte"
                  ? "bg-blue-600 text-white shadow-2xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
              title={
                isAr
                  ? "التحويل التلقائي للكمية الإجمالية إلى صناديق كاملة ووحدات مفككة"
                  : "Conversion automatique du stock total en Caisses complètes et Unités en vrac"
              }
            >
              📦 {isAr ? "صناديق / كمية" : "Caisses / Qté"}
            </button>
            <button
              type="button"
              onClick={() => setQtyDisplayMode("unites")}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                qtyDisplayMode === "unites"
                  ? "bg-blue-600 text-white shadow-2xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              🔢 {isAr ? "وحدات فقط" : "Unités Seules"}
            </button>
          </div>

          {qtyDisplayMode === "caisses_qte" && packSize > 1 && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs font-semibold text-zinc-600">
                  {isAr
                    ? `الصناديق (× ${item.product.packaging_qty})`
                    : `التغليف (× ${item.product.packaging_qty})`}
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

          {qtyDisplayMode === "unites" && (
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
            {canPerform("remiseClient") ? (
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
            ) : (
              <div className="mt-1 h-9 rounded border border-zinc-300 bg-zinc-50 px-3 text-sm text-zinc-400 flex items-center gap-2 opacity-50 cursor-not-allowed">
                <AlertCircle className="h-3 w-3 text-rose-500" />
                <span>{isAr ? "لا يوجد لديك صلاحية التخفيض" : "Pas de permission pour la remise"}</span>
              </div>
            )}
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

export interface ExchangeQuantityModalProps {
  item: TruckInventoryItem | null;
  existingLine?: ExchangeCartLine;
  priceType: string;
  reasons: Array<{ id: string; labelAr: string; labelFr: string }>;
  isAr: boolean;
  onClose: () => void;
  onSave: (
    item: TruckInventoryItem,
    qty: number,
    unitPrice: number,
    reason: string,
    dlcDate?: string
  ) => void;
  onRemove?: (productId: string) => void;
}

export function ExchangeQuantityModal({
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
  const [qtyDisplayMode, setQtyDisplayMode] = useState<"caisses_qte" | "unites">("caisses_qte");

  useEffect(() => {
    if (item) {
      const defaultPu = existingLine
        ? existingLine.unitPrice
        : computeUnitPrice(item.product.pu, priceType);
      setQty(existingLine ? existingLine.quantity : 1);
      setUnitPriceStr(String(defaultPu || 0));
      setReason(existingLine?.reason || reasons[0]?.id || "DLC / Périmé");
      setDlcDate(existingLine?.dlcDate || "");
      setQtyDisplayMode("caisses_qte");
    }
  }, [item, existingLine, priceType, reasons]);

  if (!item) return null;

  const packSize = Math.max(1, item.product.packaging_qty || 1);
  const cartons = Math.floor(qty / packSize);
  const parsedPu = Math.max(0, parseFloat(unitPriceStr) || 0);
  const lineTotal = computeLineTotal(qty, parsedPu, 0);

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
            &nbsp;|&nbsp;{isAr ? "التعبئة :" : "التغليف :"} x {packSize}
          </p>

          {/* Display Mode Toggle: Caisses/Qté vs Unités Seules */}
          <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-rose-200 shadow-2xs">
            <button
              type="button"
              onClick={() => setQtyDisplayMode("caisses_qte")}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                qtyDisplayMode === "caisses_qte"
                  ? "bg-rose-600 text-white shadow-2xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
              title={
                isAr
                  ? "التحويل التلقائي للكمية الإجمالية إلى صناديق كاملة ووحدات مفككة"
                  : "Conversion automatique du stock total en Caisses complètes et Unités en vrac"
              }
            >
              📦 {isAr ? "صناديق / كمية" : "Caisses / Qté"}
            </button>
            <button
              type="button"
              onClick={() => setQtyDisplayMode("unites")}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                qtyDisplayMode === "unites"
                  ? "bg-rose-600 text-white shadow-2xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              🔢 {isAr ? "وحدات فقط" : "Unités Seules"}
            </button>
          </div>

          {qtyDisplayMode === "caisses_qte" && packSize > 1 ? (
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-zinc-600">
                  {isAr ? `الصناديق (×${packSize})` : `التغليف (×${packSize})`}
                </label>
                <Input
                  type="number"
                  min={0}
                  value={cartons}
                  onChange={(e) => {
                    const c = Math.max(0, parseInt(e.target.value) || 0);
                    const rem = qty % packSize;
                    setQty(Math.max(1, computeColisageUnits(c, rem, packSize)));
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
                    setQty(Math.max(1, computeColisageUnits(cartons, u, packSize)));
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
              ? isAr
                ? "تحديث التبديل"
                : "Mettre à jour"
              : isAr
              ? "إضافة للفاتورة (-)"
              : "Déduire (-)"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default SaleQuantityModal;
