"use client";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Truck, CheckCircle2, X } from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getPreOrders, updatePreOrderStatus } from "@/lib/actions/operations";
import { createSale } from "@/lib/actions/sales";
import { getProductsForSelect } from "@/lib/actions/inventory";
import { toast } from "sonner";
import { formatAmount } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

interface PreOrder {
  id: string
  client_id: string
  client_name: string
  items: { productId: string; quantity: number; unitPrice: number; total: number }[]
  total: number
  status: string
  notes: string | null
  seller_id: string | null
  created_at: string
}

interface ProductOption {
  id: string
  code: string
  designation: string
  pu: number
}

export default function DeliveryPage() {
  const router = useRouter();
  const { t, language } = useLanguage();
  const isAr = language === "ar";
  const { seller, isAuthenticated } = useSeller();

  const [orders, setOrders] = useState<PreOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedOrder, setSelectedOrder] = useState<PreOrder | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [products, setProducts] = useState<ProductOption[]>([]);

  const [editedItems, setEditedItems] = useState<{ productId: string; quantity: number; unitPrice: number; total: number }[]>([]);

  useEffect(() => {
    loadOrders();
  }, []);

  useEffect(() => {
    getProductsForSelect().then((p) => setProducts(p));
  }, []);

  async function loadOrders() {
    setLoading(true);
    try {
      const data = await getPreOrders();
      const pending = data.filter((o) => o.status === "PENDING");
      setOrders(pending);
    } catch {
      toast.error(language === "ar" ? "فشل تحميل الطلبيات" : "Échec du chargement");
    } finally {
      setLoading(false);
    }
  }

  const handleSelectOrder = (order: PreOrder) => {
    setSelectedOrder(order);
    setEditedItems(order.items ? [...order.items] : []);
  };

  const handleUpdateQty = (productId: string, qty: number) => {
    setEditedItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const product = products.find((p) => p.id === productId);
        const unitPrice = product?.pu || item.unitPrice;
        return {
          ...item,
          quantity: qty,
          total: qty * unitPrice,
          unitPrice,
        };
      })
    );
  };

  const editedTotal = useMemo(
    () => editedItems.reduce((sum, item) => sum + item.total, 0),
    [editedItems]
  );

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  const handleValidateDelivery = async () => {
    if (!selectedOrder || !seller?.id) return;
    setSubmitting(true);
    try {
      const validItems = editedItems.filter((item) => item.quantity > 0);
      if (validItems.length === 0) {
        toast.error(language === "ar" ? "لا توجد كميات صالحة للتسليم" : "Aucune quantité valide pour la livraison");
        setSubmitting(false);
        return;
      }

      const invoice = await createSale({
        sellerId: seller.id,
        clientId: selectedOrder.client_id,
        items: validItems.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          packageCount: 1,
          unitPrice: item.unitPrice,
          discount: 0,
          totalLine: item.total,
        })),
        paymentMethod: "ESPECE",
        regAmount: editedTotal,
        discount: 0,
      });

      await updatePreOrderStatus(selectedOrder.id, "DELIVERED");

      toast.success(
        language === "ar"
          ? `تم تسليم الطلبية بنجاح - فاتورة #${invoice.invoice_number}`
          : `Livraison validée - Facture #${invoice.invoice_number}`
      );
      setSelectedOrder(null);
      loadOrders();
    } catch {
      toast.error(language === "ar" ? "فشل تأكيد التسليم" : "Échec de la validation de livraison");
    } finally {
      setSubmitting(false);
    }
  };

  const formatDate = (dateString: string) => {
    const d = new Date(dateString);
    return d.toLocaleDateString(language === "ar" ? "ar-SA" : "fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div className="flex min-h-screen flex-col bg-zinc-100">
      <PdaHeader />
      <main className="flex-1 p-4">
        <div className="mx-auto max-w-lg">
          <div className="mb-4 flex items-center justify-between">
            <button
              type="button"
              onClick={() => router.back()}
              className="flex items-center gap-1 text-sm text-zinc-600 hover:text-zinc-900"
            >
              <ArrowLeft className="h-4 w-4" />
              {t("back")}
            </button>
            <div className="flex items-center gap-2">
              <Truck className="h-5 w-5 text-green-600" />
              <h1 className="text-lg font-bold text-zinc-900">{t("delivery")}</h1>
            </div>
          </div>

          {!selectedOrder ? (
            <>
              {loading ? (
                <div className="py-12 text-center text-sm text-zinc-500">
                  {t("loading")}
                </div>
              ) : orders.length === 0 ? (
                <div className="py-12 text-center text-sm text-zinc-500">
                  {t("noData")}
                </div>
              ) : (
                <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white shadow-sm">
                  {orders.map((order) => (
                    <button
                      key={order.id}
                      type="button"
                      onClick={() => handleSelectOrder(order)}
                      className="w-full px-4 py-3 text-right hover:bg-zinc-50 transition"
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-xs text-zinc-500">{formatDate(order.created_at)}</p>
                        <span className="rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-bold text-green-700">
                          {t("ready")}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-bold text-zinc-900">
                        {order.client_name}
                      </p>
                      <div className="mt-1 flex items-center justify-between text-xs text-zinc-600">
                        <span>
                          {order.items?.length || 0} {t("items").toLowerCase()}
                        </span>
                        <span className="font-mono font-bold">{formatAmount(order.total)}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-bold text-zinc-900">{selectedOrder.client_name}</p>
                    <p className="text-xs text-zinc-500">{formatDate(selectedOrder.created_at)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedOrder(null)}
                    className="rounded-full bg-zinc-100 p-2 text-zinc-600 hover:bg-zinc-200"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm space-y-3">
                <h3 className="text-sm font-bold text-zinc-900">{t("items")}</h3>
                {editedItems.map((item) => {
                  const product = products.find((p) => p.id === item.productId);
                  return (
                    <div key={item.productId} className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2">
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-zinc-900 truncate">
                          {product?.code || item.productId} {product?.designation || ""}
                        </p>
                        <p className="text-[11px] text-zinc-600">
                          {item.quantity} x {formatAmount(item.unitPrice)} = {formatAmount(item.total)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(item.productId, Math.max(0, item.quantity - 1))}
                          className="h-7 w-7 rounded border border-zinc-300 text-xs hover:bg-zinc-100"
                        >
                          -
                        </button>
                        <span className="w-8 text-center text-sm font-bold">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(item.productId, item.quantity + 1)}
                          className="h-7 w-7 rounded border border-zinc-300 text-xs hover:bg-zinc-100"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
                <div className="flex items-center justify-between rounded-lg bg-zinc-200 px-4 py-2">
                  <span className="text-sm font-semibold text-zinc-700">{t("total")}:</span>
                  <span className="text-lg font-bold text-red-600">{formatAmount(editedTotal)}</span>
                </div>
              </div>

              <Button
                type="button"
                disabled={submitting}
                onClick={handleValidateDelivery}
                className="w-full rounded-lg bg-green-600 py-3 text-sm font-bold text-white hover:bg-green-700 disabled:opacity-50"
              >
                {submitting
                  ? language === "ar" ? "جاري التحقق..." : "Validation en cours..."
                  : t("validateDelivery")}
              </Button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
