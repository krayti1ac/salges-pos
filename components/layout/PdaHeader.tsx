"use client";

import React, { useEffect, useState, useCallback, useRef, useMemo } from "react";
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
  ArrowLeft,
  MapPin,
  CloudUpload,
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
  getRecentErrors,
} from "@/lib/offline/syncManager";
import { APP_VERSION, APP_BUILD_NUMBER } from "@/lib/app-version";
import { resolvePosHeaderMeta } from "@/lib/pos-header-meta";
import { toast } from "sonner";
import { getNearbyClients } from "@/lib/actions/clients";
import type { OfflineSyncError } from "@/lib/offline/db";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const POS_HEADER_ICON_BTN_CLASS =
  "flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 border border-white/15 text-white transition active:scale-95 disabled:opacity-50 cursor-pointer";

export const POS_HEADER_PILL_BTN_CLASS =
  "inline-flex h-9 items-center gap-1 rounded-xl bg-white text-[#004a99] hover:bg-sky-50 px-3 text-xs font-extrabold shadow-2xs transition active:scale-95 disabled:opacity-50 cursor-pointer";

export interface PdaHeaderProps {
  title?: string;
  subtitle?: string | null;
  code?: string | null;
  onBack?: () => void;
  backHref?: string;
  actions?: React.ReactNode;
  bottomBar?: React.ReactNode;
  maxWidthClass?: string;
}

export default function PdaHeader({
  title,
  subtitle,
  code,
  onBack,
  backHref,
  actions,
  bottomBar,
  maxWidthClass,
}: PdaHeaderProps = {}) {
  const { seller, agency, logout } = useSeller();
  const { language, setLanguage, t } = useLanguage();
  const { isDark, toggleTheme } = useTheme();
  const router = useRouter();
  const pathname = usePathname() || "/";
  const isAr = language === "ar";
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [syncing, setSyncing] = useState(false);
  const [showSellerMenu, setShowSellerMenu] = useState(false);
  const sellerMenuRef = useRef<HTMLDivElement | null>(null);
  const [syncStatus, setSyncStatus] = useState(getSyncStatus());
  const [supabaseTooltip, setSupabaseTooltip] = useState<string>("");
  const [recentErrors, setRecentErrors] = useState<OfflineSyncError[]>([]);

  const refreshErrors = useCallback(async () => {
    try {
      const errors = await getRecentErrors(5);
      setRecentErrors(errors);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const updateTooltip = () => {
      const status = getSyncStatus();
      let base = "";
      if (status.supabaseConnected) {
        base = isAr ? "Supabase متصل ويعمل" : "Supabase connecté et fonctionne";
      } else if (!status.isOnline) {
        base = isAr ? "غير متصل بالإنترنت" : "Hors ligne";
      } else {
        base = isAr ? "Supabase غير متاح" : "Supabase indisponible";
      }
      let tooltip = base;
      if (status.sessionExpired) {
        tooltip += isAr ? " — الجلسة منتهية، يرجى إعادة الاتصال" : " — Session expirée, reconnectez-vous";
      } else if (status.error) {
        tooltip += ` — ${status.error}`;
      } else if (recentErrors.length > 0) {
        tooltip += ` — ${recentErrors[0].message}`;
      }
      setSupabaseTooltip(tooltip);
    };
    updateTooltip();
    const unsub = subscribeToSyncStatus(updateTooltip);
    return unsub;
  }, [isAr, recentErrors]);

  useEffect(() => {
    if (syncStatus.error || syncStatus.sessionExpired) {
      void refreshErrors();
    }
  }, [syncStatus.error, syncStatus.sessionExpired, refreshErrors]);

  /* Auto-detection du client par GPS (bouton en haut de l'ecran principal) */
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyOpen, setNearbyOpen] = useState(false);
  const [nearbyList, setNearbyList] = useState<any[]>([]);

  const handleNearbyClient = useCallback(async () => {
    if (nearbyLoading) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error(
        isAr ? "الموقع الجغرافي غير مدعوم في هذا الجهاز" : "Geolocalisation non supportee"
      );
      return;
    }
    setNearbyLoading(true);
    try {
      const pos = await new Promise<any>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 10000,
        })
      );
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const results = await getNearbyClients({ lat, lng, radiusMeters: 100, limit: 3 });
      if (!results || results.length === 0) {
        toast.warning(
          isAr
            ? "لا يوجد زبون قريب من موقعك (خلال 100 متر)"
            : "Aucun client a proximite (moins de 100 m)"
        );
        return;
      }
      if (results.length === 1) {
        const c = results[0].client;
        toast.success(
          isAr ? "تم تحديد الزبون القريب تلقائياً" : "Client proche detecte automatiquement"
        );
        router.push("/sales/new?clientId=" + encodeURIComponent(c.id) + "&goCatalog=1");
        return;
      }
      setNearbyList(results);
      setNearbyOpen(true);
    } catch (err: any) {
      const code = err && err.code;
      toast.error(
        code === 1
          ? isAr
            ? "تم رفض إذن الموقع الجغرافي — فعّل GPS"
            : "Permission de geolocalisation refusee — activez le GPS"
          : isAr
          ? "تعذر الحصول على موقعك الحالي"
          : "Impossible d'obtenir votre position actuelle"
      );
    } finally {
      setNearbyLoading(false);
    }
  }, [nearbyLoading, isAr, router]);

  const isHomeScreen = pathname === "/" && !title && !onBack;

  const routeMeta = useMemo(
    () => resolvePosHeaderMeta(pathname, isAr),
    [pathname, isAr]
  );

  const effectiveTitle = title || routeMeta.title;
  const effectiveSubtitle =
    subtitle === null ? "" : subtitle !== undefined ? subtitle : routeMeta.subtitle;
  const effectiveCode =
    code === null ? "" : code !== undefined ? code : routeMeta.code;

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
    const triggerAutoSync = () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      void syncPendingSales();
      if (seller?.id && agency?.id) {
        void initializeOfflineData(seller.id, agency.id);
      }
    };
    const handleOnline = () => {
      setIsOnline(true);
      triggerAutoSync();
    };
    const handleOffline = () => setIsOnline(false);
    const handleVisibility = () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        triggerAutoSync();
      }
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibility);

    const navConn = (navigator as Navigator & { connection?: EventTarget }).connection;
    const handleConnChange = () => {
      if (navigator.onLine) {
        setIsOnline(true);
        triggerAutoSync();
      }
    };
    navConn?.addEventListener?.("change", handleConnChange);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
      navConn?.removeEventListener?.("change", handleConnChange);
    };
  }, [seller?.id, agency?.id]);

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
    setShowSellerMenu(false);
    logout();
    router.push("/login");
  };

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (backHref) {
      router.push(backHref);
      return;
    }
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    router.push("/");
  };

  const shortSellerCode = seller?.seller_code
    ? seller.seller_code.replace(/^V-/i, "")
    : "";

  // ==================================================================
  // HOME HEADER (preserved layout on '/')
  // ==================================================================
  if (isHomeScreen) {
    if (!seller) return null;

    return (
      <header
        dir="ltr"
        data-pos-unified-header="home"
        className="sticky top-0 z-50 shrink-0 print:hidden bg-gradient-to-r from-[#003d82] via-[#0052ab] to-[#0066cc] dark:from-[#0b1528] dark:via-[#0f2240] dark:to-[#132d54] text-white border-b border-sky-400/30 dark:border-sky-800/40 px-3 py-2 shadow-md select-none"
      >
        <div className="max-w-lg mx-auto w-full flex items-center justify-between gap-2">
          {/* Left: Seller Badge with dropdown menu */}
          <div ref={sellerMenuRef} className="flex items-center gap-1.5 relative">
            <button
              type="button"
              onClick={() => setShowSellerMenu(!showSellerMenu)}
              className="flex h-9 items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 px-2.5 text-xs font-extrabold text-white transition cursor-pointer"
              title={seller.full_name}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  syncStatus.sessionExpired || syncStatus.error
                    ? "bg-red-500 shadow-[0_0_6px_#ef4444] animate-pulse"
                    : syncStatus.supabaseConnected
                    ? "bg-emerald-400 shadow-[0_0_6px_#34d399]"
                    : "bg-amber-400"
                }`}
                title={supabaseTooltip}
              />
              <span className="font-mono">{shortSellerCode}</span>
            </button>

            {showSellerMenu && (
              <div className="absolute left-0 top-full z-50 mt-2 w-60 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl py-1.5 animate-in fade-in zoom-in-95 duration-150">
                <div className="border-b border-slate-100 dark:border-slate-800 px-3.5 py-2.5 bg-slate-50/80 dark:bg-slate-800/60">
                  <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100 truncate">
                    {seller.full_name}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {agency?.name || "SALGES Danone"} (#{shortSellerCode})
                  </p>
                  <p className="text-[10px] font-mono text-sky-700 dark:text-sky-400 mt-0.5">
                    v{APP_VERSION} • Build #{APP_BUILD_NUMBER}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    setShowSellerMenu(false);
                    if ("serviceWorker" in navigator) {
                      const registrations = await navigator.serviceWorker.getRegistrations();
                      for (const reg of registrations) {
                        await reg.unregister();
                      }
                    }
                    if ("caches" in window) {
                      const cacheNames = await caches.keys();
                      await Promise.all(cacheNames.map((name) => caches.delete(name)));
                    }
                    window.location.reload();
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-orange-600 dark:text-orange-400 transition hover:bg-orange-50 dark:hover:bg-orange-950/30 border-b border-slate-100 dark:border-slate-800 cursor-pointer"
                >
                  <RefreshCw className="h-4 w-4" />
                  {isAr ? "مسح الكاش وتحديث النسخة" : "Vider le cache et mettre à jour"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowSellerMenu(false);
                    router.push("/settings");
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 transition hover:bg-sky-50 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-800 cursor-pointer"
                >
                  <Settings className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  {isAr ? "الإعدادات (Configuration)" : "Configuration"}
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage(isAr ? "fr" : "ar")}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 transition hover:bg-sky-50 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-800 cursor-pointer"
                >
                  <span className="h-4 w-4 text-sky-600 dark:text-sky-400 font-extrabold">
                    {isAr ? "FR" : "AR"}
                  </span>
                  {isAr ? "تبديل اللغة" : "Changer la langue"}
                </button>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 transition hover:bg-sky-50 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-800 cursor-pointer"
                >
                  {isDark ? (
                    <Sun className="h-4 w-4 text-amber-500" />
                  ) : (
                    <Moon className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  )}
                  {isAr
                    ? isDark
                      ? "الوضع النهاري"
                      : "الوضع الليلي"
                    : isDark
                    ? "Mode Jour"
                    : "Mode Nuit"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleSync();
                    setShowSellerMenu(false);
                  }}
                  disabled={syncing || !syncStatus.isOnline || !syncStatus.supabaseConnected}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 transition hover:bg-sky-50 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  {syncing ? (
                    <RefreshCw className="h-4 w-4 animate-spin text-blue-600" />
                  ) : !syncStatus.isOnline ? (
                    <WifiOff className="h-4 w-4 text-red-500" />
                  ) : !syncStatus.supabaseConnected ? (
                    <AlertTriangle className="h-4 w-4 text-red-500" />
                  ) : syncStatus.pendingCount > 0 ? (
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  )}
                  <span>{isAr ? "مزامنة البيانات" : "Synchroniser"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-red-600 dark:text-red-400 transition hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  {t("logout")}
                </button>
              </div>
            )}
          </div>

          {/* Sync Cloud Icon - Only on home screen, next to seller badge */}
          <button
            type="button"
            onClick={() => void handleSync()}
            disabled={syncing || !isOnline || !syncStatus.supabaseConnected}
            className={`flex h-9 w-9 items-center justify-center rounded-xl transition active:scale-95 disabled:opacity-50 cursor-pointer ${
              syncing
                ? "bg-sky-500/85 animate-pulse"
                : !isOnline
                ? "bg-amber-500/85"
                : !syncStatus.supabaseConnected
                ? "bg-red-500/85"
                : syncStatus.pendingCount > 0
                ? "bg-amber-500/85"
                : "bg-emerald-500/85"
            }`}
            title={
              syncing
                ? isAr
                  ? "جاري المزامنة..."
                  : "Synchronisation en cours..."
                : !isOnline
                ? isAr
                  ? "غير متصل"
                  : "Hors ligne"
                : !syncStatus.supabaseConnected
                ? isAr
                  ? "Supabase غير متاح"
                  : "Supabase indisponible"
                : syncStatus.pendingCount > 0
                ? isAr
                  ? `معلق: ${syncStatus.pendingCount} عمليات`
                  : `En attente: ${syncStatus.pendingCount} opérations`
                : isAr
                ? "مزامنة مع قاعدة البيانات"
                : "Synchroniser avec la base"
            }
          >
            {syncing ? (
              <RefreshCw className="h-4 w-4 animate-spin text-white" />
            ) : (
              <CloudUpload className="h-4 w-4 text-white" />
            )}
          </button>

          {/* Right: Quick Action Shortcuts */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleNearbyClient}
              disabled={nearbyLoading}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500 hover:bg-sky-400 text-white shadow-xs transition active:scale-95 disabled:opacity-60 cursor-pointer"
              title={isAr ? "تحديد الزبون عبر GPS" : "Client via GPS"}
            >
              {nearbyLoading ? (
                <RefreshCw className="h-4 w-4 animate-spin stroke-[2.5]" />
              ) : (
                <MapPin className="h-4 w-4 stroke-[2.5]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => router.push("/sales/new?scanClient=1")}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-xs transition active:scale-95 cursor-pointer"
              title={isAr ? "بيع مباشر BL" : "Vente Directe BL"}
            >
              <Scan className="h-4 w-4 stroke-[2.5]" />
            </button>

            <button
              type="button"
              onClick={() => router.push("/summary")}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500 hover:bg-rose-600 text-white shadow-xs transition active:scale-95 cursor-pointer"
              title={isAr ? "إغلاق اليومية Ticket Z" : "Clôture Ticket Z"}
            >
              <BarChart2 className="h-4 w-4 stroke-[2.5]" />
            </button>

            <button
              type="button"
              onClick={() => router.push("/caisse")}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white shadow-xs transition active:scale-95 cursor-pointer"
              title={isAr ? "الخزينة المالية والتحصيل" : "Trésorerie & Recouvrement"}
            >
              <Landmark className="h-4 w-4 stroke-[2.2]" />
            </button>
          </div>
        </div>

        <Dialog open={nearbyOpen} onOpenChange={setNearbyOpen}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="text-base font-bold">
                {isAr ? "زبائن قريبون من موقعك" : "Clients a proximite"}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-2 max-h-[60vh] overflow-y-auto">
              {nearbyList.map((r: any, idx: number) => (
                <button
                  key={r.client.id}
                  type="button"
                  onClick={() => {
                    setNearbyOpen(false);
                    router.push(
                      "/sales/new?clientId=" + encodeURIComponent(r.client.id) + "&goCatalog=1"
                    );
                  }}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 flex items-center gap-3 text-start hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-[0.99] transition cursor-pointer"
                >
                  <div className="h-9 w-9 shrink-0 rounded-lg bg-sky-50 dark:bg-sky-950/60 flex items-center justify-center text-sky-600 dark:text-sky-400 font-bold">
                    {idx + 1}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">{r.client.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{r.client.code}</p>
                  </div>
                  <div className="text-sm font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                    {r.distance} {isAr ? "م" : "m"}
                  </div>
                </button>
              ))}
            </div>
          </DialogContent>
        </Dialog>
      </header>
    );
  }

  // ==================================================================
  // UNIFIED INNER FORM HEADER
  // ==================================================================
  return (
    <header
      dir="ltr"
      data-pos-unified-header="inner"
      className="sticky top-0 z-50 shrink-0 print:hidden bg-gradient-to-r from-[#003d82] via-[#0052ab] to-[#0066cc] dark:from-[#0b1528] dark:via-[#0f2240] dark:to-[#132d54] text-white border-b border-sky-400/30 dark:border-sky-800/40 shadow-md select-none"
    >
      <div
        className={`${maxWidthClass || "max-w-lg"} mx-auto w-full px-3 py-2 flex items-center justify-between gap-2`}
      >
        {/* Left: Back Button + Form Title & Subtitle */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={handleBack}
            className={POS_HEADER_ICON_BTN_CLASS}
            title={isAr ? "رجوع" : "Retour"}
            aria-label={isAr ? "رجوع" : "Retour"}
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div className="min-w-0 flex-1 text-left">
            <div className="flex items-center gap-1.5 min-w-0">
              {effectiveCode && (
                <span className="hidden min-[360px]:inline-flex rounded-md bg-white/15 border border-white/20 px-1.5 py-0.5 text-[9px] font-black tracking-wider text-sky-100 shrink-0">
                  {effectiveCode}
                </span>
              )}
              <h1
                dir={isAr ? "rtl" : "ltr"}
                className="text-[13px] sm:text-sm font-extrabold leading-tight text-white truncate"
              >
                {effectiveTitle}
              </h1>
            </div>
            {effectiveSubtitle && (
              <p
                dir={isAr ? "rtl" : "ltr"}
                className="text-[10px] text-sky-100/85 leading-tight truncate mt-0.5"
              >
                {effectiveSubtitle}
              </p>
            )}
          </div>
        </div>

        {/* Right: Contextual Screen Actions + Seller/Sync Status Pill */}
        <div className="flex items-center gap-1.5 shrink-0">
          {actions}

           {seller && (
             <div ref={sellerMenuRef} className="relative">
               <button
                 type="button"
                 onClick={() => setShowSellerMenu(!showSellerMenu)}
                 className="flex h-9 items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 px-2.5 text-xs font-extrabold text-white transition cursor-pointer"
                 title={`${seller.full_name} — ${supabaseTooltip}`}
               >
                 {syncing ? (
                   <RefreshCw className="h-3 w-3 animate-spin text-sky-200 shrink-0" />
                 ) : (
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      syncStatus.sessionExpired || syncStatus.error
                        ? "bg-red-500 shadow-[0_0_6px_#ef4444] animate-pulse"
                        : !syncStatus.isOnline || syncStatus.pendingCount > 0 || !syncStatus.supabaseConnected
                        ? "bg-amber-400 shadow-[0_0_6px_#fbbf24]"
                        : "bg-emerald-400 shadow-[0_0_6px_#34d399]"
                    }`}
                    title={supabaseTooltip}
                  />
                 )}
                 <span className="font-mono text-[11px]">{shortSellerCode}</span>
                 {syncStatus.pendingCount > 0 && (
                   <span className="rounded-full bg-amber-400 text-slate-950 px-1 text-[9px] font-black leading-tight">
                     {syncStatus.pendingCount}
                   </span>
                 )}
               </button>

              {showSellerMenu && (
                <div className="absolute right-0 top-full z-50 mt-2 w-60 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl py-1.5 animate-in fade-in zoom-in-95 duration-150">
                  <div className="border-b border-slate-100 dark:border-slate-800 px-3.5 py-2.5 bg-slate-50/80 dark:bg-slate-800/60">
                    <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100 truncate">
                      {seller.full_name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {agency?.name || "SALGES Danone"} (#{shortSellerCode})
                    </p>
                    <p className="text-[10px] font-mono text-sky-700 dark:text-sky-400 mt-0.5">
                      v{APP_VERSION} • Build #{APP_BUILD_NUMBER}
                    </p>
                    {(syncStatus.sessionExpired || syncStatus.error || recentErrors.length > 0) && (
                      <div className="mt-1.5 px-1 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/50 rounded-lg">
                        <p className="text-[9px] font-bold text-red-700 dark:text-red-400 leading-relaxed">
                          {syncStatus.sessionExpired
                            ? isAr
                              ? "الجلسة منتهية — أعد الاتصال بالمزامنة"
                              : "Session expirée — reconnectez-vous pour synchroniser"
                            : syncStatus.error
                            ? syncStatus.error
                            : recentErrors[0]?.message}
                        </p>
                        {syncStatus.sessionExpired && (
                          <button
                            type="button"
                            onClick={() => {
                              void syncPendingSales();
                              setShowSellerMenu(false);
                            }}
                            className="mt-1 w-full rounded-md bg-red-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-red-700 transition active:scale-95 cursor-pointer"
                          >
                            {isAr ? "إعادة الاتصال" : "Reconnecter"}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      setShowSellerMenu(false);
                      if ("serviceWorker" in navigator) {
                        const registrations = await navigator.serviceWorker.getRegistrations();
                        for (const reg of registrations) {
                          await reg.unregister();
                        }
                      }
                      if ("caches" in window) {
                        const cacheNames = await caches.keys();
                        await Promise.all(cacheNames.map((name) => caches.delete(name)));
                      }
                      window.location.reload();
                    }}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-orange-600 dark:text-orange-400 transition hover:bg-orange-50 dark:hover:bg-orange-950/30 border-b border-slate-100 dark:border-slate-800 cursor-pointer"
                  >
                    <RefreshCw className="h-4 w-4" />
                    {isAr ? "مسح الكاش وتحديث النسخة" : "Vider le cache et mettre à jour"}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowSellerMenu(false);
                      router.push("/");
                    }}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 transition hover:bg-sky-50 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-800 cursor-pointer"
                  >
                    <Home className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                    {isAr ? "الرئيسية (Accueil)" : "Accueil"}
                  </button>

                  {pathname !== "/sales/new" && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowSellerMenu(false);
                        router.push("/sales/new");
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 transition hover:bg-sky-50 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-800 cursor-pointer"
                    >
                      <Scan className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      {isAr ? "بيع مباشر BL" : "Vente Directe BL"}
                    </button>
                  )}

                  {pathname !== "/summary" && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowSellerMenu(false);
                        router.push("/summary");
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 transition hover:bg-sky-50 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-800 cursor-pointer"
                    >
                      <BarChart2 className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                      {isAr ? "إغلاق اليومية Ticket Z" : "Clôture Ticket Z"}
                    </button>
                  )}

                  {pathname !== "/settings" && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowSellerMenu(false);
                        router.push("/settings");
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 transition hover:bg-sky-50 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-800 cursor-pointer"
                    >
                      <Settings className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                      {isAr ? "الإعدادات (Configuration)" : "Configuration"}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setLanguage(isAr ? "fr" : "ar")}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 transition hover:bg-sky-50 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-800 cursor-pointer"
                  >
                    <span className="h-4 w-4 text-sky-600 dark:text-sky-400 font-extrabold">
                      {isAr ? "FR" : "AR"}
                    </span>
                    {isAr ? "تبديل اللغة" : "Changer la langue"}
                  </button>

                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 transition hover:bg-sky-50 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-800 cursor-pointer"
                  >
                    {isDark ? (
                      <Sun className="h-4 w-4 text-amber-500" />
                    ) : (
                      <Moon className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                    )}
                    {isAr
                      ? isDark
                        ? "الوضع النهاري"
                        : "الوضع الليلي"
                      : isDark
                      ? "Mode Jour"
                      : "Mode Nuit"}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      void handleSync();
                      setShowSellerMenu(false);
                    }}
                    disabled={syncing || !isOnline}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 transition hover:bg-sky-50 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-800 disabled:opacity-50 cursor-pointer"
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
                    <span>{isAr ? "مزامنة البيانات" : "Synchroniser"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-red-600 dark:text-red-400 transition hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    {t("logout")}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {bottomBar && (
        <div className="border-t border-white/15 bg-[#002b5c]/45 dark:bg-black/30">
          {bottomBar}
        </div>
      )}
    </header>
  );
}
