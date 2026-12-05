"use client";

import { useEffect, useState, useCallback } from "react";
import { toast } from "sonner";
import { MapPin, RefreshCw, Save, Calendar } from "lucide-react";
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getAdminSectors, updateSector } from "@/lib/actions/admin";
import type { AdminSector } from "@/lib/types/admin";

const WEEK_DAYS = [
  { value: "Lundi", ar: "الإثنين" },
  { value: "Mardi", ar: "الثلاثاء" },
  { value: "Mercredi", ar: "الأربعاء" },
  { value: "Jeudi", ar: "الخميس" },
  { value: "Vendredi", ar: "الجمعة" },
  { value: "Samedi", ar: "السبت" },
  { value: "Dimanche", ar: "الأحد" },
];

export default function SectorsPage() {
  const { agency, isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [sectors, setSectors] = useState<AdminSector[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { name: string; visit_days: string[] }>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await getAdminSectors(agency?.id);
      setSectors(list);
      const d: Record<string, { name: string; visit_days: string[] }> = {};
      for (const s of list) d[s.id] = { name: s.name, visit_days: s.visit_days || [] };
      setDrafts(d);
    } catch {
      toast.error(isAr ? "تعذر تحميل القطاعات" : "Erreur de chargement des secteurs");
    } finally {
      setLoading(false);
    }
  }, [agency?.id, isAr]);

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

  const toggleDay = (sectorId: string, day: string) => {
    setDrafts((prev) => {
      const cur = prev[sectorId] || { name: "", visit_days: [] };
      const has = cur.visit_days.includes(day);
      const next = has ? cur.visit_days.filter((x) => x !== day) : [...cur.visit_days, day];
      return { ...prev, [sectorId]: { ...cur, visit_days: next } };
    });
  };

  const setName = (sectorId: string, name: string) => {
    setDrafts((prev) => ({
      ...prev,
      [sectorId]: { ...(prev[sectorId] || { visit_days: [] }), name },
    }));
  };

  const save = async (s: AdminSector) => {
    const draft = drafts[s.id];
    if (!draft) return;
    if (!draft.name.trim()) {
      toast.warning(isAr ? "اسم القطاع مطلوب" : "Nom du secteur requis");
      return;
    }
    setSavingId(s.id);
    try {
      const res = await updateSector(s.id, { name: draft.name, visit_days: draft.visit_days });
      if (res.success) {
        setSectors((prev) =>
          prev.map((x) =>
            x.id === s.id ? { ...x, name: draft.name, visit_days: draft.visit_days } : x
          )
        );
        toast.success(isAr ? "تم حفظ القطاع" : "Secteur enregistré");
      } else {
        toast.error(res.error || (isAr ? "فشل الحفظ" : "Erreur d'enregistrement"));
      }
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-[#e6ecf2] to-[#d5dfe8] dark:from-[#090d16] dark:to-[#0f172a]">
      <PdaHeader
        title={isAr ? "القطاعات وأيام الزيارة" : "Secteurs & Jours de visite"}
        subtitle={isAr ? `${sectors.length} قطاع` : `${sectors.length} secteurs`}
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
        ) : sectors.length === 0 ? (
          <p className="py-10 text-center text-sm text-zinc-500">
            {isAr ? "لا توجد قطاعات" : "Aucun secteur"}
          </p>
        ) : (
          sectors.map((s) => {
            const draft = drafts[s.id] || { name: s.name, visit_days: s.visit_days || [] };
            return (
              <section
                key={s.id}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 shadow-xs space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <MapPin className="h-4 w-4 text-[#e66712] shrink-0" />
                    <span className="text-xs font-mono text-zinc-500">{s.code}</span>
                    <span className="text-[10px] text-zinc-400">
                      • {s.clients_count} {isAr ? "زبون" : "clients"}
                    </span>
                  </div>
                </div>

                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => setName(s.id, e.target.value)}
                  placeholder={isAr ? "اسم القطاع" : "Nom du secteur"}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-bold text-zinc-800 outline-none focus:border-[#0059b3]"
                />

                <div>
                  <p className="mb-1.5 flex items-center gap-1 text-[11px] font-bold text-zinc-500">
                    <Calendar className="h-3.5 w-3.5" />
                    {isAr ? "أيام زيارة الزبناء" : "Jours de visite"}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEK_DAYS.map((d) => {
                      const active = draft.visit_days.includes(d.value);
                      return (
                        <button
                          key={d.value}
                          type="button"
                          onClick={() => toggleDay(s.id, d.value)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                            active
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : "border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-50"
                          }`}
                        >
                          {isAr ? d.ar : d.value.slice(0, 3)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void save(s)}
                  disabled={savingId === s.id}
                  className="w-full rounded-xl bg-[#0059b3] hover:bg-[#004a99] text-white font-bold py-2 text-sm flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {savingId === s.id ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  {isAr ? "حفظ" : "Enregistrer"}
                </button>
              </section>
            );
          })
        )}
      </main>
    </div>
  );
}