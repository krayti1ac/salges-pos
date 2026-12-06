"use client";

import { useEffect, useState, useCallback } from "react";
import { toast } from "sonner";
import { MapPin, RefreshCw, Save, Calendar, Plus, Users } from "lucide-react";
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getClientsByAgency } from "@/lib/actions/clients";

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

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

export default function SectorsPage() {
  const { seller, agency, isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [rows, setRows] = useState<SectorRow[]>([]);
  const [clientCounts, setClientCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [viewMode, toggleViewMode] = useViewMode("sectors", "cards");

  const ownerCode = seller?.seller_code || "";

  const load = useCallback(async () => {
    if (!ownerCode) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [secRes, clients] = await Promise.all([
        fetch(`/api/sync-sectors?ownerCode=${encodeURIComponent(ownerCode)}`, {
          cache: "no-store",
        }),
        getClientsByAgency(
          agency?.code || agency?.name || agency?.id || "",
          seller?.seller_code
        ).catch(() => []),
      ]);
      const json = await secRes.json();
      const list: SectorRow[] = Array.isArray(json?.customAffectations)
        ? json.customAffectations.map((r: any) => ({
            ...emptyRow(String(r.secteur || "")),
            ...r,
          }))
        : [];
      setRows(list);

      const counts: Record<string, number> = {};
      for (const c of clients) {
        const name = c.sector?.name;
        if (!name) continue;
        counts[norm(name)] = (counts[norm(name)] || 0) + 1;
      }
      setClientCounts(counts);
    } catch {
      toast.error(isAr ? "تعذر تحميل السكتور" : "Erreur de chargement des secteurs");
    } finally {
      setLoading(false);
    }
  }, [ownerCode, agency?.code, agency?.name, agency?.id, seller?.seller_code, isAr]);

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
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, [day]: !r[day] } : r)));
  };

  const setName = (index: number, value: string) => {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, secteur: value } : r)));
  };

  const addSector = () => {
    setRows((prev) => [...prev, emptyRow("")]);
  };

  const save = async () => {
    if (!ownerCode) return;
    const clean = rows
      .map((r) => ({ ...r, secteur: r.secteur.trim() }))
      .filter((r) => r.secteur.length > 0);
    if (clean.length === 0) {
      toast.warning(isAr ? "أضف سكتور واحداً على الأقل" : "Ajoutez au moins un secteur");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/sync-sectors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ownerCode, schedule: clean }),
      });
      const json = await res.json();
      if (json?.success) {
        setRows(clean);
        toast.success(isAr ? "تم حفظ السكتور وأيام الزيارة" : "Secteurs et jours enregistrés");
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
          <>
            <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className={POS_HEADER_ICON_BTN_CLASS}
              title={isAr ? "تحديث" : "Actualiser"}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </>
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
        ) : (
          <>
            <button
              type="button"
              onClick={addSector}
              className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {isAr ? "إضافة سكتور" : "Ajouter un secteur"}
            </button>

            {rows.length === 0 ? (
              <p className="py-10 text-center text-sm text-zinc-500">
                {isAr ? "لا يوجد سكتور لهذا المستخدم" : "Aucun secteur pour cet utilisateur"}
              </p>
            ) : viewMode === "table" ? (
              <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xs overflow-x-auto">
                <table className="w-full min-w-0 border-collapse text-xs">
                  <thead>
                    <tr className="bg-zinc-50 dark:bg-zinc-800/70 border-b border-zinc-200 dark:border-zinc-700">
                      <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">
                        {isAr ? "السكتور" : "Secteur"}
                      </th>
                      <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase whitespace-nowrap">
                        {isAr ? "زبناء" : "Cli."}
                      </th>
                      <th className="px-2 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">
                        {isAr ? "أيام الزيارة" : "Jours"}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {rows.map((r, index) => {
                      const count = clientCounts[norm(r.secteur)] || 0;
                      return (
                        <tr key={index}>
                          <td className="px-2 py-2 min-w-[110px]">
                            <input
                              type="text"
                              value={r.secteur}
                              onChange={(e) => setName(index, e.target.value)}
                              placeholder={isAr ? "اسم السكتور" : "Nom"}
                              className="w-full rounded-md border border-zinc-200 px-1.5 py-1 text-xs font-bold text-zinc-800 outline-none focus:border-[#0059b3]"
                            />
                          </td>
                          <td className="px-1.5 py-2 text-center font-mono font-bold text-sky-700 whitespace-nowrap">
                            {count}
                          </td>
                          <td className="px-1.5 py-2">
                            <div className="flex flex-wrap gap-1 justify-center">
                              {WEEK_DAYS.map((d) => {
                                const active = r[d.key];
                                return (
                                  <button
                                    key={d.key}
                                    type="button"
                                    onClick={() => toggleDay(index, d.key)}
                                    className={`rounded border px-1.5 py-0.5 text-[10px] font-bold cursor-pointer ${
                                      active
                                        ? "border-emerald-600 bg-emerald-600 text-white"
                                        : "border-zinc-300 bg-white text-zinc-500"
                                    }`}
                                    title={isAr ? d.ar : d.fr}
                                  >
                                    {(isAr ? d.ar.replace(/^ال/, "") : d.fr).slice(0, 3)}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              rows.map((r, index) => {
                const count = clientCounts[norm(r.secteur)] || 0;
                return (
                  <section
                    key={index}
                    className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 shadow-xs space-y-2.5"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <MapPin className="h-4 w-4 text-[#e66712] shrink-0" />
                      <input
                        type="text"
                        value={r.secteur}
                        onChange={(e) => setName(index, e.target.value)}
                        placeholder={isAr ? "اسم السكتور" : "Nom du secteur"}
                        className="flex-1 min-w-0 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm font-bold text-zinc-800 outline-none focus:border-[#0059b3]"
                      />
                      <span className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-sky-50 border border-sky-200 px-2 py-1 text-[11px] font-bold text-sky-700">
                        <Users className="h-3 w-3" />
                        {count}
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
                );
              })
            )}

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
              {isAr ? "حفظ" : "Enregistrer"}
            </button>
          </>
        )}
      </main>
    </div>
  );
}