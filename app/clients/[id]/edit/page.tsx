"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MapPin, Phone, FileText, Building2, Save } from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getClientsByAgency, updateClient } from "@/lib/actions/clients";
import { toast } from "sonner";
import QrScanner from "@/components/qr-scanner";
import type { Client } from "@/lib/types/sales";

export default function EditClientPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { agency, seller, isAuthenticated } = useSeller();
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!client) return;
    if (!form.name.trim()) {
      toast.error(isAr ? "يرجى إدخال اسم الزبون" : "Veuillez saisir le nom");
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
      <div className="flex min-h-screen flex-col bg-[#eef1f4]" dir={isAr ? "rtl" : "ltr"}>
        <PdaHeader maxWidthClass="max-w-md" />
        <main className="flex-1 p-4">
          <div className="max-w-md mx-auto">
            <div className="rounded-lg bg-white p-6 shadow-sm border border-zinc-200 text-center">
              <p className="text-zinc-500">{isAr ? "جاري التحميل..." : "Chargement..."}</p>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#eef1f4]" dir={isAr ? "rtl" : "ltr"}>
      <PdaHeader
        subtitle={`${client.name} (#${client.code})`}
        maxWidthClass="max-w-md"
      />
      <main className="flex-1 p-4">
        <div className="max-w-md mx-auto">

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="rounded-lg bg-white p-5 shadow-sm border border-zinc-200 space-y-3">
            {/* Row 1: QR Code + Scan */}
            <div className="flex items-stretch gap-2">
              <input
                type="text"
                value={form.qr_code}
                onChange={(e) => handleChange("qr_code", e.target.value)}
                placeholder={isAr ? "رمز QR للزبون" : "QR Code"}
                className="flex-1 rounded-lg border border-zinc-600 bg-transparent px-3.5 py-3 text-zinc-800 placeholder:text-zinc-600 outline-none focus:border-[#0059b3] transition"
              />
              <button
                type="button"
                onClick={() => setScanningField("qr_code")}
                className="rounded-lg bg-[#0059b3] hover:bg-[#004a99] text-white font-semibold px-4 py-3 shadow-2xs cursor-pointer transition"
              >
                {isAr ? "مسح QR" : "SCAN"}
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1">
                {isAr ? "اسم الزبون / المتجر" : "Nom du client"}
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => handleChange("name", e.target.value)}
                placeholder={isAr ? "اسم الزبون" : "Nom"}
                className="w-full rounded-lg border border-zinc-300 bg-transparent px-3.5 py-3 text-zinc-800 placeholder:text-zinc-500 outline-none focus:border-[#0059b3] transition"
              />
            </div>

            <div className="flex items-stretch gap-2">
              <div className="flex-1">
                <label className="block text-xs font-medium text-zinc-500 mb-1">
                  {isAr ? "رقم الهاتف" : "Téléphone"}
                </label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => handleChange("phone", e.target.value)}
                  placeholder={isAr ? "رقم الهاتف" : "Téléphone"}
                  className="w-full rounded-lg border border-zinc-300 bg-transparent px-3.5 py-3 text-zinc-800 placeholder:text-zinc-500 outline-none focus:border-[#0059b3] transition"
                />
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  if (typeof navigator !== "undefined" && navigator.geolocation) {
                    navigator.geolocation.getCurrentPosition(
                      (pos) => {
                        handleChange("latitude", pos.coords.latitude.toFixed(6));
                        handleChange("longitude", pos.coords.longitude.toFixed(6));
                        toast.success(isAr ? "تم تحديد الإحداثيات" : "Position GPS récupérée");
                      },
                      () => toast.error(isAr ? "تعذر تحديد الموقع" : "Impossible GPS")
                    );
                  }
                }}
                className="shrink-0 rounded-lg bg-[#38a1f3] hover:bg-[#1e88e5] text-white p-3.5 shadow-2xs cursor-pointer transition"
                title={isAr ? "تحديد الإحداثيات الجغرافية GPS" : "GPS"}
              >
                <MapPin className="h-5 w-5" />
              </button>
            </div>

            {/* Latitude/Longitude fields - desktop only */}
            <div className="hidden lg:block grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1">
                  {isAr ? "خط العرض (緯ة)" : "Latitude"}
                </label>
                <input
                  type="text"
                  value={form.latitude}
                  onChange={(e) => handleChange("latitude", e.target.value)}
                  placeholder={isAr ? "예緯度" : "Latitude"}
                  className="w-full rounded-lg border border-zinc-300 bg-transparent px-3.5 py-3 text-zinc-800 placeholder:text-zinc-500 outline-none focus:border-[#0059b3] transition"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1">
                  {isAr ? "خط الطول (طول)" : "Longitude"}
                </label>
                <input
                  type="text"
                  value={form.longitude}
                  onChange={(e) => handleChange("longitude", e.target.value)}
                  placeholder={isAr ? "예طول" : "Longitude"}
                  className="w-full rounded-lg border border-zinc-300 bg-transparent px-3.5 py-3 text-zinc-800 placeholder:text-zinc-500 outline-none focus:border-[#0059b3] transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1">
                {isAr ? "العنوان الحقيقي" : "Adresse réelle"}
              </label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => handleChange("address", e.target.value)}
                placeholder={isAr ? "العنوان الحقيقي للمحل" : "Adresse réelle du magasin"}
                className="w-full rounded-lg border border-zinc-300 bg-transparent px-3.5 py-3 text-zinc-800 placeholder:text-zinc-500 outline-none focus:border-[#0059b3] transition"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1">
                {isAr ? "ICE (التعريف الضريبي)" : "ICE fiscal"}
              </label>
              <input
                type="text"
                value={form.ice}
                onChange={(e) => handleChange("ice", e.target.value)}
                placeholder={isAr ? "ICE" : "ICE"}
                className="w-full rounded-lg border border-zinc-300 bg-transparent px-3.5 py-3 text-zinc-800 placeholder:text-zinc-500 outline-none focus:border-[#0059b3] transition"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1">
                {isAr ? "رقم الثلاجة" : "N° Frigo"}
              </label>
              <div className="flex items-stretch gap-2">
                <input
                  type="text"
                  value={form.fridge_number}
                  onChange={(e) => handleChange("fridge_number", e.target.value)}
                  placeholder="UGUR6850"
                  className="flex-1 rounded-lg border border-zinc-300 bg-transparent px-3.5 py-3 uppercase text-zinc-800 placeholder:text-zinc-500 outline-none focus:border-[#0059b3] transition"
                />
                <button
                  type="button"
                  onClick={() => setScanningField("fridge_number")}
                  className="w-11 shrink-0 rounded-lg bg-[#0059b3] hover:bg-[#004a99] text-white font-semibold text-[12px] px-2 py-3 shadow-2xs cursor-pointer transition flex items-center justify-center"
                >
                  {isAr ? "مسح" : "Scan"}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1">
                {isAr ? "ملاحظات" : "Notes"}
              </label>
              <textarea
                value={form.notes}
                onChange={(e) => handleChange("notes", e.target.value)}
                placeholder={isAr ? "ملاحظات إضافية..." : "Notes complémentaires..."}
                rows={3}
                className="w-full rounded-lg border border-zinc-300 bg-transparent px-3.5 py-3 text-zinc-800 placeholder:text-zinc-500 outline-none focus:border-[#0059b3] transition"
              />
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-lg bg-[#0059b3] hover:bg-[#004a99] text-white py-3.5 font-semibold text-[15px] shadow-sm transition disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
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



