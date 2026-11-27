"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
}

const menuItems: MenuItem[] = [
  // Row 1: المبيعات المباشرة | مراجعة الفواتير (Top Priority for Speed)
  {
    labelKey: "directSales",
    href: "/sales/new",
    icon: ShoppingCart,
    variant: "orangeSales",
  },
  {
    labelKey: "salesReview",
    href: "/sales/history",
    icon: FileText,
    variant: "orangeSales",
  },

  // Row 2: جولة اليوم والتوجيه الميداني (Full Width)
  {
    arLabel: "جولة اليوم والتوجيه الميداني (GPS)",
    frLabel: "Tournée du jour & Navigation (GPS)",
    href: "/clients?filter=TODAY",
    icon: MapPin,
    variant: "tealStock",
    colSpan: 2,
  },

  // Row 3: بحث الزبون | إضافة زبون
  {
    labelKey: "searchClient",
    href: "/clients",
    icon: Users,
    variant: "skyBlueClient",
  },
  {
    labelKey: "addClient",
    href: "/clients/new",
    icon: UserPlus,
    variant: "skyBlueClient",
  },

  // Row 4: تحصيل الديون والصندوق (Full Width)
  {
    arLabel: "تحصيل الديون والصندوق (Quittance 58mm)",
    frLabel: "Encaissement & Recouvrement (Caisse)",
    href: "/caisse",
    icon: Wallet,
    variant: "skyBlueClient",
    colSpan: 2,
  },

  // Row 5: المخزون وجرد التفريغ | مخزون التبديلات
  {
    labelKey: "inventory",
    href: "/inventory",
    icon: Package,
    variant: "tealStock",
  },
  {
    labelKey: "stockChange",
    href: "/inventory/change",
    icon: RefreshCw,
    variant: "tealStock",
  },

  // Row 6: التبديلات والـ Avaries (Full Width)
  {
    labelKey: "change",
    href: "/exchanges",
    icon: RefreshCw,
    variant: "darkRedExchange",
    colSpan: 2,
  },

  // Row 7: الطلبيات المسبقة وحمولة الغد | مراجعة الطلبيات
  {
    labelKey: "preOrders",
    href: "/sales/pre-orders",
    icon: ClipboardList,
    variant: "grayTop",
  },
  {
    labelKey: "ordersReview",
    href: "/orders/history",
    icon: History,
    variant: "grayTop",
  },

  // Row 8: تسليم الطلبيات (Full Width)
  {
    labelKey: "delivery",
    href: "/delivery",
    icon: Truck,
    variant: "grayDelivery",
    colSpan: 2,
  },

  // Row 9: إرجاع | مراجعة الإرجاعات
  {
    labelKey: "returns",
    href: "/returns/new",
    icon: RotateCcw,
    variant: "silverReturns",
  },
  {
    labelKey: "returnsReview",
    href: "/returns/history",
    icon: History,
    variant: "silverReturns",
  },

  // Row 10: تحويلات السلع والإمداد | المصروفات وعداد الشاحنة
  {
    labelKey: "transfersList",
    href: "/transfers",
    icon: ArrowLeftRight,
    variant: "brightOrangeTransfer",
  },
  {
    labelKey: "expenses",
    href: "/expenses",
    icon: Receipt,
    variant: "salmonExpenses",
  },

  // Row 11: إغلاق اليومية والعمولة (Full Width)
  {
    arLabel: "إغلاق اليومية والعمولة (Clôture Ticket Z)",
    frLabel: "Clôture Journalière & Prime (Ticket Z)",
    href: "/summary",
    icon: BarChart3,
    variant: "lightGrayLoading",
    colSpan: 2,
  },
];

const variantStyles: Record<MenuItem["variant"], string> = {
  grayTop:
    "bg-gradient-to-br from-slate-600 to-slate-700 text-white border border-slate-500/40 shadow-sm hover:brightness-105 active:scale-[0.98]",
  grayDelivery:
    "bg-gradient-to-r from-slate-700 via-slate-800 to-slate-700 text-white border border-slate-600/40 shadow-sm hover:brightness-105 active:scale-[0.98]",
  orangeSales:
    "bg-gradient-to-br from-[#f27a00] to-[#d96200] text-white border border-orange-300/30 shadow-md hover:brightness-105 active:scale-[0.98]",
  silverReturns:
    "bg-gradient-to-br from-white to-slate-100 text-slate-800 border border-slate-300 shadow-2xs hover:bg-slate-50 active:scale-[0.98]",
  tealStock:
    "bg-gradient-to-br from-[#0f8a8a] to-[#0a6b6b] text-white border border-teal-300/30 shadow-sm hover:brightness-105 active:scale-[0.98]",
  darkRedExchange:
    "bg-gradient-to-r from-[#b01607] via-[#961105] to-[#b01607] text-white border border-red-400/30 shadow-sm hover:brightness-105 active:scale-[0.98]",
  skyBlueClient:
    "bg-gradient-to-br from-[#0066cc] to-[#004c99] text-white border border-sky-300/30 shadow-sm hover:brightness-105 active:scale-[0.98]",
  brightOrangeTransfer:
    "bg-gradient-to-br from-[#ea580c] to-[#c2410c] text-white border border-orange-300/30 shadow-sm hover:brightness-105 active:scale-[0.98]",
  salmonExpenses:
    "bg-gradient-to-br from-[#e11d48] to-[#be123c] text-white border border-rose-300/30 shadow-sm hover:brightness-105 active:scale-[0.98]",
  lightGrayLoading:
    "bg-gradient-to-r from-emerald-700 via-teal-700 to-emerald-800 text-white border border-emerald-400/30 shadow-md hover:brightness-105 active:scale-[0.98]",
};

export default function DashboardPage() {
  const { isAuthenticated, seller, agency } = useSeller();
  const { language, t } = useLanguage();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const isAr = language === "ar";

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (mounted && !isAuthenticated) {
      router.replace("/login");
    }
  }, [mounted, isAuthenticated, router]);

  // Pre-warm & prefetch all primary POS routes so clicking any button opens in <10ms
  useEffect(() => {
    if (!mounted || !isAuthenticated) return;
    const routesToPrefetch = [
      "/sales/new",
      "/clients",
      "/inventory",
      "/caisse",
      "/summary",
      "/exchanges",
      "/expenses",
      "/sales/pre-orders",
      "/sales/history",
      "/transfers",
      "/returns/new",
      "/delivery",
    ];
    routesToPrefetch.forEach((r) => {
      try {
        router.prefetch(r);
      } catch {}
    });
  }, [mounted, isAuthenticated, router]);

  if (!mounted || !isAuthenticated) {
    return (
      <div className="flex min-h-screen flex-col bg-[#e8edf2]">
        <div className="flex flex-1 items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-zinc-300 border-t-[#0059b3]" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-[#e6ecf2] to-[#d5dfe8]">
      <PdaHeader />
      <main
        dir={isAr ? "rtl" : "ltr"}
        className="flex-1 px-3 py-2.5 max-w-md mx-auto w-full space-y-2.5 pb-6"
      >
        {/* Top Seller Welcome & Agency Strip */}
        <div className="rounded-2xl bg-white/95 border border-slate-200/90 px-3.5 py-2.5 shadow-xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#0059b3] shrink-0" />
              <p className="text-xs font-extrabold text-slate-900 truncate">
                {seller?.full_name || "Vendeur Centrale Danone"}
              </p>
            </div>
            <p className="text-[11px] text-slate-500 truncate">
              {agency?.name || "Depositaire Centrale Danone"} • Code #{seller?.seller_code}
            </p>
          </div>
          <span className="shrink-0 rounded-xl bg-sky-50 border border-sky-200 px-2.5 py-1 text-[10px] font-extrabold text-[#0059b3] font-mono">
            PDA v{APP_VERSION}
          </span>
        </div>

        {/* Tactile Action Grid */}
        <div className="grid grid-cols-2 gap-2">
          {menuItems.map((item, idx) => {
            const colSpan = item.colSpan === 2 ? "col-span-2" : "";
            const label = item.labelKey
              ? t(item.labelKey)
              : isAr
              ? item.arLabel
              : item.frLabel;
            const Icon = item.icon;
            return (
              <Link
                key={item.labelKey ?? idx}
                href={item.href}
                prefetch={true}
                className={`flex items-center justify-center gap-2 rounded-2xl px-3 py-3.5 font-bold transition-all duration-100 select-none ${colSpan} ${variantStyles[item.variant]}`}
              >
                <Icon className="h-4 w-4 shrink-0 opacity-90" />
                <span className="truncate text-center text-[14px] leading-snug tracking-tight">
                  {label}
                </span>
              </Link>
            );
          })}
        </div>
      </main>
    </div>
  );
}
