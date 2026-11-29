"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import LanguageToggle from "@/components/layout/LanguageToggle";
import { getReturns } from "@/lib/actions/operations";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { formatAmount } from "@/lib/utils";

type ReturnRecord = {
  id: string
  client_name: string
  product_id: string
  quantity: number
  reason: string
  refund_amount: number
  created_at: string
  products?: {
    code: string
    designation: string
  } | null
}

export default function ReturnsHistoryPage() {
  const router = useRouter();
  const { seller, isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ReturnRecord | null>(null);

  useEffect(() => {
    if (!seller?.id) return;
    getReturns()
      .then((data) => setReturns(data as ReturnRecord[]))
      .catch(() => toast.error("فشل تحميل الإرجاعات"))
      .finally(() => setLoading(false));
  }, [seller?.id]);

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  };

  const formatTime = (dateString: string) => {
    return new Date(dateString).toLocaleTimeString("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  };

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-zinc-100">
      <div className="sticky top-0 z-50 flex items-center justify-between gap-3 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="flex items-center gap-1 text-sm text-zinc-600 hover:text-zinc-900 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h1 className="text-base font-bold text-zinc-900">
            {isAr ? "سجل المرتجعات" : "C.Avoirs"}
          </h1>
        </div>
        <LanguageToggle variant="light" />
      </div>

      <main className="flex-1 overflow-auto p-4">
        <div className="mx-auto max-w-lg">
          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "جاري التحميل..." : "Chargement..."}
            </div>
          ) : returns.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "لا توجد مرتجعات مسجلة" : "Aucun avoir enregistré"}
            </div>
          ) : (
            <div className="space-y-3">
              {returns.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelected(r)}
                  className="w-full rounded-xl border border-zinc-200 bg-white p-4 text-right shadow-sm transition hover:shadow-md cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold text-zinc-900">
                      {r.client_name}
                    </p>
                    <span className="text-sm font-bold text-emerald-700">
                      {formatAmount(r.refund_amount)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-600">
                    {r.products?.code ?? r.product_id} {r.products?.designation ?? ""}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    {isAr ? "الكمية :" : "Qté :"} {r.quantity} | {formatDate(r.created_at)} {formatTime(r.created_at)}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    {isAr ? "السبب :" : "Raison :"} {r.reason}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Detail Modal */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{isAr ? "تفاصيل وصل الاسترجاع" : "Détail Avoir"}</DialogTitle>
          </DialogHeader>
          {selected && (
            <div className="space-y-2 text-sm">
              <p>
                <span className="font-medium">{isAr ? "الزبون :" : "Client :"}</span> {selected.client_name}
              </p>
              <p>
                <span className="font-medium">{isAr ? "المنتج :" : "Produit :"}</span>{" "}
                {selected.products?.code ?? selected.product_id}{" "}
                {selected.products?.designation ?? ""}
              </p>
              <p>
                <span className="font-medium">{isAr ? "الكمية :" : "Quantité :"}</span> {selected.quantity}
              </p>
              <p>
                <span className="font-medium">{isAr ? "السبب :" : "Raison :"}</span> {selected.reason}
              </p>
              <p>
                <span className="font-medium">{isAr ? "المبلغ :" : "Montant :"}</span>{" "}
                <span className="text-emerald-700 font-bold">
                  {formatAmount(selected.refund_amount)}
                </span>
              </p>
              <p>
                <span className="font-medium">{isAr ? "التاريخ :" : "Date :"}</span>{" "}
                {formatDate(selected.created_at)} {formatTime(selected.created_at)}
              </p>
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              onClick={() => setSelected(null)}
              className="w-full cursor-pointer"
            >
              {isAr ? "إغلاق" : "Fermer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
