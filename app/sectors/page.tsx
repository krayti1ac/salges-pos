"use client";

import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { toast } from "sonner";
import { MapPin, RefreshCw, Save, Calendar, Plus, Users, Navigation, X, Phone, Settings } from "lucide-react";
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import VisitDelayBadge from "@/components/common/VisitDelayBadge";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getClientsByAgency, updateClient } from "@/lib/actions/clients";
import type { Client } from "@/lib/types/sales";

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

const DAY_COLORS: Record<DayKey, { bg: string; border: string; text: string; hover: string }> = {
  lundi: { bg: "bg-blue-100 dark:bg-blue-900/40", border: "border-blue-300 dark:border-blue-700", text: "text-blue-800 dark:text-blue-200", hover: "hover:bg-blue-200 dark:hover:bg-blue-900/60" },
  mardi: { bg: "bg-indigo-100 dark:bg-indigo-900/40", border: "border-indigo-300 dark:border-indigo-700", text: "text-indigo-800 dark:text-indigo-200", hover: "hover:bg-indigo-200 dark:hover:bg-indigo-900/60" },
  mercredi: { bg: "bg-purple-100 dark:bg-purple-900/40", border: "border-purple-300 dark:border-purple-700", text: "text-purple-800 dark:text-purple-200", hover: "hover:bg-purple-200 dark:hover:bg-purple-900/60" },
  jeudi: { bg: "bg-pink-100 dark:bg-pink-900/40", border: "border-pink-300 dark:border-pink-700", text: "text-pink-800 dark:text-pink-200", hover: "hover:bg-pink-200 dark:hover:bg-pink-900/60" },
  vendredi: { bg: "bg-red-100 dark:bg-red-900/40", border: "border-red-300 dark:border-red-700", text: "text-red-800 dark:text-red-200", hover: "hover:bg-red-200 dark:hover:bg-red-900/60" },
  samedi: { bg: "bg-orange-100 dark:bg-orange-900/40", border: "border-orange-300 dark:border-orange-700", text: "text-orange-800 dark:text-orange-200", hover: "hover:bg-orange-200 dark:hover:bg-orange-900/60" },
  dimanche: { bg: "bg-amber-100 dark:bg-amber-900/40", border: "border-amber-300 dark:border-amber-700", text: "text-amber-800 dark:text-amber-200", hover: "hover:bg-amber-200 dark:hover:bg-amber-900/60" },
};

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
  const [sellerClients, setSellerClients] = useState<Client[]>([]);
  const [clientCounts, setClientCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [viewMode, toggleViewMode] = useViewMode("sectors", "cards");
  const [longPressedIndex, setLongPressedIndex] = useState<number | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [filteredDay, setFilteredDay] = useState<DayKey | null>(null);
  const [clientListSector, setClientListSector] = useState<string | null>(null);
  const [movingClientId, setMovingClientId] = useState<string | null>(null);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

  const ownerCode = seller?.seller_code || "";

  const startLongPress = (index: number) => {
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      setLongPressedIndex(index);
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try {
          navigator.vibrate(30);
        } catch {}
      }
    }, 550);
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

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

      setSellerClients(clients);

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

  const todayDayKey: DayKey = useMemo(() => {
    const map: DayKey[] = [
      "dimanche",
      "lundi",
      "mardi",
      "mercredi",
      "jeudi",
      "vendredi",
      "samedi",
    ];
    return map[new Date().getDay()] || "lundi";
  }, []);

  const weeklyVisitStats = useMemo(() => {
    const byDay = {} as Record<DayKey, { clients: number; sectors: number }>;
    for (const d of WEEK_DAYS) {
      const seenSectors = new Set<string>();
      let clientsSum = 0;
      let sectorsSum = 0;
      for (const r of rows) {
        if (!r[d.key]) continue;
        const key = norm(r.secteur || "");
        if (!key || seenSectors.has(key)) continue;
        seenSectors.add(key);
        sectorsSum += 1;
        clientsSum += clientCounts[key] || 0;
      }
      byDay[d.key] = { clients: clientsSum, sectors: sectorsSum };
    }
    return byDay;
  }, [rows, clientCounts]);

  const sectorOptions = useMemo(() => {
    const s = new Set<string>();
    for (const r of rows) if (r.secteur.trim()) s.add(r.secteur.trim());
    return Array.from(s);
  }, [rows]);

  const activeSectorKeys = useMemo(() => {
    if (!filteredDay) return null;
    return new Set(rows.filter((r) => r[filteredDay]).map((r) => norm(r.secteur || "")));
  }, [rows, filteredDay]);

  const visibleRows = useMemo(() => {
    if (!activeSectorKeys) return rows;
    return rows.filter((r) => activeSectorKeys.has(norm(r.secteur || "")));
  }, [rows, activeSectorKeys]);

  const clientListClients = useMemo(() => {
    if (!clientListSector) return [];
    const target = norm(clientListSector);
    return sellerClients.filter((c) => norm(c.sector?.name || "") === target);
  }, [clientListSector, sellerClients]);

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
            <div className="rounded-2xl border border-teal-200 dark:border-teal-900/60 bg-white dark:bg-zinc-900 p-3 shadow-xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="p-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 shrink-0">
                    <Calendar className="h-4 w-4" />
                  </div>
                  <h2 className="text-xs font-extrabold text-zinc-900 dark:text-zinc-100 truncate">
                    {isAr
                      ? "مجموع الزبائن للزيارة حسب أيام الأسبوع"
                      : "Clients à visiter par jour"}
                  </h2>
                </div>
                <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-teal-50 dark:bg-teal-950/60 px-2 py-0.5 text-[11px] font-extrabold text-teal-700 dark:text-teal-300">
                  <Users className="h-3 w-3" />
                  {sellerClients.length}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {WEEK_DAYS.map((d) => {
                  const stat = weeklyVisitStats[d.key] || { clients: 0, sectors: 0 };
                  const isToday = d.key === todayDayKey;
                  const hasVisits = stat.clients > 0;
                  return (
                    <button
                      key={d.key}
                      type="button"
                      onClick={() => setFilteredDay(d.key === filteredDay ? null : d.key)}
                      className={`rounded-xl border px-2 py-1.5 text-center transition ${
                        filteredDay === d.key
                          ? "border-teal-600 bg-teal-600/20 dark:bg-teal-900/30 ring-2 ring-teal-500/50"
                          : isToday
                          ? "border-teal-500 bg-teal-50/90 dark:bg-teal-950/50 ring-1 ring-teal-500/40"
                          : hasVisits
                          ? "border-zinc-200 dark:border-zinc-700 bg-zinc-50/80 dark:bg-zinc-800/60"
                          : "border-zinc-100 dark:border-zinc-800 bg-zinc-50/40 dark:bg-zinc-900/40 opacity-65"
                      }`}
                    >
                      <p
                        className={`text-[10px] font-bold truncate ${
                          isToday
                            ? "text-teal-800 dark:text-teal-300"
                            : "text-zinc-500 dark:text-zinc-400"
                        }`}
                      >
                        {isAr ? d.ar : d.fr}
                      </p>
                      <p
                        className={`text-base font-black font-mono leading-tight mt-0.5 ${
                          isToday
                            ? "text-teal-700 dark:text-teal-200"
                            : hasVisits
                            ? "text-zinc-900 dark:text-zinc-100"
                            : "text-zinc-400 dark:text-zinc-600"
                        }`}
                      >
                        {stat.clients}
                      </p>
                      <p className="text-[9px] text-zinc-400 dark:text-zinc-500 font-medium leading-none mt-0.5">
                        {isAr ? `${stat.sectors} سكتور` : `${stat.sectors} sec.`}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {filteredDay && (
              <div className="flex items-center justify-between gap-2 px-1 mb-1">
                <span className="text-[10px] font-bold text-teal-700 dark:text-teal-400 flex items-center gap-1">
                  {isAr ? "مُصَفَّى حسب " : "Filtré par "}
                  {WEEK_DAYS.find((d) => d.key === filteredDay)?.[isAr ? "ar" : "fr"]}
                </span>
                <button
                  type="button"
                  onClick={() => setFilteredDay(null)}
                  className="text-[10px] underline text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                >
                  {isAr ? "إزالة التصفية" : "Effacer"}
                </button>
              </div>
            )}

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
                       <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase whitespace-nowrap">
                         {isAr ? "تعديل" : "Modifier"}
                       </th>
                     </tr>
                   </thead>
                   <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                     {visibleRows.map((r, index) => {
                       const count = clientCounts[norm(r.secteur)] || 0;
                       const isEditing = editingIndex === index;
                       return (
                         <tr key={index}>
                           <td className="px-2 py-2 min-w-[110px]">
                             <input
                               type="text"
                               value={r.secteur}
                               onChange={(e) => setName(index, e.target.value)}
                               placeholder={isAr ? "اسم السكتور" : "Nom"}
                               readOnly={!isEditing}
                               className={`w-full rounded-md border px-1.5 py-1 text-xs font-bold text-zinc-800 outline-none focus:border-[#0059b3] ${
                                 isEditing
                                   ? "border-zinc-200 bg-white"
                                   : "border-transparent bg-transparent cursor-default"
                               }`}
                             />
                           </td>
                           <td className="px-1.5 py-2 text-center font-mono font-bold text-sky-700 whitespace-nowrap">
                             {count}
                           </td>
                            <td className="px-1.5 py-2">
                              <div className="flex flex-wrap gap-1 justify-center">
                                {WEEK_DAYS.map((d) => {
                                  const active = r[d.key];
                                  const colors = DAY_COLORS[d.key];
                                  return (
                                    <button
                                      key={d.key}
                                      type="button"
                                      onClick={() => toggleDay(index, d.key)}
                                      disabled={!isEditing}
                                      className={`rounded border px-1.5 py-0.5 text-[10px] font-bold cursor-pointer ${
                                        active
                                          ? `${colors.border} ${colors.bg} ${colors.text} ${isEditing ? colors.hover : ''}`
                                          : !isEditing
                                          ? "opacity-50 cursor-not-allowed border-zinc-300 bg-white text-zinc-400"
                                          : `${colors.border} ${colors.bg} ${colors.text} ${colors.hover}`
                                      }`}
                                      title={isAr ? d.ar : d.fr}
                                    >
                                      {(isAr ? d.ar.replace(/^ال/, "") : d.fr).slice(0, 3)}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                           <td className="px-1.5 py-2 text-center">
                             <button
                               type="button"
                               onClick={() => {
                                 if (isEditing) {
                                   setEditingIndex(null);
                                 } else {
                                   setEditingIndex(index);
                                 }
                               }}
                               className={`rounded border px-1.5 py-0.5 text-[10px] font-bold cursor-pointer transition ${
                                 isEditing
                                   ? "border-emerald-600 bg-emerald-600 text-white"
                                   : "border-zinc-300 bg-white text-zinc-500 hover:bg-zinc-50"
                               }`}
                             >
                               {isEditing ? (isAr ? "حفظ" : "Enr.") : (isAr ? "تغيير" : "Modif.")}
                             </button>
                           </td>
                         </tr>
                       );
                     })}
                   </tbody>
                </table>
              </div>
            ) : (
              visibleRows.map((r, index) => {
                const count = clientCounts[norm(r.secteur)] || 0;
                const isActionOpen = longPressedIndex === index;
                const isEditing = editingIndex === index;
                return (
                  <section
                    key={index}
                    onPointerDown={() => startLongPress(index)}
                    onPointerUp={cancelLongPress}
                    onPointerLeave={cancelLongPress}
                    onPointerCancel={cancelLongPress}
                    onTouchMove={cancelLongPress}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setLongPressedIndex(index);
                    }}
                    className={`rounded-2xl border bg-white dark:bg-zinc-900 p-3 shadow-xs space-y-2.5 transition select-none ${
                      isActionOpen
                        ? "border-[#0059b3] ring-2 ring-[#0059b3]/25"
                        : "border-zinc-200 dark:border-zinc-800"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <MapPin className="h-4 w-4 text-[#e66712] shrink-0" />
                      <input
                        type="text"
                        value={r.secteur}
                        onChange={(e) => setName(index, e.target.value)}
                        placeholder={isAr ? "اسم السكتور" : "Nom du secteur"}
                        readOnly={!isEditing}
                        className={`flex-1 min-w-0 rounded-lg border px-2.5 py-1.5 text-sm font-bold text-zinc-800 outline-none focus:border-[#0059b3] ${
                          isEditing
                            ? "border-zinc-300 bg-white"
                            : "border-transparent bg-transparent cursor-default"
                        }`}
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
                             const colors = DAY_COLORS[d.key];
                             return (
                               <button
                                 key={d.key}
                                 type="button"
                                 onClick={() => toggleDay(index, d.key)}
                                 disabled={!isEditing}
                                 className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                                   active
                                     ? `${colors.border} ${colors.bg} ${colors.text} ${isEditing ? colors.hover : ''}`
                                     : !isEditing
                                     ? "opacity-50 cursor-not-allowed border-zinc-300 bg-white text-zinc-400"
                                     : `${colors.border} ${colors.bg} ${colors.text} ${colors.hover}`
                                 }`}
                               >
                                 {isAr ? d.ar : d.fr}
                               </button>
                             );
                           })}
                         </div>
                    </div>

                    {isActionOpen && (
                      <div className="pt-2 border-t border-zinc-200 dark:border-zinc-700 flex items-center gap-2 animate-in fade-in slide-in-from-top-1 duration-150">
                        <button
                          type="button"
                          onClick={() => {
                            setClientListSector(r.secteur.trim());
                            setLongPressedIndex(null);
                          }}
                          className="flex-1 rounded-xl bg-[#0059b3] hover:bg-[#004a99] text-white font-bold py-2 px-2 text-[10px] flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
                        >
                          <Users className="h-3.5 w-3.5 shrink-0" />
                          <span title={isAr ? "عرض زبناء السكتور ونقلهم إلى سكتور آخر" : "Voir et déplacer les clients vers un autre secteur"}>
                            {isAr ? "زبناء السكتور" : "Clients secteur"}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (isEditing) {
                              // Save and exit edit mode
                              setEditingIndex(null);
                              await save();
                              toast.success(isAr ? "تم تغيير بيانات السكتور" : "Données du secteur modifiées");
                            } else {
                              // Enter edit mode
                              setEditingIndex(index);
                              setLongPressedIndex(null);
                            }
                          }}
                          className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2 px-2 text-[10px] flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
                        >
                          <Save className="h-3.5 w-3.5 shrink-0" />
                          <span>{isEditing ? (isAr ? "حفظ" : "Enregistrer") : (isAr ? "تغيير" : "Modifier")}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setLongPressedIndex(null)}
                          className="h-8 w-8 shrink-0 rounded-xl border border-zinc-300 dark:border-zinc-700 flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                          title={isAr ? "إغلاق" : "Fermer"}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </section>
                );
              })
            )}

          </>
        )}
      </main>

      {clientListSector && (
        <div dir={isAr ? "rtl" : "ltr"} className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
            <div className="px-3.5 py-2.5 bg-gradient-to-r from-[#003d82] via-[#0052ab] to-[#0066cc] text-white flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold truncate flex items-center gap-1.5">
                  <Users className="h-4 w-4 shrink-0" />
                  <span className="truncate">{clientListSector}</span>
                </h3>
                <p className="text-[11px] text-sky-100">
                  {isAr
                    ? "نقّل زبناء هذا السكتور إلى سكتور آخر من القائمة أدناه"
                    : "Déplacez les clients de ce secteur vers un autre depuis la liste ci-dessous"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setClientListSector(null)}
                className="h-8 w-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
              {clientListClients.length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-500">
                  {isAr ? "لا يوجد زبناء مرتبطون بهذا السكتور" : "Aucun client lié à ce secteur"}
                </p>
              ) : (
                clientListClients.map((c) => (
                  <div key={c.id} className="rounded-xl border p-2 flex items-center justify-between gap-2 bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                        {c.name}
                      </p>
                      <p className="text-[10px] text-zinc-500 mt-0.5">
                        #{c.code}{c.phone ? " · " + c.phone : ""}
                      </p>
                    </div>
                    <select
                      value={c.sector?.name || ""}
                      onChange={(e) => {
                        const target = e.target.value || null;
                        setMovingClientId(c.id);
                        updateClient({ clientId: c.id, sector_id: target }).then(() => {
                          setMovingClientId(null);
                          void load();
                          toast.success(
                            isAr ? "تم نقل الزبون إلى سكتور جديد" : "Client déplacé vers un nouveau secteur"
                          );
                        });
                      }}
                      disabled={movingClientId === c.id}
                      className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs text-zinc-800 outline-none focus:border-[#0059b3] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:focus:border-[#0059b3]"
                    >
                      <option value="">{isAr ? "بدون سكتور" : "Sans secteur"}</option>
                      {sectorOptions.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
