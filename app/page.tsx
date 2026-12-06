"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ShoppingCart,
  FileText,
  Truck,
  RotateCcw,
  History,
  Package,
  RefreshCw,
  Users,
  UserPlus,
  MapPin,
  Wallet,
  ArrowLeftRight,
  Receipt,
  BarChart3,
  ClipboardList,
  Sparkles,
  ChevronDown,
  CreditCard,
  Wifi,
  WifiOff,
  CloudUpload,
} from "lucide-react";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import PdaHeader from "@/components/layout/PdaHeader";
import type { Translations } from "@/lib/i18n/translations";
import { APP_VERSION } from "@/lib/app-version";
import {
  syncPendingSales,
  initializeOfflineData,
  subscribeToSyncStatus,
  getSyncStatus,
  type SyncStatus,
} from "@/lib/offline/syncManager";

type TranslationKey = keyof Translations;

interface MenuItem {
  labelKey?: TranslationKey;
  arLabel?: string;
  frLabel?: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  variant:
    | "grayTop"
    | "grayDelivery"
    | "orangeSales"
    | "silverReturns"
    | "tealStock"
    | "darkRedExchange"
    | "skyBlueClient"
    | "brightOrangeTransfer"
    | "salmonExpenses"
    | "lightGrayLoading";
  colSpan?: 1 | 2;
  section: string;
}

interface SectionDef {
  key: string;
  titleAr: string;
  titleFr: string;
  icon: React.ComponentType<{ className?: string }>;
}

const menuItems: MenuItem[] = [
  // Section: المبيعات
  { arLabel: "اختيار الزبون (CLI)", frLabel: "Choisir Client (CLI)", href: "/sales/new", icon: Users, variant: "orangeSales", section: "sales" },
  { arLabel: "بيع مباشر BL", frLabel: "Vente Directe BL", href: "/sales/new?direct=1", icon: FileText, variant: "orangeSales", section: "sales" },
  { labelKey: "salesReview", href: "/sales/history", icon: FileText, variant: "orangeSales", section: "sales" },
  { labelKey: "creditSales", href: "/sales/credit", icon: CreditCard, variant: "orangeSales", section: "sales" },

  // Section: الجولة والعملاء
  { arLabel: "جولة اليوم والتوجيه الميداني (GPS)", frLabel: "Tournée du jour & Navigation (GPS)", href: "/clients?filter=TODAY", icon: MapPin, variant: "tealStock", section: "clients", colSpan: 2 },
  { arLabel: "خريطة مواقع الزبناء", frLabel: "Carte des Clients", href: "/clients/map", icon: MapPin, variant: "skyBlueClient", section: "clients", colSpan: 2 },
  { labelKey: "searchClient", href: "/clients", icon: Users, variant: "skyBlueClient", section: "clients" },
  { labelKey: "addClient", href: "/clients/new", icon: UserPlus, variant: "skyBlueClient", section: "clients" },
  { arLabel: "السكتور وأيام الزيارة", frLabel: "Secteurs & Jours de visite", href: "/sectors", icon: MapPin, variant: "tealStock", section: "clients", colSpan: 2 },

  // Section: الصندوق والتحصيل
  { arLabel: "تحصيل الكريدي", frLabel: "Recouvrement Crédits", href: "/caisse/collection", icon: CreditCard, variant: "skyBlueClient", section: "caisse" },
  { arLabel: "الخزينة المالية", frLabel: "Trésorerie & Caisse", href: "/caisse", icon: Wallet, variant: "tealStock", section: "caisse" },

  // Section: الستوك والجرد
  { arLabel: "الستوك الصباحي", frLabel: "Stock Matin (Chargement)", href: "/inventory/morning", icon: Package, variant: "tealStock", section: "stock" },
  { arLabel: "الستوك الحالي", frLabel: "Stock Actuel", href: "/inventory/current", icon: Package, variant: "tealStock", section: "stock" },
  { arLabel: "تفريغ الستوك", frLabel: "Déchargement Stock", href: "/inventory/unload", icon: ClipboardList, variant: "tealStock", section: "stock" },
  { arLabel: "حالة الصناديق (ممتلئة/فارغة)", frLabel: "État des Caisses (Plein/Vide)", href: "/crates", icon: Package, variant: "tealStock", section: "stock" },
  { labelKey: "transfersList", href: "/transfers", icon: ArrowLeftRight, variant: "brightOrangeTransfer", section: "stock" },

  // Section: التبديلات والتوالف
  { labelKey: "change", href: "/exchanges", icon: RefreshCw, variant: "darkRedExchange", section: "exchange", colSpan: 2 },

  // Section: تحضير الشحن المقبل (Chargement)
  { arLabel: "تحضير الشحن المقبل (طلب شحن)", frLabel: "Demande Chargement Prochain", href: "/chargement", icon: Truck, variant: "skyBlueClient", section: "chargement" },
  { arLabel: "سجل الشحن وما تم قبوله", frLabel: "Suivi & Quantités Acceptées", href: "/chargement?tab=history", icon: ClipboardList, variant: "tealStock", section: "chargement" },

  // Section: طلبيات الزبناء والتسليم (للزبناء فقط)
  { labelKey: "preOrders", href: "/sales/pre-orders", icon: ClipboardList, variant: "grayTop", section: "orders" },
  { labelKey: "ordersReview", href: "/orders/history", icon: History, variant: "grayTop", section: "orders" },
  { labelKey: "delivery", href: "/delivery", icon: Truck, variant: "grayDelivery", section: "orders", colSpan: 2 },

  // Section: المرتجعات
  { labelKey: "returns", href: "/returns/new", icon: RotateCcw, variant: "silverReturns", section: "returns" },
  { labelKey: "returnsReview", href: "/returns/history", icon: History, variant: "silverReturns", section: "returns" },

  // Section: المصروفات (تندرج تحت الخزينة المالية)
  { labelKey: "expenses", href: "/expenses", icon: Receipt, variant: "salmonExpenses", section: "caisse", colSpan: 2 },

  // Section: إغلاق اليومية
  { arLabel: "إغلاق اليومية والعمولة (Clôture Ticket Z)", frLabel: "Clôture Journalière & Prime (Ticket Z)", href: "/summary", icon: BarChart3, variant: "lightGrayLoading", section: "closing", colSpan: 2 },
];

interface SectionDef {
  key: string;
  titleAr: string;
  titleFr: string;
  icon: React.ComponentType<{ className?: string }>;
  headerClass: string;
}

const sections: SectionDef[] = [
  { key: "sales", titleAr: "المبيعات", titleFr: "Ventes", icon: ShoppingCart, headerClass: "bg-gradient-to-r from-[#f27a00] to-[#d96200] text-white" },
  { key: "clients", titleAr: "الجولة والعملاء", titleFr: "Tournée & Clients", icon: Users, headerClass: "bg-gradient-to-r from-indigo-600 to-violet-700 text-white" },
  { key: "caisse", titleAr: "الخزينة المالية والتحصيل", titleFr: "Trésorerie & Encaissement", icon: Wallet, headerClass: "bg-gradient-to-r from-[#0066cc] to-[#004c99] text-white" },
  { key: "stock", titleAr: "الستوك والجرد", titleFr: "Stock & Jard", icon: Package, headerClass: "bg-gradient-to-r from-[#0f8a8a] to-[#0a6b6b] text-white" },
  { key: "chargement", titleAr: "تحضير الشحن المقبل (Chargement)", titleFr: "Préparation Chargement", icon: Truck, headerClass: "bg-gradient-to-r from-indigo-700 to-blue-800 text-white" },
  { key: "exchange", titleAr: "الشونج", titleFr: "Échanges & Avaries", icon: RefreshCw, headerClass: "bg-gradient-to-r from-[#b01607] to-[#961105] text-white" },
  { key: "orders", titleAr: "طلبيات الزبناء والتسليم", titleFr: "Commandes Clients & Livraison", icon: ClipboardList, headerClass: "bg-gradient-to-r from-slate-600 to-slate-700 text-white" },
  { key: "returns", titleAr: "المرتجعات", titleFr: "Retours & Avoirs", icon: RotateCcw, headerClass: "bg-gradient-to-r from-white to-slate-100 dark:from-slate-800 dark:to-slate-900 text-slate-800 dark:text-slate-100" },
  { key: "closing", titleAr: "إغلاق اليومية", titleFr: "Clôture Journalière", icon: BarChart3, headerClass: "bg-gradient-to-r from-emerald-700 via-teal-700 to-emerald-800 text-white" },
];

const variantStyles: Record<MenuItem["variant"], string> = {
  grayTop: "bg-gradient-to-br from-slate-600 to-slate-700 text-white border border-slate-500/40 shadow-sm hover:brightness-105 active:scale-[0.98]",
  grayDelivery: "bg-gradient-to-r from-slate-700 via-slate-800 to-slate-700 text-white border border-slate-600/40 shadow-sm hover:brightness-105 active:scale-[0.98]",
  orangeSales: "bg-gradient-to-br from-[#f27a00] to-[#d96200] text-white border border-orange-300/30 shadow-md hover:brightness-105 active:scale-[0.98]",
  silverReturns: "bg-gradient-to-br from-white to-slate-100 dark:from-slate-800 dark:to-slate-900 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-[0.98]",
  tealStock: "bg-gradient-to-br from-[#0f8a8a] to-[#0a6b6b] text-white border border-teal-300/30 shadow-sm hover:brightness-105 active:scale-[0.98]",
  darkRedExchange: "bg-gradient-to-r from-[#b01607] via-[#961105] to-[#b01607] text-white border border-red-400/30 shadow-sm hover:brightness-105 active:scale-[0.98]",
  skyBlueClient: "bg-gradient-to-br from-[#0066cc] to-[#004c99] text-white border border-sky-300/30 shadow-sm hover:brightness-105 active:scale-[0.98]",
  brightOrangeTransfer: "bg-gradient-to-br from-[#ea580c] to-[#c2410c] text-white border border-orange-300/30 shadow-sm hover:brightness-105 active:scale-[0.98]",
  salmonExpenses: "bg-gradient-to-br from-[#e11d48] to-[#be123c] text-white border border-rose-300/30 shadow-sm hover:brightness-105 active:scale-[0.98]",
  lightGrayLoading: "bg-gradient-to-r from-emerald-700 via-teal-700 to-emerald-800 text-white border border-emerald-400/30 shadow-md hover:brightness-105 active:scale-[0.98]",
};

export default function DashboardPage() {
  const { isAuthenticated, seller, agency } = useSeller();
  const { language, t } = useLanguage();
  const isAr = language === "ar";
  const [openSection, setOpenSection] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() => getSyncStatus());

  const runFullDatabaseSync = useCallback(
    async (silent = false) => {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        if (!silent) {
          toast.warning(
            isAr
              ? "لا يوجد اتصال بالإنترنت — ستتم المزامنة تلقائياً فور توفر الشبكة"
              : "Hors ligne — synchronisation automatique dès le retour du réseau"
          );
        }
        return;
      }
      setSyncingAll(true);
      try {
        const res = await syncPendingSales();
        if (seller?.id && agency?.id) {
          await initializeOfflineData(seller.id, agency.id);
        }
        const ownerCode = seller?.seller_code || "";
        await Promise.allSettled([
          fetch("/api/sync-clients", { cache: "no-store" }),
          ownerCode
            ? fetch(`/api/sync-sectors?ownerCode=${encodeURIComponent(ownerCode)}`, {
                cache: "no-store",
              })
            : Promise.resolve(),
        ]);
        if (!silent) {
          if (res.failed > 0) {
            toast.warning(
              isAr
                ? `تمت المزامنة مع ${res.failed} عملية معلّقة`
                : `Synchronisé avec ${res.failed} erreur(s)`
            );
          } else {
            toast.success(
              isAr
                ? "تمت مزامنة جميع البيانات مع قاعدة البيانات بنجاح ✓"
                : "Toutes les données sont synchronisées avec la base ✓"
            );
          }
        }
      } catch {
        if (!silent) {
          toast.error(
            isAr ? "تعذر إتمام المزامنة، حاول مجدداً" : "Échec de la synchronisation"
          );
        }
      } finally {
        setSyncingAll(false);
      }
    },
    [seller?.id, seller?.seller_code, agency?.id, isAr]
  );

  useEffect(() => {
    const unsub = subscribeToSyncStatus(setSyncStatus);
    return unsub;
  }, []);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void runFullDatabaseSync(true);
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [runFullDatabaseSync]);

  if (!isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-[#e6ecf2] to-[#d5dfe8] dark:from-[#090d16] dark:to-[#0f172a]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#0059b3] dark:border-sky-400" />
      </div>
    );
  }

  const itemsBySection = new Map<string, MenuItem[]>();
  menuItems.forEach((it) => {
    const list = itemsBySection.get(it.section) ?? [];
    list.push(it);
    itemsBySection.set(it.section, list);
  });

  const toggleSection = (key: string) => {
    setOpenSection((prev) => (prev === key ? null : key));
  };

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-[#e6ecf2] to-[#d5dfe8] dark:from-[#090d16] dark:to-[#0f172a]">
      <PdaHeader />
      <main dir={isAr ? "rtl" : "ltr"} className="flex-1 px-3 py-2 max-w-md mx-auto w-full space-y-2 pb-6">
        {sections.map((sec) => {
          const items = itemsBySection.get(sec.key) ?? [];
          if (items.length === 0) return null;
          const isOpen = openSection === sec.key;
          return (
            <section key={sec.key} className="rounded-2xl border border-zinc-200 dark:border-zinc-800/60 bg-white dark:bg-zinc-900 shadow-xs overflow-hidden">
              <div
                onClick={() => toggleSection(sec.key)}
                className={`px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-zinc-100 dark:border-zinc-800/60 ${sec.headerClass} cursor-pointer select-none`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <sec.icon className="w-4 h-4 shrink-0" />
                  <h3 className="text-xs font-extrabold leading-none truncate">
                    {isAr ? sec.titleAr : sec.titleFr}
                  </h3>
                </div>
                <ChevronDown
                  className={`w-4 h-4 shrink-0 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
                />
              </div>
              {isOpen && (
                <div className="grid grid-cols-2 gap-1.5 p-2 animate-in fade-in zoom-in-95 duration-150">
                  {items.map((item) => {
                    const colSpan = item.colSpan === 2 ? "col-span-2" : "";
                    const label = item.labelKey ? t(item.labelKey) : isAr ? item.arLabel : item.frLabel;
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.labelKey ?? item.href}
                        href={item.href}
                        prefetch={true}
                        className={`flex items-center justify-center gap-2 rounded-xl px-2.5 py-2.5 font-bold text-[13px] leading-snug text-center transition-all duration-100 select-none ${colSpan} ${variantStyles[item.variant]}`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0 opacity-95" />
                        <span className="truncate">{label}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}

        {/* Full Database Sync Button + Auto-Sync Status */}
        <button
          type="button"
          onClick={() => void runFullDatabaseSync(false)}
          disabled={syncingAll || syncStatus.isSyncing}
          className={`w-full rounded-2xl px-3.5 py-3 shadow-sm border flex items-center justify-between gap-3 transition active:scale-[0.99] cursor-pointer disabled:opacity-70 ${
            isOnline
              ? "bg-gradient-to-r from-[#0059b3] to-[#0073e6] text-white border-sky-400/40"
              : "bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
                isOnline ? "bg-white/15" : "bg-amber-200/70 dark:bg-amber-900/60"
              }`}
            >
              {syncingAll || syncStatus.isSyncing ? (
                <RefreshCw className="w-5 h-5 animate-spin" />
              ) : (
                <CloudUpload className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0 text-start">
              <p className="text-xs font-extrabold leading-tight truncate">
                {syncingAll || syncStatus.isSyncing
                  ? isAr
                    ? "جاري مزامنة البيانات مع قاعدة البيانات..."
                    : "Synchronisation avec la base en cours..."
                  : isAr
                  ? "مزامنة البيانات"
                  : "Synchroniser les données"}
              </p>
              <p
                className={`text-[10px] mt-0.5 flex items-center gap-1 truncate ${
                  isOnline ? "text-sky-100" : "text-amber-700 dark:text-amber-300"
                }`}
              >
                {isOnline ? (
                  <>
                    <Wifi className="w-3 h-3 shrink-0" />
                    <span>
                      {isAr
                        ? "متصل — مزامنة تلقائية عند توفر الشبكة"
                        : "En ligne — sync auto active"}
                    </span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3 h-3 shrink-0" />
                    <span>
                      {isAr
                        ? "غير متصل — ستتم المزامنة تلقائياً عند توفر الشبكة"
                        : "Hors ligne — sync auto au retour réseau"}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>
          {syncStatus.pendingCount > 0 ? (
            <span className="shrink-0 rounded-full bg-rose-500 text-white px-2.5 py-0.5 text-[11px] font-extrabold font-mono">
              {syncStatus.pendingCount}
            </span>
          ) : (
            <RefreshCw
              className={`w-4 h-4 shrink-0 opacity-85 ${
                syncingAll || syncStatus.isSyncing ? "animate-spin" : ""
              }`}
            />
          )}
        </button>

        <div className="rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 px-3.5 py-2.5 shadow-xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#0059b3] dark:text-sky-400 shrink-0" />
              <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100 truncate">
                {seller?.full_name || "Vendeur Centrale Danone"}
              </p>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {agency?.name || "Depositaire Centrale Danone"} • Code #{seller?.seller_code}
            </p>
          </div>
          <span className="shrink-0 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 px-2.5 py-1 text-[10px] font-extrabold text-[#0059b3] dark:text-sky-300 font-mono">
            PDA v{APP_VERSION}
          </span>
        </div>
      </main>
    </div>
  );
}
