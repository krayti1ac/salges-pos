"use client";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Printer } from "lucide-react";
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import { toast } from "sonner";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import ReturnPolicyBanner from "@/components/returns/ReturnPolicyBanner";
import { getClientsForSelect, getProductsForSelect, createReturn } from "@/lib/actions/operations";
import {
  DEFAULT_RETURN_POLICY,
  RETURN_POLICY_CACHE_KEY,
  checkArticleExclusion,
  evaluateReturnRequest,
  isGlobalOverrideActive,
  normalizeReturnPolicy,
  type ReturnMetricsContext,
  type ReturnPolicyConfig,
} from "@/lib/return-policy";
import { safeLocalStorageSetItem } from "@/lib/safe-storage";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { formatAmount } from "@/lib/utils";

type Client = {
  id: string
  code: string
  name: string
  balance?: number
}

type Product = {
  id: string
  code: string
  designation: string
  pu: number
  optionCommande?: boolean
}

export default function NewReturnPage() {
  const router = useRouter();
  const { agency, seller, isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [clients, setClients] = useState<Client[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [lastReturn, setLastReturn] = useState<{ clientName: string; productCode: string; quantity: number; refundAmount: number; reason: string; createdAt: string } | null>(null);
  const [showReceipt, setShowReceipt] = useState(false);

  const [clientId, setClientId] = useState("");
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState("");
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

  useEffect(() => {
    Promise.all([
      getClientsForSelect(agency?.code || agency?.name || agency?.id, seller?.seller_code),
      getProductsForSelect(),
    ])
      .then(([clientsData, productsData]) => {
        setClients(clientsData);
        setProducts(productsData);
      })
      .catch(() => toast.error("فشل تحميل البيانات"))
      .finally(() => setLoading(false));
  }, [agency?.id, agency?.code, agency?.name, seller?.seller_code]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === productId),
    [products, productId]
  );

  const refundAmount = useMemo(() => {
    if (!selectedProduct || quantity <= 0) return 0;
    return Math.round(selectedProduct.pu * quantity * 100) / 100;
  }, [selectedProduct, quantity]);

  const globalOverrideActive = isGlobalOverrideActive(returnPolicy);

  const returnEvaluation = useMemo(
    () =>
      evaluateReturnRequest({
        policy: returnPolicy,
        clientId: clientId || null,
        clientCode: selectedClient?.code || null,
        sellerCode: seller?.seller_code || null,
        pendingReturnAmountDH: refundAmount,
        items: selectedProduct
          ? [
              {
                code: selectedProduct.code,
                designation: selectedProduct.designation,
                quantity,
                amountDH: refundAmount,
              },
            ]
          : [],
        context: returnContext,
      }),
    [
      returnPolicy,
      clientId,
      selectedClient?.code,
      seller?.seller_code,
      refundAmount,
      selectedProduct,
      quantity,
      returnContext,
    ]
  );

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId) {
      toast.error("يرجى اختيار الزبون");
      return;
    }
    if (!productId) {
      toast.error("يرجى اختيار المنتج");
      return;
    }
    if (selectedProduct?.optionCommande) {
      toast.error(
        isAr
          ? "هذا المنتوج مرهون بأمر توريد أو إبدال (Option Commande / Change) ولا يمكن إرجاعه مباشرة."
          : "Ce produit est sous option commande / échange et ne peut être retourné directement."
      );
      return;
    }
    if (quantity <= 0) {
      toast.error("الكمية يجب أن تكون أكبر من صفر");
      return;
    }
    if (!reason.trim()) {
      toast.error("يرجى إدخال سبب الإرجاع");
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

    setSubmitting(true);
    try {
      const client = clients.find((c) => c.id === clientId);
      const result = await createReturn({
        clientId,
        clientCode: client?.code,
        clientName: client?.name ?? "",
        productId,
        productCode: selectedProduct?.code,
        productName: selectedProduct?.designation,
        quantity,
        reason,
        refundAmount,
        sellerId: seller?.id,
      });
      if (result.success) {
        toast.success("تم تسجيل الإرجاع بنجاح");
        setReturnContext((prev) => ({
          ...prev,
          clientTotalReturnsDH: Math.round((prev.clientTotalReturnsDH + refundAmount) * 100) / 100,
          clientMonthlyReturnsDH: Math.round((prev.clientMonthlyReturnsDH + refundAmount) * 100) / 100,
          sellerDailyReturnsDH: Math.round((prev.sellerDailyReturnsDH + refundAmount) * 100) / 100,
        }));
        setLastReturn({
          clientName: client?.name ?? "",
          productCode: selectedProduct?.code ?? "",
          quantity,
          refundAmount,
          reason,
          createdAt: new Date().toISOString(),
        });
        setShowReceipt(true);
        setClientId("");
        setProductId("");
        setQuantity(1);
        setReason("");
      } else {
        toast.error(result.error || "فشل تسجيل الإرجاع");
      }
    } catch {
      toast.error("فشل تسجيل الإرجاع");
    } finally {
      setSubmitting(false);
    }
  };

  const printReceipt = () => {
    if (!lastReturn) return;
    const content = document.getElementById("return-print-area");
    if (!content) return;

    const printWindow = window.open("", "_blank", "width=400,height=600");
    if (!printWindow) {
      window.print();
      return;
    }

    const now = new Date(lastReturn.createdAt);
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

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="fr" dir="ltr">
        <head>
          <meta charset="UTF-8" />
          <title>Bon d&apos;Avoir</title>
          <style>
            @page {
              size: 58mm auto;
              margin: 0;
            }
            * {
              margin: 0;
              padding: 0;
              box-sizing: border-box;
            }
            body {
              font-family: "Courier New", Courier, "JetBrains Mono", monospace;
              font-size: 11px;
              line-height: 1.3;
              color: #000;
              background: #fff;
              padding: 3mm;
              width: 58mm;
            }
            .receipt {
              width: 100%;
            }
            .center {
              text-align: center;
            }
            .bold {
              font-weight: bold;
            }
            .divider {
              border: none;
              border-top: 1px dashed #000;
              margin: 3px 0;
            }
            .divider-solid {
              border: none;
              border-top: 1px solid #000;
              margin: 3px 0;
            }
            @media print {
              body {
                padding: 0;
              }
            }
          </style>
        </head>
        <body>
          <div class="receipt">
            <div class="center bold">
              <div>BON D'AVOIR</div>
              <div>N: ${lastReturn.createdAt.slice(0, 8).toUpperCase()}</div>
            </div>
            <hr class="divider-solid mt-2" />
            <div>
              <div>Client : ${lastReturn.clientName}</div>
              <div>Produit : ${lastReturn.productCode}</div>
              <div>Quantite : ${lastReturn.quantity}</div>
              <div>Raison : ${lastReturn.reason}</div>
            </div>
            <hr class="divider-solid mt-2" />
            <div class="center bold" style="font-size: 12px;">
              Montant : ${formatAmount(lastReturn.refundAmount)}
            </div>
            <hr class="divider-solid mt-2" />
            <div class="center">
              <div>${dateStr} ${timeStr}</div>
            </div>
            <hr class="divider-solid mt-2" />
            <div class="center" style="font-size: 10px;">
              Quartier olad mimoun rue 8 n24 nador
            </div>
            <div class="center" style="font-size: 10px;">
              Tel : 0536 60 00 45 / 0668 80 64 00
            </div>
          </div>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]">
      <PdaHeader
        actions={
          lastReturn ? (
            <button
              type="button"
              onClick={() => setShowReceipt(true)}
              className={POS_HEADER_ICON_BTN_CLASS}
              title={isAr ? "طباعة آخر وصل" : "Imprimer dernier avoir"}
            >
              <Printer className="h-4 w-4" />
            </button>
          ) : undefined
        }
      />

      <main className="flex-1 overflow-auto p-4">
        <div className="mx-auto max-w-lg">
          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "جاري التحميل..." : "Chargement..."}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Live Return Policy Status (Rules 1..5) */}
              <ReturnPolicyBanner evaluation={returnEvaluation} />

              {/* Client Selection */}
              <div className="space-y-2">
                <label className="block text-sm font-medium text-zinc-700">
                  {isAr ? "الزبون" : "Client"}
                </label>
                <select
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-foreground focus:outline-none"
                  required
                >
                  <option value="">{isAr ? "-- اختر الزبون --" : "-- Sélectionner le client --"}</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Product Selection */}
              <div className="space-y-2">
                <label className="block text-sm font-medium text-zinc-700">
                  {isAr ? "المنتج" : "Produit"}
                </label>
                <select
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-foreground focus:outline-none"
                  required
                >
                  <option value="">{isAr ? "-- اختر المنتج --" : "-- Sélectionner le produit --"}</option>
                  {products.map((p) => {
                    const excl = checkArticleExclusion(
                      { code: p.code, designation: p.designation },
                      returnPolicy
                    );
                    const suffix = excl.excluded
                      ? globalOverrideActive
                        ? isAr
                          ? " [🔓 استثناء مفعل]"
                          : " [🔓 Dérogation]"
                        : isAr
                        ? " [🚫 غير قابل للإرجاع]"
                        : " [🚫 Exclu retour]"
                      : "";
                    return (
                      <option key={p.id} value={p.id}>
                        {p.code} {p.designation} - {formatAmount(p.pu)}
                        {suffix}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Quantity */}
              <div className="space-y-2">
                <label className="block text-sm font-medium text-zinc-700">
                  {isAr ? "الكمية المرتجعة" : "Quantité retournée"}
                </label>
                <input
                  type="number"
                  min="1"
                  value={quantity}
                  onChange={(e) => setQuantity(parseInt(e.target.value) || 1)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-foreground focus:outline-none"
                  required
                />
              </div>

              {/* Refund Amount */}
              <div className="rounded-lg bg-zinc-100 px-4 py-3 text-center">
                <p className="text-sm text-zinc-600">{isAr ? "مبلغ الاسترجاع" : "Montant de l'avoir"}</p>
                <p className="text-xl font-bold text-emerald-700">
                  {formatAmount(refundAmount)}
                </p>
              </div>

              {/* Reason & DLC Presets */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-sm font-medium text-zinc-700">
                    {isAr ? "سبب الإرجاع وملاحظة التالف" : "Motif du retour / Avarie"}
                  </label>
                  <span className="text-[11px] text-zinc-400">
                    {isAr ? "اختر من الأسباب الشائعة:" : "Motifs fréquents :"}
                  </span>
                </div>

                {/* Quick Presets */}
                <div className="flex flex-wrap gap-1.5">
                  {[
                    {
                      label: isAr ? "منتهي الصلاحية" : "Périmé DLC",
                      color: "bg-red-50 text-red-700 border-red-200",
                    },
                    {
                      label: isAr ? "كسر أثناء الشحن" : "Casse Manutention",
                      color: "bg-amber-50 text-amber-700 border-amber-200",
                    },
                    {
                      label: isAr ? "علبة منتفخة / عيب مصنعي" : "Brique Gonflée / Défaut",
                      color: "bg-purple-50 text-purple-700 border-purple-200",
                    },
                    {
                      label: isAr ? "تسريب الغطاء" : "Fuite Opercule",
                      color: "bg-blue-50 text-blue-700 border-blue-200",
                    },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setReason(preset.label)}
                      className={`text-[11px] px-2 py-1 rounded-md border font-medium cursor-pointer transition ${preset.color} ${
                        reason === preset.label ? "ring-2 ring-emerald-500 font-bold bg-white" : ""
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={isAr ? "أدخل سبب الإرجاع أو اختر من الأزرار أعلاه..." : "Saisir le motif du retour..."}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-foreground focus:outline-none"
                  required
                />
              </div>

              {/* Submit */}
              <Button
                type="submit"
                disabled={submitting || !returnEvaluation.allowed}
                className="w-full bg-emerald-700 py-3.5 text-base font-bold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? isAr
                    ? "جاري التسجيل..."
                    : "En cours..."
                  : isAr
                  ? "تأكيد وصل الاسترجاع"
                  : "Confirmer l'Avoir"}
              </Button>
            </form>
          )}
        </div>
      </main>

      {/* Print Modal */}
      <Dialog open={showReceipt} onOpenChange={setShowReceipt}>
        <DialogContent className="max-w-[360px] font-pda">
          <DialogHeader>
            <DialogTitle className="text-center text-lg font-bold">
              {isAr ? "وصل استرجاع (Bon d'Avoir)" : "Bon d'Avoir"}
            </DialogTitle>
          </DialogHeader>

          {lastReturn && (
            <div
              id="return-print-area"
              className="rounded border border-zinc-300 bg-white p-4 text-xs leading-tight"
            >
              <p className="text-center font-bold">
                {isAr ? "وصل استرجاع / BON D'AVOIR" : "BON D'AVOIR"}
              </p>
              <p className="text-center">
                N: {lastReturn.createdAt.slice(0, 8).toUpperCase()}
              </p>
              <hr className="my-2 border-zinc-300" />
              <p>{isAr ? "الزبون :" : "Client :"} {lastReturn.clientName}</p>
              <p>{isAr ? "المنتج :" : "Produit :"} {lastReturn.productCode}</p>
              <p>{isAr ? "الكمية :" : "Quantite :"} {lastReturn.quantity}</p>
              <p>{isAr ? "السبب :" : "Raison :"} {lastReturn.reason}</p>
              <hr className="my-2 border-zinc-300" />
              <p className="text-center font-bold">
                {isAr ? "المبلغ :" : "Montant :"} {formatAmount(lastReturn.refundAmount)}
              </p>
              <hr className="my-2 border-zinc-300" />
              <p className="text-center">
                {new Date(lastReturn.createdAt).toLocaleDateString("fr-FR")}{" "}
                {new Date(lastReturn.createdAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
              </p>
              <hr className="my-2 border-zinc-300" />
              <p className="text-center text-[10px]">
                Quartier olad mimoun rue 8 n24 nador
              </p>
              <p className="text-center text-[10px]">
                Tel : 0536 60 00 45 / 0668 80 64 00
              </p>
            </div>
          )}

          <DialogFooter className="flex gap-2">
            <Button
              type="button"
              onClick={printReceipt}
              className="flex flex-1 items-center justify-center gap-2 rounded bg-zinc-800 px-4 py-2 text-sm font-bold text-white hover:bg-zinc-900 cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              {isAr ? "طباعة" : "Imprimer"}
            </Button>
            <Button
              type="button"
              onClick={() => setShowReceipt(false)}
              className="flex flex-1 items-center justify-center gap-2 rounded bg-green-600 px-4 py-2 text-sm font-bold text-white hover:bg-green-700 cursor-pointer"
            >
              {isAr ? "موافق" : "OK"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
