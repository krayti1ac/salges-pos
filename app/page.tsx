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
} from "lucide-react";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import PdaHeader from "@/components/layout/PdaHeader";
import type { Translations } from "@/lib/i18n/translations";
import { APP_VERSION, APP_BUILD_NUMBER } from "@/lib/app-version";
import { getUserAuthorizedAgenciesList, getCurrentUsername } from "@/lib/user-agencies";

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
  { arLabel: "بيع مباشر BL", frLabel: "Vente Directe BL", href: "/sales/new?direct=1", icon: FileText, variant: "orangeSales", section: "sales", colSpan: 2 },
  { labelKey: "salesReview", href: "/sales/history", icon: FileText, variant: "orangeSales", section: "sales" },
  { labelKey: "creditSales", href: "/sales/credit", icon: CreditCard, variant: "orangeSales", section: "sales" },

  // Section: الجولة والعملاء
  { arLabel: "سجل الجولات", frLabel: "Journal des Trajets", href: "/clients/map", icon: MapPin, variant: "skyBlueClient", section: "clients", colSpan: 2 },
  { labelKey: "searchClient", href: "/clients", icon: Users, variant: "skyBlueClient", section: "clients" },
  { arLabel: "السكتور وأيام الزيارة", frLabel: "Secteurs & Jours de visite", href: "/sectors", icon: MapPin, variant: "tealStock", section: "clients", colSpan: 2 },

  // Section: الصندوق والتحصيل
  { arLabel: "تحصيل الكريدي", frLabel: "Recouvrement Crédits", href: "/caisse/collection", icon: CreditCard, variant: "skyBlueClient", section: "caisse" },
  { arLabel: "الخزينة المالية", frLabel: "Trésorerie & Caisse", href: "/caisse", icon: Wallet, variant: "tealStock", section: "caisse" },
  { arLabel: "سجل حركات الصندوق", frLabel: "Mouvements de Caisse", href: "/caisse/movements", icon: History, variant: "skyBlueClient", section: "caisse" },

  // Section: الستوك والجرد
  { arLabel: "الستوك الصباحي", frLabel: "Stock Matin (Chargement)", href: "/inventory/morning", icon: Package, variant: "tealStock", section: "stock" },
  { arLabel: "الستوك الحالي", frLabel: "Stock Actuel", href: "/inventory/current", icon: Package, variant: "tealStock", section: "stock" },
  { arLabel: "تفريغ الستوك", frLabel: "Déchargement Stock", href: "/inventory/unload", icon: ClipboardList, variant: "tealStock", section: "stock" },
  { arLabel: "حالة الصناديق (ممتلئة/فارغة)", frLabel: "État des Caisses (Plein/Vide)", href: "/crates", icon: Package, variant: "tealStock", section: "stock" },
  { labelKey: "transfersList", href: "/transfers", icon: ArrowLeftRight, variant: "brightOrangeTransfer", section: "stock" },
  { labelKey: "salesByProduct", href: "/sales/by-product", icon: BarChart3, variant: "tealStock", section: "stock" },

  // Section: التبديلات والتوالف
  { labelKey: "change", href: "/exchanges", icon: RefreshCw, variant: "darkRedExchange", section: "exchange", colSpan: 2 },
  { arLabel: "سجل الشونج", frLabel: "Historique Échanges", href: "/exchanges/history", icon: History, variant: "darkRedExchange", section: "exchange" },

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
  { arLabel: "سجل المصروفات", frLabel: "Historique Dépenses", href: "/expenses/history", icon: History, variant: "salmonExpenses", section: "caisse" },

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
  { key: "exchange", titleAr: "الشونج والمرتجعات", titleFr: "Échanges & Retours", icon: RefreshCw, headerClass: "bg-gradient-to-r from-[#b01607] to-[#961105] text-white" },
  { key: "orders", titleAr: "طلبيات الزبناء والتسليم", titleFr: "Commandes Clients & Livraison", icon: ClipboardList, headerClass: "bg-gradient-to-r from-slate-600 to-slate-700 text-white" },
  { key: "closing", titleAr: "إغلاق اليومية", titleFr: "Clôture Journalière", icon: BarChart3, headerClass: "bg-gradient-to-r from-emerald-700 via-teal-700 to-emerald-800 text-white" },
];

export default function DashboardPage() {
  const { isAuthenticated, seller, agency } = useSeller();
  const { language, t } = useLanguage();
  const isAr = language === "ar";
  const [openSection, setOpenSection] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  const username = getCurrentUsername();
  const authorizedAgencies = getUserAuthorizedAgenciesList(username);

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
                className={`min-h-12 px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-zinc-100 dark:border-zinc-800/60 ${sec.headerClass} cursor-pointer select-none`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <sec.icon className="w-5 h-5 shrink-0" />
                  <h3 className="text-sm font-extrabold leading-none truncate">                    {isAr ? sec.titleAr : sec.titleFr}
                  </h3>
                </div>
                <ChevronDown
                  className={`w-5 h-5 shrink-0 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
                />
              </div>
              {isOpen && (
                <div className="grid grid-cols-1 gap-2 p-2 animate-in fade-in zoom-in-95 duration-150">
                  {items.map((item) => {
                    const label = item.labelKey ? t(item.labelKey) : isAr ? item.arLabel : item.frLabel;
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.labelKey ?? item.href}
                        href={item.href}
                        prefetch={true}
                        className={`flex h-12 w-full items-center justify-center gap-2 rounded-xl px-3 font-bold text-sm leading-none text-center transition-all duration-100 select-none shadow-sm border border-white/20 hover:brightness-110 active:scale-[0.98] ${sec.headerClass}`}
                      >
                        <Icon className="h-4 w-4 shrink-0 opacity-95" />
                        <span className="min-w-0 truncate">{label}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>
          );
        }        )}

        <div className="rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 px-3.5 py-3 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200 truncate">
                SALGES — {seller?.full_name || "-"}
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                رمز المستخدم: #{seller?.seller_code} — الوكالة الحالية: {agency?.name || "-"}
              </p>
            </div>
            <span className="shrink-0 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 px-2.5 py-1 text-[10px] font-extrabold text-[#0059b3] dark:text-sky-300 font-mono">
              SALGES Mobile v{APP_VERSION}
            </span>
          </div>
          {authorizedAgencies.length > 0 && (
            <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/50">
              <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                الوكالات المصرحة (من شاشة الدخول)
              </p>
              <div className="grid grid-cols-1 gap-1">
                {authorizedAgencies.map((raw) => {
                  const sep = raw.indexOf(":");
                  const code = sep === -1 ? raw : raw.slice(0, sep);
                  const name = sep === -1 ? "" : raw.slice(sep + 1);
                  return (
                    <Link
                      key={code}
                      href="/clients"
                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/60 dark:bg-slate-800/60 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors"
                    >
                      <span className="flex items-center gap-1">
                        <span className="font-mono text-[10px]">{code}</span>: {name}
                      </span>
                      <span className="text-[9px] text-sky-600 dark:text-sky-400">حسابات {name || code}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
