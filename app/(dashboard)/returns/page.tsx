"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { RotateCcw, ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { createReturn } from "@/lib/actions/operations";
import { getProductsForSelect } from "@/lib/actions/inventory";
import { safeLocalStorageSetItem } from "@/lib/safe-storage";
import ReturnPolicyBanner from "@/components/returns/ReturnPolicyBanner";
import {
  DEFAULT_RETURN_POLICY,
  RETURN_POLICY_CACHE_KEY,
  evaluateReturnRequest,
  normalizeReturnPolicy,
  type ReturnMetricsContext,
  type ReturnPolicyConfig,
} from "@/lib/return-policy";

const DEFAULT_RETURN_REASONS = [
  "منتج تالف",
  "منتج خاطئ",
  "منتج منتهي الصلاحية",
  "طلب العميل",
  "أخرى",
];
const POS_REMARQUES_CACHE_KEY = "salges_pos_remarques_cache";

export default function ReturnsPage() {
  const [customer, setCustomer] = useState("");
  const [product, setProduct] = useState("");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [refundAmount, setRefundAmount] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [products, setProducts] = useState<Array<{ id: string; code: string; designation: string }>>([]);
  const [returnReasons, setReturnReasons] = useState<string[]>(DEFAULT_RETURN_REASONS);
  const [returnPolicy, setReturnPolicy] = useState<ReturnPolicyConfig>(DEFAULT_RETURN_POLICY);
  const [returnContext, setReturnContext] = useState<ReturnMetricsContext>({
    clientTotalSalesDH: 0,
    clientTotalReturnsDH: 0,
    clientMonthlyReturnsDH: 0,
    sellerDailyReturnsDH: 0,
  });

  useEffect(() => {
    let cancelled = false;
    getProductsForSelect()
      .then((list) => {
        if (!cancelled && Array.isArray(list)) {
          setProducts(
            list.map((p: { id: string; code: string; designation: string }) => ({
              id: p.id,
              code: p.code,
              designation: p.designation,
            }))
          );
        }
      })
      .catch(() => {});

    try {
      const cached = localStorage.getItem(POS_REMARQUES_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed?.motifsAvaries)) {
          setReturnReasons(Array.from(new Set([...DEFAULT_RETURN_REASONS, ...parsed.motifsAvaries])));
        }
      }
    } catch {
      // ignore
    }

    fetch("/api/sync-remarques")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.success && Array.isArray(data.motifsAvaries)) {
          safeLocalStorageSetItem(POS_REMARQUES_CACHE_KEY, JSON.stringify({ motifsAvaries: data.motifsAvaries }));
          setReturnReasons(Array.from(new Set([...DEFAULT_RETURN_REASONS, ...data.motifsAvaries])));
        }
      })
      .catch(() => {});

    try {
      const cachedPolicy = localStorage.getItem(RETURN_POLICY_CACHE_KEY);
      if (cachedPolicy) setReturnPolicy(normalizeReturnPolicy(JSON.parse(cachedPolicy)));
    } catch {
      // ignore
    }

    fetch("/api/return-policy", { cache: "no-store" })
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
  }, []);

  const selectedProductObj = useMemo(
    () => products.find((p) => p.id === product),
    [products, product]
  );

  const returnEvaluation = useMemo(
    () =>
      evaluateReturnRequest({
        policy: returnPolicy,
        clientCode: customer.trim() || null,
        pendingReturnAmountDH: parseFloat(refundAmount) || 0,
        items: selectedProductObj
          ? [
              {
                code: selectedProductObj.code,
                designation: selectedProductObj.designation,
                quantity: parseInt(quantity, 10) || 0,
                amountDH: parseFloat(refundAmount) || 0,
              },
            ]
          : [],
        context: returnContext,
      }),
    [returnPolicy, customer, refundAmount, selectedProductObj, quantity, returnContext]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!returnEvaluation.allowed) {
      toast.error(returnEvaluation.violations.map((v) => v.messageAr).join(" — "));
      return;
    }

    setSubmitting(true);
    try {
      const productMap: Record<string, string> = {
        "منتج أ": "prod-a",
        "منتج ب": "prod-b",
        "منتج ج": "prod-c",
        "منتج د": "prod-d",
      };

      const result = await createReturn({
        clientName: customer,
        productId: productMap[product] || product,
        productCode: selectedProductObj?.code,
        productName: selectedProductObj?.designation,
        quantity: parseInt(quantity, 10),
        reason,
        refundAmount: parseFloat(refundAmount),
      });

      if (result.success) {
        toast.success("تم تسجيل الإرجاع بنجاح");
        setCustomer("");
        setProduct("");
        setQuantity("");
        setReason("");
        setRefundAmount("");
      } else {
        toast.error(result.error || "فشل تسجيل الإرجاع");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "فشل تسجيل الإرجاع");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <div className="mx-auto max-w-2xl p-4 md:p-8">
        <div className="mb-6 flex items-center gap-4">
          <Link
            href="/"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-zinc-200 hover:bg-zinc-100 dark:border-zinc-800 dark:hover:bg-zinc-800"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="flex items-center gap-3">
            <RotateCcw className="h-8 w-8" />
            <h1 className="text-2xl font-bold text-foreground">إرجاع منتجات</h1>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="card-pda space-y-6"
        >
          <ReturnPolicyBanner evaluation={returnEvaluation} />

          <div className="space-y-2">
            <label className="block text-sm font-medium text-foreground">
              اسم العميل
            </label>
            <input
              type="text"
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
              required
              placeholder="اسم العميل..."
              className="input-pda"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-foreground">
              المنتج
            </label>
            <select
              value={product}
              onChange={(e) => setProduct(e.target.value)}
              required
              className="input-pda"
            >
              <option value="">اختر المنتج</option>
              {products.length > 0
                ? products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.designation}
                    </option>
                  ))
                : ["منتج أ", "منتج ب", "منتج ج", "منتج د"].map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
            </select>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-foreground">
              الكمية
            </label>
            <input
              type="number"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              required
              min="1"
              placeholder="0"
              className="input-pda"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-foreground">
              سبب الإرجاع
            </label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              className="input-pda"
            >
              <option value="">اختر السبب</option>
              {returnReasons.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-foreground">
              المبلغ المسترجع
            </label>
            <input
              type="number"
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
              required
              min="0"
              step="0.01"
              placeholder="0.00"
              className="input-pda"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="btn-pda w-full disabled:opacity-50"
          >
            {submitting ? "جاري التسجيل..." : "تسجيل الإرجاع"}
          </button>
        </form>
      </div>
    </div>
  );
}