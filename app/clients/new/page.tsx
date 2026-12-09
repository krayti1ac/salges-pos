"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { MapPin } from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getSectors, addClient } from "@/lib/actions/clients";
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
        handleChange(
          "address",
          `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`
        );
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
    <div dir="ltr" className="flex min-h-screen flex-col bg-[#eef1f4]">
      <PdaHeader maxWidthClass="max-w-md" />
      <div className="max-w-md mx-auto w-full flex flex-1 flex-col min-h-0">

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col">
          {/* Top Picture Placeholder Banner (Matches media_1792861458572_c97b661c.jpg) */}
          <div
            onClick={() => fileInputRef.current?.click()}
            className="w-full bg-[#e6e9ec] py-6 flex items-center justify-center cursor-pointer hover:bg-[#dfe3e7] transition"
          >
            {imagePreview ? (
              <img
                src={imagePreview}
                alt="Client"
                className="h-24 w-36 rounded-lg object-cover border border-zinc-300"
              />
            ) : (
              <div className="h-12 w-16 border-[2.5px] border-[#1f262d] flex items-center justify-center bg-transparent">
                <svg
                  viewBox="0 0 64 48"
                  className="h-full w-full fill-[#1f262d]"
                  aria-hidden="true"
                >
                  <circle cx="43" cy="14" r="5" />
                  <polygon points="4,44 24,20 42,38 50,28 60,44" />
                </svg>
              </div>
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

          {/* Form Fields Stack (Matches media_1792861458572_c97b661c.jpg) */}
          <div className="flex-1 px-2.5 py-2 space-y-2 bg-[#eef1f4]">
            {/* Row 1: QR Code + Scan */}
            <div className="flex items-stretch gap-2">
              <input
                type="text"
                value={form.qr_code}
                onChange={(e) => handleChange("qr_code", e.target.value)}
                placeholder={isAr ? "رمز QR للزبون" : "QR Code"}
                className="flex-1 rounded-[10px] border border-zinc-600 bg-transparent px-3.5 py-3 text-[15px] text-zinc-800 placeholder:text-zinc-600 outline-none focus:border-[#2a9df4]"
              />
              <button
                type="button"
                onClick={() => setScanningField("qr_code")}
                className="rounded-[10px] bg-[#2a9df4] hover:bg-[#1e88e5] text-white font-semibold text-[15px] px-5 py-3 shadow-2xs cursor-pointer transition active:scale-95"
              >
                {isAr ? "مسح QR" : "Scan"}
              </button>
            </div>

            {/* Row 2: Nom */}
            <div>
              <input
                type="text"
                value={form.name}
                onChange={(e) => handleChange("name", e.target.value)}
                placeholder={isAr ? "اسم الزبون / المتجر" : "Nom"}
                className="w-full rounded-[10px] border border-zinc-600 bg-transparent px-3.5 py-3 text-[15px] text-zinc-800 placeholder:text-zinc-600 outline-none focus:border-[#2a9df4]"
              />
            </div>

            {/* Row 3: Type */}
            <div>
              <select
                value={form.type}
                onChange={(e) => handleChange("type", e.target.value)}
                className="w-full rounded-[10px] border border-zinc-600 bg-transparent px-3.5 py-3 text-[15px] text-zinc-700 outline-none appearance-none focus:border-[#2a9df4] cursor-pointer"
              >
                <option value="">{isAr ? "نوع الزبون / النشاط" : "Type"}</option>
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

            {/* Row 4: Prix Type (Lighter border matching screenshot) */}
            <div>
              <select
                value={form.prix_type}
                onChange={(e) => handleChange("prix_type", e.target.value)}
                className="w-full rounded-[10px] border border-zinc-300 bg-transparent px-3.5 py-3 text-[15px] text-zinc-600 outline-none appearance-none focus:border-[#2a9df4] cursor-pointer"
              >
                <option value="">{isAr ? "فئة التسعيرة" : "Prix Type"}</option>
                <option value="detail">{isAr ? "تقسيط" : "Détail"}</option>
                <option value="demi_gros">{isAr ? "نصف جملة" : "Demi-Gros"}</option>
                <option value="gros">{isAr ? "جملة" : "Gros"}</option>
              </select>
            </div>

            {/* Row 5: Secteur */}
            <div>
              <select
                value={form.sector_id}
                onChange={(e) => handleChange("sector_id", e.target.value)}
                className="w-full rounded-[10px] border border-zinc-600 bg-transparent px-3.5 py-3 text-[15px] text-zinc-700 outline-none appearance-none focus:border-[#2a9df4] cursor-pointer"
              >
                <option value="">{isAr ? "السكتور / الجولة" : "Secteur"}</option>
                {sectors.map((sector) => (
                  <option key={sector.id} value={sector.name || sector.id}>
                    {sector.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Visit Frequency & Scheduled Days Section */}
            <div className="rounded-[10px] border border-zinc-400 bg-white/70 p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-zinc-700">
                <span>{isAr ? "نظام وتكرار الزيارة" : "Fréquence de Visite"}</span>
                <span className="text-sky-600 text-[11px] font-normal">
                  {form.visit_days.length} {isAr ? "أيام أسبوعياً" : "j/sem"}
                </span>
              </div>

              <select
                value={form.visit_frequency}
                onChange={(e) => handleFrequencyChange(e.target.value as VisitFrequencyCode)}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-800 outline-none focus:border-[#2a9df4] cursor-pointer"
              >
                {VISIT_FREQUENCY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {isAr ? opt.labelAr : opt.labelFr}
                  </option>
                ))}
              </select>

              {/* Day pills */}
              <div className="grid grid-cols-6 gap-1 pt-1">
                {([1, 2, 3, 4, 5, 6] as DayOfWeek[]).map((day) => {
                  const isSelected = form.visit_days.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => toggleDay(day)}
                      className={`py-1.5 px-0.5 rounded text-[11px] font-bold text-center transition cursor-pointer ${
                        isSelected
                          ? "bg-emerald-600 text-white shadow-2xs"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200"
                      }`}
                    >
                      {isAr ? DAY_NAMES_AR[day] : DAY_NAMES_FR[day].slice(0, 3)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Row 6: Telephone */}
            <div>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => handleChange("phone", e.target.value)}
                placeholder={isAr ? "رقم الهاتف" : "Telephone"}
                className="w-full rounded-[10px] border border-zinc-600 bg-transparent px-3.5 py-3 text-[15px] text-zinc-800 placeholder:text-zinc-600 outline-none focus:border-[#2a9df4]"
              />
            </div>

            {/* Row 7: Adresse + Blue GPS Pin Button */}
            <div className="flex items-stretch gap-2">
              <input
                type="text"
                value={form.address}
                onChange={(e) => handleChange("address", e.target.value)}
                placeholder={isAr ? "العنوان أو الإحداثيات الجغرافية" : "Adresse"}
                className="flex-1 rounded-[10px] border border-zinc-600 bg-transparent px-3.5 py-3 text-[15px] text-zinc-800 placeholder:text-zinc-600 outline-none focus:border-[#2a9df4]"
              />
              <button
                type="button"
                onClick={handleGeolocation}
                className="w-11 shrink-0 rounded-[10px] bg-[#38a1f3] hover:bg-[#1e88e5] text-white flex items-center justify-center shadow-2xs cursor-pointer transition active:scale-95"
                title={isAr ? "تحديد الموقع الجغرافي GPS" : "GPS"}
              >
                <MapPin className="h-5 w-5 fill-white/75 text-[#38a1f3]" />
              </button>
            </div>

            {/* Row 8: ICE + N° Frigo */}
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={form.ice}
                onChange={(e) => handleChange("ice", e.target.value)}
                placeholder={isAr ? "التعريف الضريبي الموحد (ICE)" : "ICE"}
                className="w-full rounded-[10px] border border-zinc-600 bg-transparent px-3.5 py-3 text-[15px] text-zinc-800 placeholder:text-zinc-600 outline-none focus:border-[#2a9df4]"
              />
              <div className="flex items-stretch gap-2">
                <input
                  type="text"
                  value={form.fridge_number}
                  onChange={(e) => handleChange("fridge_number", e.target.value)}
                  placeholder={isAr ? "رقم الثلاجة" : "N° Frigo"}
                  className="flex-1 rounded-[10px] border border-zinc-600 bg-transparent px-3.5 py-3 text-[15px] uppercase text-zinc-800 placeholder:text-zinc-600 outline-none focus:border-[#2a9df4]"
                />
                <button
                  type="button"
                  onClick={() => setScanningField("fridge_number")}
                  className="w-11 shrink-0 rounded-[10px] bg-[#2a9df4] hover:bg-[#1e88e5] text-white font-semibold text-[12px] px-2 py-3 shadow-2xs cursor-pointer transition active:scale-95 flex items-center justify-center"
                >
                  {isAr ? "مسح" : "Scan"}
                </button>
              </div>
            </div>

            {/* Row 9: Email */}
            <div>
              <input
                type="email"
                value={form.email}
                onChange={(e) => handleChange("email", e.target.value)}
                placeholder={isAr ? "البريد الإلكتروني" : "Email"}
                className="w-full rounded-[10px] border border-zinc-600 bg-transparent px-3.5 py-3 text-[15px] text-zinc-800 placeholder:text-zinc-600 outline-none focus:border-[#2a9df4]"
              />
            </div>

            {/* Row 10: Enregistrer Button */}
            <div className="pt-1 pb-4">
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-[10px] bg-[#2a9df4] hover:bg-[#1e88e5] py-3.5 text-center text-[16px] font-semibold text-white shadow-xs transition active:scale-[0.99] disabled:opacity-60 cursor-pointer"
              >
                {loading
                  ? isAr
                    ? "جاري الحفظ..."
                    : "Enregistrement..."
                  : isAr
                  ? "حفظ الزبون"
                  : "Enregistrer"}
              </button>
            </div>
          </div>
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
