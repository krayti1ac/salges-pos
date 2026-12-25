"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MapPin, Phone, FileText, Building2, Save } from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getClientsByAgency, updateClient } from "@/lib/actions/clients";
import { logFieldAuditEvent } from "@/lib/audit/field-audit-reporter";
import { toast } from "sonner";
import QrScanner from "@/components/qr-scanner";
import type { Client } from "@/lib/types/sales";
import { recordFieldGpsPing, evaluateGeofence, DEFAULT_GEOFENCE_RADIUS_M } from "@/lib/fleet/gps-ping-reporter";

export default function EditClientPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { agency, seller, isAuthenticated, canPerform } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [client, setClient] = useState<Client | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [scanningField, setScanningField] = useState<"qr_code" | "fridge_number" | null>(null);
  const scannedRef = useRef(false);

  const [form, setForm] = useState({
    qr_code: "",
    name: "",
    phone: "",
    ice: "",
    fridge_number: "",
    address: "",
    latitude: "",
    longitude: "",
    notes: "",
  });

  const loadClient = useCallback(async (clientId: string) => {
    setLoading(true);
    try {
      const agId = agency?.id || "11111111-0000-0000-0000-000000000105";
      const clients = await getClientsByAgency(
        agency?.code || agency?.name || agId,
        seller?.seller_code
      );
      const found = clients.find((c) => c.id === clientId || c.code === clientId);
      if (found) {
        setClient(found);
        setForm({
          qr_code: found.qr_code || "",
          name: found.name || "",
          phone: found.phone || "",
          ice: found.ice || "",
          fridge_number: found.fridge_number || "",
          address: found.address || "",
          latitude: found.latitude ? String(found.latitude) : "",
          longitude: found.longitude ? String(found.longitude) : "",
          notes: found.notes || "",
        });
      } else {
        toast.error(isAr ? "الزبون غير موجود" : "Client introuvable");
        router.back();
      }
    } catch {
      toast.error(isAr ? "تعذر تحميل بيانات الزبون" : "Erreur chargement client");
      router.back();
    } finally {
      setLoading(false);
    }
  }, [agency?.id, agency?.code, agency?.name, seller?.seller_code, router, isAr]);

  useEffect(() => {
    params.then((p) => loadClient(p.id));
  }, [params, loadClient]);

  useEffect(() => {
    scannedRef.current = false;
  }, [scanningField]);

  const handleChange = (field: string, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleQrScan = (text: string) => {
    if (scannedRef.current) return;
    scannedRef.current = true;
    handleChange(scanningField as string, text);
    setScanningField(null);
    toast.success(isAr ? "تم مسح رمز QR بنجاح" : "QR Code scanné avec succès");
  };

  const handlePointageGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error(isAr ? "المتصفح لا يدعم تحديد الموقع GPS" : "Géolocalisation non supportée");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        
        // Evaluate geofence
        const geofenceResult = evaluateGeofence(
          lat,
          lng,
          client?.latitude || lat,
          client?.longitude || lng,
          DEFAULT_GEOFENCE_RADIUS_M
        );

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
          client_code: client?.code || null,
          client_name: client?.name || null,
          geofence_distance_m: geofenceResult.distanceMeters,
          geofence_status: geofenceResult.status as "INSIDE" | "OUTSIDE" | "UNKNOWN",
          source: "PDA",
        });

        // Update form with new coordinates
        handleChange("latitude", String(lat));
        handleChange("longitude", String(lng));

        toast.success(
          isAr ? "تم التقاط موقع المحل GPS بنجاح 📍" : "Position GPS capturée 📍"
        );
      },
      () => {
        toast.error(
          isAr ? "تعذر التقاط إشارة GPS، تأكد من تفعيل الموقع" : "Impossible d'obtenir le signal GPS"
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!client) return;
    if (!form.name.trim()) {
      toast.error(isAr ? "يرجى إدخال اسم الزبون" : "Veuillez saisir le nom");
      return;
    }
    if (!canPerform("modifierClient")) {
      toast.error(
        isAr ? "ليس لديك صلاحية تعديل بيانات الزبون" : "Vous n'avez pas la permission de modifier le client"
      );
      return;
    }

    setSaving(true);
    try {
      await updateClient({
        clientId: client.id,
        qr_code: form.qr_code || null,
        name: form.name.trim(),
        phone: form.phone || null,
        ice: form.ice || null,
        fridge_number: form.fridge_number.trim().toUpperCase() || null,
        address: form.address || null,
        latitude: form.latitude ? parseFloat(form.latitude) : null,
        longitude: form.longitude ? parseFloat(form.longitude) : null,
        notes: form.notes || null,
      });
      logFieldAuditEvent({
        actionType: "CLIENT_EDITED",
        sellerCode: seller?.seller_code || "UNKNOWN",
        sellerName: seller?.full_name || null,
        agencyCode: agency?.code || null,
        entityType: "client",
        entityId: client.id,
        summary: `Client mis à jour: ${form.name.trim()}`,
        metadata: {
          client_code: client.code,
          source: "pos_client_edit",
          fields: [
            "qr_code",
            "name",
            "phone",
            "ice",
            "fridge_number",
            "address",
            "latitude",
            "longitude",
            "notes",
          ],
        },
      });
      toast.success(isAr ? "تم تحديث بيانات الزبون بنجاح" : "Client mis à jour");
      router.push(`/clients`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : isAr ? "حدث خطأ أثناء التحديث" : "Erreur mise à jour"
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading || !client) {
    return (
      <div className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]" dir={isAr ? "rtl" : "ltr"}>
        <PdaHeader maxWidthClass="max-w-lg" />
        <main className="flex-1 p-3.5">
          <div className="max-w-lg mx-auto">
            <div className="rounded-2xl bg-white dark:bg-slate-900 p-6 shadow-2xs border border-slate-200 dark:border-slate-800 text-center">
              <p className="text-slate-500 dark:text-slate-400">{isAr ? "جاري التحميل..." : "Chargement..."}</p>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]" dir={isAr ? "rtl" : "ltr"}>
      <PdaHeader
        subtitle={`${client.name} (#${client.code})`}
        maxWidthClass="max-w-lg"
      />
      <main className="flex-1 p-3.5 pb-8">
        <div className="max-w-lg mx-auto">

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="rounded-2xl bg-white dark:bg-slate-900 p-4 shadow-2xs border border-slate-200 dark:border-slate-800 space-y-3.5">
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
                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 transition"
                />
                <button
                  type="button"
                  onClick={() => setScanningField("qr_code")}
                  className="rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold text-xs px-4 py-2.5 shadow-2xs cursor-pointer transition"
                >
                  {isAr ? "مسح QR" : "SCAN"}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                {isAr ? "اسم الزبون / المتجر" : "Nom du client"}
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => handleChange("name", e.target.value)}
                placeholder={isAr ? "اسم الزبون" : "Nom"}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 transition"
              />
            </div>

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isAr ? "رقم الهاتف" : "Téléphone"}
                </label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => handleChange("phone", e.target.value)}
                  placeholder={isAr ? "رقم الهاتف" : "Téléphone"}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 transition"
                />
              </div>
              <button
                type="button"
                onClick={handlePointageGps}
                className="shrink-0 h-[42px] px-3.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white shadow-2xs cursor-pointer transition flex items-center gap-1.5 text-xs font-bold"
                title={isAr ? "تحديد الإحداثيات الجغرافية GPS" : "GPS"}
              >
                <MapPin className="h-4 w-4" />
                <span>📍 GPS</span>
              </button>
            </div>

            {/* Latitude/Longitude fields - desktop only */}
            <div className="hidden lg:grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isAr ? "خط العرض" : "Latitude"}
                </label>
                <input
                  type="text"
                  value={form.latitude}
                  onChange={(e) => handleChange("latitude", e.target.value)}
                  placeholder="Latitude"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 transition"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isAr ? "خط الطول" : "Longitude"}
                </label>
                <input
                  type="text"
                  value={form.longitude}
                  onChange={(e) => handleChange("longitude", e.target.value)}
                  placeholder="Longitude"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                {isAr ? "العنوان الحقيقي" : "Adresse réelle"}
              </label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => handleChange("address", e.target.value)}
                placeholder={isAr ? "العنوان الحقيقي للمحل" : "Adresse réelle du magasin"}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 transition"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isAr ? "ICE (التعريف الضريبي)" : "ICE fiscal"}
                </label>
                <input
                  type="text"
                  value={form.ice}
                  onChange={(e) => handleChange("ice", e.target.value)}
                  placeholder="ICE"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 transition"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isAr ? "رقم الثلاجة" : "N° Frigo"}
                </label>
                <div className="flex items-stretch gap-1.5">
                  <input
                    type="text"
                    value={form.fridge_number}
                    onChange={(e) => handleChange("fridge_number", e.target.value)}
                    placeholder="UGUR6850"
                    className="flex-1 min-w-0 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3 py-2.5 uppercase text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setScanningField("fridge_number")}
                    className="shrink-0 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold text-xs px-2.5 shadow-2xs cursor-pointer transition flex items-center justify-center"
                  >
                    {isAr ? "مسح" : "Scan"}
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                {isAr ? "ملاحظات" : "Notes"}
              </label>
              <textarea
                value={form.notes}
                onChange={(e) => handleChange("notes", e.target.value)}
                placeholder={isAr ? "ملاحظات إضافية..." : "Notes complémentaires..."}
                rows={3}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-sky-600 focus:bg-white dark:focus:bg-slate-900 transition"
              />
            </div>
          </div>

          <div className="pt-1">
            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-xl bg-[#0052ab] hover:bg-[#003d82] text-white py-3.5 font-bold text-sm shadow-sm transition disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
            >
              {saving ? (
                <Save className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{saving ? (isAr ? "جاري الحفظ..." : "Enregistrement...") : isAr ? "حفظ التعديلات" : "Enregistrer"}</span>
            </button>
          </div>
        </form>

        <QrScanner
          open={scanningField !== null}
          onClose={() => setScanningField(null)}
          onScan={handleQrScan}
        />
        </div>
      </main>
    </div>
  );
}



