"use client";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  UserPlus,
  Search,
  X,
  Truck,
  Sparkles,
  FileCheck2,
  Send,
  ClipboardList,
  ArrowRightCircle,
} from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { useLanguage } from "@/lib/context/LanguageContext";
import { useSeller } from "@/lib/context/SellerContext";
import { createPreOrder, getPreOrders } from "@/lib/actions/operations";
import { getClientsByAgency, createQuickClient } from "@/lib/actions/clients";
import { getProductsForSelect, getTruckInventory } from "@/lib/actions/inventory";
import { toast } from "sonner";
import { formatAmount } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { safeLocalStorageSetItem } from '@/lib/safe-storage'

interface CartLine {
  productId: string;
  productCode: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

interface ClientOption {
  id: string;
  code: string;
  name: string;
}

interface ProductOption {
  id: string;
  code: string;
  designation: string;
  pu: number;
  packaging_qty?: number;
}

interface SavedPreOrder {
  id: string;
  client_id: string;
  client_name: string;
  items: {
    productId: string;
    productCode?: string;
    productName?: string;
    quantity: number;
    unitPrice: number;
    total: number;
  }[];
  total: number;
  status: string;
  notes: string | null;
  created_at: string;
}

const LOCAL_PREORDERS_KEY = "salges_pre_orders_v1";
const PENDING_PREORDER_CONVERSION_KEY = "salges_pending_preorder_conversion_v1";

export default function PreOrdersPage() {
  const router = useRouter();
  const { t, language } = useLanguage();
  const { seller, agency, isAuthenticated } = useSeller();
  const isAr = language === "ar";

  const [activeTab, setActiveTab] = useState<"new" | "list" | "jplus1">("new");
  const [viewMode, toggleViewMode] = useViewMode("pre_orders", "cards");
  const [showClientModal, setShowClientModal] = useState(false);
  const [showProductModal, setShowProductModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [clients, setClients] = useState<ClientOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [truckStockMap, setTruckStockMap] = useState<Record<string, number>>({});
  const [savedPreOrders, setSavedPreOrders] = useState<SavedPreOrder[]>([]);

  const [loadingClients, setLoadingClients] = useState(false);
  const [loadingProducts, setLoadingProducts] = useState(false);

  const [selectedClient, setSelectedClient] = useState<ClientOption | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [notes, setNotes] = useState("");
  const [productSearch, setProductSearch] = useState("");

  // Phase 15: Demande de Chargement Camion J+1 State (productCode -> requested Casiers)
  const [j1CasiersMap, setJ1CasiersMap] = useState<Record<string, number>>({});
  const [sentJ1Requests, setSentJ1Requests] = useState<any[]>([]);

  const loadSentJ1Requests = async () => {
    try {
      const res = await fetch("/api/sync-loading-requests", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        const all = Array.isArray(json?.requests) ? json.requests : [];
        const code = seller?.seller_code || "";
        const filtered = code
          ? all.filter((r: any) => !r.sellerCode || r.sellerCode === code)
          : all;
        setSentJ1Requests(filtered);
      }
    } catch {}
  };

  useEffect(() => {
    void loadSentJ1Requests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seller?.seller_code]);
  const [sendingJ1, setSendingJ1] = useState(false);
  const tomorrowStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split("T")[0];
  }, []);

  const loadPreOrdersList = async () => {
    let localList: SavedPreOrder[] = [];
    try {
      const raw = localStorage.getItem(LOCAL_PREORDERS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) localList = parsed;
      }
    } catch {
      // ignore
    }
    const remote = await getPreOrders().catch(() => []);
    const map = new Map<string, SavedPreOrder>();
    [...localList, ...(remote as SavedPreOrder[])].forEach((po) => {
      map.set(po.id, po);
    });
    setSavedPreOrders(Array.from(map.values()));
  };

  useEffect(() => {
    setLoadingClients(true);
    getClientsByAgency(agency?.code || agency?.name || agency?.id, seller?.seller_code)
      .then((c) =>
        setClients(c.filter((cl) => cl.shop_status !== "FERME" && cl.is_active !== false))
      )
      .finally(() => setLoadingClients(false));

    loadPreOrdersList();
  }, [agency?.id, agency?.code, agency?.name, seller?.seller_code]);

  useEffect(() => {
    setLoadingProducts(true);
    getProductsForSelect()
      .then((p) => setProducts(p as ProductOption[]))
      .finally(() => setLoadingProducts(false));

    if (seller?.id) {
      getTruckInventory(seller.id)
        .then((inv) => {
          const map: Record<string, number> = {};
          inv.forEach((it) => {
            map[it.product.code] = it.stock;
          });
          setTruckStockMap(map);
        })
        .catch(() => {});
    }
  }, [seller?.id]);

  const cartTotal = useMemo(
    () => cart.reduce((sum, line) => sum + line.total, 0),
    [cart]
  );

  const j1Summary = useMemo(() => {
    let totalCasiers = 0;
    let totalValueDH = 0;
    const lines: Array<{
      productId: string;
      code: string;
      designation: string;
      pu: number;
      packagingQty: number;
      casiers: number;
      units: number;
      totalValue: number;
    }> = [];

    products.forEach((p) => {
      const cas = j1CasiersMap[p.code] || 0;
      if (cas > 0) {
        const pack = p.packaging_qty && p.packaging_qty > 1 ? p.packaging_qty : 1;
        const totalUnits = cas * pack;
        const val = totalUnits * p.pu;
        totalCasiers += cas;
        totalValueDH += val;
        lines.push({
          productId: p.id,
          code: p.code,
          designation: p.designation,
          pu: p.pu,
          packagingQty: pack,
          casiers: cas,
          units: totalUnits,
          totalValue: val,
        });
      }
    });

    return { totalCasiers, totalValueDH, lines };
  }, [products, j1CasiersMap]);

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  const handleSelectClient = (c: ClientOption) => {
    setSelectedClient(c);
    setShowClientModal(false);
  };

  const handleCreateQuickClient = async () => {
    if (!agency?.id) return;
    try {
      const c = await createQuickClient(agency.id);
      handleSelectClient({ id: c.id, code: c.code, name: c.name });
      toast.success(isAr ? "تم إنشاء الزبون" : "Client créé");
    } catch {
      toast.error(isAr ? "فشل إنشاء الزبون" : "Échec de création du client");
    }
  };

  const handleAddProduct = (p: ProductOption) => {
    const pack = p.packaging_qty && p.packaging_qty > 1 ? p.packaging_qty : 1;
    setCart((prev) => {
      const existing = prev.find((l) => l.productId === p.id);
      if (existing) {
        const nextQty = existing.quantity + pack;
        return prev.map((l) =>
          l.productId === p.id
            ? { ...l, quantity: nextQty, total: nextQty * l.unitPrice }
            : l
        );
      }
      return [
        ...prev,
        {
          productId: p.id,
          productCode: p.code,
          productName: p.designation,
          quantity: pack,
          unitPrice: p.pu,
          total: pack * p.pu,
        },
      ];
    });
    setShowProductModal(false);
  };

  const handleUpdateQty = (productId: string, qty: number) => {
    setCart((prev) =>
      prev.map((l) =>
        l.productId === productId
          ? { ...l, quantity: qty, total: qty * l.unitPrice }
          : l
      )
    );
  };

  const handleRemoveLine = (productId: string) => {
    setCart((prev) => prev.filter((l) => l.productId !== productId));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) {
      toast.error(isAr ? "يرجى اختيار الزبون" : "Veuillez sélectionner un client");
      return;
    }
    if (cart.length === 0) {
      toast.error(isAr ? "يرجى إضافة منتجات" : "Veuillez ajouter des produits");
      return;
    }

    setSubmitting(true);
    try {
      const enrichedItems = cart.map((l) => ({
        productId: l.productId,
        productCode: l.productCode,
        productName: l.productName,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        total: l.total,
      }));

      const res = await createPreOrder({
        clientId: selectedClient.id,
        clientName: selectedClient.name,
        items: enrichedItems,
        total: cartTotal,
        notes: notes || undefined,
      });

      const resolvedId = (res?.data as { id?: string } | undefined)?.id;
      const newRecord: SavedPreOrder = {
        id: typeof resolvedId === "string" && resolvedId ? resolvedId : `PRE-${Date.now()}`,
        client_id: selectedClient.id,
        client_name: selectedClient.name,
        items: enrichedItems,
        total: cartTotal,
        status: "PENDING",
        notes: notes || null,
        created_at: new Date().toISOString(),
      };

      try {
        const raw = localStorage.getItem(LOCAL_PREORDERS_KEY);
        const list: SavedPreOrder[] = raw ? JSON.parse(raw) : [];
        safeLocalStorageSetItem(
          LOCAL_PREORDERS_KEY,
          JSON.stringify([newRecord, ...list].slice(0, 100))
        );
      } catch {
        // ignore
      }

      await loadPreOrdersList();
      toast.success(
        isAr
          ? "تم تسجيل الطلبية المسبقة بنجاح ✓"
          : "Pré-commande enregistrée avec succès ✓"
      );
      setSelectedClient(null);
      setCart([]);
      setNotes("");
      setActiveTab("list");
    } catch {
      toast.error(isAr ? "فشل تسجيل الطلبية" : "Échec de l'enregistrement");
    } finally {
      setSubmitting(false);
    }
  };

  // Convert a saved Pre-Order directly into a Direct Sale (BL) in /sales/new
  const handleConvertPreOrderToSale = (po: SavedPreOrder) => {
    try {
      safeLocalStorageSetItem(
        PENDING_PREORDER_CONVERSION_KEY,
        JSON.stringify({
          preOrderId: po.id,
          clientId: po.client_id,
          clientName: po.client_name,
          items: po.items,
        })
      );
      // Mark pre-order as CONVERTED locally
      const updated = savedPreOrders.map((item) =>
        item.id === po.id ? { ...item, status: "CONVERTED" } : item
      );
      setSavedPreOrders(updated);
      safeLocalStorageSetItem(LOCAL_PREORDERS_KEY, JSON.stringify(updated));

      toast.success(
        isAr
          ? `جاري تحويل طلبية "${po.client_name}" إلى فاتورة بيع مباشر...`
          : `Conversion en BL de vente pour ${po.client_name}...`
      );
      router.push(
        `/sales/new?clientId=${encodeURIComponent(po.client_id)}&fromPreOrder=1`
      );
    } catch {
      toast.error(isAr ? "تعذر تحويل الطلبية" : "Erreur de conversion");
    }
  };

  // Phase 15: Smart Auto-Calculation for Tomorrow's Truck Loading (Demande J+1)
  const handleAutoCalculateJ1 = () => {
    // Aggregate quantities needed across pending pre-orders + standard target stock (e.g. 15 casiers for top items)
    const preOrderNeedsByCode: Record<string, number> = {};
    savedPreOrders
      .filter((po) => po.status !== "CONVERTED")
      .forEach((po) => {
        po.items.forEach((it) => {
          const prod = products.find(
            (p) => p.id === it.productId || p.code === it.productCode
          );
          if (prod) {
            preOrderNeedsByCode[prod.code] =
              (preOrderNeedsByCode[prod.code] || 0) + (Number(it.quantity) || 0);
          }
        });
      });

    const nextMap: Record<string, number> = {};
    products.slice(0, 15).forEach((p, idx) => {
      const pack = p.packaging_qty && p.packaging_qty > 1 ? p.packaging_qty : 12;
      const currentStock = truckStockMap[p.code] || 0;
      const preOrderUnits = preOrderNeedsByCode[p.code] || 0;
      // Target daily buffer: top 5 items get 12 casiers target, others 6 casiers
      const targetUnits = (idx < 5 ? 12 : 6) * pack + preOrderUnits;
      const neededUnits = Math.max(0, targetUnits - currentStock);
      const neededCasiers = Math.ceil(neededUnits / pack);
      if (neededCasiers > 0) {
        nextMap[p.code] = neededCasiers;
      }
    });

    setJ1CasiersMap(nextMap);
    toast.success(
      isAr
        ? "تم احتساب واقتراح حمولة الغد (J+1) تلقائياً حسب الستوك المتبقي والطلبيات المسبقة ✨"
        : "Proposition de chargement J+1 calculée automatiquement ✨"
    );
  };

  const handleSendJ1ToDepot = async () => {
    if (j1Summary.lines.length === 0) {
      toast.error(
        isAr
          ? "يرجى تحديد عدد الصناديق المطلوبة أو الضغط على الاقتراح التلقائي أولاً"
          : "Veuillez saisir les quantités J+1 d'abord"
      );
      return;
    }

    setSendingJ1(true);
    try {
      const requestItem = {
        id: `J1-${seller?.seller_code || "VEND"}-${tomorrowStr}`,
        sellerId: seller?.id || "",
        sellerCode: seller?.seller_code || "105",
        sellerName: seller?.full_name || "Vendeur",
        agencyCode: agency?.code || "105",
        agencyName: agency?.name || "Agence",
        targetDate: tomorrowStr,
        totalCasiers: j1Summary.totalCasiers,
        totalValueDH: j1Summary.totalValueDH,
        items: j1Summary.lines,
        status: "EN_ATTENTE_MAGASINIER",
        createdAt: new Date().toISOString(),
      };

      await fetch("/api/sync-loading-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestItem }),
      })
        .then(() => loadSentJ1Requests())
        .catch(() => {});

      fetch("/api/telegram/alert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `🚛 Demande Chargement J+1 (${tomorrowStr}) — ${seller?.full_name || seller?.seller_code}`,
          type: "DEMANDE_CHARGEMENT_J1",
          severity: "info",
          agency: agency?.name || agency?.code || "-",
          user: seller?.full_name || seller?.seller_code || "-",
          message: `Total Casiers demandés: ${j1Summary.totalCasiers} Casiers\nValeur estimée: ${j1Summary.totalValueDH.toFixed(2)} DH\nRéférences: ${j1Summary.lines.length} articles`,
        }),
      }).catch(() => {});

      toast.success(
        isAr
          ? `تم إرسال طلبية شحن الغد (${j1Summary.totalCasiers} صندوق) إلى أمين المستودع بنجاح 🚛`
          : `Demande de chargement J+1 (${j1Summary.totalCasiers} casiers) transmise au dépôt 🚛`
      );
    } finally {
      setSendingJ1(false);
    }
  };

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-zinc-100">
      <PdaHeader
        actions={
          activeTab === "list" || activeTab === "jplus1" ? (
            <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
          ) : undefined
        }
        bottomBar={
          <div className="max-w-lg mx-auto w-full px-3 py-1.5 grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("new")}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                activeTab === "new"
                  ? "bg-white text-[#004a99] shadow-2xs"
                  : "text-sky-100 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAr ? "طلبية زبون" : "Nouvelle"}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("list")}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                activeTab === "list"
                  ? "bg-white text-emerald-700 shadow-2xs"
                  : "text-sky-100 hover:bg-white/10 hover:text-white"
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>
                {isAr ? "السجل" : "Carnet"} ({savedPreOrders.length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("jplus1")}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                activeTab === "jplus1"
                  ? "bg-white text-indigo-700 shadow-2xs"
                  : "text-sky-100 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              <span>{isAr ? "حمولة الغد J+1" : "Camion J+1"}</span>
            </button>
          </div>
        }
      />
      <main className="flex-1 p-3.5 pb-20">
        <div className="mx-auto max-w-lg space-y-3">

          {/* TAB 1: New Client Pre-Order */}
          {activeTab === "new" && (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs space-y-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-zinc-700">
                    {t("client")}
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowClientModal(true)}
                      className="flex-1 rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-2.5 text-xs font-bold text-start truncate cursor-pointer"
                    >
                      {selectedClient
                        ? `${selectedClient.code} — ${selectedClient.name}`
                        : t("selectClient")}
                    </button>
                    <button
                      type="button"
                      onClick={handleCreateQuickClient}
                      className="rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700 cursor-pointer"
                      title={t("addQuickClient")}
                    >
                      <UserPlus className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-zinc-700">
                    {t("products")}
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowProductModal(true)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/30 py-3 text-xs font-bold text-blue-700 hover:bg-blue-50 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    {isAr ? "إضافة منتج للطلبية المسبقة" : "Ajouter un article"}
                  </button>
                </div>

                {cart.length > 0 && (
                  <div className="space-y-2">
                    <div className="space-y-1.5">
                      {cart.map((line) => (
                        <div
                          key={line.productId}
                          className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-2.5"
                        >
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-zinc-900 truncate">
                              {line.productCode} {line.productName}
                            </p>
                            <p className="text-[11px] text-zinc-600 font-mono">
                              {line.quantity} x {formatAmount(line.unitPrice)} ={" "}
                              <b>{formatAmount(line.total)}</b>
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateQty(
                                  line.productId,
                                  Math.max(1, line.quantity - 1)
                                )
                              }
                              className="h-7 w-7 rounded-lg border border-zinc-300 bg-white text-xs font-bold"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={1}
                              value={line.quantity}
                              onChange={(e) =>
                                handleUpdateQty(
                                  line.productId,
                                  Math.max(1, parseInt(e.target.value || "1", 10) || 1)
                                )
                              }
                              className="w-12 text-center text-xs font-mono font-bold border border-zinc-300 rounded-lg py-1 bg-white"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateQty(line.productId, line.quantity + 1)
                              }
                              className="h-7 w-7 rounded-lg border border-zinc-300 bg-white text-xs font-bold"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveLine(line.productId)}
                              className="h-7 w-7 rounded-lg bg-red-50 text-red-600 hover:bg-red-100"
                            >
                              <X className="mx-auto h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-blue-50 border border-blue-200 px-4 py-2.5">
                      <span className="text-xs font-bold text-blue-900">
                        {t("total")}:
                      </span>
                      <span className="text-base font-extrabold font-mono text-blue-700">
                        {formatAmount(cartTotal)}
                      </span>
                    </div>
                  </div>
                )}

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
                        ? "ملاحظات التسليم (مثال: التسليم صباحاً قبل الساعة 9)..."
                        : "Instructions de livraison..."
                    }
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-blue-600 py-3 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                {submitting
                  ? isAr
                    ? "جاري الحفظ..."
                    : "Enregistrement..."
                  : isAr
                  ? "حفظ الطلبية المسبقة للزبون"
                  : "Enregistrer la Pré-commande"}
              </Button>
            </form>
          )}

          {/* TAB 2: Saved Pre-Orders & 1-Click Convert to Direct Sale BL */}
          {activeTab === "list" && (
            <div className="space-y-2.5">
              {savedPreOrders.length === 0 ? (
                <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center text-xs text-zinc-500">
                  {isAr
                    ? "لا توجد طلبيات مسبقة مسجلة حالياً"
                    : "Aucune pré-commande enregistrée"}
                </div>
              ) : viewMode === "table" ? (
                <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-x-auto">
                  <table className="w-full min-w-0 border-collapse text-xs">
                    <thead>
                      <tr className="bg-zinc-50 border-b border-zinc-200">
                        <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الزبون" : "Client"}</th>
                        <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الحالة" : "Statut"}</th>
                        <th className="px-2 py-2 text-end text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "المبلغ" : "Total"}</th>
                        <th className="px-2 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">BL</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {savedPreOrders.map((po) => (
                        <tr key={po.id} className="hover:bg-zinc-50/60">
                          <td className="px-2 py-2 max-w-[130px]">
                            <p className="font-bold text-zinc-900 truncate">{po.client_name}</p>
                            <p className="text-[10px] text-zinc-400 font-mono">
                              {new Date(po.created_at).toLocaleDateString("fr-FR")} • {po.items?.length || 0}
                            </p>
                          </td>
                          <td className="px-1.5 py-2 text-center whitespace-nowrap">
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                                po.status === "CONVERTED"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {po.status === "CONVERTED"
                                ? isAr ? "BL ✓" : "BL ✓"
                                : isAr ? "انتظار" : "Attente"}
                            </span>
                          </td>
                          <td className="px-2 py-2 text-end font-mono font-extrabold text-blue-700 whitespace-nowrap">
                            {formatAmount(po.total)}
                          </td>
                          <td className="px-2 py-2 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleConvertPreOrderToSale(po)}
                              className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer"
                            >
                              {isAr ? "تحويل" : "→ BL"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                savedPreOrders.map((po) => (
                  <div
                    key={po.id}
                    className="rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-2xs space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-bold text-zinc-900">
                          {po.client_name}
                        </p>
                        <p className="text-[11px] text-zinc-400 font-mono">
                          {new Date(po.created_at).toLocaleDateString("fr-FR")} •{" "}
                          {po.items?.length || 0} {isAr ? "أصناف" : "articles"}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-extrabold font-mono text-blue-700">
                          {formatAmount(po.total)}
                        </p>
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            po.status === "CONVERTED"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {po.status === "CONVERTED"
                            ? isAr
                              ? "تم تحويلها لـ BL ✓"
                              : "Convertie en BL ✓"
                            : isAr
                            ? "قيد الانتظار"
                            : "En attente"}
                        </span>
                      </div>
                    </div>

                    {po.notes && (
                      <p className="text-xs text-zinc-600 bg-zinc-50 rounded-lg px-2.5 py-1.5">
                        {po.notes}
                      </p>
                    )}

                    <div className="pt-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleConvertPreOrderToSale(po)}
                        className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                      >
                        <ArrowRightCircle className="w-4 h-4" />
                        <span>
                          {isAr
                            ? "⚡ تحويل فوري إلى فاتورة بيع (Convertir en BL)"
                            : "⚡ Convertir en BL de Vente"}
                        </span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: Phase 15 — Demande de Chargement Camion J+1 */}
          {activeTab === "jplus1" && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 via-white to-sky-50 p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xs font-extrabold text-indigo-950">
                      {isAr
                        ? `تحضير طلبية شحن الشاحنة للغد (${tomorrowStr})`
                        : `Demande de Chargement J+1 (${tomorrowStr})`}
                    </h2>
                    <p className="text-[11px] text-zinc-600">
                      {isAr
                        ? "حدد عدد الصناديق (Casiers) المطلوب تحضيرها في المستودع لصباح الغد"
                        : "Saisissez les casiers à préparer par le magasinier pour demain matin"}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleAutoCalculateJ1}
                    className="shrink-0 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center gap-1 shadow-xs cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{isAr ? "اقتراح ذكي J+1" : "Calcul Auto J+1"}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="rounded-xl bg-white border border-indigo-100 p-2.5 text-center">
                    <span className="text-[10px] text-zinc-500 font-bold block">
                      {isAr ? "إجمالي الصناديق المطلوبة" : "Total Casiers Demandés"}
                    </span>
                    <span className="text-base font-extrabold font-mono text-indigo-700">
                      {j1Summary.totalCasiers} {isAr ? "صندوق" : "Casiers"}
                    </span>
                  </div>
                  <div className="rounded-xl bg-white border border-indigo-100 p-2.5 text-center">
                    <span className="text-[10px] text-zinc-500 font-bold block">
                      {isAr ? "القيمة التقديرية للحمولة" : "Valeur Chargement"}
                    </span>
                    <span className="text-base font-extrabold font-mono text-emerald-700">
                      {formatAmount(j1Summary.totalValueDH)}
                    </span>
                  </div>
                </div>
              </div>

              {sentJ1Requests.length > 0 && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-emerald-900">
                      {isAr
                        ? "تتبع طلبات الشحن المرسلة للمستودع"
                        : "Statut des demandes envoyées au Dépôt"}
                    </span>
                    <button
                      type="button"
                      onClick={() => void loadSentJ1Requests()}
                      className="text-[11px] font-bold text-sky-700 hover:underline cursor-pointer"
                    >
                      {isAr ? "تحديث" : "Actualiser"}
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {sentJ1Requests.slice(0, 5).map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-white border border-emerald-100 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-zinc-900 truncate">
                            {req.targetDate} · {req.totalCasiers}{" "}
                            {isAr ? "صندوق" : "casiers"} ({formatAmount(req.totalValueDH || 0)})
                          </p>
                          <p className="text-[10px] font-mono text-zinc-500">{req.id}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                            req.status === "PREPAREE_DEPOT"
                              ? "bg-sky-100 text-sky-800"
                              : req.status === "CHARGEE"
                                ? "bg-emerald-100 text-emerald-800"
                                : req.status === "REFUSEE"
                                  ? "bg-rose-100 text-rose-800"
                                  : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {req.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Products Grid or Table for J+1 Casiers Input */}
              {viewMode === "table" ? (
                <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-x-auto max-h-[52vh]">
                  <table className="w-full min-w-0 border-collapse text-xs">
                    <thead>
                      <tr className="bg-zinc-50 border-b border-zinc-200 sticky top-0">
                        <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "المنتج" : "Produit"}</th>
                        <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "المتبقي" : "Reste"}</th>
                        <th className="px-2 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "صندوق J+1" : "Cas. J+1"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {products.map((p) => {
                        const pack = p.packaging_qty && p.packaging_qty > 1 ? p.packaging_qty : 12;
                        const currentStock = truckStockMap[p.code] || 0;
                        const requestedCasiers = j1CasiersMap[p.code] || 0;
                        return (
                          <tr key={p.id} className={requestedCasiers > 0 ? "bg-indigo-50/40" : ""}>
                            <td className="px-2 py-2 max-w-[155px]">
                              <p className="font-bold text-zinc-900 truncate">
                                <span className="font-mono text-indigo-700">{p.code}</span> {p.designation}
                              </p>
                              <p className="text-[10px] text-zinc-400">×{pack}U</p>
                            </td>
                            <td className="px-1.5 py-2 text-center font-mono text-zinc-600 whitespace-nowrap">
                              {currentStock}U
                            </td>
                            <td className="px-2 py-2 text-center whitespace-nowrap">
                              <input
                                type="number"
                                min={0}
                                value={requestedCasiers || ""}
                                placeholder="0"
                                onChange={(e) => {
                                  const val = Math.max(0, parseInt(e.target.value || "0", 10) || 0);
                                  setJ1CasiersMap((prev) => ({ ...prev, [p.code]: val }));
                                }}
                                className="w-14 text-center text-xs font-mono font-extrabold border border-indigo-300 rounded-lg py-1 bg-white"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="rounded-2xl border border-zinc-200 bg-white divide-y divide-zinc-100 overflow-hidden shadow-2xs max-h-[52vh] overflow-y-auto">
                  {products.map((p) => {
                    const pack =
                      p.packaging_qty && p.packaging_qty > 1 ? p.packaging_qty : 12;
                    const currentStock = truckStockMap[p.code] || 0;
                    const requestedCasiers = j1CasiersMap[p.code] || 0;

                    return (
                      <div
                        key={p.id}
                        className={`p-3 flex items-center justify-between gap-2 ${
                          requestedCasiers > 0 ? "bg-indigo-50/40" : ""
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-zinc-900 truncate">
                            <span className="font-mono text-indigo-700">{p.code}</span>{" "}
                            {p.designation}
                          </p>
                          <p className="text-[11px] text-zinc-500 font-mono mt-0.5">
                            {isAr ? "المتبقي بالشاحنة:" : "Reste camion:"}{" "}
                            <b>{currentStock}U</b> | Colisage: {pack}U
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setJ1CasiersMap((prev) => ({
                                ...prev,
                                [p.code]: Math.max(0, (prev[p.code] || 0) - 1),
                              }))
                            }
                            className="h-7 w-7 rounded-lg border border-zinc-300 bg-white text-xs font-bold cursor-pointer"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min={0}
                            value={requestedCasiers || ""}
                            placeholder="0"
                            onChange={(e) => {
                              const val = Math.max(
                                0,
                                parseInt(e.target.value || "0", 10) || 0
                              );
                              setJ1CasiersMap((prev) => ({ ...prev, [p.code]: val }));
                            }}
                            className="w-14 text-center text-xs font-mono font-extrabold border border-indigo-300 rounded-lg py-1 bg-white"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setJ1CasiersMap((prev) => ({
                                ...prev,
                                [p.code]: (prev[p.code] || 0) + 1,
                              }))
                            }
                            className="h-7 w-7 rounded-lg border border-zinc-300 bg-white text-xs font-bold cursor-pointer"
                          >
                            +
                          </button>
                          <span className="text-[10px] font-bold text-zinc-500 w-8">
                            {isAr ? "صندوق" : "Cas."}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <Button
                type="button"
                disabled={sendingJ1}
                onClick={handleSendJ1ToDepot}
                className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs py-3 flex items-center justify-center gap-2 shadow-md cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>
                  {sendingJ1
                    ? isAr
                      ? "جاري الإرسال للمستودع..."
                      : "Envoi en cours..."
                    : isAr
                    ? `إرسال طلبية شحن الغد للمستودع (${j1Summary.totalCasiers} صندوق)`
                    : `Envoyer Demande J+1 au Magasinier (${j1Summary.totalCasiers} cas.)`}
                </span>
              </Button>
            </div>
          )}
        </div>
      </main>

      {/* Client Selection Modal */}
      <Dialog open={showClientModal} onOpenChange={setShowClientModal}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("searchClient")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="relative">
              <Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <Input
                placeholder={t("searchPlaceholder")}
                className="pl-8"
                onChange={(e) => {
                  const q = e.target.value.toLowerCase();
                  setLoadingClients(true);
                  getClientsByAgency(
                    agency?.code || agency?.name || agency?.id,
                    seller?.seller_code
                  )
                    .then((all) => {
                      const filtered = all.filter(
                        (c) =>
                          c.name.toLowerCase().includes(q) ||
                          c.code.toLowerCase().includes(q)
                      );
                      setClients(filtered);
                    })
                    .finally(() => setLoadingClients(false));
                }}
              />
            </div>
            <div className="max-h-60 space-y-1 overflow-auto">
              {loadingClients ? (
                <p className="py-4 text-center text-xs text-zinc-500">
                  {t("loading")}
                </p>
              ) : clients.length === 0 ? (
                <p className="py-4 text-center text-xs text-zinc-500">
                  {t("noClientFound")}
                </p>
              ) : (
                clients.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelectClient(c)}
                    className="flex w-full items-center justify-between rounded-lg border border-zinc-200 bg-white px-3 py-2 text-right hover:bg-sky-50"
                  >
                    <p className="text-sm font-bold text-zinc-900">
                      {c.code} {c.name}
                    </p>
                    <span className="text-xs text-zinc-400">{c.code}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Product Selection Modal */}
      <Dialog open={showProductModal} onOpenChange={setShowProductModal}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("product")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Input
              placeholder={isAr ? "بحث عن منتج..." : "Rechercher produit..."}
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              className="text-xs"
            />
            <div className="max-h-60 space-y-1 overflow-auto">
              {loadingProducts ? (
                <p className="py-4 text-center text-xs text-zinc-500">
                  {t("loading")}
                </p>
              ) : products.length === 0 ? (
                <p className="py-4 text-center text-xs text-zinc-500">
                  {t("noData")}
                </p>
              ) : (
                products
                  .filter((p) => {
                    const q = productSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      p.code.toLowerCase().includes(q) ||
                      p.designation.toLowerCase().includes(q)
                    );
                  })
                  .map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleAddProduct(p)}
                      className="flex w-full items-center justify-between rounded-lg border border-zinc-200 bg-white px-3 py-2 text-right hover:bg-sky-50"
                    >
                      <div>
                        <p className="text-sm font-bold text-zinc-900">
                          {p.code} {p.designation}
                        </p>
                        <p className="text-xs text-zinc-500">
                          PU: {formatAmount(p.pu)}
                        </p>
                      </div>
                      <Plus className="h-4 w-4 text-green-600" />
                    </button>
                  ))
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
