"use client";

import type { Dispatch, SetStateAction } from "react";
import {
  Search,
  X,
  Gift,
  Sparkles,
  ShieldAlert,
  KeyRound,
  Lock,
  Boxes,
  PackageX,
  Plus,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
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
import type { Client, PaymentMethod } from "@/lib/types/sales";
import type { TruckInventoryItem } from "@/lib/types/inventory";
import type { AppliedPromoSummary } from "@/lib/promotions/promotionEngine";
import {
  verifySupervisorOverridePin,
  type CreditEvaluation,
} from "@/lib/credit/creditManager";
import {
  getEmballageAbbreviation,
  type EmballageRecord,
} from "@/lib/user-emballages";
import SignaturePad from "@/components/common/SignaturePad";
import SupervisorOverrideModal from "@/components/credit/SupervisorOverrideModal";
import { useSeller } from "@/lib/context/SellerContext";
import {
  calculateChangeBreakdown,
  computeLineTotal,
  computeUnitPrice,
  fmtPu,
} from "@/lib/sales/sale-calculations";
import { ProductIllustration } from "./ProductIllustration";
import type { CartLine, ExchangeCartLine, PaymentInfo } from "./sale-types";

const fmt = (n: number) => formatAmount(n);

export interface SaleCheckoutPanelProps {
  client: Client;
  sellerId: string;
  priceType: string;
  isAr: boolean;
  cart: CartLine[];
  exchangeCart: ExchangeCartLine[];
  cartTotal: number;
  exchangeTotal: number;
  netInvoiceTotal: number;
  appliedPromos: AppliedPromoSummary[];
  totalSavingsDH: number;
  usedTodayExchangeDH: number;
  dailyExchangeQuotaDH: number;
  exchangeQuotaUnlockedBySupervisor: boolean;
  showExchangeQuotaModal: boolean;
  onShowExchangeQuotaModalChange: (open: boolean) => void;
  exchangeSupervisorPin: string;
  onExchangeSupervisorPinChange: (pin: string) => void;
  exchangeSupervisorPinError: boolean;
  onExchangeSupervisorPinErrorChange: (hasErr: boolean) => void;
  onUnlockExchangeQuota: () => void;
  showCheckoutExchangePicker: boolean;
  onShowCheckoutExchangePickerChange: (open: boolean) => void;
  exchangePickerSearch: string;
  onExchangePickerSearchChange: (q: string) => void;
  filteredExchangePickerProducts: TruckInventoryItem[];
  onOpenExchangePicker: () => void;
  onSelectExchangeItem: (item: TruckInventoryItem) => void;
  onUpdateCartQty: (productId: string, qty: number) => void;
  onRemoveFromCart: (productId: string) => void;
  onUpdateExchangeQty: (productId: string, qty: number) => void;
  onRemoveFromExchangeCart: (productId: string) => void;
  payment: PaymentInfo;
  setPayment: Dispatch<SetStateAction<PaymentInfo>>;
  cashGiven: string;
  setCashGiven: Dispatch<SetStateAction<string>>;
  creditEvaluation: CreditEvaluation;
  creditUnlockedBySupervisor: boolean;
  onCreditUnlockedChange: (unlocked: boolean) => void;
  showSupervisorModal: boolean;
  onShowSupervisorModalChange: (open: boolean) => void;
  consigneEmballages: EmballageRecord[];
  emballageCounts: Record<string, { d: number; r: number }>;
  onSetEmballageCount: (code: string, field: "d" | "r", value: number) => void;
  prevBoxBalance: number;
  netBoxMvt: number;
  newCasierBalance: number;
  onSaveSignature: (dataUrl: string) => void;
  onClearSignature: () => void;
  submitting: boolean;
  onValidateSale: () => void;
}

export function SaleCheckoutPanel({
  client,
  sellerId,
  priceType,
  isAr,
  cart,
  exchangeCart,
  cartTotal,
  exchangeTotal,
  netInvoiceTotal,
  appliedPromos,
  totalSavingsDH,
  usedTodayExchangeDH,
  dailyExchangeQuotaDH,
  exchangeQuotaUnlockedBySupervisor,
  showExchangeQuotaModal,
  onShowExchangeQuotaModalChange,
  exchangeSupervisorPin,
  onExchangeSupervisorPinChange,
  exchangeSupervisorPinError,
  onExchangeSupervisorPinErrorChange,
  onUnlockExchangeQuota,
  showCheckoutExchangePicker,
  onShowCheckoutExchangePickerChange,
  exchangePickerSearch,
  onExchangePickerSearchChange,
  filteredExchangePickerProducts,
  onOpenExchangePicker,
  onSelectExchangeItem,
  onUpdateCartQty,
  onRemoveFromCart,
  onUpdateExchangeQty,
  onRemoveFromExchangeCart,
  payment,
  setPayment,
  cashGiven,
  setCashGiven,
  creditEvaluation,
  creditUnlockedBySupervisor,
  onCreditUnlockedChange,
  showSupervisorModal,
  onShowSupervisorModalChange,
  consigneEmballages,
  emballageCounts,
  onSetEmballageCount,
  prevBoxBalance,
  netBoxMvt,
  newCasierBalance,
  onSaveSignature,
  onClearSignature,
  submitting,
  onValidateSale,
}: SaleCheckoutPanelProps) {
  const { canPerform } = useSeller();
  const paymentMethodLabel = (m: PaymentMethod) => {
    if (!isAr) return m;
    if (m === "ESPECE") return "نقداً";
    if (m === "CHEQ/EFF") return "شيك / كمبيالة";
    return "كريدي (آجل)";
  };

  return (
    <>
      <div className="max-w-lg mx-auto w-full flex flex-1 flex-col min-h-0 bg-white dark:bg-slate-900">
        <div className="flex-1 space-y-2 overflow-auto p-3">
          {cart.map((line) => {
            const totalLine = computeLineTotal(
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
                      {line.quantity} × 0,00 DH ={" "}
                      <span className="font-bold">0,00 DH</span>{" "}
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
                          onUpdateCartQty(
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
                          onUpdateCartQty(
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
                    onClick={() => onRemoveFromCart(line.product.id)}
                    className="ml-1 h-7 w-7 rounded bg-red-50 text-red-600 hover:bg-red-100"
                    title={isAr ? "حذف" : "Supprimer"}
                  >
                    <X className="mx-auto h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}

          {/* In-Sale Exchange (التبديل / Change déduit de la facture) */}
          <div className="pt-2 border-t border-rose-200">
            <div className="flex items-center justify-between py-1.5">
              <div className="flex items-center gap-2">
                <PackageX className="h-4 w-4 text-rose-600 shrink-0" />
                <span className="text-xs font-bold text-rose-900">
                  {isAr
                    ? "التبديل المخصوم من الفاتورة (Change)"
                    : "Change / Avaries déduits (-)"}
                </span>
                {exchangeCart.length > 0 && (
                  <span className="text-xs font-mono font-bold text-rose-700">
                    (-{fmt(exchangeTotal)} DH)
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onOpenExchangePicker}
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
                  const lineTot = computeLineTotal(ex.quantity, ex.unitPrice, 0);
                  return (
                    <div
                      key={ex.product.id}
                      className="flex items-center justify-between gap-2 px-2 py-2"
                    >
                      <div
                        className="min-w-0 flex-1 cursor-pointer"
                        onClick={() =>
                          onSelectExchangeItem({
                            id: `ex-edit-${ex.product.id}`,
                            seller_id: sellerId,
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
                          onClick={() =>
                            onUpdateExchangeQty(ex.product.id, ex.quantity - 1)
                          }
                          className="h-7 w-7 rounded border border-rose-200 bg-white text-xs font-bold hover:bg-rose-50"
                        >
                          -
                        </button>
                        <span className="w-7 text-center text-xs font-bold text-rose-800">
                          {ex.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateExchangeQty(ex.product.id, ex.quantity + 1)
                          }
                          className="h-7 w-7 rounded border border-rose-200 bg-white text-xs font-bold hover:bg-rose-50"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveFromExchangeCart(ex.product.id)}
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
                    {fmt(usedTodayExchangeDH + exchangeTotal)} /{" "}
                    {fmt(dailyExchangeQuotaDH)} DH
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

        <div className="space-y-3 border-t border-zinc-200 dark:border-slate-700 bg-zinc-50 dark:bg-slate-800/70 p-3">
          {totalSavingsDH > 0 && (
            <div className="rounded-xl border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/35 px-3 py-2 flex items-center justify-between text-emerald-900 dark:text-emerald-200 shadow-2xs">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <p className="text-xs font-bold">
                    {isAr
                      ? "وفورات العروض والمجانيات:"
                      : "Économies promotions & gratuités:"}
                  </p>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                    {appliedPromos
                      .map(
                        (p) =>
                          `+${p.freeQuantity} ${p.rewardDesignation.split("(")[0].trim()}`
                      )
                      .join(" • ")}
                  </p>
                </div>
              </div>
              <span className="text-sm font-mono font-black text-emerald-700 dark:text-emerald-300">
                +{fmt(totalSavingsDH)} DH
              </span>
            </div>
          )}

          {exchangeTotal > 0 && (
            <div className="divide-y divide-zinc-200 dark:divide-slate-700 border-b border-zinc-200 dark:border-slate-700 text-xs">
              <div className="flex items-center justify-between py-1.5 text-zinc-600 dark:text-slate-300">
                <span className="font-medium">
                  {isAr ? "المجموع قبل التبديل (Total Brut) :" : "Total Brut :"}
                </span>
                <span className="font-mono font-bold text-zinc-800 dark:text-slate-100">
                  {fmt(cartTotal)} DH
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 text-rose-700 dark:text-rose-400">
                <span className="font-semibold">
                  {isAr ? "قيمة التبديل المخصومة (Change) :" : "Change Déduit (-) :"}
                </span>
                <span className="font-mono font-bold">-{fmt(exchangeTotal)} DH</span>
              </div>
            </div>
          )}

          {exchangeTotal > cartTotal + 0.001 && (
            <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2 text-xs font-bold text-amber-900 dark:text-amber-200">
              {isAr
                ? `⚠️ قيمة التبديل (${fmt(exchangeTotal)} DH) تتجاوز إجمالي المبيعات — أضف مواد بديلة للفاتورة.`
                : `⚠️ Le Change (${fmt(exchangeTotal)} DH) dépasse le Total Brut — ajoutez des articles.`}
            </div>
          )}

          <div className="flex items-center justify-between rounded-xl bg-slate-200/80 dark:bg-slate-800 border border-slate-300/60 dark:border-slate-700 px-4 py-2.5">
            <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {exchangeTotal > 0
                ? isAr
                  ? "الصافي للأداء (Net à Payer) :"
                  : "Net à Payer :"
                : isAr
                ? "المجموع :"
                : "Total :"}
            </span>
            <span className="text-lg font-bold text-rose-600 dark:text-rose-400 font-mono">
              {fmt(netInvoiceTotal)} DH
            </span>
          </div>

          <div className="flex gap-2">
            {(["ESPECE", "CHEQ/EFF", "CREDIT"] as PaymentMethod[]).map((m) => {
              const isBlockedCredit =
                m === "CREDIT" &&
                creditEvaluation.isBlocked &&
                !creditUnlockedBySupervisor;
              const hasCreditPerm = m !== "CREDIT" || canPerform("credit");
              return (
                <button
                  key={m}
                  type="button"
                  disabled={!hasCreditPerm}
                  onClick={() => {
                    if (!hasCreditPerm) {
                      toast.error(
                        isAr
                          ? "ليس لديك صلاحية البيع بالكريدي"
                          : "Vous n'avez pas la permission pour la vente à crédit"
                      );
                      return;
                    }
                    if (isBlockedCredit) {
                      onShowSupervisorModalChange(true);
                      return;
                    }
                    setPayment((p) => ({ ...p, method: m }));
                  }}
                  className={`flex-1 flex items-center justify-center gap-1 rounded-xl border-2 px-2 py-2.5 text-xs font-bold transition cursor-pointer ${
                    payment.method === m
                      ? "border-[#0052ab] dark:border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-[#0052ab] dark:text-blue-300"
                      : !hasCreditPerm
                        ? "opacity-50 cursor-not-allowed border-zinc-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-zinc-400 dark:text-zinc-500"
                        : isBlockedCredit
                          ? "border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 hover:bg-rose-100/60 dark:hover:bg-rose-950/50"
                          : "border-zinc-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-zinc-600 dark:text-slate-300"
                  }`}
                >
                  {!hasCreditPerm ? (
                    <span className="flex items-center gap-1">
                      <AlertCircle className="h-3 w-3 text-rose-500" />
                      <span>{paymentMethodLabel(m)}</span>
                    </span>
                  ) : isBlockedCredit ? (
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
            })}
          </div>

          {/* Supervisor Override Active Banner */}
          {payment.method === "CREDIT" && creditUnlockedBySupervisor && (
            <div className="rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/35 p-2.5 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between shadow-2xs">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="font-bold">
                  {isAr
                    ? "تم فك حظر الكريدي استثنائياً بإذن المشرف ✓"
                    : "Déblocage exceptionnel validé par Superviseur ✓"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onCreditUnlockedChange(false);
                  setPayment((p) => ({ ...p, method: "ESPECE" }));
                }}
                className="text-[11px] underline text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-white"
              >
                {isAr ? "إلغاء" : "Annuler"}
              </button>
            </div>
          )}

          {payment.method === "CREDIT" && (
            <div
              className={`rounded-lg border p-2.5 text-xs flex items-start gap-2 shadow-2xs ${
                creditEvaluation.isBlocked
                  ? "border-rose-300 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/35 text-rose-900 dark:text-rose-200"
                  : client.balance > 0
                  ? "border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 text-amber-900 dark:text-amber-200"
                  : "border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/35 text-blue-900 dark:text-blue-200"
              }`}
            >
              <ShieldAlert
                className={`h-4 w-4 shrink-0 mt-0.5 ${
                  creditEvaluation.isBlocked
                    ? "text-rose-600 dark:text-rose-400"
                    : client.balance > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-blue-600 dark:text-blue-400"
                }`}
              />
              <div>
                <p className="font-bold">
                  {creditEvaluation.isBlocked
                    ? isAr
                      ? "تنبيه تجاوز السقف / الحظر:"
                      : "Alerte Dépassement Plafond :"
                    : client.balance > 0
                    ? isAr
                      ? "تنبيه: الزبون عليه كريدي سابق!"
                      : "Attention: Client avec solde impayé!"
                    : isAr
                    ? "بيع بالكريدي"
                    : "Vente à Crédit"}
                </p>
                <p className="mt-0.5 text-[11px] opacity-90 leading-relaxed">
                  {isAr
                    ? `الرصيد السابق: ${fmt(client.balance)} DH — سقف الائتمان: ${
                        client.credit_limit
                          ? `${fmt(client.credit_limit)} DH`
                          : "غير محدد"
                      } — إجمالي الكريدي سيصبح: ${fmt(client.balance + netInvoiceTotal)} DH.`
                    : `Solde actuel: ${fmt(client.balance)} DH — Plafond: ${
                        client.credit_limit
                          ? `${fmt(client.credit_limit)} DH`
                          : "Non défini"
                      } — Nouveau solde: ${fmt(client.balance + netInvoiceTotal)} DH.`}
                </p>
              </div>
            </div>
          )}

          {payment.method === "ESPECE" && (
            <div className="space-y-2 rounded-xl bg-white border border-zinc-200 p-3 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-bold text-zinc-700">
                <span>
                  {isAr
                    ? "المبلغ المستلم من الزبون نقداً:"
                    : "Espèces reçues du client :"}
                </span>
                <span className="text-[11px] text-zinc-500 font-normal font-mono">
                  {isAr
                    ? `المطلوب: ${fmt(netInvoiceTotal)} DH`
                    : `Dû: ${fmt(netInvoiceTotal)} DH`}
                </span>
              </div>

              <div className="flex gap-2">
                <Input
                  type="number"
                  placeholder={
                    isAr
                      ? "المبلغ المستلم (مثلاً 200)"
                      : "Montant reçu (ex: 200)"
                  }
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
                <span className="text-[10px] text-zinc-400">
                  {isAr ? "فئات سريعة:" : "Raccourcis:"}
                </span>
                {[
                  Math.ceil(netInvoiceTotal / 10) * 10,
                  Math.ceil(netInvoiceTotal / 50) * 50,
                  100,
                  200,
                ]
                  .filter(
                    (val, idx, arr) =>
                      val >= netInvoiceTotal &&
                      arr.indexOf(val) === idx &&
                      val > 0
                  )
                  .map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setCashGiven(String(preset));
                        setPayment((p) => ({
                          ...p,
                          regAmount: Math.min(preset, netInvoiceTotal),
                        }));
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
                        {isAr
                          ? "الباقي الواجب إرجاعه للزبون (الصرف):"
                          : "Monnaie à rendre :"}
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
                    {calculateChangeBreakdown(
                      parseFloat(cashGiven) - netInvoiceTotal
                    ).map((den) => (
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

              {parseFloat(cashGiven) > 0 &&
                parseFloat(cashGiven) < netInvoiceTotal && (
                  <div className="mt-1.5 rounded-lg border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900 flex items-center justify-between font-mono">
                    <span>
                      {isAr ? "باقي مسجل ككريدي:" : "Reste dû (Crédit) :"}
                    </span>
                    <span className="font-bold text-rose-600">
                      {fmt(netInvoiceTotal - parseFloat(cashGiven))} DH
                    </span>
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

          {/* الصناديق و التغليف Danone Widget */}
          <div className="rounded-xl border border-blue-200 dark:border-blue-900/50 bg-gradient-to-br from-blue-50/70 to-indigo-50/50 dark:from-blue-950/20 dark:to-zinc-900 p-3.5 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Boxes className="h-4 w-4 text-blue-600 shrink-0" />
                <h3 className="text-xs font-bold text-blue-900 dark:text-blue-200">
                  {isAr ? "الصناديق البلاستيكية" : "الصناديق و التغليف Danone"}
                </h3>
              </div>
              <span className="text-[11px] font-mono font-bold text-blue-800 bg-blue-100/80 px-2 py-0.5 rounded-full border border-blue-200">
                {isAr
                  ? `الرصيد السابق: ${prevBoxBalance}`
                  : `Solde initial: ${prevBoxBalance}`}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {consigneEmballages.map((emb) => {
                const cur = emballageCounts[emb.code] || { d: 0, r: 0 };
                return (
                  <div
                    key={emb.code}
                    className="p-2 bg-white dark:bg-zinc-800 rounded-xl border border-zinc-200 dark:border-zinc-700 space-y-2"
                  >
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[10px] font-bold text-zinc-500 uppercase">
                        {getEmballageAbbreviation(emb)}
                      </span>
                      <span className="text-[10px] font-mono text-blue-600">
                        {emb.prix} DH
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1 pt-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-zinc-400">
                          {isAr ? "مسلّم" : "Livrés"}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onSetEmballageCount(emb.code, "d", cur.d - 1)
                            }
                            className="h-6 w-6 rounded bg-zinc-100 dark:bg-zinc-700 text-[10px] font-bold"
                          >
                            −
                          </button>
                          <input
                            type="number"
                            min="0"
                            value={cur.d}
                            onChange={(event) =>
                              onSetEmballageCount(
                                emb.code,
                                "d",
                                Number(event.target.value) || 0
                              )
                            }
                            className="w-10 text-center font-mono font-bold text-xs bg-transparent border-0 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onSetEmballageCount(emb.code, "d", cur.d + 1)
                            }
                            className="h-6 w-6 rounded bg-zinc-100 dark:bg-zinc-700 text-[10px] font-bold"
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-zinc-400">
                          {isAr ? "مسترجع" : "Rendus"}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onSetEmballageCount(emb.code, "r", cur.r - 1)
                            }
                            className="h-6 w-6 rounded bg-zinc-100 dark:bg-zinc-700 text-[10px] font-bold"
                          >
                            −
                          </button>
                          <input
                            type="number"
                            min="0"
                            value={cur.r}
                            onChange={(event) =>
                              onSetEmballageCount(
                                emb.code,
                                "r",
                                Number(event.target.value) || 0
                              )
                            }
                            className="w-10 text-center font-mono font-bold text-xs bg-transparent border-0 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onSetEmballageCount(emb.code, "r", cur.r + 1)
                            }
                            className="h-6 w-6 rounded bg-zinc-100 dark:bg-zinc-700 text-[10px] font-bold"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Net Result */}
            <div className="flex items-center justify-between text-xs pt-0.5 px-1 text-zinc-600 dark:text-zinc-300">
              <span>
                {isAr ? "الفارق بهذه الزيارة:" : "Mouvement net:"}
                <strong className="font-mono ml-1">
                  {netBoxMvt > 0 ? `+${netBoxMvt}` : netBoxMvt}
                </strong>
              </span>
              <span className="font-bold text-blue-900 dark:text-blue-200">
                {isAr ? "الرصيد الجديد:" : "Nouveau solde:"}{" "}
                <strong className="font-mono text-sm underline text-blue-700 dark:text-blue-400">
                  {newCasierBalance} {isAr ? "الصندوق" : "Casiers"}
                </strong>
              </span>
            </div>
          </div>

          {/* Signature émargement client */}
          <div className="pt-1">
            <SignaturePad
              onSave={onSaveSignature}
              onClear={onClearSignature}
              isAr={isAr}
              height={100}
            />
          </div>

          <Button
            type="button"
            disabled={submitting}
            onClick={onValidateSale}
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
      <Dialog
        open={showCheckoutExchangePicker}
        onOpenChange={onShowCheckoutExchangePickerChange}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-rose-800 flex items-center gap-2">
              <PackageX className="h-4 w-4 text-rose-600" />
              <span>
                {isAr
                  ? "اختر مادة التبديل (Change)"
                  : "Ajouter un produit au Change"}
              </span>
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 rounded-lg border border-zinc-300 bg-zinc-50 px-2.5 py-1.5">
              <Search className="h-4 w-4 text-zinc-500 shrink-0" />
              <input
                type="text"
                value={exchangePickerSearch}
                onChange={(e) => onExchangePickerSearchChange(e.target.value)}
                placeholder={
                  isAr ? "بحث بالكود أو اسم المنتج..." : "Code ou désignation..."
                }
                className="w-full bg-transparent text-xs text-zinc-900 outline-none"
              />
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-zinc-200 border border-zinc-200 rounded-lg">
              {filteredExchangePickerProducts.map((item) => {
                const up = computeUnitPrice(item.product.pu, priceType);
                const existing = exchangeCart.find(
                  (l) => l.product.id === item.product.id
                );
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectExchangeItem(item)}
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
                      <span className="shrink-0 text-xs font-bold text-rose-600">
                        +
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Daily Change Quota Supervisor Override Modal */}
      <Dialog
        open={showExchangeQuotaModal}
        onOpenChange={onShowExchangeQuotaModalChange}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-rose-700 flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-rose-600" />
              <span>
                {isAr
                  ? "تجاوز سقف التبديل اليومي"
                  : "Dépassement Quota Change Journalier"}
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
                onExchangeSupervisorPinChange(e.target.value);
                onExchangeSupervisorPinErrorChange(false);
              }}
              placeholder={
                isAr ? "أدخل كود المشرف (PIN)..." : "Code PIN Superviseur..."
              }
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
              onClick={() => onShowExchangeQuotaModalChange(false)}
              className="flex-1"
            >
              {isAr ? "إلغاء" : "Annuler"}
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (verifySupervisorOverridePin(exchangeSupervisorPin)) {
                  onUnlockExchangeQuota();
                  toast.success(
                    isAr
                      ? "تم فتح سقف التبديل بإذن المشرف ✓"
                      : "Quota Change débloqué ✓"
                  );
                } else {
                  onExchangeSupervisorPinErrorChange(true);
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
        onClose={() => onShowSupervisorModalChange(false)}
        evaluation={creditEvaluation}
        clientName={client.name || "#clients divers"}
        onUnlockCredit={() => {
          onCreditUnlockedChange(true);
          setPayment((p) => ({ ...p, method: "CREDIT" }));
          onShowSupervisorModalChange(false);
          toast.success(
            isAr
              ? "تم فك حظر الكريدي استثنائياً بإذن المشرف ✓"
              : "Crédit débloqué exceptionnellement ✓"
          );
        }}
        onSwitchToCash={() => {
          setPayment((p) => ({
            ...p,
            method: "ESPECE",
            regAmount: netInvoiceTotal,
          }));
          setCashGiven(String(netInvoiceTotal));
          onShowSupervisorModalChange(false);
        }}
        isAr={isAr}
      />
    </>
  );
}

export default SaleCheckoutPanel;
