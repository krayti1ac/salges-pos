"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Map as MapIcon,
  RefreshCw,
  Navigation,
  Phone,
  ShoppingCart,
  X,
  MapPin,
  Filter,
  Calendar,
} from "lucide-react";
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import VisitDelayBadge from "@/components/common/VisitDelayBadge";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getClientsByAgency } from "@/lib/actions/clients";
import { formatAmount } from "@/lib/utils";
import type { Client } from "@/lib/types/sales";

type DayKey = "all" | "lundi" | "mardi" | "mercredi" | "jeudi" | "vendredi" | "samedi" | "dimanche";

const DAY_FILTERS: { key: DayKey; dayNum: number; ar: string; fr: string }[] = [
  { key: "all", dayNum: -1, ar: "الكل", fr: "Tous" },
  { key: "lundi", dayNum: 1, ar: "الإثنين", fr: "Lun" },
  { key: "mardi", dayNum: 2, ar: "الثلاثاء", fr: "Mar" },
  { key: "mercredi", dayNum: 3, ar: "الأربعاء", fr: "Mer" },
  { key: "jeudi", dayNum: 4, ar: "الخميس", fr: "Jeu" },
  { key: "vendredi", dayNum: 5, ar: "الجمعة", fr: "Ven" },
  { key: "samedi", dayNum: 6, ar: "السبت", fr: "Sam" },
  { key: "dimanche", dayNum: 0, ar: "الأحد", fr: "Dim" },
];

interface SectorScheduleRow {
  secteur: string;
  lundi?: boolean;
  mardi?: boolean;
  mercredi?: boolean;
  jeudi?: boolean;
  vendredi?: boolean;
  samedi?: boolean;
  dimanche?: boolean;
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

type VisitBucket = "today" | "week" | "over_week";

function classifyClientVisit(c: Client, nowMs: number, todayISO: string): VisitBucket {
  const lv = c.last_visit_at || (c as unknown as { dernierVisite?: string }).dernierVisite || null;
  if (!lv) return "over_week";
  if (lv.slice(0, 10) === todayISO) return "today";
  const ts = Date.parse(lv);
  if (!Number.isFinite(ts)) return "over_week";
  const diffDays = (nowMs - ts) / 86400000;
  return diffDays > 7 ? "over_week" : "week";
}

export default function ClientsMapPage() {
  const router = useRouter();
  const { seller, agency, isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [clients, setClients] = useState<Client[]>([]);
  const [sectorSchedule, setSectorSchedule] = useState<SectorScheduleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSector, setSelectedSector] = useState<string>("ALL");
  const [selectedDay, setSelectedDay] = useState<DayKey>("all");
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);

  const ownerCode = seller?.seller_code || "";

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, secJson] = await Promise.all([
        getClientsByAgency(
          agency?.code || agency?.name || agency?.id || "",
          seller?.seller_code
        ).catch(() => []),
        ownerCode
          ? fetch(`/api/sync-sectors?ownerCode=${encodeURIComponent(ownerCode)}`, {
              cache: "no-store",
            })
              .then((r) => r.json())
              .catch(() => null)
          : Promise.resolve(null),
      ]);
      const activeList = (list || []).filter(
        (c) => c.shop_status !== "FERME" && c.is_active !== false
      );
      setClients(activeList);
      if (Array.isArray(secJson?.customAffectations)) {
        setSectorSchedule(secJson.customAffectations);
      }
    } catch {
      toast.error(isAr ? "تعذر تحميل خريطة الزبناء" : "Erreur de chargement de la carte");
    } finally {
      setLoading(false);
    }
  }, [agency?.code, agency?.name, agency?.id, seller?.seller_code, ownerCode, isAr]);

  useEffect(() => {
    if (isAuthenticated) void load();
  }, [isAuthenticated, load]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event?.data?.type === "SALGES_MAP_SELECT_CLIENT" && typeof event.data.clientId === "string") {
        setSelectedClientId(event.data.clientId);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const scheduleBySector = useMemo(() => {
    const map = new Map<string, SectorScheduleRow>();
    for (const row of sectorSchedule) {
      if (row?.secteur) map.set(norm(row.secteur), row);
    }
    return map;
  }, [sectorSchedule]);

  const availableSectors = useMemo(() => {
    const set = new Set<string>();
    for (const c of clients) {
      if (c.sector?.name) set.add(c.sector.name.trim());
    }
    for (const r of sectorSchedule) {
      if (r.secteur) set.add(r.secteur.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [clients, sectorSchedule]);

  const filteredGpsClients = useMemo(() => {
    const dayObj = DAY_FILTERS.find((d) => d.key === selectedDay);
    return clients.filter((c) => {
      const hasGps =
        typeof c.latitude === "number" &&
        typeof c.longitude === "number" &&
        Number.isFinite(c.latitude) &&
        Number.isFinite(c.longitude) &&
        (c.latitude !== 0 || c.longitude !== 0);
      if (!hasGps) return false;

      const secName = c.sector?.name?.trim() || "";
      if (selectedSector !== "ALL" && norm(secName) !== norm(selectedSector)) {
        return false;
      }

      if (selectedDay !== "all" && dayObj) {
        const sched = secName ? scheduleBySector.get(norm(secName)) : undefined;
        const matchSectorDay = Boolean(sched && sched[selectedDay]);
        const matchClientDay =
          Array.isArray(c.visit_days) && c.visit_days.includes(dayObj.dayNum);
        if (!matchSectorDay && !matchClientDay) return false;
      }

      return true;
    });
  }, [clients, selectedSector, selectedDay, scheduleBySector]);

  const nowMs = Date.now();
  const todayISO = new Date(nowMs).toISOString().slice(0, 10);

  const counts = useMemo(() => {
    let today = 0;
    let week = 0;
    let overWeek = 0;
    for (const c of filteredGpsClients) {
      const b = classifyClientVisit(c, nowMs, todayISO);
      if (b === "today") today++;
      else if (b === "week") week++;
      else overWeek++;
    }
    return { today, week, overWeek };
  }, [filteredGpsClients, nowMs, todayISO]);

  const selectedClient = useMemo(
    () => filteredGpsClients.find((c) => c.id === selectedClientId) || null,
    [filteredGpsClients, selectedClientId]
  );

  const mapSrcDoc = useMemo(() => {
    if (filteredGpsClients.length === 0) return null;
    const markers = filteredGpsClients.map((c) => {
      const bucket = classifyClientVisit(c, nowMs, todayISO);
      const color =
        bucket === "today" ? "#2563eb" : bucket === "over_week" ? "#dc2626" : "#16a34a";
      return {
        id: c.id,
        name: c.name || "",
        code: c.code || "",
        lat: c.latitude!,
        lng: c.longitude!,
        color,
      };
    });
    const safeJson = JSON.stringify(markers).replace(/</g, "\\u003c");
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  html,body,#map{margin:0;padding:0;width:100%;height:100%;font-family:system-ui,sans-serif;}
</style>
</head>
<body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
  const pts = ${safeJson};
  const map = L.map('map', { zoomControl: true });
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OSM'
  }).addTo(map);
  const bounds = [];
  pts.forEach(function(p) {
    bounds.push([p.lat, p.lng]);
    const marker = L.circleMarker([p.lat, p.lng], {
      radius: 9,
      color: '#ffffff',
      weight: 2.5,
      fillColor: p.color,
      fillOpacity: 0.95
    }).addTo(map);
    marker.on('click', function() {
      window.parent.postMessage({ type: 'SALGES_MAP_SELECT_CLIENT', clientId: p.id }, '*');
    });
  });
  if (bounds.length === 1) {
    map.setView(bounds[0], 15);
  } else if (bounds.length > 1) {
    map.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
  }
</script>
</body>
</html>`;
  }, [filteredGpsClients, nowMs, todayISO]);

  if (!isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-[#e6ecf2] to-[#d5dfe8]">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-[#0059b3]" />
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-[#eef1f4] dark:bg-[#090d16]">
      <PdaHeader
        title={isAr ? "خريطة مواقع الزبناء" : "Carte des Clients"}
        subtitle={
          isAr
            ? `${filteredGpsClients.length} زبون على الخريطة — ${ownerCode}`
            : `${filteredGpsClients.length} clients sur la carte — ${ownerCode}`
        }
        code="MAP"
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

      <div
        dir={isAr ? "rtl" : "ltr"}
        className="max-w-md mx-auto w-full flex-1 flex flex-col min-h-0"
      >
        {/* Filters Bar: Sector + Days of Week + Legend */}
        <div className="shrink-0 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-3 py-2 space-y-2 shadow-2xs">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-[#0059b3] shrink-0" />
            <select
              value={selectedSector}
              onChange={(e) => {
                setSelectedSector(e.target.value);
                setSelectedClientId(null);
              }}
              className="flex-1 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-2.5 py-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-100 outline-none focus:border-[#0059b3]"
            >
              <option value="ALL">
                {isAr ? "جميع السكتورات" : "Tous les secteurs"} ({availableSectors.length})
              </option>
              {availableSectors.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
            <Calendar className="h-3.5 w-3.5 text-zinc-400 shrink-0 me-0.5" />
            {DAY_FILTERS.map((d) => {
              const active = selectedDay === d.key;
              return (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => {
                    setSelectedDay(d.key);
                    setSelectedClientId(null);
                  }}
                  className={`shrink-0 rounded-lg border px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                    active
                      ? "border-[#0059b3] bg-[#0059b3] text-white"
                      : "border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300"
                  }`}
                >
                  {isAr ? d.ar : d.fr}
                </button>
              );
            })}
          </div>

          {/* Color Legend */}
          <div className="flex items-center justify-between gap-1 text-[10px] font-bold pt-0.5">
            <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400">
              <span className="h-2.5 w-2.5 rounded-full bg-[#2563eb]" />
              {isAr ? `زيارة اليوم (${counts.today})` : `Aujourd'hui (${counts.today})`}
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
              <span className="h-2.5 w-2.5 rounded-full bg-[#16a34a]" />
              {isAr ? `خلال أسبوع (${counts.week})` : `≤ 7j (${counts.week})`}
            </span>
            <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400">
              <span className="h-2.5 w-2.5 rounded-full bg-[#dc2626]" />
              {isAr ? `+أسبوع (${counts.overWeek})` : `> 7j (${counts.overWeek})`}
            </span>
          </div>
        </div>

        {/* Interactive Map Area */}
        <div className="relative flex-1 min-h-0 bg-zinc-200 dark:bg-zinc-950">
          {loading ? (
            <div className="flex h-full items-center justify-center">
              <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-[#0059b3]" />
            </div>
          ) : mapSrcDoc ? (
            <iframe
              title="Clients Map"
              srcDoc={mapSrcDoc}
              className="h-full w-full border-0"
              sandbox="allow-scripts allow-same-origin"
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center text-zinc-500">
              <MapIcon className="h-10 w-10 mb-2 opacity-40" />
              <p className="text-sm font-bold">
                {isAr
                  ? "لا يوجد زبناء بإحداثيات GPS مطابقة للفرز الحالي"
                  : "Aucun client avec GPS pour ce filtre"}
              </p>
            </div>
          )}

          {/* Selected Client Detail Bottom Card */}
          {selectedClient && (
            <div className="absolute bottom-3 inset-x-3 z-[500] rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-2xl p-3.5 space-y-2.5 animate-in fade-in slide-in-from-bottom-2 duration-150">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h3 className="text-sm font-extrabold text-zinc-900 dark:text-zinc-100 truncate">
                      {selectedClient.name}
                    </h3>
                    <VisitDelayBadge client={selectedClient} isAr={isAr} compact />
                  </div>
                  <p className="text-[11px] text-zinc-500 flex items-center gap-1.5 mt-0.5 flex-wrap">
                    <span className="font-mono font-bold text-[#0059b3]">
                      #{selectedClient.code}
                    </span>
                    {selectedClient.sector?.name && (
                      <span className="inline-flex items-center gap-0.5">
                        <MapPin className="h-3 w-3 text-[#e66712]" />
                        {selectedClient.sector.name}
                      </span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedClientId(null)}
                  className="h-7 w-7 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 cursor-pointer shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] bg-zinc-50 dark:bg-zinc-800/70 rounded-xl p-2">
                <div>
                  <span className="text-zinc-400 block">
                    {isAr ? "الرصيد" : "Solde"}
                  </span>
                  <span className="font-mono font-extrabold text-zinc-900 dark:text-zinc-100">
                    {formatAmount(selectedClient.balance || 0)} DH
                  </span>
                </div>
                <div>
                  <span className="text-zinc-400 block">
                    {isAr ? "آخر زيارة" : "Dernière visite"}
                  </span>
                  <span className="font-bold text-zinc-800 dark:text-zinc-200">
                    {selectedClient.last_visit_at
                      ? selectedClient.last_visit_at.slice(0, 10)
                      : isAr
                      ? "لم يُزر بعد"
                      : "Jamais visité"}
                  </span>
                </div>
              </div>

              {selectedClient.address && (
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
                  {selectedClient.address}
                </p>
              )}

              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() =>
                    router.push(`/sales/new?clientId=${encodeURIComponent(selectedClient.id)}&goCatalog=1`)
                  }
                  className="flex-1 rounded-xl bg-[#f27a00] hover:bg-[#d96200] text-white font-bold py-2 px-3 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ShoppingCart className="h-3.5 w-3.5" />
                  <span>{isAr ? "فاتورة جديدة" : "Facture"}</span>
                </button>
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${selectedClient.latitude},${selectedClient.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2 px-3 text-xs flex items-center justify-center gap-1.5"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  <span>GPS</span>
                </a>
                {selectedClient.phone && (
                  <a
                    href={`tel:${selectedClient.phone}`}
                    className="rounded-xl bg-[#0059b3] hover:bg-[#004a99] text-white font-bold py-2 px-3 text-xs flex items-center justify-center"
                    title={selectedClient.phone}
                  >
                    <Phone className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
