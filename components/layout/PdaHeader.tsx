"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import {
  WifiOff,
  RefreshCw,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  Scan,
  BarChart2,
  Landmark,
  Settings,
  Moon,
  Sun,
  Home,
} from "lucide-react";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { useTheme } from "@/lib/context/ThemeContext";
import { useRouter, usePathname } from "next/navigation";
import {
  getSyncStatus,
  subscribeToSyncStatus,
  syncPendingSales,
  initializeOfflineData,
} from "@/lib/offline/syncManager";
import { APP_VERSION, APP_BUILD_NUMBER } from "@/lib/app-version";

export default function PdaHeader() {
  const { seller, agency, logout } = useSeller();
  const { language, setLanguage, t } = useLanguage();
  const { isDark, toggleTheme } = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [syncing, setSyncing] = useState(false);
  const [showSellerMenu, setShowSellerMenu] = useState(false);
  const sellerMenuRef = useRef<HTMLDivElement | null>(null);
  const [syncStatus, setSyncStatus] = useState(getSyncStatus());

  useEffect(() => {
    if (!showSellerMenu) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (sellerMenuRef.current && !sellerMenuRef.current.contains(event.target as Node)) {
        setShowSellerMenu(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowSellerMenu(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [showSellerMenu]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    const unsub = subscribeToSyncStatus(setSyncStatus);
    return unsub;
  }, []);

  useEffect(() => {
    if (seller?.id && agency?.id) {
      void initializeOfflineData(seller.id, agency.id);
    }
  }, [seller?.id, agency?.id]);

  const handleSync = useCallback(async () => {
    setSyncing(true);
    try {
      await syncPendingSales();
    } finally {
      setSyncing(false);
    }
  }, []);

  const handleLogout = () => {
    logout();
    router.push("/login");
  };

  if (!seller) return null;

  const shortSellerCode = seller.seller_code.replace(/^V-/i, "");

  return (
    <header
      dir="ltr"
      className="sticky top-0 z-50 bg-gradient-to-r from-[#003d82] via-[#0052ab] to-[#0066cc] text-white border-b border-sky-400/30 px-3 py-2 shadow-md select-none"
    >
      <div className="max-w-md mx-auto w-full flex items-center justify-between gap-2">
        {/* Left: Home button + Seller Badge with dropdown menu */}
        <div ref={sellerMenuRef} className="flex items-center gap-1.5 relative">
          {pathname !== "/" && (
            <button
              type="button"
              onClick={() => router.push("/")}
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 text-white transition active:scale-95 cursor-pointer"
              title={language === "ar" ? "الرئيسية" : "Accueil"}
            >
              <Home className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowSellerMenu(!showSellerMenu)}
            className="flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 px-2.5 py-1 text-xs font-extrabold text-white transition cursor-pointer"
            title={seller.full_name}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isOnline ? "bg-emerald-400 shadow-[0_0_6px_#34d399]" : "bg-amber-400"
              }`}
            />
            <span className="font-mono">{shortSellerCode}</span>
          </button>

          {showSellerMenu && (
            <div className="absolute left-0 top-full z-50 mt-2 w-56 rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl py-1.5 animate-in fade-in zoom-in-95 duration-150">
              <div className="border-b border-slate-100 px-3.5 py-2.5 bg-slate-50/70">
                <p className="text-xs font-extrabold text-slate-900 truncate">
                  {seller.full_name}
                </p>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  {agency?.name || "SALGES Danone"} (#{shortSellerCode})
                </p>
                <p className="text-[10px] font-mono text-sky-700 mt-0.5">
                  v{APP_VERSION} • Build #{APP_BUILD_NUMBER}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowSellerMenu(false);
                  router.push("/settings");
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-sky-50 border-b border-slate-100 cursor-pointer"
              >
                <Settings className="h-4 w-4 text-sky-600" />
                {language === "ar" ? "الإعدادات (Configuration)" : "Configuration"}
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleSync();
                  setShowSellerMenu(false);
                }}
                disabled={syncing || !isOnline}
                className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-sky-50 border-b border-slate-100 disabled:opacity-50 cursor-pointer"
              >
                {syncing ? (
                  <RefreshCw className="h-4 w-4 animate-spin text-blue-600" />
                ) : !isOnline ? (
                  <WifiOff className="h-4 w-4 text-red-500" />
                ) : syncStatus.pendingCount > 0 ? (
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                )}
                <span>
                  {language === "ar" ? "مزامنة البيانات" : "Synchroniser"}
                </span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-red-600 transition hover:bg-red-50 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                {t("logout")}
              </button>
            </div>
          )}
        </div>

        {/* Center: Segmented AR / FR Switcher + Theme Toggle */}
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-xl bg-black/20 p-0.5 border border-white/15">
            <button
              type="button"
              onClick={() => setLanguage("ar")}
              className={`px-2.5 py-0.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                language === "ar"
                  ? "bg-white text-[#004a99] shadow-2xs"
                  : "text-white/80 hover:text-white"
              }`}
            >
              AR
            </button>
            <button
              type="button"
              onClick={() => setLanguage("fr")}
              className={`px-2.5 py-0.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                language === "fr"
                  ? "bg-white text-[#004a99] shadow-2xs"
                  : "text-white/80 hover:text-white"
              }`}
            >
              FR
            </button>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white transition cursor-pointer"
            title={
              language === "ar"
                ? isDark
                  ? "الوضع النهاري"
                  : "الوضع الليلي"
                : isDark
                ? "Mode Jour"
                : "Mode Nuit"
            }
          >
            {isDark ? <Sun className="h-3.5 w-3.5 text-amber-300" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>

        {/* Right: Quick Action Shortcuts */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => router.push("/sales/new")}
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-xs transition active:scale-95 cursor-pointer"
            title={language === "ar" ? "بيع مباشر BL" : "Vente Directe BL"}
          >
            <Scan className="h-4 w-4 stroke-[2.5]" />
          </button>

          <button
            type="button"
            onClick={() => router.push("/summary")}
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500 hover:bg-rose-600 text-white shadow-xs transition active:scale-95 cursor-pointer"
            title={language === "ar" ? "إغلاق اليومية Ticket Z" : "Clôture Ticket Z"}
          >
            <BarChart2 className="h-4 w-4 stroke-[2.5]" />
          </button>

          <button
            type="button"
            onClick={() => router.push("/settings")}
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white shadow-xs transition active:scale-95 cursor-pointer"
            title={language === "ar" ? "الإعدادات" : "Configuration"}
          >
            <Landmark className="h-4 w-4 stroke-[2.2]" />
          </button>
        </div>
      </div>
    </header>
  );
}
