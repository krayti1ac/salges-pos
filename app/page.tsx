"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ShoppingCart,
  FileText,
  Truck,
  RotateCcw,
  History,
  Package,
  RefreshCw,
  Users,
  MapPin,
  Wallet,
  ArrowLeftRight,
  Receipt,
  BarChart3,
  ClipboardList,
  ChevronDown,
  CreditCard,
  ArrowUpRight,
} from "lucide-react";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import PdaHeader from "@/components/layout/PdaHeader";
import type { Translations } from "@/lib/i18n/translations";
import { APP_VERSION } from "@/lib/app-version";

type TranslationKey = keyof Translations;

interface MenuItem {
  labelKey?: TranslationKey;
  arLabel?: string;
  frLabel?: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  colSpan?: 1 | 2;
  section: string;
}

interface SectionDef {
  key: string;
  titleAr: string;
  titleFr: string;
  icon: React.ComponentType<{ className?: string }>;
  accentBorder: string;
  iconBoxClass: string;
  tileAccentClass: string;
}

const menuItems: MenuItem[] = [
  // Section: المبيعات
  { arLabel: "بيع مباشر BL", frLabel: "Vente Directe BL", href: "/sales/new?direct=1", icon: FileText, section: "sales", colSpan: 2 },
  { labelKey: "salesReview", href: "/sales/history", icon: History, section: "sales" },
  { labelKey: "creditSales", href: "/sales/credit", icon: CreditCard, section: "sales" },

  // Section: الجولة والعملاء
  { arLabel: "سجل الجولات", frLabel: "Journal des Trajets", href: "/clients/map", icon: MapPin, section: "clients", colSpan: 2 },
  { labelKey: "searchClient", href: "/clients", icon: Users, section: "clients" },
  { arLabel: "السكتور وأيام الزيارة", frLabel: "Secteurs & Jours de visite", href: "/sectors", icon: MapPin, section: "clients", colSpan: 2 },

  // Section: الصندوق والتحصيل والمصروفات
  { arLabel: "تحصيل الكريدي", frLabel: "Recouvrement Crédits", href: "/caisse/collection", icon: CreditCard, section: "caisse" },
  { arLabel: "الخزينة المالية", frLabel: "Trésorerie & Caisse", href: "/caisse", icon: Wallet, section: "caisse" },
  { arLabel: "سجل حركات الصندوق", frLabel: "Mouvements de Caisse", href: "/caisse/movements", icon: History, section: "caisse", colSpan: 2 },
  { labelKey: "expenses", href: "/expenses", icon: Receipt, section: "caisse" },
  { arLabel: "سجل المصروفات", frLabel: "Historique Dépenses", href: "/expenses/history", icon: History, section: "caisse" },

  // Section: الستوك والجرد
  { arLabel: "الستوك الصباحي", frLabel: "Stock Matin (Chargement)", href: "/inventory/morning", icon: Package, section: "stock" },
  { arLabel: "الستوك الحالي", frLabel: "Stock Actuel", href: "/inventory/current", icon: Package, section: "stock" },
  { arLabel: "تفريغ الستوك", frLabel: "Déchargement Stock", href: "/inventory/unload", icon: ClipboardList, section: "stock" },
  { arLabel: "حالة الصناديق (ممتلئة/فارغة)", frLabel: "État des Caisses (Plein/Vide)", href: "/crates", icon: Package, section: "stock" },
  { labelKey: "transfersList", href: "/transfers", icon: ArrowLeftRight, section: "stock" },
  { labelKey: "salesByProduct", href: "/sales/by-product", icon: BarChart3, section: "stock" },

  // Section: التبديلات والتوالف والمرتجعات
  { labelKey: "change", href: "/exchanges", icon: RefreshCw, section: "exchange", colSpan: 2 },
  { arLabel: "سجل الشونج", frLabel: "Historique Échanges", href: "/exchanges/history", icon: History, section: "exchange", colSpan: 2 },
  { labelKey: "returns", href: "/returns/new", icon: RotateCcw, section: "exchange" },
  { labelKey: "returnsReview", href: "/returns/history", icon: History, section: "exchange" },

  // Section: تحضير الشحن المقبل (Chargement)
  { arLabel: "تحضير الشحن المقبل (طلب شحن)", frLabel: "Demande Chargement Prochain", href: "/chargement", icon: Truck, section: "chargement", colSpan: 2 },
  { arLabel: "سجل الشحن وما تم قبوله", frLabel: "Suivi & Quantités Acceptées", href: "/chargement?tab=history", icon: ClipboardList, section: "chargement", colSpan: 2 },

  // Section: طلبيات الزبناء والتسليم
  { labelKey: "preOrders", href: "/sales/pre-orders", icon: ClipboardList, section: "orders" },
  { labelKey: "ordersReview", href: "/orders/history", icon: History, section: "orders" },
  { labelKey: "delivery", href: "/delivery", icon: Truck, section: "orders", colSpan: 2 },

  // Section: إغلاق اليومية
  { arLabel: "إغلاق اليومية والعمولة (Clôture Ticket Z)", frLabel: "Clôture Journalière & Prime (Ticket Z)", href: "/summary", icon: BarChart3, section: "closing", colSpan: 2 },
];

const sections: SectionDef[] = [
  {
    key: "sales",
    titleAr: "المبيعات",
    titleFr: "Ventes",
    icon: ShoppingCart,
    accentBorder: "border-s-amber-500",
    iconBoxClass: "bg-amber-50 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300",
    tileAccentClass: "text-amber-600 dark:text-amber-400",
  },
  {
    key: "clients",
    titleAr: "الجولة والعملاء",
    titleFr: "Tournée & Clients",
    icon: Users,
    accentBorder: "border-s-indigo-500",
    iconBoxClass: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300",
    tileAccentClass: "text-indigo-600 dark:text-indigo-400",
  },
  {
    key: "caisse",
    titleAr: "الخزينة المالية والتحصيل",
    titleFr: "Trésorerie & Encaissement",
    icon: Wallet,
    accentBorder: "border-s-sky-600",
    iconBoxClass: "bg-sky-50 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300",
    tileAccentClass: "text-sky-600 dark:text-sky-400",
  },
  {
    key: "stock",
    titleAr: "الستوك والجرد",
    titleFr: "Stock & Inventaire",
    icon: Package,
    accentBorder: "border-s-teal-600",
    iconBoxClass: "bg-teal-50 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300",
    tileAccentClass: "text-teal-600 dark:text-teal-400",
  },
  {
    key: "chargement",
    titleAr: "تحضير الشحن المقبل (Chargement)",
    titleFr: "Préparation Chargement",
    icon: Truck,
    accentBorder: "border-s-blue-600",
    iconBoxClass: "bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300",
    tileAccentClass: "text-blue-600 dark:text-blue-400",
  },
  {
    key: "exchange",
    titleAr: "الشونج والمرتجعات",
    titleFr: "Échanges & Retours",
    icon: RefreshCw,
    accentBorder: "border-s-rose-500",
    iconBoxClass: "bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300",
    tileAccentClass: "text-rose-600 dark:text-rose-400",
  },
  {
    key: "orders",
    titleAr: "طلبيات الزبناء والتسليم",
    titleFr: "Commandes Clients & Livraison",
    icon: ClipboardList,
    accentBorder: "border-s-slate-500",
    iconBoxClass: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
    tileAccentClass: "text-slate-600 dark:text-slate-300",
  },
  {
    key: "closing",
    titleAr: "إغلاق اليومية",
    titleFr: "Clôture Journalière",
    icon: BarChart3,
    accentBorder: "border-s-emerald-600",
    iconBoxClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300",
    tileAccentClass: "text-emerald-600 dark:text-emerald-400",
  },
];

export default function DashboardPage() {
  const { isAuthenticated, seller, agency } = useSeller();
  const { language, t } = useLanguage();
  const isAr = language === "ar";
  const [openSection, setOpenSection] = useState<string | null>(null);

  if (!isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f3f6fa] dark:bg-[#0b1120]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#0052ab] dark:border-sky-400" />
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
    <div className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]">
      <PdaHeader />
      <main dir={isAr ? "rtl" : "ltr"} className="flex-1 px-3 py-3 max-w-lg mx-auto w-full flex flex-col gap-3 pb-8">
        {/* Quick Daily Actions — 1-Tap Ergonomic Hero Strip */}
        <div className="flex flex-col gap-2">
          <Link
            href="/sales/new?direct=1"
            prefetch={true}
            className="flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-[#004a99] via-[#0059b3] to-[#0284c7] dark:from-[#123363] dark:via-[#15427d] dark:to-[#1d589c] px-4 py-3.5 text-white shadow-sm hover:brightness-105 active:scale-[0.99] transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/15 border border-white/20">
                <ShoppingCart className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-extrabold leading-tight">
                  {isAr ? "بيع مباشر (فاتورة BL)" : "Vente Directe (BL)"}
                </p>
                <p className="text-[11px] text-sky-100/90 mt-0.5 truncate">
                  {isAr ? "اختيار الزبون وإصدار الفاتورة بسرعة" : "Sélectionner un client et facturer"}
                </p>
              </div>
            </div>
            <ArrowUpRight className="h-5 w-5 shrink-0 opacity-85" />
          </Link>

          <div className="grid grid-cols-3 gap-2">
            <Link
              href="/clients"
              prefetch={true}
              className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 text-center shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800/80 active:scale-[0.98] transition"
            >
              <span className="flex size-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-300">
                <Users className="h-4 w-4" />
              </span>
              <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100 leading-tight">
                {isAr ? "الزبناء" : "Clients"}
              </span>
            </Link>

            <Link
              href="/inventory/current"
              prefetch={true}
              className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 text-center shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800/80 active:scale-[0.98] transition"
            >
              <span className="flex size-8 items-center justify-center rounded-xl bg-teal-50 text-teal-600 dark:bg-teal-950/70 dark:text-teal-300">
                <Package className="h-4 w-4" />
              </span>
              <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100 leading-tight">
                {isAr ? "الستوك الحالي" : "Stock Actuel"}
              </span>
            </Link>

            <Link
              href="/caisse/collection"
              prefetch={true}
              className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 text-center shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800/80 active:scale-[0.98] transition"
            >
              <span className="flex size-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-300">
                <Wallet className="h-4 w-4" />
              </span>
              <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100 leading-tight">
                {isAr ? "التحصيل" : "Recouvrement"}
              </span>
            </Link>
          </div>
        </div>

        {/* Organized Calm Menu Accordions */}
        <div className="flex flex-col gap-2">
          {sections.map((sec) => {
            const items = itemsBySection.get(sec.key) ?? [];
            if (items.length === 0) return null;
            const isOpen = openSection === sec.key;
            return (
              <section
                key={sec.key}
                className={`rounded-2xl border border-slate-200/90 dark:border-slate-800 border-s-4 ${sec.accentBorder} bg-white dark:bg-slate-900 shadow-2xs overflow-hidden transition-colors`}
              >
                <button
                  type="button"
                  onClick={() => toggleSection(sec.key)}
                  aria-expanded={isOpen}
                  className="w-full min-h-[52px] px-3.5 py-2.5 flex items-center justify-between gap-2.5 hover:bg-slate-50/80 dark:hover:bg-slate-800/50 cursor-pointer select-none transition text-start"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${sec.iconBoxClass}`}>
                      <sec.icon className="w-4 h-4" />
                    </span>
                    <h3 className="text-[13px] font-extrabold text-slate-900 dark:text-slate-100 leading-snug truncate">
                      {isAr ? sec.titleAr : sec.titleFr}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400">
                      {items.length}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 dark:text-slate-500 transition-transform duration-200 ${
                        isOpen ? "rotate-180 text-slate-700 dark:text-slate-200" : ""
                      }`}
                    />
                  </div>
                </button>

                {isOpen && (
                  <div className="grid grid-cols-2 gap-2 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/60 dark:bg-slate-950/40 p-2.5 animate-in fade-in zoom-in-95 duration-150">
                    {items.map((item) => {
                      const label = item.labelKey ? t(item.labelKey) : isAr ? item.arLabel : item.frLabel;
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.labelKey ?? item.href}
                          href={item.href}
                          prefetch={true}
                          className={`flex items-center gap-2.5 rounded-xl border border-slate-200/85 dark:border-slate-700/70 bg-white dark:bg-slate-900 px-3 py-2.5 min-h-[48px] text-start transition-all duration-100 select-none shadow-2xs hover:border-sky-300 dark:hover:border-sky-700 hover:bg-sky-50/40 dark:hover:bg-slate-800 active:scale-[0.98] ${
                            item.colSpan === 2 ? "col-span-2" : ""
                          }`}
                        >
                          <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 ${sec.tileAccentClass}`}>
                            <Icon className="h-4 w-4 shrink-0" />
                          </span>
                          <span className="min-w-0 text-xs font-bold text-slate-800 dark:text-slate-100 leading-snug">
                            {label}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>

        {/* Calm Seller & Version Footer */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 px-3.5 py-3 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">
                {seller?.full_name || "-"}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {isAr
                  ? `رمز البائع: #${seller?.seller_code || "-"} • الوكالة: ${agency?.name || "-"}`
                  : `Code: #${seller?.seller_code || "-"} • Agence: ${agency?.name || "-"}`}
              </p>
            </div>
            <span className="shrink-0 self-start sm:self-center rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 px-2.5 py-1 text-[10px] font-extrabold text-[#0052ab] dark:text-sky-300 font-mono">
              SALGES v{APP_VERSION}
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}
