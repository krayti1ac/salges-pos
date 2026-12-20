"use client";

const SELLER_STORAGE_KEY = "seller_session";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { X, Settings, Smartphone, User, Eye, EyeOff, Search, Check, ChevronDown, Sun, Moon } from "lucide-react";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { useTheme } from "@/lib/context/ThemeContext";
import { NoSavePasswordInput } from "@/components/common/NoSavePasswordInput";
import { getAuthorizedAgenciesForUser, authenticateSeller } from "@/lib/actions/clients";
import { safeLocalStorageSetItem } from '@/lib/safe-storage'
import { APP_VERSION, APP_BUILD_NUMBER, APP_VERSION_UPDATED_AT } from "@/lib/app-version";

interface AgencyOption {
  id: string;
  code: string;
  name: string;
  username: string;
}

const DEFAULT_DEVICE_ID = "f90e37894f10b642ve";

function formatAgencyLabel(agency: AgencyOption): string {
  const code = (agency.code || "").trim();
  const name = (agency.name || "").trim();
  if (!name || name.toLowerCase() === code.toLowerCase()) return code;
  if (name.toLowerCase().startsWith(code.toLowerCase() + ":")) return name;
  return `${code}:${name}`;
}

export default function LoginView() {
  const router = useRouter();
  const { login, isAuthenticated } = useSeller();
  const { language, setLanguage } = useLanguage();
  const { isDark, toggleTheme } = useTheme();
  const isAr = language === "ar";

  const [agencies, setAgencies] = useState<AgencyOption[]>([]);
  const [selectedAgency, setSelectedAgency] = useState<AgencyOption | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showAgencyModal, setShowAgencyModal] = useState(false);
  const [searchAgency, setSearchAgency] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [loadingAgencies, setLoadingAgencies] = useState(false);
  const [deviceId, setDeviceId] = useState(DEFAULT_DEVICE_ID);
  const [infoModalMessage, setInfoModalMessage] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const agencyReqSeqRef = useRef(0);

  useEffect(() => {
    setMounted(true);
    try {
      const savedDevId = localStorage.getItem("salges_pos_device_id");
      if (savedDevId) {
        setDeviceId(savedDevId);
      } else {
        safeLocalStorageSetItem("salges_pos_device_id", DEFAULT_DEVICE_ID);
      }
      // Reaching /login via proxy.ts means there is no valid seller_session cookie,
      // so do not auto-redirect based on stale localStorage (avoids /login <-> / loop).
      localStorage.removeItem(SELLER_STORAGE_KEY);
      sessionStorage.removeItem(SELLER_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  if (!mounted) {
    return null;
  }

  // Fetch authorized agencies specifically for a given username (matches YOCOM business logic)
  const syncAgenciesForUser = async (val: string) => {
    const reqId = ++agencyReqSeqRef.current;
    const clean = val.replace(/^dafouane\./i, "").trim();
    if (!clean) {
      setAgencies([]);
      setSelectedAgency(null);
      setLoadingAgencies(false);
      return;
    }

    setLoadingAgencies(true);
    try {
      const data = await getAuthorizedAgenciesForUser(clean);
      if (reqId !== agencyReqSeqRef.current) return;

      const byCode = new Map<string, AgencyOption>();
      for (const a of data) {
        const code = (a.code || "").trim();
        if (!code) continue;
        const key = code.toLowerCase();
        if (!byCode.has(key)) {
          byCode.set(key, {
            id: a.id,
            code,
            name: (a.name || "").trim(),
            username: code,
          });
        }
      }
      const mapped: AgencyOption[] = Array.from(byCode.values()).sort((a, b) =>
        a.code.localeCompare(b.code, undefined, { numeric: true, sensitivity: 'base' })
      );

      setAgencies(mapped);

      // Auto-select logic:
      // 1 agency -> auto-select immediately
      // >1 agencies -> keep previous only if still authorized, otherwise prompt explicit choice
      if (mapped.length === 1) {
        setSelectedAgency(mapped[0]);
      } else if (mapped.length > 1) {
        setSelectedAgency((prev) => {
          if (prev && mapped.some((m) => m.code.toLowerCase() === prev.code.toLowerCase())) return prev;
          return null;
        });
      } else {
        setSelectedAgency(null);
      }
    } catch {
      if (reqId !== agencyReqSeqRef.current) return;
      setAgencies([]);
      setSelectedAgency(null);
    } finally {
      if (reqId === agencyReqSeqRef.current) {
        setLoadingAgencies(false);
      }
    }
  };

  // Handle typing username
  const handleUsernameChange = (val: string) => {
    setUsername(val);
    setSelectedAgency(null);
    setError("");
    void syncAgenciesForUser(val);
  };

  const handleOpenAgencySelector = () => {
    const clean = username.replace(/^dafouane\./i, "").trim();
    if (!clean) {
      setError(
        isAr
          ? "يرجى إدخال رمز المستخدم أولاً لعرض الوكالات المصرح بها"
          : "Veuillez d'abord saisir le code utilisateur pour afficher ses agences"
      );
      return;
    }

    if (agencies.length === 0 && !loadingAgencies) {
      setError(
        isAr
          ? "لا توجد أي وكالة مصرحة لهذا المستخدم في النظام"
          : "Aucune agence autorisée pour cet utilisateur"
      );
      return;
    }

    setShowAgencyModal(true);
  };

  const handleAgencySelect = (agency: AgencyOption) => {
    setSelectedAgency(agency);
    setUsername((prev) => (prev.trim() ? prev : agency.code));
    setShowAgencyModal(false);
    setSearchAgency("");
    setError("");
  };

  const clearAgency = () => {
    setSelectedAgency(null);
  };

  const handleConnexion = async () => {
    const sellerCode = username.replace(/^dafouane\./i, "").trim();

    if (!sellerCode) {
      setError(
        isAr ? "يرجى ملء جميع الحقول المطلوبة" : "Veuillez remplir tous les champs"
      );
      return;
    }

    // Only auto-resolve when the user has exactly one authorized agency
    const targetAgency = selectedAgency || (agencies.length === 1 ? agencies[0] : null);

    if (!targetAgency) {
      if (agencies.length > 1) {
        setShowAgencyModal(true);
        setError(
          isAr
            ? "لديك أكثر من وكالة مصرحة — يرجى اختيار الوكالة"
            : "Plusieurs agences autorisées — veuillez choisir une agence"
        );
      } else {
        setError(
          isAr
            ? "يرجى اختيار الوكالة المخصصة لهذا المستخدم"
            : "Veuillez sélectionner l'agence assignée"
        );
      }
      return;
    }

    if (!password) {
      setError(
        isAr ? "يرجى ملء جميع الحقول المطلوبة" : "Veuillez remplir tous les champs"
      );
      return;
    }

    setLoading(true);
    setError("");

    try {
      const result = await authenticateSeller(sellerCode, password, {
        id: targetAgency.id,
        code: targetAgency.code,
        name: targetAgency.name,
      });

      if (!result) {
        setError(
          isAr
            ? "اسم المستخدم أو كلمة المرور غير صحيحة"
            : "Utilisateur ou mot de passe incorrect"
        );
        setLoading(false);
        return;
      }

      setSuccess(true);

      setTimeout(() => {
        login(
          {
            id: result.seller.id,
            full_name: result.seller.full_name,
            seller_code: result.seller.seller_code,
          },
          result.agency
        );
        window.location.assign("/");
      }, 450);
    } catch {
      setError(isAr ? "خطأ في الاتصال بالنظام" : "Erreur de connexion");
    } finally {
      setLoading(false);
    }
  };

  const handleCheckUpdate = async () => {
    try {
      const res = await fetch("/api/version", { cache: "no-store" });
      if (res.ok) {
        const remote = (await res.json()) as {
          version?: string;
          build?: number;
          updatedAt?: string;
        };
        if (
          remote?.version &&
          (remote.version !== APP_VERSION || Number(remote.build || 0) > APP_BUILD_NUMBER)
        ) {
          if (typeof window !== "undefined" && "caches" in window) {
            const keys = await caches.keys();
            await Promise.all(keys.map((k) => caches.delete(k)));
          }
          if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
            const reg = await navigator.serviceWorker.getRegistration();
            await reg?.update();
          }
          window.location.reload();
          return;
        }
      }
    } catch {
      // fallback to local version info modal
    }

    setInfoModalMessage(
      isAr
        ? `تطبيق SALGES Mobile v${APP_VERSION} (بناء #${APP_BUILD_NUMBER} • ${APP_VERSION_UPDATED_AT}) محدّث إلى آخر إصدار.`
        : `SALGES Mobile v${APP_VERSION} (Build #${APP_BUILD_NUMBER} • ${APP_VERSION_UPDATED_AT}) est à jour.`
    );
  };

  // Filter agencies for the modal
  const filteredAgencies = agencies.filter((a) => {
    if (!searchAgency.trim()) return true;
    const q = searchAgency.toLowerCase().trim();
    return (
      a.code.toLowerCase().includes(q) ||
      a.name.toLowerCase().includes(q)
    );
  });

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]">
      {/* Top App Bar */}
      <header dir="ltr" className="sticky top-0 z-20 flex items-center justify-between bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm px-4 py-3 shadow-2xs border-b border-slate-200/80 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <span
            className="text-base font-extrabold text-slate-900 dark:text-slate-100 font-mono"
            title={`Build #${APP_BUILD_NUMBER} • ${APP_VERSION_UPDATED_AT}`}
          >
            v{APP_VERSION}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Language Switcher */}
          <button
            type="button"
            onClick={() => setLanguage(isAr ? "fr" : "ar")}
            title={isAr ? "تبديل اللغة" : "Changer la langue"}
            className="flex h-9 px-2.5 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700 active:scale-95 transition cursor-pointer"
          >
            {isAr ? "FR" : "عربي"}
          </button>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            title={isAr ? (isDark ? "الوضع النهاري" : "الوضع الليلي") : (isDark ? "Mode Jour" : "Mode Nuit")}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700 active:scale-95 transition cursor-pointer"
          >
            {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-sky-700" />}
          </button>

          {/* Green Gear Settings Button -> Opens /settings */}
          <button
            type="button"
            onClick={() => router.push("/settings")}
            title={isAr ? "الإعدادات" : "Configuration"}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 active:scale-95 transition cursor-pointer"
          >
            <Settings className="h-4 w-4" />
          </button>

          {/* Device / Update Icon Button */}
          <button
            type="button"
            onClick={() => {
              void handleCheckUpdate();
            }}
            title={isAr ? "تحديث التطبيق" : "Mise à jour"}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition cursor-pointer"
          >
            <Smartphone className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Main Centered Login Content */}
      <main className="flex flex-1 flex-col items-center justify-between px-4 py-6 max-w-sm mx-auto w-full">
        {/* Top Icon + Form Card */}
        <div className="w-full flex flex-col items-center">
          {/* SALGES Gradient App Icon */}
          <div className="my-3 flex h-24 w-24 items-center justify-center rounded-3xl bg-gradient-to-br from-[#0052ab] via-[#0284c7] to-[#2563eb] text-white font-black text-lg tracking-tight shadow-md">
            SALGES
          </div>

          {/* Form Card with Clean Labeled Inputs */}
          <div
            onKeyDown={(e) => {
              if (e.key === "Enter" && !loading && !success) {
                e.preventDefault();
                void handleConnexion();
              }
            }}
            className="w-full rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-xs border border-slate-200/80 dark:border-slate-800 space-y-4"
          >
            {/* Utilisateur Input */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                {isAr ? "المستخدم" : "Utilisateur"}
              </label>
              <div dir="ltr" className="flex items-center gap-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-3.5 min-h-[46px] focus-within:border-sky-600 dark:focus-within:border-sky-400 focus-within:ring-2 focus-within:ring-sky-500/20 transition">
                <User className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
                <input
                  type="text"
                  name="salges_pos_agent_ref"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  data-lpignore="true"
                  data-1p-ignore="true"
                  data-bwignore="true"
                  data-form-type="other"
                  value={username}
                  onChange={(e) => handleUsernameChange(e.target.value)}
                  placeholder="315"
                  className="w-full bg-transparent text-sm font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none"
                />
              </div>
            </div>

            {/* Agence Selector */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                {isAr ? "الوكالة المخصصة" : "Agence"}
              </label>
              <button
                type="button"
                onClick={handleOpenAgencySelector}
                className="flex w-full items-center justify-between rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-3.5 min-h-[46px] text-sm transition hover:border-slate-400 dark:hover:border-slate-600 cursor-pointer text-start"
              >
                <span
                  className={`truncate ${
                    selectedAgency
                      ? "font-bold text-slate-900 dark:text-slate-100"
                      : !loadingAgencies && agencies.length > 1
                      ? "font-bold text-sky-700 dark:text-sky-400"
                      : "text-slate-400 dark:text-slate-500 font-normal"
                  }`}
                >
                  {selectedAgency
                    ? formatAgencyLabel(selectedAgency)
                    : loadingAgencies
                    ? isAr
                      ? "جاري جلب الوكالات المصرحة..."
                      : "Chargement des agences..."
                    : !username.trim()
                    ? isAr
                      ? "أدخل المستخدم لعرض وكالاته المصرحة"
                      : "Saisir d'abord l'utilisateur"
                    : agencies.length > 1
                    ? isAr
                      ? `اختر الوكالة (${agencies.length} وكالات مصرحة)`
                      : `Choisir l'agence (${agencies.length} autorisées)`
                    : isAr
                    ? "اختر الوكالة المصرحة"
                    : "Sélectionner une agence"}
                </span>
                <span className="flex items-center gap-1 shrink-0">
                  {agencies.length > 1 && (
                    <span className="rounded-full bg-sky-100 dark:bg-sky-950 px-2 py-0.5 text-[11px] font-extrabold text-sky-700 dark:text-sky-300">
                      {agencies.length}
                    </span>
                  )}
                  {selectedAgency && (
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        clearAgency();
                      }}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-700"
                    >
                      <X className="h-4 w-4" />
                    </span>
                  )}
                  {agencies.length > 1 && (
                    <ChevronDown className="h-4 w-4 text-slate-500" />
                  )}
                </span>
              </button>
            </div>

            {/* Mot de passe Input */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                {isAr ? "كلمة المرور" : "Mot de passe"}
              </label>
              <div dir="ltr" className="relative flex items-center rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-3.5 min-h-[46px] focus-within:border-sky-600 dark:focus-within:border-sky-400 focus-within:ring-2 focus-within:ring-sky-500/20 transition">
                <NoSavePasswordInput
                  name="salges_pos_access_key"
                  revealed={showPassword}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError("");
                  }}
                  placeholder="••••"
                  className="w-full bg-transparent pr-8 text-sm font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? (isAr ? "إخفاء كلمة المرور" : "Masquer le mot de passe") : (isAr ? "إظهار كلمة المرور" : "Afficher le mot de passe")}
                  className="absolute right-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showPassword ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <p className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-center text-xs font-semibold text-rose-700 dark:text-rose-300">
                {error}
              </p>
            )}

            {success && (
              <p className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-center text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                {isAr ? "تم تسجيل الدخول بنجاح..." : "Connexion réussie..."}
              </p>
            )}
          </div>

          {/* Primary Connexion Button */}
          <button
            type="button"
            onClick={handleConnexion}
            disabled={loading || success}
            className="mt-5 w-full rounded-xl bg-gradient-to-r from-[#0052ab] to-[#0284c7] py-3.5 text-sm font-bold text-white shadow-sm hover:brightness-105 active:scale-[0.99] disabled:opacity-60 transition cursor-pointer"
          >
            {loading
              ? isAr
                ? "جاري الاتصال..."
                : "Connexion..."
              : isAr
              ? "تسجيل الدخول (Connexion)"
              : "Connexion"}
          </button>
        </div>

        {/* Bottom Support, SALGES.COM, Device ID & Activation Button */}
        <div dir="ltr" className="mt-6 w-full border-t border-slate-200 dark:border-slate-800 pt-4 flex flex-col items-center space-y-1">
          <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">06.11.50.84.39</p>
          <p className="text-base font-extrabold tracking-wide text-[#0052ab] dark:text-sky-400">
            SALGES.COM
          </p>
          <p className="text-xs font-mono text-slate-600 dark:text-slate-400 pb-2">{deviceId}</p>

          <button
            type="button"
            onClick={() =>
              setInfoModalMessage(
                isAr
                  ? `تم إرسال طلب تفعيل الجهاز (${deviceId}) إلى خادم SALGES بنجاح.`
                  : `Demande d'activation envoyée pour l'appareil (${deviceId}) sur SALGES.COM.`
              )
            }
            className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-[0.99] py-2.5 text-xs font-bold text-[#0052ab] dark:text-sky-300 shadow-2xs transition cursor-pointer"
          >
            {isAr ? "طلب التفعيل (Demander l'activation)" : "Demander l'activation"}
          </button>
        </div>
      </main>

      {/* Agency Selection Modal */}
      {showAgencyModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => {
              setShowAgencyModal(false);
              setSearchAgency("");
            }}
          />
          <div className="relative z-10 w-full max-w-sm rounded-t-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-xl sm:rounded-2xl max-h-[82vh] flex flex-col">
            <div className="mb-3 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {isAr
                  ? `الوكالات المصرحة (${username.replace(/^dafouane\./i, "").trim()})`
                  : `Agences autorisées (${username.replace(/^dafouane\./i, "").trim()})`}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowAgencyModal(false);
                  setSearchAgency("");
                }}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Search Input inside modal */}
            <div className="relative mb-3 shrink-0">
              <Search className="absolute start-3 top-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchAgency}
                onChange={(e) => setSearchAgency(e.target.value)}
                placeholder={
                  isAr
                    ? "ابحث عن وكالة أو كود (مثال: 315)..."
                    : "Rechercher agence ou code (ex: 315)..."
                }
                autoFocus
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 ps-9 pe-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 transition"
              />
            </div>

            <div className="space-y-2 overflow-y-auto pe-1">
              {loadingAgencies ? (
                <p className="text-center text-sm text-slate-500 py-4">
                  {isAr ? "جاري التحميل..." : "Chargement..."}
                </p>
              ) : filteredAgencies.length === 0 ? (
                <p className="text-center text-sm text-slate-500 py-4">
                  {isAr ? "لا توجد نتائج مطابقة" : "Aucun résultat trouvé"}
                </p>
              ) : (
                filteredAgencies.map((agency) => {
                  const isSelected = selectedAgency?.id === agency.id;
                  return (
                    <button
                      key={agency.id}
                      type="button"
                      onClick={() => handleAgencySelect(agency)}
                      className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-sm transition cursor-pointer text-start ${
                        isSelected
                          ? "border-sky-500 bg-sky-50 dark:bg-sky-950/60"
                          : "border-slate-200 dark:border-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      }`}
                    >
                      <div className="flex flex-col">
                        <span className="font-bold text-slate-900 dark:text-slate-100">
                          {formatAgencyLabel(agency)}
                        </span>
                      </div>
                      {isSelected && (
                        <div className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-500 text-white shrink-0">
                          <Check className="h-3 w-3" />
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Info Modal (Activation / Version Check) */}
      {infoModalMessage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-6">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">SALGES.COM</h3>
            <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{infoModalMessage}</p>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setInfoModalMessage(null)}
                className="px-4 py-2 text-sm font-bold text-white bg-[#0052ab] hover:bg-[#003d82] rounded-xl cursor-pointer transition"
              >
                {isAr ? "موافق" : "Ok"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
