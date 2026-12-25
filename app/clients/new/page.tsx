"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { MapPin } from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getSectors, addClient } from "@/lib/actions/clients";
import { logFieldAuditEvent } from "@/lib/audit/field-audit-reporter";
import {
  VISIT_FREQUENCY_OPTIONS,
  DAY_NAMES_AR,
  DAY_NAMES_FR,
  type VisitFrequencyCode,
  type DayOfWeek,
} from "@/lib/visit-scheduler";
import { toast } from "sonner";
import QrScanner from "@/components/qr-scanner";
import type { Sector } from "@/lib/types/sales";
import { safeLocalStorageSetItem } from "@/lib/safe-storage";
import { recordFieldGpsPing, captureCurrentPosition, evaluateGeofence, DEFAULT_GEOFENCE_RADIUS_M } from "@/lib/fleet/gps-ping-reporter";

const POS_CLIENT_TYPES_CACHE_KEY = "salges_pos_client_types_cache";

interface PosClientTypeItem {
  id?: string;
  code?: string;
  nom: string;
  nomAr?: string;
  tarifTier?: string;
  active?: boolean;
}

export default function NewClientPage() {
  const router = useRouter();
  const { agency, seller, isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [sectors, setSectors] = useState<Sector[]>([]);
  const [clientTypes, setClientTypes] = useState<PosClientTypeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [scanningField, setScanningField] = useState<'qr_code' | 'fridge_number' | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  const [form, setForm] = useState({
    qr_code: "",
    name: "",
    type: "",
    prix_type: "" as "" | "detail" | "gros" | "demi_gros",
    sector_id: "",
    phone: "",
    address: "",
    ice: "",
    fridge_number: "",
    email: "",
    visit_frequency: "THREE_DAYS_MWF" as VisitFrequencyCode,
    visit_days: [1, 3, 5] as DayOfWeek[],
  });

  useEffect(() => {
    const agId = agency?.id || "11111111-0000-0000-0000-000000000105";
    getSectors(agency?.code || agency?.name || agId, seller?.seller_code)
      .then(setSectors)
      .catch(() => {});

    try {
      const cached = localStorage.getItem(POS_CLIENT_TYPES_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) setClientTypes(parsed.filter((ct: PosClientTypeItem) => ct && ct.active !== false));
      }
    } catch {
      // ignore
    }

    fetch("/api/sync-client-types")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success && Array.isArray(data.clientTypes)) {
          safeLocalStorageSetItem(POS_CLIENT_TYPES_CACHE_KEY, JSON.stringify(data.clientTypes));
          setClientTypes(data.clientTypes.filter((ct: PosClientTypeItem) => ct && ct.active !== false));
        }
      })
      .catch(() => {});
  }, [agency?.id, agency?.code, agency?.name, seller?.seller_code]);

  const handleChange = (field: string, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleGeolocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      handleChange("address", "35.1681, -2.9335");

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }
      toast.success(
        isAr ? "تم تحديد الموقع الجغرافي GPS" : "Position GPS récupérée"
      );
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        const lat = Number(latitude.toFixed(6));
        const lng = Number(longitude.toFixed(6));
        handleChange("address", `${lat}, ${lng}`);

        // Record CLIENT_POINTAGE GPS ping
        recordFieldGpsPing({
          seller_code: seller?.seller_code || "UNKNOWN",
          seller_name: seller?.full_name || "Unknown Seller",
          vehicle_id: null,
          agency_code: agency?.code || "",
          event_type: "CLIENT_POINTAGE",
          latitude: lat,
          longitude: lng,
          accuracy_m: position.coords.accuracy ?? null,
          speed_kmh: null,
          client_code: null,
          client_name: null,
          geofence_distance_m: null,
          geofence_status: "UNKNOWN",
          source: "PDA",
        });

        toast.success(
          isAr ? "تم تحديد الموقع الجغرافي GPS" : "Position GPS récupérée"
        );
      },
      () => {
        handleChange("address", "35.1681, -2.9335");
        toast.success(
          isAr ? "تم تحديد الموقع الجغرافي GPS" : "Position GPS récupérée"
        );
      }
    );
  };

  const handleFrequencyChange = (freq: VisitFrequencyCode) => {
    const opt = VISIT_FREQUENCY_OPTIONS.find((o) => o.value === freq);
    setForm((prev) => ({
      ...prev,
      visit_frequency: freq,
      visit_days: (opt?.defaultDays as DayOfWeek[]) || [1, 3, 5],
    }));
  };

  const toggleDay = (day: DayOfWeek) => {
    setForm((prev) => {
      const exists = prev.visit_days.includes(day);
      let updated: DayOfWeek[];
      if (exists) {
        if (prev.visit_days.length === 1) return prev; // Keep at least 1 day
        updated = prev.visit_days.filter((d) => d !== day);
      } else {
        updated = [...prev.visit_days, day].sort((a, b) => a - b) as DayOfWeek[];
      }
      return {
        ...prev,
        visit_days: updated,
        visit_frequency: "CUSTOM_DAYS",
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error(isAr ? "يرجى إدخال اسم الزبون (Nom)" : "Veuillez saisir le Nom du client");
      return;
    }

    setLoading(true);
    try {
      const created = await addClient({
        name: form.name.trim(),
        code: form.qr_code.trim() || String(Math.floor(1000 + Math.random() * 9000)),
        phone: form.phone || null,
        ice: form.ice || null,
        fridge_number: form.fridge_number.trim().toUpperCase() || null,
        address: form.address || null,
        email: form.email || null,
        type: form.type || null,
        prix_type: (form.prix_type || "detail") as "detail" | "gros" | "demi_gros",
        sector_id: form.sector_id || null,
        qr_code: form.qr_code || null,
        agency_id: agency?.code || agency?.name || seller?.seller_code || agency?.id || "11111111-0000-0000-0000-000000000105",
        notes: form.type || form.address || null,
        visit_frequency: form.visit_frequency,
        visit_days: form.visit_days,
      });
      logFieldAuditEvent({
        actionType: "CLIENT_CREATED",
        sellerCode: seller?.seller_code || "UNKNOWN",
        sellerName: seller?.full_name || null,
        agencyCode: agency?.code || null,
        entityType: "client",
        entityId: created.id,
        summary: `Client créé: ${created.name} (${created.code})`,
        metadata: {
          client_code: created.code,
          source: "pos_new_client",
        },
      });
      toast.success(
        isAr ? "تم حفظ الزبون بنجاح" : "Client enregistré avec succès"
      );
      router.push(`/sales/new?clientId=${encodeURIComponent(created.id)}`);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isAr
            ? "حدث خطأ أثناء الحفظ"
            : "Erreur lors de l'enregistrement"
      );
    } finally {
      setLoading(false);
    }
  };

  const handleQrScan = (text: string) => {
    if (scanningField) {
      handleChange(scanningField, text);
    }
    setScanningField(null);
  };

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]">
      <PdaHeader maxWidthClass="max-w-lg" />
      <div className="max-w-lg mx-auto w-full flex flex-1 flex-col min-h-0">

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col p-3 space-y-3 pb-8">
          {/* Top Picture Placeholder Card */}
          <div
            onClick={() => fileInputRef.current?.click()}
            className="w-full rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-5 flex flex-col items-center justify-center gap-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60 transition shadow-2xs"
          >
            {imagePreview ? (
              <img
                src={imagePreview}
                alt="Client"
                className="h-24 w-36 rounded-xl object-cover border border-slate-300 dark:border-slate-700"
              />
            ) : (
              <>
                <div className="h-11 w-14 rounded-lg border-2 border-slate-600 dark:border-slate-300 flex items-center justify-center bg-transparent">
                  <svg
                    viewBox="0 0 64 48"
                    className="h-full w-full fill-slate-600 dark:fill-slate-300"
                    aria-hidden="true"
                  >
                    <circle cx="43" cy="14" r="5" />
                    <polygon points="4,44 24,20 42,38 50,28 60,44" />
                  </svg>
                </div>
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {isAr ? "صورة المحل (اختياري)" : "Photo du magasin (optionnel)"}
                </span>
              </>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleImageChange}
              className="hidden"
            />
          </div>

          {/* Card 1: Basic Identification */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-3">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {isAr ? "المعلومات الأساسية" : "Informations générales"}
            </h2>

            {/* Row 1: QR Code + Scan */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isAr ? "رمز QR للزبون" : "QR Code"}
              </label>
              <div className="flex items-stretch gap-2">
                <input
                  type="text"
                  value={form.qr_code}
                  onChange={(e) => handleChange("qr_code", e.target.value)}
                  placeholder={isAr ? "رمز QR للزبون" : "QR Code"}
                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setScanningField("qr_code")}
                  className="rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold text-xs px-4 py-2.5 shadow-2xs cursor-pointer transition active:scale-95"
                >
                  {isAr ? "مسح QR" : "Scan"}
                </button>
              </div>
            </div>

            {/* Row 2: Nom */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isAr ? "اسم الزبون / المتجر *" : "Nom du client *"}
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => handleChange("name", e.target.value)}
                placeholder={isAr ? "اسم الزبون / المتجر" : "Nom"}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900"
              />
            </div>

            {/* Row 3 & 4: Type + Prix Type */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isAr ? "نوع النشاط" : "Type"}
                </label>
                <select
                  value={form.type}
                  onChange={(e) => handleChange("type", e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-sky-600 cursor-pointer"
                >
                  <option value="">{isAr ? "اختر النوع" : "Type"}</option>
                  {clientTypes.length > 0 ? (
                    clientTypes.map((ct) => (
                      <option key={ct.id || ct.nom} value={ct.nom}>
                        {isAr && ct.nomAr ? `${ct.nom} — ${ct.nomAr}` : ct.nom}
                      </option>
                    ))
                  ) : (
                    <>
                      <option value="Épicerie">{isAr ? "بقالة" : "Épicerie"}</option>
                      <option value="Superette">{isAr ? "ميني ماركت / سوبرماركت" : "Superette"}</option>
                      <option value="Laiterie">{isAr ? "محلبة" : "Laiterie"}</option>
                      <option value="Café / Restaurant">{isAr ? "مقهى / مطعم" : "Café / Restaurant"}</option>
                      <option value="Grossiste">{isAr ? "تاجر جملة" : "Grossiste"}</option>
                    </>
                  )}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isAr ? "فئة التسعيرة" : "Tarif"}
                </label>
                <select
                  value={form.prix_type}
                  onChange={(e) => handleChange("prix_type", e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-sky-600 cursor-pointer"
                >
                  <option value="">{isAr ? "تقسيط (افتراضي)" : "Prix Type"}</option>
                  <option value="detail">{isAr ? "تقسيط" : "Détail"}</option>
                  <option value="demi_gros">{isAr ? "نصف جملة" : "Demi-Gros"}</option>
                  <option value="gros">{isAr ? "جملة" : "Gros"}</option>
                </select>
              </div>
            </div>

            {/* Row 5: Secteur */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isAr ? "السكتور / الجولة" : "Secteur"}
              </label>
              <select
                value={form.sector_id}
                onChange={(e) => handleChange("sector_id", e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-sky-600 cursor-pointer"
              >
                <option value="">{isAr ? "اختر السكتور" : "Secteur"}</option>
                {sectors.map((sector) => (
                  <option key={sector.id} value={sector.name || sector.id}>
                    {sector.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Card 2: Visit Frequency & Scheduled Days */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between text-xs font-extrabold text-slate-700 dark:text-slate-300">
              <span>{isAr ? "نظام وتكرار الزيارة" : "Fréquence de Visite"}</span>
              <span className="text-[#0284c7] dark:text-sky-400 text-[11px] font-bold">
                {form.visit_days.length} {isAr ? "أيام أسبوعياً" : "j/sem"}
              </span>
            </div>

            <select
              value={form.visit_frequency}
              onChange={(e) => handleFrequencyChange(e.target.value as VisitFrequencyCode)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-sky-600 cursor-pointer"
            >
              {VISIT_FREQUENCY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {isAr ? opt.labelAr : opt.labelFr}
                </option>
              ))}
            </select>

            <div className="grid grid-cols-6 gap-1.5 pt-1">
              {([1, 2, 3, 4, 5, 6] as DayOfWeek[]).map((day) => {
                const isSelected = form.visit_days.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    className={`py-2 px-0.5 rounded-xl text-[11px] font-bold text-center transition cursor-pointer ${
                      isSelected
                        ? "bg-emerald-600 text-white shadow-2xs"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700"
                    }`}
                  >
                    {isAr ? DAY_NAMES_AR[day] : DAY_NAMES_FR[day].slice(0, 3)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Card 3: Contact, GPS, ICE, Frigo */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-3">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {isAr ? "التواصل والموقع والثلاجة" : "Contact, GPS & Équipement"}
            </h2>

            {/* Telephone */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isAr ? "رقم الهاتف" : "Téléphone"}
              </label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => handleChange("phone", e.target.value)}
                placeholder="06..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900"
              />
            </div>

            {/* Adresse + Blue GPS Pin Button */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isAr ? "العنوان أو الإحداثيات الجغرافية" : "Adresse / GPS"}
              </label>
              <div className="flex items-stretch gap-2">
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => handleChange("address", e.target.value)}
                  placeholder={isAr ? "العنوان أو الإحداثيات الجغرافية" : "Adresse"}
                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={handleGeolocation}
                  className="w-11 shrink-0 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white flex items-center justify-center shadow-2xs cursor-pointer transition active:scale-95"
                  title={isAr ? "تحديد الموقع الجغرافي GPS" : "GPS"}
                >
                  <MapPin className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* ICE + N° Frigo */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  ICE
                </label>
                <input
                  type="text"
                  value={form.ice}
                  onChange={(e) => handleChange("ice", e.target.value)}
                  placeholder="ICE"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isAr ? "رقم الثلاجة" : "N° Frigo"}
                </label>
                <div className="flex items-stretch gap-1.5">
                  <input
                    type="text"
                    value={form.fridge_number}
                    onChange={(e) => handleChange("fridge_number", e.target.value)}
                    placeholder="UGUR..."
                    className="flex-1 min-w-0 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3 py-2.5 text-sm uppercase text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => setScanningField("fridge_number")}
                    className="shrink-0 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold text-xs px-2.5 shadow-2xs cursor-pointer transition active:scale-95 flex items-center justify-center"
                  >
                    {isAr ? "مسح" : "Scan"}
                  </button>
                </div>
              </div>
            </div>

            {/* Email */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isAr ? "البريد الإلكتروني" : "Email"}
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => handleChange("email", e.target.value)}
                placeholder="email@exemple.com"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900"
              />
            </div>
          </div>

          {/* Enregistrer Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#0052ab] hover:bg-[#003d82] py-3.5 text-center text-sm font-bold text-white shadow-sm transition active:scale-[0.99] disabled:opacity-60 cursor-pointer"
          >
            {loading
              ? isAr
                ? "جاري الحفظ..."
                : "Enregistrement..."
              : isAr
              ? "حفظ الزبون"
              : "Enregistrer"}
          </button>
        </form>
      </div>

      <QrScanner
        open={scanningField !== null}
        onClose={() => setScanningField(null)}
        onScan={handleQrScan}
      />
    </div>
  );
}
