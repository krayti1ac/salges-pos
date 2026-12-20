"use client";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  UserPlus,
  Search,
  X,
  FileCheck2,
  ClipboardList,
  ArrowRightCircle,
} from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { useLanguage } from "@/lib/context/LanguageContext";
import { useSeller } from "@/lib/context/SellerContext";
import { createPreOrder, getPreOrders } from "@/lib/actions/operations";
import { getClientsByAgency, createQuickClient } from "@/lib/actions/clients";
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

  const [activeTab, setActiveTab] = useState<"new" | "list">("new");
  const [viewMode, toggleViewMode] = useViewMode("pre_orders", "cards");
  const [showClientModal, setShowClientModal] = useState(false);
  const [showProductModal, setShowProductModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [clients, setClients] = useState<ClientOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [savedPreOrders, setSavedPreOrders] = useState<SavedPreOrder[]>([]);

  const [loadingClients, setLoadingClients] = useState(false);
  const [loadingProducts, setLoadingProducts] = useState(false);

  const [selectedClient, setSelectedClient] = useState<ClientOption | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [notes, setNotes] = useState("");
  const [productSearch, setProductSearch] = useState("");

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
  }, []);

  const cartTotal = useMemo(
    () => cart.reduce((sum, line) => sum + line.total, 0),
    [cart]
  );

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

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]">
      <PdaHeader
        actions={
          activeTab === "list" ? (
            <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
          ) : undefined
        }
        bottomBar={
          <div className="max-w-lg mx-auto w-full px-3 py-1.5 grid grid-cols-2 gap-1.5">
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
              <span>{isAr ? "طلبية زبون جديدة" : "Nouvelle commande client"}</span>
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
                {isAr ? "سجل طلبيات الزبناء" : "Carnet Clients"} ({savedPreOrders.length})
              </span>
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
