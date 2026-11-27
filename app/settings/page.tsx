"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Wifi,
  Printer,
  ChevronRight,
  Info,
  CheckCircle2,
} from "lucide-react";
import { useLanguage } from "@/lib/context/LanguageContext";
import LanguageToggle from "@/components/common/LanguageToggle";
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
  const router = useRouter();
  const { language } = useLanguage();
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
  // SUB-VIEW: IMPRIMANTE (Matches Screenshot 2)
  // ============================================================================
  if (subView === "printer") {
    return (
      <div dir="ltr" className="min-h-screen bg-white flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between bg-white px-4 py-3.5 border-b border-zinc-100">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setSubView("main")}
              className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-900 hover:bg-zinc-100 active:scale-95 transition"
              aria-label={isAr ? "رجوع" : "Retour"}
            >
              <ArrowLeft className="h-6 w-6" />
            </button>
            <h1 className="text-lg font-bold text-zinc-900">
              {isAr ? "إعدادات الطابعة" : "Imprimante"}
            </h1>
          </div>
          <LanguageToggle />
        </header>

        {/* Printer Form Body */}
        <main className="flex-1 w-full max-w-md mx-auto pt-2 pb-8 space-y-2.5">
          {/* 1. Imprimante Row (Sky Blue Bar) */}
          <div className="bg-[#6ec1e4] px-3 py-3">
            <select
              value={printerConfig.printerName}
              onChange={(e) =>
                savePrinterConfig({ ...printerConfig, printerName: e.target.value })
              }
              className="w-full bg-transparent border-b border-zinc-700 pb-1.5 text-base font-medium text-zinc-800 focus:outline-none"
            >
              <option value="Imprimante">
                {isAr ? "الطابعة الافتراضية" : "Imprimante"}
              </option>
              <option value="Bluetooth RPP300">Bluetooth RPP300 (SALGES)</option>
              <option value="MTP-II Thermal">MTP-II Thermal Printer</option>
              <option value="Zebra ZQ320">Zebra ZQ320 Mobile</option>
            </select>
          </div>

          {/* 2. Normal Mode Row (Sky Blue Bar) */}
          <div className="bg-[#6ec1e4] px-3 py-3">
            <select
              value={printerConfig.printMode}
              onChange={(e) =>
                savePrinterConfig({ ...printerConfig, printMode: e.target.value })
              }
              className="w-full bg-transparent border-b border-zinc-700 pb-1.5 text-base font-medium text-zinc-900 focus:outline-none"
            >
              <option value="Normal">{isAr ? "عادي" : "Normal"}</option>
              <option value="Compact">{isAr ? "مدمج" : "Compact"}</option>
              <option value="Détaillé">
                {isAr ? "مفصل" : "Détaillé"}
              </option>
            </select>
          </div>

          {/* 3. RPP300 Model Row (Red Bar) */}
          <div className="bg-[#ff0000] px-3 py-3">
            <select
              value={printerConfig.printerModel}
              onChange={(e) =>
                savePrinterConfig({ ...printerConfig, printerModel: e.target.value })
              }
              className="w-full bg-transparent border-b border-zinc-800 pb-1.5 text-base font-medium text-zinc-900 focus:outline-none"
            >
              <option value="RPP300">RPP300</option>
              <option value="RPP200">RPP200</option>
              <option value="ESC/POS 80mm">ESC/POS 80mm</option>
              <option value="ESC/POS 58mm">ESC/POS 58mm</option>
              <option value="Zebra CPCL">Zebra CPCL</option>
            </select>
          </div>

          {/* 4. Type Ticket Row (Sky Blue Bar) */}
          <div className="bg-[#6ec1e4] px-3 py-3">
            <select
              value={printerConfig.ticketType}
              onChange={(e) =>
                savePrinterConfig({ ...printerConfig, ticketType: e.target.value })
              }
              className="w-full bg-transparent border-b border-zinc-700 pb-1.5 text-base font-medium text-zinc-800 focus:outline-none"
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

          {/* 5. Ticket Size Row (Sky Blue Bar) */}
          <div className="bg-[#6ec1e4] px-3 py-3">
            <select
              value={printerConfig.ticketSize}
              onChange={(e) =>
                savePrinterConfig({ ...printerConfig, ticketSize: e.target.value })
              }
              className="w-full bg-transparent border-b border-zinc-700 pb-1.5 text-base font-medium text-zinc-800 focus:outline-none"
            >
              <option value="Ticket Size">
                {isAr ? "حجم التذكرة" : "Ticket Size"}
              </option>
              <option value="80mm">{isAr ? "80مم (قياسي)" : "80mm (Standard)"}</option>
              <option value="58mm">{isAr ? "58مم (مدمج)" : "58mm (Compact)"}</option>
              <option value="A4">A4</option>
            </select>
          </div>

          {/* 6. Checkboxes: *afficher total QT & *afficher TVA */}
          <div className="px-3 pt-2 pb-4 flex items-center gap-8">
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <span className="text-sm font-medium text-zinc-800">
                {isAr ? "*إظهار مجموع الكمية" : "*afficher total QT"}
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
                className="h-5 w-5 rounded-xs border-2 border-indigo-700 accent-indigo-700 cursor-pointer"
              />
            </label>

            <label className="flex items-center gap-3 cursor-pointer select-none">
              <span className="text-sm font-medium text-zinc-800">
                {isAr ? "*إظهار الضريبة" : "*afficher TVA"}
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
                className="h-5 w-5 rounded-xs border-2 border-indigo-700 accent-indigo-700 cursor-pointer"
              />
            </label>
          </div>

          {/* 7. Message Input */}
          <div className="px-3 pt-2">
            <input
              type="text"
              value={printerConfig.footerMessage}
              onChange={(e) =>
                savePrinterConfig({
                  ...printerConfig,
                  footerMessage: e.target.value,
                })
              }
              placeholder={isAr ? "رسالة التذكرة" : "Message"}
              className="w-full border-b border-zinc-600 pb-2 text-center text-lg text-zinc-800 placeholder:text-zinc-500 focus:border-sky-600 focus:outline-none"
            />
          </div>

          {/* 8. Test Button */}
          <div className="px-1 pt-3">
            <button
              type="button"
              onClick={() => setShowTestTicketModal(true)}
              className="w-full rounded-xl bg-[#6ec1e4] hover:bg-[#5bb4da] active:scale-[0.99] py-3.5 text-center text-base font-bold text-white shadow-xs transition cursor-pointer"
            >
              {isAr ? "اختبار الطباعة" : "Test"}
            </button>
          </div>

          {/* 9. Synchronisation Règles ERP Bureau -> POS */}
          <div className="mx-1 mt-4 rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-extrabold text-sky-900">
                <CheckCircle2 className="h-4 w-4 text-sky-600 shrink-0" />
                <span>
                  {isAr
                    ? "قواعد النظام المتزامنة من المكتب"
                    : "Paramètres ERP synchronisés (Bureau → POS)"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void fetchSyncedErpParams()}
                disabled={erpSyncLoading}
                className="rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
              >
                {erpSyncLoading
                  ? "..."
                  : isAr
                    ? "تحديث"
                    : "Synchroniser"}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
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
                    className="flex items-center justify-between rounded-lg bg-white border border-sky-100 px-2 py-1.5"
                  >
                    <span className="truncate font-semibold text-zinc-700">
                      {isAr ? rule.ar : rule.fr}
                    </span>
                    <span
                      className={`ml-1 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        isEnabled
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-rose-100 text-rose-700"
                      }`}
                    >
                      {isEnabled ? (isAr ? "مفعل" : "Oui") : (isAr ? "معطل" : "Non")}
                    </span>
                  </div>
                );
              })}
            </div>
            {erpSyncAt && (
              <p className="text-[10px] text-zinc-500">
                {isAr ? "آخر مزامنة :" : "Dernière synchro :"}{" "}
                {new Date(erpSyncAt).toLocaleString()}
              </p>
            )}
          </div>
        </main>

        {/* Test Print Preview Modal */}
        {showTestTicketModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-5">
            <div className="w-full max-w-sm rounded-lg bg-white p-5 shadow-2xl">
              <div className="flex items-center gap-2 text-emerald-600 font-bold text-base mb-2">
                <CheckCircle2 className="h-5 w-5" />
                <span>
                  {isAr ? "اختبار الطابعة SALGES" : "Test d'impression SALGES"}
                </span>
              </div>
              <div className="rounded border border-dashed border-zinc-300 bg-zinc-50 p-3 font-mono text-xs text-zinc-800 space-y-1">
                <p className="text-center font-bold text-sm">SALGES.COM</p>
                <p className="text-center text-[11px] text-zinc-500">
                  {isAr ? `الإصدار v${APP_VERSION}` : `Version v${APP_VERSION}`} · {printerConfig.printerModel} ({printerConfig.printMode})
                </p>
                <hr className="border-dashed border-zinc-300 my-1.5" />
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

  // ============================================================================
  // MAIN CONFIGURATION VIEW (Matches Screenshots 1, 3, 5 with SALGES Branding)
  // ============================================================================
  return (
    <div dir="ltr" className="min-h-screen bg-[#f4f6f9] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between bg-[#f4f6f9] px-4 py-3.5">
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={() => router.back()}
            className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-900 hover:bg-zinc-200/70 active:scale-95 transition cursor-pointer"
            aria-label="Retour"
          >
            <ArrowLeft className="h-6 w-6" />
          </button>
          <h1 className="text-xl font-bold text-zinc-900">
            {isAr ? "الإعدادات" : "Configuration"}
          </h1>
        </div>
        <LanguageToggle />
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-md mx-auto px-4 pt-2 pb-8 space-y-5">
        {/* Top Brand Card: SALGES.COM Dynamic Version */}
        <div className="rounded-2xl bg-white p-4 shadow-2xs border border-zinc-100 flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#0284c7] via-[#2563eb] to-[#6d28d9] text-white font-black text-[11px] tracking-tight shadow-xs">
            SALGES
          </div>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-[#0b57d0]">
              SALGES.COM
            </h2>
            <p className="text-xs font-medium text-zinc-500 mt-0.5 font-mono">
              {isAr
                ? `الإصدار v${APP_VERSION} (بناء #${APP_BUILD_NUMBER} • ${APP_VERSION_UPDATED_AT})`
                : `Version v${APP_VERSION} (Build #${APP_BUILD_NUMBER} • ${APP_VERSION_UPDATED_AT})`}
            </p>
          </div>
        </div>

        {/* Section: CONNEXION */}
        <div className="space-y-2">
          <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-zinc-500">
            {isAr ? "الاتصال" : "CONNEXION"}
          </h3>
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testingConnection}
            className="w-full rounded-2xl bg-white p-4 shadow-2xs border border-zinc-100 flex items-center justify-between text-left hover:bg-zinc-50/80 active:scale-[0.99] transition cursor-pointer"
          >
            <div className="flex items-center gap-4">
              <div className="flex h-9 w-9 items-center justify-center text-zinc-600">
                <Wifi className="h-5 w-5" />
              </div>
              <div>
                <p className="text-base font-medium text-zinc-900">
                  {testingConnection
                    ? isAr
                      ? "جاري اختبار الاتصال..."
                      : "Test en cours..."
                    : isAr
                    ? "اختبار الاتصال"
                    : "Tester la connexion"}
                </p>
                <p className="text-xs text-zinc-500 mt-0.5">
                  {isAr
                    ? "التحقق من الاتصال بالخادم وقاعدة البيانات"
                    : "Vérifier l'accès au serveur"}
                </p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-zinc-400 shrink-0" />
          </button>
        </div>

        {/* Section: APPAREIL */}
        <div className="space-y-2">
          <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-zinc-500">
            {isAr ? "الجهاز" : "APPAREIL"}
          </h3>
          <div className="rounded-2xl bg-white shadow-2xs border border-zinc-100 overflow-hidden">
            {/* Row 1: Imprimante */}
            <button
              type="button"
              onClick={() => setSubView("printer")}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-zinc-50/80 active:bg-zinc-100 transition cursor-pointer"
            >
              <div className="flex items-center gap-4">
                <div className="flex h-9 w-9 items-center justify-center text-amber-500">
                  <Printer className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-base font-medium text-zinc-900">
                    {isAr ? "الطابعة" : "Imprimante"}
                  </p>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    {isAr
                      ? "الاقتران واختبار الطباعة"
                      : "Appairage et test d'impression"}
                  </p>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 text-zinc-400 shrink-0" />
            </button>

            <div className="ml-16 mr-4 border-t border-zinc-100" />

            {/* Row 2: Application de navigation */}
            <button
              type="button"
              onClick={() => setShowNavModal(true)}
              className="w-full p-4 pl-16 flex items-center justify-between text-left hover:bg-zinc-50/80 active:bg-zinc-100 transition cursor-pointer"
            >
              <div>
                <p className="text-base font-medium text-zinc-900">
                  {isAr ? "تطبيق الملاحة" : "Application de navigation"}
                </p>
                <p className="text-xs text-zinc-500 mt-0.5">
                  {getNavAppLabel(navApp)}
                </p>
              </div>
              <ChevronRight className="h-5 w-5 text-zinc-400 shrink-0" />
            </button>
          </div>
        </div>

        {/* Section: IDENTIFIANT */}
        <div className="space-y-2">
          <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-zinc-500">
            {isAr ? "المعرّف" : "IDENTIFIANT"}
          </h3>
          <button
            type="button"
            onClick={handleCopyDeviceId}
            className="w-full rounded-2xl bg-white p-4 shadow-2xs border border-zinc-100 flex items-center justify-between text-left hover:bg-zinc-50/80 transition cursor-pointer"
          >
            <div className="flex items-center gap-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-red-50 text-red-600">
                <Info className="h-5 w-5" />
              </div>
              <div>
                <p className="text-base font-medium text-zinc-900">
                  {isAr ? "معرّف الجهاز" : "ID Appareil"}
                </p>
                <p className="text-xs font-mono text-zinc-500 mt-0.5">
                  {deviceId}
                </p>
              </div>
            </div>
            {copiedId && (
              <span className="text-xs font-bold text-emerald-600">
                {isAr ? "تم النسخ ✓" : "Copié ✓"}
              </span>
            )}
          </button>
        </div>
      </main>

      {/* =====================================================================
          MODAL 1: CONNEXION TEST (Matches Screenshot 1)
         ===================================================================== */}
      {showConnectionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-6">
          <div className="w-full max-w-sm rounded-xs bg-white p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <h3 className="text-lg font-semibold text-zinc-900">
              {isAr ? "اختبار الاتصال" : "Connexion Test"}
            </h3>
            <p className="mt-3 text-sm text-zinc-600">
              {connectionOk
                ? isAr
                  ? "الاتصال ناجح ✓"
                  : "Connexion Ok"
                : isAr
                ? "فشل الاتصال بالخادم"
                : "Erreur de connexion au serveur"}
            </p>
            <div className="mt-7 flex justify-end">
              <button
                type="button"
                onClick={() => setShowConnectionModal(false)}
                className="px-4 py-1.5 text-sm font-bold text-zinc-900 hover:bg-zinc-100 rounded cursor-pointer"
              >
                {isAr ? "موافق" : "Ok"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 2: APPLICATION DE NAVIGATION (Matches Screenshot 5)
         ===================================================================== */}
      {showNavModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-6">
          <div className="w-full max-w-sm rounded-xs bg-white p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <h3 className="text-lg font-semibold text-zinc-900 mb-4">
              {isAr ? "تطبيق الملاحة" : "Application de navigation"}
            </h3>

            <div className="space-y-1">
              <button
                type="button"
                onClick={() => handleSelectNavApp("ask")}
                className={`w-full py-3 text-left text-base transition cursor-pointer ${
                  navApp === "ask"
                    ? "font-bold text-[#0b57d0]"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                {isAr ? "السؤال في كل مرة" : "Demander a chaque fois"}
              </button>

              <button
                type="button"
                onClick={() => handleSelectNavApp("google_maps")}
                className={`w-full py-3 text-left text-base transition cursor-pointer ${
                  navApp === "google_maps"
                    ? "font-bold text-[#0b57d0]"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                Google Maps
              </button>

              <button
                type="button"
                onClick={() => handleSelectNavApp("waze")}
                className={`w-full py-3 text-left text-base transition cursor-pointer ${
                  navApp === "waze"
                    ? "font-bold text-[#0b57d0]"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                Waze
              </button>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowNavModal(false)}
                className="px-3 py-1.5 text-sm font-bold text-zinc-900 hover:bg-zinc-100 rounded cursor-pointer"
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

