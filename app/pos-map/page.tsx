"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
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
  Search,
  List,
  MapPinned,
  ChevronLeft,
  ChevronRight,
  Filter,
  Map as MapFilter,
} from "lucide-react";
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getClientsByAgency, updateClient, getSellerSectorSchedule } from "@/lib/actions/clients";
import { formatAmount } from "@/lib/utils";
import { getTodayLocalDate } from "@/lib/date-range";
import type { Client } from "@/lib/types/sales";
import type { SectorScheduleInfo } from "@/lib/actions/clients";

type PinColor = "green" | "gray" | "red" | "blue";

function pinColor(c: Client): PinColor {
  const today = getTodayLocalDate();
  const lv = c.last_visit_at;
  const visitedToday = typeof lv === "string" && lv.slice(0, 10) === today;
  if (visitedToday) return "green";
  if (typeof c.balance === "number" && c.balance > 0) return "red";
  return "gray";
}

const PIN_HEX: Record<PinColor, string> = {
  green: "#16a34a",
  gray: "#6b7280",
  red: "#dc2626",
  blue: "#2563eb",
};

function shopIcon(c: Client): string {
  const name = (c.name || "").toLowerCase();
  if (name.includes("pharm") || name.includes("صيد")) return "💊";
  if (name.includes("cafe") || name.includes("مقهى") || name.includes("coffee")) return "☕";
  if (name.includes("super") || name.includes("سوبر")) return "🛒";
  return "🏪";
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

export default function PosMapPage() {
  const router = useRouter();
  const { seller, agency } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"map" | "list">("map");
  const [selected, setSelected] = useState<Client | null>(null);
  const [userLoc, setUserLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [sectorSchedule, setSectorSchedule] = useState<Record<string, SectorScheduleInfo>>({});
  const [selectedSectorNames, setSelectedSectorNames] = useState<Set<string>>(new Set());
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const loadSectors = useCallback(async () => {
    if (!seller?.seller_code) return;
    try {
      const schedule = await getSellerSectorSchedule(seller.seller_code, agency?.code || agency?.name || agency?.id || "");
      setSectorSchedule(schedule);
      const todayActive = Object.entries(schedule)
        .filter(([, info]) => info.isTodayActive)
        .map(([name]) => name);
      setSelectedSectorNames(new Set(todayActive));
    } catch {}
  }, [seller?.seller_code, agency?.code, agency?.name, agency?.id]);

  useEffect(() => {
    loadSectors();
  }, [loadSectors]);

  const gpsClients = useMemo(
    () =>
      clients.filter(
        (c) =>
          typeof c.latitude === "number" &&
          typeof c.longitude === "number" &&
          Number.isFinite(c.latitude) &&
          Number.isFinite(c.longitude) &&
          (c.latitude !== 0 || c.longitude !== 0)
      ),
    [clients]
  );

  const sectorFiltered = useMemo(() => {
    if (selectedSectorNames.size === 0) return gpsClients;
    return gpsClients.filter((c) => {
      const secName = c.sector?.name || "";
      return selectedSectorNames.has(norm(secName));
    });
  }, [gpsClients, selectedSectorNames]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sectorFiltered;
    return sectorFiltered.filter(
      (c) =>
        (c.name || "").toLowerCase().includes(q) ||
        (c.phone || "").toLowerCase().includes(q) ||
        (c.address || "").toLowerCase().includes(q)
    );
  }, [sectorFiltered, search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const agencyKey = agency?.code || agency?.name || agency?.id || "";
      const list = await getClientsByAgency(agencyKey, seller?.seller_code).catch(() => []);
      setClients(Array.isArray(list) ? list : []);
    } finally {
      setLoading(false);
    }
  }, [agency, seller]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (p) => setUserLoc({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => {},
        { enableHighAccuracy: true, timeout: 8000 }
      );
    }
  }, []);

  const todayActiveSectors = useMemo(() => {
    return Object.entries(sectorSchedule)
      .filter(([, info]) => info.isTodayActive)
      .sort((a, b) => a[0].localeCompare(b[0]));
  }, [sectorSchedule]);

  const mapSrcDoc = useMemo(() => {
    if (filtered.length === 0) return null;
    const markers = filtered.map((c) => ({
      id: c.id,
      lat: c.latitude!,
      lng: c.longitude!,
      color: PIN_HEX[pinColor(c)],
      icon: shopIcon(c),
      name: c.name,
    }));
    return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.Default.css"/>
<style>html,body,#map{margin:0;padding:0;width:100%;height:100%;} .leaflet-popup-content{margin:6px 10px;font-size:12px;font-weight:700;}</style>
</head><body><div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script src="https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js"></script>
<script>
const map = L.map('map', { zoomControl: true });
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OSM' }).addTo(map);
const cluster = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 50 });
const data = ${JSON.stringify(markers)};
data.forEach(m => {
  const icon = L.divIcon({ className: '', html: '<div style="background:'+m.color+';width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-size:14px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3)">'+m.icon+'</div>', iconSize: [28,28], iconAnchor: [14,14] });
  const marker = L.marker([m.lat,m.lng], { icon });
  marker.on('click', () => { window.parent.postMessage({ type:'posmap-select', id: m.id }, '*'); });
  cluster.addLayer(marker);
});
map.addLayer(cluster);
if (data.length > 0) {
  const bounds = L.latLngBounds(data.map(m=>[m.lat,m.lng]));
  map.fitBounds(bounds, { padding: [30,30], maxZoom: 16 });
}
${userLoc ? `L.marker([${userLoc.lat},${userLoc.lng}], { icon: L.divIcon({ className:'', html:'<div style="background:#2563eb;width:14px;height:14px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 4px rgba(37,99,235,.3)"></div>', iconSize:[14,14], iconAnchor:[7,7] }) }).addTo(map);` : ''}
</script></body></html>`;
  }, [filtered, userLoc]);

  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (e.data && e.data.type === "posmap-select") {
        const c = clients.find((x) => x.id === e.data.id);
        if (c) setSelected(c);
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [clients]);

  const handleCall = (c: Client) => {
    if (c.phone) window.open(`tel:${c.phone}`, "_self");
  };

  const handleNavigate = (c: Client) => {
    if (c.latitude && c.longitude) {
      window.open(`https://www.google.com/maps/dir/?api=1&destination=${c.latitude},${c.longitude}`, "_blank");
    }
  };

  const handleRecordVisit = (c: Client) => {
    router.push(`/sales/new?clientId=${c.id}`);
  };

  const handleEditLocation = (c: Client) => {
    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async (p) => {
          try {
            await updateClient({ clientId: c.id, latitude: p.coords.latitude, longitude: p.coords.longitude });
            toast.success(isAr ? "تم تحديث الموقع" : "Position mise à jour");
            load();
          } catch {
            toast.error(isAr ? "فشل التحديث" : "Échec");
          }
        },
        () => toast.error(isAr ? "فشل GPS" : "Échec GPS"),
        { enableHighAccuracy: true, timeout: 10000 }
      );
    } else {
      toast.info(isAr ? "GPS غير متاح" : "GPS indisponible");
    }
  };

  const toggleSector = (sectorName: string) => {
    setSelectedSectorNames((prev) => {
      const next = new Set(prev);
      const normalized = norm(sectorName);
      if (next.has(normalized)) next.delete(normalized);
      else next.add(normalized);
      return next;
    });
  };

  const toggleAllSectors = (checked: boolean) => {
    if (checked) {
      setSelectedSectorNames(new Set(todayActiveSectors.map(([name]) => norm(name))));
    } else {
      setSelectedSectorNames(new Set());
    }
  };

  return (
    <div className="flex flex-col h-[100dvh] bg-background">
      <PdaHeader title={isAr ? "سجل الجولات" : "Journal des tournées"} />
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-card">
        <button
          onClick={() => setSidebarOpen((prev) => !prev)}
          className="p-2 rounded-lg border border-border bg-background"
          title={isAr ? "إظهار/إخفاء السكتورات" : "Afficher/Masquer les secteurs"}
        >
          <MapFilter className="h-5 w-5" />
        </button>
        <div className="relative flex-1">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isAr ? "بحث بالاسم/الهاتف/العنوان" : "Rechercher nom/tél/adresse"}
            className="w-full pl-8 pr-3 py-2 rounded-md border border-border bg-background text-sm"
          />
        </div>
        <button
          onClick={() => setView(view === "map" ? "list" : "map")}
          className="px-3 py-2 rounded-md border border-border bg-background text-sm flex items-center gap-1"
        >
          {view === "map" ? <List className="h-4 w-4" /> : <MapIcon className="h-4 w-4" />}
          {view === "map" ? (isAr ? "قائمة" : "Liste") : (isAr ? "خريطة" : "Carte")}
        </button>
        <button onClick={load} className="px-3 py-2 rounded-md border border-border bg-background">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      <div className="flex-1 relative flex">
        {sidebarOpen && todayActiveSectors.length > 0 && (
          <div className="absolute left-0 top-0 bottom-0 z-30 w-64 bg-card border-r border-border shadow-xl flex flex-col transition-all duration-300" style={{ transform: "translateX(0)" }}>
            <div className="flex items-center justify-between px-3 py-2 border-b border-border bg-background">
              <h3 className="text-sm font-bold flex items-center gap-1">
                <MapFilter className="h-4 w-4" />
                {isAr ? "سكتورات اليوم" : "Secteurs du jour"}
              </h3>
              <button
                onClick={() => setSidebarOpen(false)}
                className="p-1 rounded hover:bg-muted"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              <label className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={todayActiveSectors.length > 0 && todayActiveSectors.every(([name]) => selectedSectorNames.has(norm(name)))}
                  onChange={(e) => toggleAllSectors(e.target.checked)}
                  className="h-4 w-4 rounded border-zinc-300 text-primary focus:ring-primary"
                />
                <span className="text-xs font-medium">{isAr ? "الكل" : "Tous"}</span>
              </label>
              {todayActiveSectors.map(([name, info]) => (
                <label key={name} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedSectorNames.has(norm(name))}
                    onChange={() => toggleSector(name)}
                    className="h-4 w-4 rounded border-zinc-300 text-primary focus:ring-primary"
                  />
                  <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: "#1a73e8" }} />
                  <span className="text-xs font-medium truncate">{name}</span>
                  {info.activeDays.length > 0 && (
                    <span className="text-[10px] text-muted-foreground ml-auto">
                      {info.activeDays.map((d) => ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"][d]).join(" ")}
                    </span>
                  )}
                </label>
              ))}
            </div>
            <div className="px-3 py-2 border-t border-border bg-background">
              <p className="text-[10px] text-muted-foreground text-center">
                {isAr
                  ? `${filtered.length} نقطة معروضة من ${sectorFiltered.length}`
                  : `${filtered.length} points affichés sur ${sectorFiltered.length}`}
              </p>
            </div>
          </div>
        )}

        {sidebarOpen && todayActiveSectors.length > 0 && (
          <div
            className="absolute left-64 top-0 bottom-0 z-20 w-1 bg-gradient-to-r from-zinc-300 to-transparent"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {!sidebarOpen && todayActiveSectors.length > 0 && (
          <button
            onClick={() => setSidebarOpen(true)}
            className="absolute left-1 top-4 z-20 p-2 rounded-r-lg border border-border bg-card shadow-lg flex items-center justify-center"
            title={isAr ? "إظهار السكتورات" : "Afficher les secteurs"}
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}

        <div className={`flex-1 relative ${sidebarOpen && todayActiveSectors.length > 0 ? "lg:pl-64" : ""}`}>
          {view === "map" ? (
            <div className="flex-1 relative">
              {mapSrcDoc ? (
                <iframe ref={iframeRef} srcDoc={mapSrcDoc} className="w-full h-full border-0" title="posmap" />
              ) : (
                <div className="flex items-center justify-center h-full text-muted-foreground">
                  {loading ? (isAr ? "جاري التحميل..." : "Chargement...") : (isAr ? "لا توجد نقاط بـ GPS" : "Aucun point GPS")}
                </div>
              )}
              {selected && (
                <div className="absolute bottom-0 left-0 right-0 bg-card border-t border-border rounded-t-2xl shadow-2xl p-4 z-20">
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <div className="font-bold text-base">{selected.name}</div>
                      <div className="text-xs text-muted-foreground">{selected.phone || "-"}</div>
                      <div className="text-xs text-muted-foreground">{selected.address || "-"}</div>
                    </div>
                    <button onClick={() => setSelected(null)} className="p-1">
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-3 mb-3 text-sm">
                    <span className="font-semibold">{isAr ? "الرصيد:" : "Solde:"} {formatAmount(selected.balance || 0)}</span>
                    <span className="text-xs text-muted-foreground">
                      {isAr ? "آخر زيارة:" : "Dernière visite:"} {selected.last_visit_at ? selected.last_visit_at.slice(0, 10) : "-"}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    <button onClick={() => handleCall(selected)} className="flex flex-col items-center gap-1 py-2 rounded-lg bg-muted text-xs">
                      <Phone className="h-4 w-4" /> {isAr ? "اتصال" : "Appel"}
                    </button>
                    <button onClick={() => handleNavigate(selected)} className="flex flex-col items-center gap-1 py-2 rounded-lg bg-muted text-xs">
                      <Navigation className="h-4 w-4" /> {isAr ? "توجيه" : "Itinéraire"}
                    </button>
                    <button onClick={() => handleRecordVisit(selected)} className="flex flex-col items-center gap-1 py-2 rounded-lg bg-primary text-primary-foreground text-xs">
                      <ShoppingCart className="h-4 w-4" /> {isAr ? "زيارة" : "Visite"}
                    </button>
                    <button onClick={() => handleEditLocation(selected)} className="flex flex-col items-center gap-1 py-2 rounded-lg bg-muted text-xs">
                      <MapPinned className="h-4 w-4" /> {isAr ? "تعديل" : "Modifier"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto">
              {filtered
                .slice()
                .sort((a, b) => (a.name || "").localeCompare(b.name || ""))
                .map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setSelected(c)}
                    className="w-full text-left px-4 py-3 border-b border-border flex items-center gap-3"
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ background: PIN_HEX[pinColor(c)] }}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm truncate">{c.name}</div>
                      <div className="text-xs text-muted-foreground truncate">{c.phone || "-"} · {c.address || "-"}</div>
                    </div>
                    <div className="text-xs font-semibold">{formatAmount(c.balance || 0)}</div>
                  </button>
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}