"use client";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRightLeft,
  Truck,
  Package,
  Printer,
  CheckCircle2,
} from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import { useLanguage } from "@/lib/context/LanguageContext";
import { createTransfer } from "@/lib/actions/operations";
import { getProductsForSelect, getTruckInventory } from "@/lib/actions/inventory";
import { useSeller } from "@/lib/context/SellerContext";
import { printViaWebBluetooth, openPrintWindow } from "@/lib/print/thermalPrinter";
import type { ThermalReceiptData } from "@/lib/print/thermalPrinter";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { safeLocalStorageSetItem } from '@/lib/safe-storage'
import { getAgenciesTable, getAllSystemAgencies } from "@/lib/user-agencies";

type TransferType = "TRANSFERT_OUT" | "TRANSFERT_IN";

interface ProductOption {
  id: string;
  code: string;
  designation: string;
  pu?: number;
  packaging_qty: number;
}

export const LOCAL_TRANSFERS_KEY = "salges_inter_transfers_v1";

const DANONE_FLEET_WAREHOUSES = [
  "Dépôt Central Nador (105)",
  "Camion Ravitailleur (Imdad)",
  "Camion 105 — Depositaire Rif",
  "Camion 106 — Tiztoutine",
  "Camion 107 — Driouch",
  "Camion 267 — Aghdoube Mohamed",
  "Camion 315 — Zaio / Selouane",
  "Camion 401 — Beni Ensar",
];

export default function NewTransferPage() {
  const router = useRouter();
  const { t, language } = useLanguage();
  const { seller, agency } = useSeller();
  const isAr = language === "ar";

  const myTruckLabel = useMemo(
    () =>
      `Camion ${seller?.seller_code || "105"} — ${
        seller?.full_name || "Vendeur Actuel"
      }`,
    [seller?.seller_code, seller?.full_name]
  );

  const [transferType, setTransferType] = useState<TransferType>("TRANSFERT_OUT");
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [stockByProductId, setStockByProductId] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [counterpartyWarehouse, setCounterpartyWarehouse] = useState(
    DANONE_FLEET_WAREHOUSES[1]
  );
  const [warehouseOptions, setWarehouseOptions] = useState<string[]>(DANONE_FLEET_WAREHOUSES);
  const [productId, setProductId] = useState("");
  const [casiersCount, setCasiersCount] = useState("0");
  const [unitsCount, setUnitsCount] = useState("0");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getProductsForSelect(),
      seller?.id ? getTruckInventory(seller.id) : Promise.resolve([]),
    ])
      .then(([prods, inv]) => {
        if (!cancelled) {
          setProducts(prods as ProductOption[]);
          const sMap: Record<string, number> = {};
          inv.forEach((it) => {
            sMap[it.product.id] = it.stock;
          });
          setStockByProductId(sMap);
          if (prods.length > 0) setProductId(prods[0].id);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [seller?.id]);

  useEffect(() => {
    let active = true;
    const mergeUnique = (...lists: Array<Array<string | null | undefined>>): string[] => {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const list of lists) {
        for (const raw of list) {
          const val = String(raw || "").trim();
          if (val && !seen.has(val)) {
            seen.add(val);
            out.push(val);
          }
        }
      }
      return out;
    };

    const refreshAgencies = async () => {
      const localTable = getAgenciesTable().map((a) => a.nom);
      const localAll = getAllSystemAgencies();
      let remoteList: string[] = [];
      try {
        const res = await fetch("/api/sync-agencies", { cache: "no-store" });
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json?.agencies)) {
            remoteList = json.agencies.map((a: unknown) => {
              if (typeof a === "string") return a;
              if (a && typeof a === "object") {
                const rec = a as { code?: string; nom?: string; label?: string };
                return rec.code && rec.nom ? `${rec.code}:${rec.nom}` : (rec.nom || rec.label || "");
              }
              return "";
            });
          }
        }
      } catch {}
      if (!active) return;
      setWarehouseOptions(mergeUnique(remoteList, localTable, localAll, DANONE_FLEET_WAREHOUSES));
    };

    refreshAgencies();
    window.addEventListener("salges_agences_updated", refreshAgencies);
    window.addEventListener("storage", refreshAgencies);
    return () => {
      active = false;
      window.removeEventListener("salges_agences_updated", refreshAgencies);
      window.removeEventListener("storage", refreshAgencies);
    };
  }, []);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === productId) || null,
    [products, productId]
  );

  const packQty = useMemo(
    () =>
      selectedProduct && selectedProduct.packaging_qty > 1
        ? selectedProduct.packaging_qty
        : 1,
    [selectedProduct]
  );

  const totalQuantity = useMemo(() => {
    const c = Math.max(0, parseInt(casiersCount || "0", 10) || 0);
    const u = Math.max(0, parseInt(unitsCount || "0", 10) || 0);
    return c * packQty + u;
  }, [casiersCount, unitsCount, packQty]);

  const fromWarehouse =
    transferType === "TRANSFERT_OUT" ? myTruckLabel : counterpartyWarehouse;
  const toWarehouse =
    transferType === "TRANSFERT_OUT" ? counterpartyWarehouse : myTruckLabel;

  const handleSubmit = async (e: React.FormEvent, shouldPrint = false) => {
    e.preventDefault();
    if (!counterpartyWarehouse || !productId || totalQuantity <= 0) {
      toast.error(
        isAr
          ? "يرجى اختيار الشاحنة والمنتج وإدخال كمية أكبر من صفر"
          : "Veuillez sélectionner le camion, le produit et une quantité > 0"
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await createTransfer({
        fromWarehouse,
        toWarehouse,
        productId,
        quantity: totalQuantity,
        type: transferType,
        notes: notes || undefined,
      });

      if (result && (result as { success?: boolean }).success === false) {
        toast.error((result as { error: string }).error);
        return;
      }

      const newTransferRecord = {
        id: `TRF-${Date.now()}`,
        from_warehouse: fromWarehouse,
        to_warehouse: toWarehouse,
        product_id: productId,
        quantity: totalQuantity,
        casiers: parseInt(casiersCount || "0", 10) || 0,
        units: parseInt(unitsCount || "0", 10) || 0,
        type: transferType,
        notes: notes || null,
        created_at: new Date().toISOString(),
        products: {
          code: selectedProduct?.code || "ART",
          designation: selectedProduct?.designation || "Produit Danone",
        },
      };

      try {
        const raw = localStorage.getItem(LOCAL_TRANSFERS_KEY);
        const list = raw ? JSON.parse(raw) : [];
        safeLocalStorageSetItem(
          LOCAL_TRANSFERS_KEY,
          JSON.stringify([newTransferRecord, ...list].slice(0, 150))
        );
      } catch {
        // ignore
      }

      fetch("/api/telegram/alert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `🔄 Dépannage / Transfert Inter-Camions — ${
            seller?.full_name || seller?.seller_code
          }`,
          type: "TRANSFERT_CAMION",
          severity: "info",
          agency: agency?.name || agency?.code || "-",
          user: seller?.full_name || seller?.seller_code || "-",
          message: `Sens: ${
            transferType === "TRANSFERT_OUT" ? "SORTIE (Cession)" : "ENTRÉE (Réception)"
          }\nDe: ${fromWarehouse}\nVers: ${toWarehouse}\nArticle: ${
            selectedProduct?.code
          } ${selectedProduct?.designation}\nQuantité: ${totalQuantity} U (${casiersCount} Cas. + ${unitsCount} U)`,
        }),
      }).catch(() => {});

      if (shouldPrint && selectedProduct) {
        const now = new Date();
        const receipt: ThermalReceiptData = {
          invoiceNumber: newTransferRecord.id,
          header: "BON DE TRANSFERT INTER-CAMIONS",
          clientCode: transferType === "TRANSFERT_OUT" ? "SORTIE" : "ENTREE",
          clientName: counterpartyWarehouse,
          items: [
            {
              code: selectedProduct.code,
              designation: `${selectedProduct.designation} (${casiersCount}C+${unitsCount}U)`,
              quantity: totalQuantity,
              unitPrice: selectedProduct.pu || 0,
              total: totalQuantity * (selectedProduct.pu || 0),
            },
          ],
          totalArticles: totalQuantity,
          total: totalQuantity * (selectedProduct.pu || 0),
          discount: 0,
          paymentMethod: transferType,
          paymentAmount: 0,
          balanceDue: 0,
          sellerCode: seller?.seller_code || "",
          sellerName: seller?.full_name || "",
          date: now.toLocaleDateString("fr-FR"),
          time: now.toLocaleTimeString("fr-FR", {
            hour: "2-digit",
            minute: "2-digit",
          }),
          footer: isAr
            ? "توقيع المسلِّم والمستلِم"
            : "Signature Cédant & Récepteur",
        };
        try {
          await printViaWebBluetooth(receipt);
        } catch {
          openPrintWindow(receipt);
        }
      }

      toast.success(
        isAr
          ? "تم تسجيل التحويل البيني بين الشاحنات بنجاح ✓"
          : "Transfert inter-camions enregistré avec succès ✓"
      );
      router.push("/transfers");
    } catch {
      toast.error(isAr ? "فشل العملية" : "Échec de l'opération");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-zinc-100">
      <PdaHeader />
      <main className="flex-1 p-3.5 pb-16">
        <div className="mx-auto max-w-lg space-y-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="flex items-center gap-1 text-sm font-semibold text-zinc-600 hover:text-zinc-900"
          >
            <ArrowLeft className={`h-4 w-4 ${isAr ? "rotate-180" : ""}`} />
            {t("back")}
          </button>

          <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-orange-100 text-orange-600">
              <ArrowRightLeft className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-zinc-900">
                {isAr
                  ? "إمداد وتحويل بين الشاحنات (Dépannage)"
                  : "Dépannage & Transfert Inter-Camions"}
              </h1>
              <p className="text-[11px] text-zinc-500">
                {isAr
                  ? "تسليم أو استلام بضاعة بين بائعين في الميدان أو مع شاحنة التموين"
                  : "Cession ou réception de stock entre vendeurs en tournée"}
              </p>
            </div>
          </div>

          <form onSubmit={(e) => handleSubmit(e, false)} className="space-y-3">
            {/* Direction Selector */}
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs space-y-2.5">
              <label className="block text-xs font-bold text-zinc-700">
                {isAr ? "اتجاه عملية التحويل:" : "Sens du transfert :"}
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTransferType("TRANSFERT_OUT")}
                  className={`rounded-xl border-2 py-2.5 px-3 text-xs font-bold transition cursor-pointer ${
                    transferType === "TRANSFERT_OUT"
                      ? "border-orange-500 bg-orange-50 text-orange-800 shadow-2xs"
                      : "border-zinc-200 bg-white text-zinc-600"
                  }`}
                >
                  📤 {isAr ? "تسليم لبائع آخر (خروج)" : "Céder à un vendeur (Sortie)"}
                </button>
                <button
                  type="button"
                  onClick={() => setTransferType("TRANSFERT_IN")}
                  className={`rounded-xl border-2 py-2.5 px-3 text-xs font-bold transition cursor-pointer ${
                    transferType === "TRANSFERT_IN"
                      ? "border-emerald-500 bg-emerald-50 text-emerald-800 shadow-2xs"
                      : "border-zinc-200 bg-white text-zinc-600"
                  }`}
                >
                  📥 {isAr ? "استلام إمداد (دخول)" : "Recevoir dépannage (Entrée)"}
                </button>
              </div>

              <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-2.5 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500">{isAr ? "من (المصدر):" : "De :"}</span>
                  <span className="font-bold text-zinc-900">{fromWarehouse}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500">{isAr ? "إلى (المستفيد):" : "Vers :"}</span>
                  <span className="font-bold text-sky-700">{toWarehouse}</span>
                </div>
              </div>
            </div>

            {/* Counterparty & Product Details */}
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs space-y-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-zinc-700">
                  <Truck className="w-3.5 h-3.5 inline mr-1 text-orange-600" />
                  {transferType === "TRANSFERT_OUT"
                    ? isAr
                      ? "الشاحنة المستفيدة (البائع المستلِم)"
                      : "Camion / Vendeur Bénéficiaire"
                    : isAr
                    ? "الشاحنة الممونة (البائع المسلِّم)"
                    : "Camion / Dépôt Cédant"}
                </label>
                <select
                  value={counterpartyWarehouse}
                  onChange={(e) => setCounterpartyWarehouse(e.target.value)}
                  required
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-xs font-bold"
                >
                  {warehouseOptions.map((wh) => (
                    <option key={wh} value={wh}>
                      {wh}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-zinc-700">
                  <Package className="w-3.5 h-3.5 inline mr-1 text-blue-600" />
                  {t("product")}
                </label>
                <select
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  required
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-xs font-bold"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.designation} (Stock: {stockByProductId[p.id] ?? 0} U)
                    </option>
                  ))}
                </select>
              </div>

              {/* Casiers + Units Input */}
              <div className="grid grid-cols-3 gap-2 pt-1">
                <div>
                  <label className="block text-[11px] font-bold text-zinc-700 mb-1">
                    {isAr ? `الصناديق (${packQty}U)` : `Casiers (${packQty}U)`}
                  </label>
                  <Input
                    type="number"
                    min="0"
                    value={casiersCount}
                    onChange={(e) => setCasiersCount(e.target.value)}
                    className="font-mono font-bold text-center"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-zinc-700 mb-1">
                    {isAr ? "+ الوحدات المفردة" : "+ Unités"}
                  </label>
                  <Input
                    type="number"
                    min="0"
                    value={unitsCount}
                    onChange={(e) => setUnitsCount(e.target.value)}
                    className="font-mono font-bold text-center"
                  />
                </div>

                <div className="rounded-xl bg-orange-50 border border-orange-200 p-2 flex flex-col justify-center items-center">
                  <span className="text-[10px] font-bold text-orange-800">
                    {isAr ? "المجموع بالوحدة" : "Total Unités"}
                  </span>
                  <span className="text-base font-extrabold font-mono text-orange-700">
                    {totalQuantity} U
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-zinc-700">
                  {t("notes")}
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    isAr
                      ? "مثال: إمداد سريع بقطاع شارع الحسن الثاني..."
                      : "Ex: Dépannage secteur..."
                  }
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="submit"
                disabled={loading || submitting}
                className="rounded-xl bg-orange-600 py-3 text-xs font-bold text-white hover:bg-orange-700 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4 mr-1" />
                {submitting
                  ? isAr
                    ? "جاري الحفظ..."
                    : "Enregistrement..."
                  : isAr
                  ? "تأكيد وحفظ التحويل"
                  : "Valider Transfert"}
              </Button>

              <Button
                type="button"
                disabled={loading || submitting}
                onClick={(e) => handleSubmit(e, true)}
                className="rounded-xl bg-zinc-800 py-3 text-xs font-bold text-white hover:bg-zinc-900 cursor-pointer"
              >
                <Printer className="w-4 h-4 mr-1" />
                {isAr ? "حفظ + طباعة 58mm" : "Valider + Bon 58mm"}
              </Button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
