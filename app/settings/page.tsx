"use client";

import { useState, useEffect } from "react";
import {
  Wifi,
  Printer,
  ChevronRight,
  Info,
  CheckCircle2,
  Sun,
  Moon,
  Languages,
  Navigation,
} from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import { useLanguage } from "@/lib/context/LanguageContext";
import { useTheme } from "@/lib/context/ThemeContext";
import { getAgenciesForLogin } from "@/lib/actions/clients";
import { safeLocalStorageSetItem } from '@/lib/safe-storage'
import { APP_VERSION, APP_BUILD_NUMBER, APP_VERSION_UPDATED_AT } from "@/lib/app-version";

const DEFAULT_DEVICE_ID = "f90e37894f10b642ve";
const PRINTER_STORAGE_KEY = "salges_pos_printer_config";
const NAV_APP_STORAGE_KEY = "salges_pos_nav_app";

type NavAppOption = "ask" | "google_maps" | "waze";

interface PrinterConfig {
  printerName: string;
  printMode: string;
  printerModel: string;
  ticketType: string;
  ticketSize: string;
  showTotalQt: boolean;
  showTva: boolean;
  footerMessage: string;
}

const DEFAULT_PRINTER_CONFIG: PrinterConfig = {
  printerName: "Imprimante",
  printMode: "Normal",
  printerModel: "RPP300",
  ticketType: "Type Ticket",
  ticketSize: "Ticket Size",
  showTotalQt: false,
  showTva: false,
  footerMessage: "",
};

export default function MobileSettingsPage() {
  const { language, setLanguage } = useLanguage();
  const { isDark, toggleTheme } = useTheme();
  const isAr = language === "ar";

  const [subView, setSubView] = useState<"main" | "printer">("main");
  const [deviceId, setDeviceId] = useState<string>(DEFAULT_DEVICE_ID);

  // Connexion Test modal state
  const [testingConnection, setTestingConnection] = useState(false);
  const [showConnectionModal, setShowConnectionModal] = useState(false);
  const [connectionOk, setConnectionOk] = useState(true);

  // Navigation App modal state
  const [navApp, setNavApp] = useState<NavAppOption>("ask");
  const [showNavModal, setShowNavModal] = useState(false);

  // Printer Config state
  const [printerConfig, setPrinterConfig] = useState<PrinterConfig>(
    DEFAULT_PRINTER_CONFIG
  );
  const [showTestTicketModal, setShowTestTicketModal] = useState(false)
  const [syncedErpParams, setSyncedErpParams] = useState<Record<string, boolean | string | number>>({})
  const [erpSyncAt, setErpSyncAt] = useState<string | null>(null)
  const [erpSyncLoading, setErpSyncLoading] = useState(false)

  const fetchSyncedErpParams = async () => {
    setErpSyncLoading(true)
    try {
      const res = await fetch('/api/sync-system-settings', { cache: 'no-store' })
      if (res.ok) {
        const json = await res.json()
        if (json?.params && typeof json.params === 'object') {
          setSyncedErpParams(json.params)
          setErpSyncAt(json.updatedAt || null)
          try {
            localStorage.setItem('salges_synced_system_params_v1', JSON.stringify(json.params))
          } catch {}
        }
      }
    } catch {
      try {
        const cached = localStorage.getItem('salges_synced_system_params_v1')
        if (cached) setSyncedErpParams(JSON.parse(cached))
      } catch {}
    } finally {
      setErpSyncLoading(false)
    }
  }

  useEffect(() => {
    void fetchSyncedErpParams()
  }, []);
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    try {
      const savedNav = localStorage.getItem(NAV_APP_STORAGE_KEY) as NavAppOption | null;
      if (savedNav === "ask" || savedNav === "google_maps" || savedNav === "waze") {
        setNavApp(savedNav);
      }
      const savedPrinter = localStorage.getItem(PRINTER_STORAGE_KEY);
      if (savedPrinter) {
        setPrinterConfig({
          ...DEFAULT_PRINTER_CONFIG,
          ...JSON.parse(savedPrinter),
        });
      }
      const savedDevId = localStorage.getItem("salges_pos_device_id");
      if (savedDevId) {
        setDeviceId(savedDevId);
      } else {
        safeLocalStorageSetItem("salges_pos_device_id", DEFAULT_DEVICE_ID);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const savePrinterConfig = (next: PrinterConfig) => {
    setPrinterConfig(next);
    try {
      safeLocalStorageSetItem(PRINTER_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleSelectNavApp = (option: NavAppOption) => {
    setNavApp(option);
    try {
      safeLocalStorageSetItem(NAV_APP_STORAGE_KEY, option);
    } catch {
      // ignore
    }
    setShowNavModal(false);
  };

  const getNavAppLabel = (option: NavAppOption) => {
    if (option === "google_maps") return "Google Maps";
    if (option === "waze") return "Waze";
    return isAr ? "السؤال في كل مرة" : "Demander à chaque fois";
  };

  const handleTestConnection = async () => {
    setTestingConnection(true);
    try {
      await getAgenciesForLogin();
      setConnectionOk(true);
    } catch {
      setConnectionOk(false);
    } finally {
      setTestingConnection(false);
      setShowConnectionModal(true);
    }
  };

  const handleCopyDeviceId = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(deviceId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  // ============================================================================
  // SUB-VIEW: IMPRIMANTE
  // ============================================================================
  if (subView === "printer") {
    return (
      <div dir={isAr ? "rtl" : "ltr"} className="min-h-screen bg-[#f3f6fa] dark:bg-[#0b1120] flex flex-col">
        <PdaHeader
          title={isAr ? "إعدادات الطابعة" : "Imprimante"}
          subtitle={printerConfig.printerModel}
          code="IMP"
          onBack={() => setSubView("main")}
          maxWidthClass="max-w-lg"
        />

        {/* Printer Form Body */}
        <main className="flex-1 w-full max-w-lg mx-auto p-3.5 pb-10 space-y-3.5">
          {/* Printer Configuration Card */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-3">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {isAr ? "خصائص الطابعة والتذكرة" : "Paramètres Imprimante & Ticket"}
            </h2>

            {/* 1. Imprimante Row */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isAr ? "الطابعة المتصلة" : "Imprimante"}
              </label>
              <select
                value={printerConfig.printerName}
                onChange={(e) =>
                  savePrinterConfig({ ...printerConfig, printerName: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 focus:border-sky-600 focus:outline-none cursor-pointer"
              >
                <option value="Imprimante">
                  {isAr ? "الطابعة الافتراضية" : "Imprimante"}
                </option>
                <option value="Bluetooth RPP300">Bluetooth RPP300 (SALGES)</option>
                <option value="MTP-II Thermal">MTP-II Thermal Printer</option>
                <option value="Zebra ZQ320">Zebra ZQ320 Mobile</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {/* 2. Mode Row */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isAr ? "نمط الطباعة" : "Mode"}
                </label>
                <select
                  value={printerConfig.printMode}
                  onChange={(e) =>
                    savePrinterConfig({ ...printerConfig, printMode: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 focus:border-sky-600 focus:outline-none cursor-pointer"
                >
                  <option value="Normal">{isAr ? "عادي" : "Normal"}</option>
                  <option value="Compact">{isAr ? "مدمج" : "Compact"}</option>
                  <option value="Détaillé">{isAr ? "مفصل" : "Détaillé"}</option>
                </select>
              </div>

              {/* 3. Model Row */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isAr ? "الموديل" : "Modèle"}
                </label>
                <select
                  value={printerConfig.printerModel}
                  onChange={(e) =>
                    savePrinterConfig({ ...printerConfig, printerModel: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3 py-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:border-sky-600 focus:outline-none cursor-pointer"
                >
                  <option value="RPP300">RPP300</option>
                  <option value="RPP200">RPP200</option>
                  <option value="ESC/POS 80mm">ESC/POS 80mm</option>
                  <option value="ESC/POS 58mm">ESC/POS 58mm</option>
                  <option value="Zebra CPCL">Zebra CPCL</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {/* 4. Type Ticket Row */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isAr ? "نوع التذكرة" : "Type Ticket"}
                </label>
                <select
                  value={printerConfig.ticketType}
                  onChange={(e) =>
                    savePrinterConfig({ ...printerConfig, ticketType: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 focus:border-sky-600 focus:outline-none cursor-pointer"
                >
                  <option value="Type Ticket">
                    {isAr ? "نوع التذكرة" : "Type Ticket"}
                  </option>
                  <option value="Bon de Livraison">
                    {isAr ? "وصل تسليم (BL)" : "Bon de Livraison (BL)"}
                  </option>
                  <option value="Facture">{isAr ? "فاتورة" : "Facture"}</option>
                  <option value="Reçu">{isAr ? "وصل قبض" : "Reçu Encaissement"}</option>
                </select>
              </div>

              {/* 5. Ticket Size Row */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isAr ? "حجم الورق" : "Format"}
                </label>
                <select
                  value={printerConfig.ticketSize}
                  onChange={(e) =>
                    savePrinterConfig({ ...printerConfig, ticketSize: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 focus:border-sky-600 focus:outline-none cursor-pointer"
                >
                  <option value="Ticket Size">
                    {isAr ? "حجم التذكرة" : "Ticket Size"}
                  </option>
                  <option value="80mm">{isAr ? "80مم (قياسي)" : "80mm (Standard)"}</option>
                  <option value="58mm">{isAr ? "58مم (مدمج)" : "58mm (Compact)"}</option>
                  <option value="A4">A4</option>
                </select>
              </div>
            </div>

            {/* 6. Checkboxes */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 px-3 py-2.5 cursor-pointer select-none">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {isAr ? "إظهار مجموع الكمية" : "Afficher total QT"}
                </span>
                <input
                  type="checkbox"
                  checked={printerConfig.showTotalQt}
                  onChange={(e) =>
                    savePrinterConfig({
                      ...printerConfig,
                      showTotalQt: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded accent-[#0284c7] cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 px-3 py-2.5 cursor-pointer select-none">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {isAr ? "إظهار الضريبة TVA" : "Afficher TVA"}
                </span>
                <input
                  type="checkbox"
                  checked={printerConfig.showTva}
                  onChange={(e) =>
                    savePrinterConfig({
                      ...printerConfig,
                      showTva: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded accent-[#0284c7] cursor-pointer"
                />
              </label>
            </div>

            {/* 7. Message Input */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isAr ? "رسالة أسفل التذكرة" : "Message de pied de ticket"}
              </label>
              <input
                type="text"
                value={printerConfig.footerMessage}
                onChange={(e) =>
                  savePrinterConfig({
                    ...printerConfig,
                    footerMessage: e.target.value,
                  })
                }
                placeholder={isAr ? "شكراً لزيارتكم..." : "Merci de votre visite..."}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
              />
            </div>

            {/* 8. Test Button */}
            <button
              type="button"
              onClick={() => setShowTestTicketModal(true)}
              className="w-full rounded-xl bg-[#0052ab] hover:bg-[#003d82] active:scale-[0.99] py-3 text-center text-sm font-bold text-white shadow-xs transition cursor-pointer"
            >
              {isAr ? "اختبار الطباعة" : "Tester l'impression"}
            </button>
          </div>

          {/* 9. Synchronisation Règles DESKTOP → Mobile */}
          <div className="rounded-2xl border border-sky-200 dark:border-sky-900/60 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-extrabold text-sky-900 dark:text-sky-300">
                <CheckCircle2 className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <span>
                  {isAr
                    ? "قواعد النظام المتزامنة من المكتب"
                    : "Paramètres DESKTOP synchronisés (DESKTOP → Mobile)"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void fetchSyncedErpParams()}
                disabled={erpSyncLoading}
                className="rounded-xl bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
              >
                {erpSyncLoading
                  ? "..."
                  : isAr
                    ? "تحديث"
                    : "Synchroniser"}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              {[
                {
                  k: "pos_duplicata",
                  fr: "Impression Duplicata",
                  ar: "طباعة نسخة مكررة",
                },
                {
                  k: "show_pos_ca",
                  fr: "Afficher CA Direct",
                  ar: "إظهار رقم المعاملات",
                },
                {
                  k: "allow_avoir_pos",
                  fr: "Avoirs Comptoir",
                  ar: "إرجاع السلع بالكاشي",
                },
                {
                  k: "mobile_block_client_cmd",
                  fr: "Bloquer Client Plafonné",
                  ar: "منع العميل المتجاوز للسقف",
                },
              ].map((rule) => {
                const rawVal = syncedErpParams[rule.k];
                const isEnabled =
                  rawVal === undefined ? true : rawVal === true || rawVal === "true" || rawVal === "1";
                return (
                  <div
                    key={rule.k}
                    className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 px-2.5 py-2"
                  >
                    <span className="truncate font-semibold text-slate-700 dark:text-slate-200">
                      {isAr ? rule.ar : rule.fr}
                    </span>
                    <span
                      className={`ms-1 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        isEnabled
                          ? "bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300"
                          : "bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300"
                      }`}
                    >
                      {isEnabled ? (isAr ? "مفعل" : "Oui") : (isAr ? "معطل" : "Non")}
                    </span>
                  </div>
                );
              })}
            </div>
            {erpSyncAt && (
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                {isAr ? "آخر مزامنة :" : "Dernière synchro :"}{" "}
                {new Date(erpSyncAt).toLocaleString()}
              </p>
            )}
          </div>
        </main>

        {/* Test Print Preview Modal */}
        {showTestTicketModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-5">
            <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-2xl">
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold text-base mb-3">
                <CheckCircle2 className="h-5 w-5" />
                <span>
                  {isAr ? "اختبار الطابعة SALGES" : "Test d'impression SALGES"}
                </span>
              </div>
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-3 font-mono text-xs text-slate-800 dark:text-slate-200 space-y-1">
                <p className="text-center font-bold text-sm">SALGES.COM</p>
                <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
                  {isAr ? `الإصدار v${APP_VERSION}` : `Version v${APP_VERSION}`} · {printerConfig.printerModel} ({printerConfig.printMode})
                </p>
                <hr className="border-dashed border-slate-300 dark:border-slate-700 my-1.5" />
                <p>
                  {isAr ? "الطابعة :" : "Imprimante :"} {printerConfig.printerName}
                </p>
                <p>
                  {isAr ? "نوع التذكرة :" : "Type :"} {printerConfig.ticketType} (
                  {printerConfig.ticketSize})
                </p>
                {printerConfig.showTotalQt && (
                  <p>{isAr ? "مجموع الكمية : 24 وحدة" : "TOTAL QT : 24 Unités"}</p>
                )}
                {printerConfig.showTva && (
                  <p>{isAr ? "الضريبة (20%) : شاملة" : "TVA (20%) : Incluse"}</p>
                )}
                {printerConfig.footerMessage && (
                  <p className="text-center pt-1 font-bold">
                    {printerConfig.footerMessage}
                  </p>
                )}
              </div>
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowTestTicketModal(false)}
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

  // ============================================================================
  // MAIN CONFIGURATION VIEW
  // ============================================================================
  return (
    <div dir={isAr ? "rtl" : "ltr"} className="min-h-screen bg-[#f3f6fa] dark:bg-[#0b1120] flex flex-col">
      <PdaHeader maxWidthClass="max-w-lg" />

      {/* Main Content */}
      <main className="flex-1 w-full max-w-lg mx-auto px-3.5 pt-3 pb-10 space-y-4">
        {/* Top Brand Card */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 p-4 shadow-2xs border border-slate-200/80 dark:border-slate-800 flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0284c7] via-[#0052ab] to-[#2563eb] text-white font-black text-[11px] tracking-tight shadow-xs">
            SALGES
          </div>
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-[#0052ab] dark:text-sky-400">
              SALGES.COM
            </h2>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
              {isAr ? "الإصدار " : "Version "}
              <span dir="ltr" className="inline-block">
                v{APP_VERSION} (#{APP_BUILD_NUMBER} • {APP_VERSION_UPDATED_AT})
              </span>
            </p>
          </div>
        </div>

        {/* Section: COMFORT & DISPLAY (Day/Night & Language) */}
        <div className="space-y-2">
          <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isAr ? "الراحة والمظهر" : "CONFORT & AFFICHAGE"}
          </h3>
          <div className="rounded-2xl bg-white dark:bg-slate-900 shadow-2xs border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            <button
              type="button"
              onClick={toggleTheme}
              className="w-full p-4 flex items-center justify-between text-start hover:bg-slate-50 dark:hover:bg-slate-800/60 transition cursor-pointer"
            >
              <div className="flex items-center gap-3.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
                  {isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isAr ? "وضع الإضاءة" : "Thème d'affichage"}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isAr
                      ? isDark
                        ? "الوضع الليلي مريح للعين (مفعّل)"
                        : "الوضع النهاري الواضح (مفعّل)"
                      : isDark
                      ? "Mode Nuit confort (activé)"
                      : "Mode Jour haute lisibilité (activé)"}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                {isDark ? (isAr ? "نهاري" : "Jour") : (isAr ? "ليلي" : "Nuit")}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setLanguage(isAr ? "fr" : "ar")}
              className="w-full p-4 flex items-center justify-between text-start hover:bg-slate-50 dark:hover:bg-slate-800/60 transition cursor-pointer"
            >
              <div className="flex items-center gap-3.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400">
                  <Languages className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isAr ? "لغة التطبيق" : "Langue de l'application"}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isAr ? "العربية" : "Français"}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 px-3 py-1 text-xs font-extrabold text-[#0052ab] dark:text-sky-300">
                {isAr ? "FR" : "عربي"}
              </span>
            </button>
          </div>
        </div>

        {/* Section: CONNEXION */}
        <div className="space-y-2">
          <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isAr ? "الاتصال" : "CONNEXION"}
          </h3>
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testingConnection}
            className="w-full rounded-2xl bg-white dark:bg-slate-900 p-4 shadow-2xs border border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-start hover:bg-slate-50 dark:hover:bg-slate-800/60 active:scale-[0.99] transition cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                <Wifi className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {testingConnection
                    ? isAr
                      ? "جاري اختبار الاتصال..."
                      : "Test en cours..."
                    : isAr
                    ? "اختبار الاتصال"
                    : "Tester la connexion"}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isAr
                    ? "التحقق من الاتصال بالخادم وقاعدة البيانات"
                    : "Vérifier l'accès au serveur"}
                </p>
              </div>
            </div>
            <ChevronRight className={`h-5 w-5 text-slate-400 shrink-0 ${isAr ? "rotate-180" : ""}`} />
          </button>
        </div>

        {/* Section: APPAREIL */}
        <div className="space-y-2">
          <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isAr ? "الجهاز" : "APPAREIL"}
          </h3>
          <div className="rounded-2xl bg-white dark:bg-slate-900 shadow-2xs border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            {/* Row 1: Imprimante */}
            <button
              type="button"
              onClick={() => setSubView("printer")}
              className="w-full p-4 flex items-center justify-between text-start hover:bg-slate-50 dark:hover:bg-slate-800/60 transition cursor-pointer"
            >
              <div className="flex items-center gap-3.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
                  <Printer className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isAr ? "الطابعة" : "Imprimante"}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isAr
                      ? "الاقتران واختبار الطباعة"
                      : "Appairage et test d'impression"}
                  </p>
                </div>
              </div>
              <ChevronRight className={`h-5 w-5 text-slate-400 shrink-0 ${isAr ? "rotate-180" : ""}`} />
            </button>

            {/* Row 2: Application de navigation */}
            <button
              type="button"
              onClick={() => setShowNavModal(true)}
              className="w-full p-4 flex items-center justify-between text-start hover:bg-slate-50 dark:hover:bg-slate-800/60 transition cursor-pointer"
            >
              <div className="flex items-center gap-3.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 shrink-0">
                  <Navigation className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isAr ? "تطبيق الملاحة" : "Application de navigation"}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {getNavAppLabel(navApp)}
                  </p>
                </div>
              </div>
              <ChevronRight className={`h-5 w-5 text-slate-400 shrink-0 ${isAr ? "rotate-180" : ""}`} />
            </button>
          </div>
        </div>

        {/* Section: IDENTIFIANT */}
        <div className="space-y-2">
          <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isAr ? "المعرّف" : "IDENTIFIANT"}
          </h3>
          <button
            type="button"
            onClick={handleCopyDeviceId}
            className="w-full rounded-2xl bg-white dark:bg-slate-900 p-4 shadow-2xs border border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-start hover:bg-slate-50 dark:hover:bg-slate-800/60 transition cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400">
                <Info className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {isAr ? "معرّف الجهاز" : "ID Appareil"}
                </p>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                  {deviceId}
                </p>
              </div>
            </div>
            {copiedId && (
              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                {isAr ? "تم النسخ ✓" : "Copié ✓"}
              </span>
            )}
          </button>
        </div>
      </main>

      {/* MODAL 1: CONNEXION TEST */}
      {showConnectionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-6">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isAr ? "اختبار الاتصال" : "Connexion Test"}
            </h3>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
              {connectionOk
                ? isAr
                  ? "الاتصال ناجح ✓"
                  : "Connexion Ok"
                : isAr
                ? "فشل الاتصال بالخادم"
                : "Erreur de connexion au serveur"}
            </p>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowConnectionModal(false)}
                className="px-4 py-2 text-sm font-bold text-white bg-[#0052ab] hover:bg-[#003d82] rounded-xl cursor-pointer transition"
              >
                {isAr ? "موافق" : "Ok"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: APPLICATION DE NAVIGATION */}
      {showNavModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-6">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-3">
              {isAr ? "تطبيق الملاحة" : "Application de navigation"}
            </h3>

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => handleSelectNavApp("ask")}
                className={`w-full rounded-xl px-3 py-2.5 text-start text-sm transition cursor-pointer ${
                  navApp === "ask"
                    ? "bg-sky-50 dark:bg-sky-950/60 font-bold text-[#0052ab] dark:text-sky-300"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                {isAr ? "السؤال في كل مرة" : "Demander à chaque fois"}
              </button>

              <button
                type="button"
                onClick={() => handleSelectNavApp("google_maps")}
                className={`w-full rounded-xl px-3 py-2.5 text-start text-sm transition cursor-pointer ${
                  navApp === "google_maps"
                    ? "bg-sky-50 dark:bg-sky-950/60 font-bold text-[#0052ab] dark:text-sky-300"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                Google Maps
              </button>

              <button
                type="button"
                onClick={() => handleSelectNavApp("waze")}
                className={`w-full rounded-xl px-3 py-2.5 text-start text-sm transition cursor-pointer ${
                  navApp === "waze"
                    ? "bg-sky-50 dark:bg-sky-950/60 font-bold text-[#0052ab] dark:text-sky-300"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                Waze
              </button>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowNavModal(false)}
                className="px-4 py-2 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer transition"
              >
                {isAr ? "إلغاء" : "Annuler"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

