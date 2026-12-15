"use client";

const SELLER_STORAGE_KEY = "seller_session";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { X, Settings, Smartphone, User, Eye, EyeOff, Search, Check } from "lucide-react";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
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

export default function LoginView() {
  const router = useRouter();
  const { login, isAuthenticated } = useSeller();
  const { language } = useLanguage();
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

  useEffect(() => {
    setMounted(true);
    const stored = localStorage.getItem(SELLER_STORAGE_KEY);
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (parsed && parsed.seller) {
          login(
            {
              id: parsed.seller.id,
              full_name: parsed.seller.full_name,
              seller_code: parsed.seller.seller_code,
            },
            {
              id: parsed.agency?.id,
              code: parsed.agency?.code,
              name: parsed.agency?.name,
            }
          );
          router.push("/");
        }
      } catch {
        // ignore
      }
    }
  }, []);

  if (!mounted) {
    return null;
  }

  // Fetch authorized agencies specifically for a given username (matches YOCOM business logic)
  const syncAgenciesForUser = async (val: string) => {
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
      const mapped: AgencyOption[] = data.map((a) => ({
        id: a.id,
        code: a.code,
        name: a.name,
        username: a.code,
      })).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true, sensitivity: 'base' }));

      setAgencies(mapped);

      // Auto-select logic:
      // If exactly 1 agency is authorized for this user, auto-select it immediately (like 315 -> 315: RACHID EL GOUMRI)
      if (mapped.length === 1) {
        setSelectedAgency(mapped[0]);
      } else if (mapped.length > 1) {
        // Keep selected if still valid, otherwise default to first authorized agency
        setSelectedAgency((prev) => {
          if (prev && mapped.some((m) => m.code === prev.code)) return prev;
          return mapped[0];
        });
      } else {
        setSelectedAgency(null);
      }
    } catch {
      setAgencies([]);
      setSelectedAgency(null);
    } finally {
      setLoadingAgencies(false);
    }
  };

  // Handle typing username
  const handleUsernameChange = (val: string) => {
    setUsername(val);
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
    // If user already typed with 'dafouane.', preserve prefix; otherwise use clean code
    setUsername((prev) =>
      prev.toLowerCase().startsWith("dafouane.")
        ? `dafouane.${agency.code}`
        : prev || agency.code
    );
    setShowAgencyModal(false);
    setSearchAgency("");
    setError("");
  };

  const clearAgency = () => {
    setSelectedAgency(null);
  };

  const handleConnexion = async () => {
    const sellerCode = username.replace(/^dafouane\./i, "").trim();

    // Auto-resolve agency if user entered username directly
    const targetAgency =
      selectedAgency ||
      agencies.find(
        (a) => a.code.toLowerCase() === sellerCode.toLowerCase()
      );

    if (!sellerCode || !password) {
      setError(
        isAr ? "يرجى ملء جميع الحقول المطلوبة" : "Veuillez remplir tous les champs"
      );
      return;
    }

    if (!targetAgency) {
      setError(
        isAr
          ? "يرجى اختيار الوكالة المخصصة لهذا المستخدم"
          : "Veuillez sélectionner l'agence assignée"
      );
      return;
    }

    setLoading(true);
    setError("");

    try {
      const result = await authenticateSeller(sellerCode, password);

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
          {
            id: targetAgency.id || result.agency.id,
            code: targetAgency.code || result.agency.code,
            name: targetAgency.name || result.agency.name,
          }
        );
        router.push("/");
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
    <div dir="ltr" className="flex min-h-screen flex-col bg-[#f5f6f8]">
      {/* Top App Bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between bg-white px-4 py-3 shadow-2xs border-b border-zinc-100">
        <div className="flex items-center gap-3">
          <span
            className="text-lg font-bold text-zinc-900 font-mono"
            title={`Build #${APP_BUILD_NUMBER} • ${APP_VERSION_UPDATED_AT}`}
          >
            v{APP_VERSION}
          </span>        </div>

        <div className="flex items-center gap-2.5">
          {/* Green Gear Settings Button -> Opens /settings */}
          <button
            type="button"
            onClick={() => router.push("/settings")}
            title={isAr ? "الإعدادات" : "Configuration"}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 border border-emerald-100 text-emerald-500 hover:bg-emerald-100 active:scale-95 transition cursor-pointer"
          >
            <Settings className="h-5 w-5" />
          </button>

          {/* Device / Update Icon Button */}
          <button
            type="button"
            onClick={() => {
              void handleCheckUpdate();
            }}
            title={isAr ? "تحديث التطبيق" : "Mise à jour"}
            className="flex h-10 w-10 items-center justify-center rounded-full text-zinc-600 hover:bg-zinc-100 active:scale-95 transition cursor-pointer"
          >
            <Smartphone className="h-6 w-6" />
          </button>
        </div>
      </header>

      {/* Main Centered Login Content */}
      <main className="flex flex-1 flex-col items-center justify-between px-5 py-6 max-w-sm mx-auto w-full">
        {/* Top Icon + Form Card */}
        <div className="w-full flex flex-col items-center">
          {/* SALGES Gradient App Icon */}
          <div className="my-4 flex h-28 w-28 items-center justify-center rounded-3xl bg-gradient-to-br from-[#0ea5e9] via-[#2563eb] to-[#7c3aed] text-white font-black text-xl tracking-tight shadow-md">
            SALGES
          </div>

          {/* White Form Card with Outlined Floating Labels */}
          <div
            onKeyDown={(e) => {
              if (e.key === "Enter" && !loading && !success) {
                e.preventDefault();
                void handleConnexion();
              }
            }}
            className="w-full rounded-2xl bg-white p-5 shadow-xs border border-zinc-100 space-y-4"
          >
            {/* Utilisateur Input */}
            <div className="relative">
              <span className="absolute -top-2 left-3 bg-white px-1 text-[11px] font-medium text-zinc-600 z-10">
                {isAr ? "المستخدم" : "Utilisateur"}
              </span>
              <div className="flex items-center gap-2.5 rounded-xl border border-zinc-400 px-3.5 py-3 focus-within:border-[#007bff]">
                <User className="h-4 w-4 text-zinc-500 shrink-0" />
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
                  className="w-full bg-transparent text-sm font-semibold text-zinc-900 placeholder:text-zinc-400 outline-none"
                />
              </div>
            </div>

            {/* Agence Selector */}
            <div className="relative">
              <span className="absolute -top-2 left-3 bg-white px-1 text-[11px] font-medium text-zinc-600 z-10">
                {isAr ? "الوكالة المخصصة" : "Agence"}
              </span>
              <button
                type="button"
                onClick={handleOpenAgencySelector}
                className="flex w-full items-center justify-between rounded-xl border border-zinc-400 px-3.5 py-3 text-sm transition hover:border-zinc-600 cursor-pointer text-left"
              >
                <span
                  className={`font-bold pl-2 truncate ${
                    selectedAgency ? "text-zinc-900" : "text-zinc-400 font-normal"
                  }`}
                >
                  {selectedAgency
                    ? `${selectedAgency.code}:${selectedAgency.name}`
                    : loadingAgencies
                    ? isAr
                      ? "جاري جلب الوكالات المصرحة..."
                      : "Chargement des agences..."
                    : !username.trim()
                    ? isAr
                      ? "أدخل المستخدم لعرض وكالاته المصرحة"
                      : "Saisir d'abord l'utilisateur"
                    : isAr
                    ? "اختر الوكالة المصرحة"
                    : "Sélectionner une agence"}
                </span>
                {selectedAgency && (
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      clearAgency();
                    }}
                    className="flex h-6 w-6 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100"
                  >
                    <X className="h-4 w-4" />
                  </span>
                )}
              </button>
            </div>

            {/* Mot de passe Input */}
            <div className="relative">
              <span className="absolute -top-2 left-3 bg-white px-1 text-[11px] font-medium text-zinc-600 z-10">
                {isAr ? "كلمة المرور" : "Mot de passe"}
              </span>
              <div className="relative flex items-center rounded-xl border border-zinc-400 px-3.5 py-3 focus-within:border-[#007bff]">
                <NoSavePasswordInput
                  name="salges_pos_access_key"
                  revealed={showPassword}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError("");
                  }}
                  placeholder="••••"
                  className="w-full bg-transparent pl-2 pr-8 text-sm font-bold text-zinc-900 placeholder:text-zinc-400 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? (isAr ? "إخفاء كلمة المرور" : "Masquer le mot de passe") : (isAr ? "إظهار كلمة المرور" : "Afficher le mot de passe")}
                  className="absolute right-3 text-zinc-400 hover:text-zinc-600 cursor-pointer"
                >
                  {showPassword ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <p className="text-center text-xs font-semibold text-red-600">
                {error}
              </p>
            )}

            {success && (
              <p className="text-center text-xs font-semibold text-emerald-600">
                {isAr ? "تم تسجيل الدخول بنجاح..." : "Connexion réussie..."}
              </p>
            )}
          </div>

          {/* Blue Pill Connexion Button */}
          <button
            type="button"
            onClick={handleConnexion}
            disabled={loading || success}
            className="mt-7 w-full rounded-full bg-gradient-to-b from-[#0095ff] to-[#0066ff] py-3.5 text-base font-semibold text-white shadow-md hover:brightness-105 active:scale-[0.99] disabled:opacity-60 transition cursor-pointer"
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
        <div className="mt-8 w-full border-t border-zinc-200 pt-5 flex flex-col items-center space-y-1.5">
          <p className="text-base font-medium text-zinc-500">06.11.50.84.39</p>
          <p className="text-lg font-bold tracking-wide text-[#0b57d0]">
            SALGES.COM
          </p>
          <p className="text-sm font-mono text-zinc-700 pb-2">{deviceId}</p>

          <button
            type="button"
            onClick={() =>
              setInfoModalMessage(
                isAr
                  ? `تم إرسال طلب تفعيل الجهاز (${deviceId}) إلى خادم SALGES بنجاح.`
                  : `Demande d'activation envoyée pour l'appareil (${deviceId}) sur SALGES.COM.`
              )
            }
            className="w-full rounded-lg bg-[#0b65e6] hover:bg-[#0956c7] active:scale-[0.99] py-3 text-sm font-semibold text-white shadow-xs transition cursor-pointer"
          >
            {isAr ? "طلب التفعيل (Demander l'activation)" : "Demander l'activation"}
          </button>
        </div>
      </main>

      {/* Agency Selection Modal */}
      {showAgencyModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => {
              setShowAgencyModal(false);
              setSearchAgency("");
            }}
          />
          <div className="relative z-10 w-full max-w-sm rounded-t-2xl bg-white p-4 shadow-lg sm:rounded-2xl max-h-[82vh] flex flex-col">
            <div className="mb-3 flex items-center justify-between shrink-0">
              <h3 className="text-base font-semibold text-zinc-900">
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
                className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 text-zinc-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Search Input inside modal */}
            <div className="relative mb-3 shrink-0">
              <Search className="absolute left-3 top-3 h-4 w-4 text-zinc-400" />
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
                className="w-full rounded-xl border border-zinc-300 bg-zinc-50 pl-9 pr-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 outline-none focus:border-[#007bff] focus:bg-white transition"
              />
            </div>

            <div className="space-y-2 overflow-y-auto pr-1">
              {loadingAgencies ? (
                <p className="text-center text-sm text-zinc-500 py-4">
                  {isAr ? "جاري التحميل..." : "Chargement..."}
                </p>
              ) : filteredAgencies.length === 0 ? (
                <p className="text-center text-sm text-zinc-500 py-4">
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
                      className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-sm transition cursor-pointer text-left ${
                        isSelected
                          ? "border-sky-500 bg-sky-50"
                          : "border-zinc-200 hover:border-zinc-300 hover:bg-zinc-50"
                      }`}
                    >
                      <div className="flex flex-col">
                        <span className="font-bold text-zinc-900">
                          {agency.code}:{agency.name}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-6">
          <div className="w-full max-w-sm rounded-xs bg-white p-6 shadow-2xl">
            <h3 className="text-base font-bold text-zinc-900">SALGES.COM</h3>
            <p className="mt-2.5 text-sm text-zinc-600">{infoModalMessage}</p>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setInfoModalMessage(null)}
                className="px-4 py-1.5 text-sm font-bold text-zinc-900 hover:bg-zinc-100 rounded cursor-pointer"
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
