"use client";

import { useEffect, useState, useCallback } from "react";
import { toast } from "sonner";
import { MapPin, RefreshCw, Save, Calendar } from "lucide-react";
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";

type DayKey = "lundi" | "mardi" | "mercredi" | "jeudi" | "vendredi" | "samedi" | "dimanche";

interface SectorRow {
  secteur: string;
  lundi: boolean;
  mardi: boolean;
  mercredi: boolean;
  jeudi: boolean;
  vendredi: boolean;
  samedi: boolean;
  dimanche: boolean;
}

const WEEK_DAYS: { key: DayKey; ar: string; fr: string }[] = [
  { key: "lundi", ar: "الإثنين", fr: "Lun" },
  { key: "mardi", ar: "الثلاثاء", fr: "Mar" },
  { key: "mercredi", ar: "الأربعاء", fr: "Mer" },
  { key: "jeudi", ar: "الخميس", fr: "Jeu" },
  { key: "vendredi", ar: "الجمعة", fr: "Ven" },
  { key: "samedi", ar: "السبت", fr: "Sam" },
  { key: "dimanche", ar: "الأحد", fr: "Dim" },
];

const emptyRow = (secteur: string): SectorRow => ({
  secteur,
  lundi: false,
  mardi: false,
  mercredi: false,
  jeudi: false,
  vendredi: false,
  samedi: false,
  dimanche: false,
});

export default function SectorsPage() {
  const { seller, isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [rows, setRows] = useState<SectorRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const ownerCode = seller?.seller_code || "";

  const load = useCallback(async () => {
    if (!ownerCode) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(
        `/api/sync-sectors?ownerCode=${encodeURIComponent(ownerCode)}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      const list: SectorRow[] = Array.isArray(json?.customAffectations)
        ? json.customAffectations.map((r: any) => ({ ...emptyRow(String(r.secteur || "")), ...r }))
        : [];
      setRows(list);
    } catch {
      toast.error(isAr ? "تعذر تحميل السكتور" : "Erreur de chargement des secteurs");
    } finally {
      setLoading(false);
    }
  }, [ownerCode, isAr]);

  useEffect(() => {
    if (isAuthenticated) void load();
  }, [isAuthenticated, load]);

  if (!isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-[#e6ecf2] to-[#d5dfe8]">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-[#0059b3]" />
      </div>
    );
  }

  const toggleDay = (index: number, day: DayKey) => {
    setRows((prev) =>
      prev.map((r, i) => (i === index ? { ...r, [day]: !r[day] } : r))
    );
  };

  const save = async () => {
    if (!ownerCode || rows.length === 0) return;
    setSaving(true);
    try {
      const res = await fetch("/api/sync-sectors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ownerCode, schedule: rows }),
      });
      const json = await res.json();
      if (json?.success) {
        toast.success(isAr ? "تم حفظ أيام الزيارة" : "Jours de visite enregistrés");
      } else {
        toast.error(json?.error || (isAr ? "فشل الحفظ" : "Erreur d'enregistrement"));
      }
    } catch {
      toast.error(isAr ? "تعذر الاتصال بالخادم" : "Erreur de connexion au serveur");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-[#e6ecf2] to-[#d5dfe8] dark:from-[#090d16] dark:to-[#0f172a]">
      <PdaHeader
        title={isAr ? "السكتور وأيام الزيارة" : "Secteurs & Jours de visite"}
        subtitle={
          isAr ? `${rows.length} سكتور — ${ownerCode}` : `${rows.length} secteurs — ${ownerCode}`
        }
        code="SEC"
        backHref="/"
        maxWidthClass="max-w-md"
        actions={
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className={POS_HEADER_ICON_BTN_CLASS}
            title={isAr ? "تحديث" : "Actualiser"}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        }
      />
      <main
        dir={isAr ? "rtl" : "ltr"}
        className="flex-1 overflow-auto px-3 py-2 max-w-md mx-auto w-full space-y-2 pb-6"
      >
        {loading ? (
          <p className="py-10 text-center text-sm text-zinc-500">
            {isAr ? "جاري التحميل..." : "Chargement..."}
          </p>
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-zinc-500">
            {isAr ? "لا يوجد سكتور لهذا المستخدم" : "Aucun secteur pour cet utilisateur"}
          </p>
        ) : (
          <>
            {rows.map((r, index) => (
              <section
                key={r.secteur + index}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 shadow-xs space-y-2.5"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="h-4 w-4 text-[#e66712] shrink-0" />
                  <span className="text-sm font-bold text-zinc-800 dark:text-zinc-100 truncate">
                    {r.secteur}
                  </span>
                </div>

                <div>
                  <p className="mb-1.5 flex items-center gap-1 text-[11px] font-bold text-zinc-500">
                    <Calendar className="h-3.5 w-3.5" />
                    {isAr ? "أيام زيارة الزبناء" : "Jours de visite"}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEK_DAYS.map((d) => {
                      const active = r[d.key];
                      return (
                        <button
                          key={d.key}
                          type="button"
                          onClick={() => toggleDay(index, d.key)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                            active
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : "border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-50"
                          }`}
                        >
                          {isAr ? d.ar : d.fr}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            ))}

            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="w-full rounded-xl bg-[#0059b3] hover:bg-[#004a99] text-white font-bold py-2.5 text-sm flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {saving ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {isAr ? "حفظ أيام الزيارة" : "Enregistrer les jours"}
            </button>
          </>
        )}
      </main>
    </div>
  );
}