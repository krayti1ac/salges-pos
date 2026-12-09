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
  Calendar,
  ChevronLeft,
  ChevronRight,
  Route,
} from "lucide-react";
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import VisitDelayBadge from "@/components/common/VisitDelayBadge";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import {
  getClientsByAgency,
  getSellerSectorSchedule,
} from "@/lib/actions/clients";
import { formatAmount } from "@/lib/utils";
import { getTodayLocalDate } from "@/lib/date-range";
import {
  classifyClientPinColor,
  filterScheduledClientsForDate,
  normalizeSectorKey,
  orderStopsNearestNeighbor,
  resolveWeekdayFromDate,
  shiftLocalDate,
  type PinColorKey,
  type SectorScheduleLike,
} from "@/lib/route-history-map";
import { formatWeeklyVisitRate } from "@/lib/client-visit-rate";
import type { Client } from "@/lib/types/sales";

const BADGE_CLASSES: Record<PinColorKey, string> = {
  blue: "bg-blue-50 text-[#1a73e8] border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800",
  green:
    "bg-emerald-50 text-[#1e8e3e] border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
  orange:
    "bg-orange-50 text-[#ea580c] border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800",
  red: "bg-red-50 text-[#ea4335] border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800",
};

export default function RouteHistoryMapPage() {
  const router = useRouter();
  const { seller, agency, isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [clients, setClients] = useState<Client[]>([]);
  const [sectorSchedule, setSectorSchedule] = useState<SectorScheduleLike[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayLocalDate());
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [visibleSectors, setVisibleSectors] = useState<Set<string>>(new Set());
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const ownerCode = seller?.seller_code || "";
  const todayDate = getTodayLocalDate();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const agencyKey = agency?.code || agency?.name || agency?.id || "";
      const [list, secJson, serverScheduleMap] = await Promise.all([
        getClientsByAgency(agencyKey, seller?.seller_code).catch(() => []),
        ownerCode
          ? fetch(`/api/sync-sectors?ownerCode=${encodeURIComponent(ownerCode)}`, {
              cache: "no-store",
            })
              .then((r) => r.json())
              .catch(() => null)
          : Promise.resolve(null),
        getSellerSectorSchedule(seller?.seller_code, agencyKey).catch(() => ({})),
      ]);

      const activeList = (list || []).filter(
        (c) => c.shop_status !== "FERME" && c.is_active !== false
      );
      setClients(activeList);

      const merged: SectorScheduleLike[] = [];
      const seen = new Set<string>();

      if (Array.isArray(secJson?.customAffectations)) {
        for (const row of secJson.customAffectations) {
          if (!row?.secteur) continue;
          const key = normalizeSectorKey(row.secteur);
          if (!key || seen.has(key)) continue;
          seen.add(key);
          merged.push(row);
        }
      }

      if (serverScheduleMap && typeof serverScheduleMap === "object") {
        for (const info of Object.values(serverScheduleMap)) {
          if (!info || !info.secteur) continue;
          const key = normalizeSectorKey(info.secteur);
          if (!key || seen.has(key)) continue;
          seen.add(key);
          merged.push({
            secteur: info.secteur,
            lundi: info.lundi,
            mardi: info.mardi,
            mercredi: info.mercredi,
            jeudi: info.jeudi,
            vendredi: info.vendredi,
            samedi: info.samedi,
            dimanche: info.dimanche,
          });
        }
      }

      setSectorSchedule(merged);
    } catch {
      toast.error(isAr ? "تعذر تحميل سجل الجولات" : "Erreur de chargement du journal des trajets");
    } finally {
      setLoading(false);
    }
  }, [agency?.code, agency?.name, agency?.id, seller?.seller_code, ownerCode, isAr]);

  useEffect(() => {
    if (isAuthenticated) void load();
  }, [isAuthenticated, load]);

  const requestUserLocation = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.warning(isAr ? "تحديد الموقع غير مدعوم في هذا الجهاز" : "Géolocalisation non supportée");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(coords);
        iframeRef.current?.contentWindow?.postMessage(
          { type: "SALGES_MAP_USER_LOCATION", lat: coords.lat, lng: coords.lng },
          "*"
        );
      },
      () => {
        toast.error(isAr ? "تعذر تحديد موقعك الحالي" : "Impossible d'obtenir votre position");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [isAr]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event?.data?.type === "SALGES_MAP_SELECT_CLIENT" && typeof event.data.clientId === "string") {
        setSelectedClientId(event.data.clientId);
      } else if (event?.data?.type === "SALGES_MAP_REQUEST_GPS") {
        requestUserLocation();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [requestUserLocation]);

  useEffect(() => {
    iframeRef.current?.contentWindow?.postMessage(
      { type: "SALGES_MAP_HIGHLIGHT_CLIENT", clientId: selectedClientId || "" },
      "*"
    );
  }, [selectedClientId]);

  const weekdayInfo = useMemo(
    () => resolveWeekdayFromDate(selectedDate),
    [selectedDate]
  );

  const { gpsClients, withoutGpsCount, scheduledSectors } = useMemo(
    () => filterScheduledClientsForDate(clients, selectedDate, sectorSchedule),
    [clients, selectedDate, sectorSchedule]
  );

  useEffect(() => {
    setVisibleSectors(new Set(scheduledSectors));
  }, [scheduledSectors.join("|")]);

  const visibleSectorKeys = useMemo(
    () => new Set([...visibleSectors].map((name) => normalizeSectorKey(name))),
    [visibleSectors]
  );

  const visibleGpsClients = useMemo(
    () =>
      gpsClients.filter((client) => {
        const name = client.sector?.name;
        return Boolean(name && visibleSectorKeys.has(normalizeSectorKey(name)));
      }),
    [gpsClients, visibleSectorKeys]
  );

  const sectorClientCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const client of gpsClients) {
      const name = client.sector?.name;
      if (!name) continue;
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    return counts;
  }, [gpsClients]);

  const toggleSector = useCallback((sector: string) => {
    setVisibleSectors((prev) => {
      const next = new Set(prev);
      if (next.has(sector)) next.delete(sector);
      else next.add(sector);
      return next;
    });
  }, []);

  const orderedClients = useMemo(
    () => orderStopsNearestNeighbor(visibleGpsClients, userLocation),
    [visibleGpsClients, userLocation]
  );

  const classifiedClients = useMemo(
    () =>
      orderedClients.map((client, idx) => ({
        client,
        stopOrder: idx + 1,
        classification: classifyClientPinColor(client, todayDate),
      })),
    [orderedClients, todayDate]
  );

  const counts = useMemo(() => {
    let blue = 0;
    let green = 0;
    let orange = 0;
    let red = 0;
    for (const item of classifiedClients) {
      if (item.classification.colorKey === "blue") blue++;
      else if (item.classification.colorKey === "green") green++;
      else if (item.classification.colorKey === "orange") orange++;
      else red++;
    }
    return { blue, green, orange, red };
  }, [classifiedClients]);

  const selectedEntry = useMemo(
    () => classifiedClients.find((item) => item.client.id === selectedClientId) || null,
    [classifiedClients, selectedClientId]
  );

  const openGoogleMultiStopRoute = useCallback(() => {
    if (orderedClients.length === 0) return;
    const pts = orderedClients.slice(0, 10);
    const dest = `${pts[pts.length - 1].latitude},${pts[pts.length - 1].longitude}`;
    const waypoints =
      pts.length > 1
        ? `&waypoints=${encodeURIComponent(
            pts
              .slice(0, -1)
              .map((c) => `${c.latitude},${c.longitude}`)
              .join("|")
          )}`
        : "";
    const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
      dest
    )}${waypoints}&travelmode=driving`;
    window.open(url, "_blank", "noopener,noreferrer");
  }, [orderedClients]);

  const mapSrcDoc = useMemo(() => {
    if (classifiedClients.length === 0) return null;

    const markers = classifiedClients.map(({ client, stopOrder, classification }) => ({
      id: client.id,
      name: client.name || "",
      code: client.code || "",
      sector: client.sector?.name || "",
      order: stopOrder,
      lat: client.latitude!,
      lng: client.longitude!,
      hex: classification.hex,
      strokeHex: classification.strokeHex,
    }));

    const safeJson = JSON.stringify(markers).replace(/</g, "\\u003c");
    const langCode = isAr ? "ar" : "fr";
    const labels = {
      plan: isAr ? "خريطة" : "Plan",
      satellite: isAr ? "قمر صناعي" : "Satellite",
      route: isAr ? "المسار" : "Trajet",
      myLoc: isAr ? "موقعي" : "Ma position",
      fit: isAr ? "إظهار الكل" : "Tout voir",
      you: isAr ? "موقعك الحالي" : "Votre position",
    };
    const safeLabels = JSON.stringify(labels).replace(/</g, "\\u003c");

    return `<!DOCTYPE html>
<html dir="${isAr ? "rtl" : "ltr"}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  * { box-sizing: border-box; }
  html, body, #map {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
    background: #e5e3df;
  }
  .gmaps-pin-wrap {
    background: transparent;
    border: 0;
  }
  .gmaps-pin {
    position: relative;
    width: 32px;
    height: 42px;
    transition: transform 0.16s ease, filter 0.16s ease;
    filter: drop-shadow(0 3px 5px rgba(0, 0, 0, 0.35));
    transform-origin: bottom center;
  }
  .gmaps-pin.is-selected {
    transform: scale(1.24);
    filter: drop-shadow(0 0 8px rgba(26, 115, 232, 0.7)) drop-shadow(0 4px 8px rgba(0,0,0,0.45));
  }
  .gmaps-pin-label {
    position: absolute;
    bottom: 44px;
    left: 50%;
    transform: translateX(-50%);
    background: rgba(32, 33, 36, 0.92);
    color: #fff;
    padding: 3px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    white-space: nowrap;
    max-width: 165px;
    overflow: hidden;
    text-overflow: ellipsis;
    box-shadow: 0 2px 6px rgba(0,0,0,0.3);
    pointer-events: none;
    display: none;
  }
  .gmaps-pin.is-selected .gmaps-pin-label {
    display: block;
  }
  .gmaps-top-controls {
    position: absolute;
    top: 10px;
    inset-inline-start: 10px;
    z-index: 1000;
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .gmaps-pill-group {
    display: inline-flex;
    background: rgba(255, 255, 255, 0.96);
    border-radius: 10px;
    padding: 2px;
    box-shadow: 0 2px 6px rgba(60, 64, 67, 0.28);
    border: 1px solid rgba(0,0,0,0.06);
  }
  .gmaps-pill-btn {
    border: 0;
    background: transparent;
    color: #3c4043;
    font-size: 11px;
    font-weight: 700;
    padding: 6px 10px;
    border-radius: 8px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .gmaps-pill-btn.active {
    background: #1a73e8;
    color: #ffffff;
  }
  .gmaps-side-controls {
    position: absolute;
    top: 10px;
    inset-inline-end: 10px;
    z-index: 1000;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .gmaps-fab {
    width: 38px;
    height: 38px;
    border-radius: 10px;
    border: 1px solid rgba(0,0,0,0.06);
    background: rgba(255, 255, 255, 0.96);
    color: #3c4043;
    box-shadow: 0 2px 6px rgba(60, 64, 67, 0.28);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    font-size: 16px;
    font-weight: 700;
    padding: 0;
  }
  .gmaps-fab:active {
    background: #f1f3f4;
  }
  .gmaps-zoom-stack {
    display: flex;
    flex-direction: column;
    background: rgba(255, 255, 255, 0.96);
    border-radius: 10px;
    box-shadow: 0 2px 6px rgba(60, 64, 67, 0.28);
    border: 1px solid rgba(0,0,0,0.06);
    overflow: hidden;
  }
  .gmaps-zoom-btn {
    width: 38px;
    height: 34px;
    border: 0;
    background: transparent;
    color: #3c4043;
    font-size: 18px;
    font-weight: 700;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .gmaps-zoom-btn + .gmaps-zoom-btn {
    border-top: 1px solid #e8eaed;
  }
  .gmaps-user-dot {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: #1a73e8;
    border: 3px solid #ffffff;
    box-shadow: 0 0 0 6px rgba(26, 115, 232, 0.25), 0 2px 6px rgba(0,0,0,0.3);
  }
  .leaflet-control-attribution {
    font-size: 9px !important;
    background: rgba(255,255,255,0.75) !important;
  }
</style>
</head>
<body>
<div id="map"></div>
<div class="gmaps-top-controls">
  <div class="gmaps-pill-group">
    <button id="btn-plan" class="gmaps-pill-btn active" type="button"></button>
    <button id="btn-sat" class="gmaps-pill-btn" type="button"></button>
  </div>
  <div class="gmaps-pill-group">
    <button id="btn-route" class="gmaps-pill-btn active" type="button"></button>
  </div>
</div>
<div class="gmaps-side-controls">
  <button id="btn-loc" class="gmaps-fab" type="button" title="">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1a73e8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="12" cy="12" r="4"/>
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>
    </svg>
  </button>
  <button id="btn-fit" class="gmaps-fab" type="button" title="">
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>
    </svg>
  </button>
  <div class="gmaps-zoom-stack">
    <button id="btn-zin" class="gmaps-zoom-btn" type="button">+</button>
    <button id="btn-zout" class="gmaps-zoom-btn" type="button">−</button>
  </div>
</div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
  const pts = ${safeJson};
  const labels = ${safeLabels};

  document.getElementById('btn-plan').textContent = labels.plan;
  document.getElementById('btn-sat').textContent = labels.satellite;
  document.getElementById('btn-route').textContent = labels.route;
  document.getElementById('btn-loc').title = labels.myLoc;
  document.getElementById('btn-fit').title = labels.fit;

  const map = L.map('map', { zoomControl: false, attributionControl: true });

  const googleRoad = L.tileLayer('https://{s}.google.com/vt/lyrs=m&hl=${langCode}&x={x}&y={y}&z={z}', {
    subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
    maxZoom: 20,
    attribution: '&copy; Google Maps'
  });

  const googleSat = L.tileLayer('https://{s}.google.com/vt/lyrs=y&hl=${langCode}&x={x}&y={y}&z={z}', {
    subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
    maxZoom: 20,
    attribution: '&copy; Google Satellite'
  });

  const osmFallback = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap'
  });

  let fallbackActivated = false;
  function enableOsmFallback() {
    if (fallbackActivated) return;
    fallbackActivated = true;
    if (map.hasLayer(googleRoad)) map.removeLayer(googleRoad);
    if (map.hasLayer(googleSat)) map.removeLayer(googleSat);
    osmFallback.addTo(map);
  }
  googleRoad.on('tileerror', enableOsmFallback);
  googleSat.on('tileerror', enableOsmFallback);

  googleRoad.addTo(map);

  const routeLatLngs = pts.map(function(p) { return [p.lat, p.lng]; });
  const routeGroup = L.layerGroup();
  routeGroup.addTo(map);

  function drawPolyline(latlngs) {
    L.polyline(latlngs, { color: '#ffffff', weight: 6.5, opacity: 0.92 }).addTo(routeGroup);
    L.polyline(latlngs, { color: '#1a73e8', weight: 3.5, opacity: 0.92, dashArray: '8, 6' }).addTo(routeGroup);
  }

  async function drawRoadRoute() {
    if (routeLatLngs.length < 2) return;
    const coords = pts.map(function(p) { return p.lng + ',' + p.lat; }).join(';');
    const url = 'https://router.project-osrm.org/route/v1/driving/' + encodeURIComponent(coords) + '?overview=full&geometries=geojson&steps=false';
    try {
      const res = await fetch(url);
      const data = await res.json();
      if (data && data.routes && data.routes[0] && data.routes[0].geometry) {
        const roadLatLngs = data.routes[0].geometry.coordinates.map(function(c) { return [c[1], c[0]]; });
        drawPolyline(roadLatLngs);
        return;
      }
    } catch (e) {}
    drawPolyline(routeLatLngs);
  }
  drawRoadRoute();

  const markersById = {};
  const bounds = [];

  function buildPinHtml(p, isSelected) {
    const safeName = String(p.name || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const cls = isSelected ? 'gmaps-pin is-selected' : 'gmaps-pin';
    return '<div class="' + cls + '">' +
      '<div class="gmaps-pin-label">' + safeName + '</div>' +
      '<svg width="32" height="42" viewBox="0 0 32 42" xmlns="http://www.w3.org/2000/svg">' +
        '<path d="M16 1C7.72 1 1 7.72 1 16c0 10.5 15 25 15 25s15-14.5 15-25C31 7.72 24.28 1 16 1z" fill="' + p.hex + '" stroke="' + p.strokeHex + '" stroke-width="1.8"/>' +
        '<circle cx="16" cy="15.5" r="8.5" fill="#ffffff"/>' +
        '<text x="16" y="19" text-anchor="middle" font-size="10.5" font-weight="800" fill="' + p.strokeHex + '" font-family="Arial,sans-serif">' + p.order + '</text>' +
      '</svg>' +
    '</div>';
  }

  let activeSelectedId = '';

  function highlightClient(clientId) {
    if (activeSelectedId && markersById[activeSelectedId]) {
      const prev = markersById[activeSelectedId];
      prev.marker.setIcon(L.divIcon({
        className: 'gmaps-pin-wrap',
        html: buildPinHtml(prev.data, false),
        iconSize: [32, 42],
        iconAnchor: [16, 42]
      }));
      prev.marker.setZIndexOffset(0);
    }
    activeSelectedId = clientId || '';
    if (activeSelectedId && markersById[activeSelectedId]) {
      const cur = markersById[activeSelectedId];
      cur.marker.setIcon(L.divIcon({
        className: 'gmaps-pin-wrap',
        html: buildPinHtml(cur.data, true),
        iconSize: [32, 42],
        iconAnchor: [16, 42]
      }));
      cur.marker.setZIndexOffset(1000);
      map.panTo([cur.data.lat, cur.data.lng], { animate: true });
    }
  }

  pts.forEach(function(p) {
    bounds.push([p.lat, p.lng]);
    const marker = L.marker([p.lat, p.lng], {
      icon: L.divIcon({
        className: 'gmaps-pin-wrap',
        html: buildPinHtml(p, false),
        iconSize: [32, 42],
        iconAnchor: [16, 42]
      })
    }).addTo(map);
    marker.on('click', function() {
      highlightClient(p.id);
      window.parent.postMessage({ type: 'SALGES_MAP_SELECT_CLIENT', clientId: p.id }, '*');
    });
    markersById[p.id] = { marker: marker, data: p };
  });

  function fitAll() {
    if (bounds.length === 1) {
      map.setView(bounds[0], 16);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    }
  }
  fitAll();

  let userMarker = null;
  function showUserLocation(lat, lng) {
    if (userMarker) {
      userMarker.setLatLng([lat, lng]);
    } else {
      userMarker = L.marker([lat, lng], {
        icon: L.divIcon({
          className: '',
          html: '<div class="gmaps-user-dot"></div>',
          iconSize: [18, 18],
          iconAnchor: [9, 9]
        }),
        zIndexOffset: 900
      }).addTo(map);
      userMarker.bindTooltip(labels.you);
    }
    map.flyTo([lat, lng], 15, { duration: 0.6 });
  }

  const btnPlan = document.getElementById('btn-plan');
  const btnSat = document.getElementById('btn-sat');
  const btnRoute = document.getElementById('btn-route');
  let routeVisible = true;

  btnPlan.addEventListener('click', function() {
    btnPlan.classList.add('active');
    btnSat.classList.remove('active');
    if (map.hasLayer(googleSat)) map.removeLayer(googleSat);
    if (!fallbackActivated && !map.hasLayer(googleRoad)) googleRoad.addTo(map);
  });

  btnSat.addEventListener('click', function() {
    btnSat.classList.add('active');
    btnPlan.classList.remove('active');
    if (map.hasLayer(googleRoad)) map.removeLayer(googleRoad);
    if (!fallbackActivated && !map.hasLayer(googleSat)) googleSat.addTo(map);
  });

  btnRoute.addEventListener('click', function() {
    routeVisible = !routeVisible;
    if (routeVisible) {
      routeGroup.addTo(map);
      btnRoute.classList.add('active');
    } else {
      map.removeLayer(routeGroup);
      btnRoute.classList.remove('active');
    }
  });

  document.getElementById('btn-loc').addEventListener('click', function() {
    window.parent.postMessage({ type: 'SALGES_MAP_REQUEST_GPS' }, '*');
  });
  document.getElementById('btn-fit').addEventListener('click', fitAll);
  document.getElementById('btn-zin').addEventListener('click', function() { map.zoomIn(); });
  document.getElementById('btn-zout').addEventListener('click', function() { map.zoomOut(); });

  window.addEventListener('message', function(event) {
    if (!event || !event.data) return;
    if (event.data.type === 'SALGES_MAP_HIGHLIGHT_CLIENT') {
      highlightClient(event.data.clientId || '');
    } else if (event.data.type === 'SALGES_MAP_USER_LOCATION') {
      showUserLocation(Number(event.data.lat), Number(event.data.lng));
    }
  });
</script>
</body>
</html>`;
  }, [classifiedClients, isAr]);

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
        title={isAr ? "سجل الجولات" : "Journal des Trajets"}
        subtitle={
          isAr
            ? `${classifiedClients.length} نقطة على الخريطة — ${ownerCode}`
            : `${classifiedClients.length} points sur la carte — ${ownerCode}`
        }
        code="MAP"
        backHref="/"
        maxWidthClass="max-w-md"
        actions={
          <>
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

      <div
        dir={isAr ? "rtl" : "ltr"}
        className="max-w-md mx-auto w-full flex-1 flex flex-col min-h-0"
      >
        {/* Top Date Picker + Weekday/Sector Strip + 4-Color Legend */}
        <div className="shrink-0 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-3 py-2 space-y-2 shadow-2xs">
          {/* Date Picker Bar */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSelectedDate((prev) => shiftLocalDate(prev, -1));
                setSelectedClientId(null);
              }}
              className="h-8 w-8 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 cursor-pointer shrink-0"
              title={isAr ? "اليوم السابق" : "Jour précédent"}
            >
              {isAr ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>

            <div className="flex-1 flex items-center gap-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-2.5 h-8">
              <Calendar className="h-4 w-4 text-[#1a73e8] shrink-0" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) {
                    setSelectedDate(e.target.value);
                    setSelectedClientId(null);
                  }
                }}
                aria-label={isAr ? "تحديد التاريخ" : "Choisir une date"}
                className="w-full bg-transparent text-xs font-extrabold text-zinc-800 dark:text-zinc-100 outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedDate((prev) => shiftLocalDate(prev, 1));
                setSelectedClientId(null);
              }}
              className="h-8 w-8 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 cursor-pointer shrink-0"
              title={isAr ? "اليوم التالي" : "Jour suivant"}
            >
              {isAr ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>

            {selectedDate !== todayDate && (
              <button
                type="button"
                onClick={() => {
                  setSelectedDate(todayDate);
                  setSelectedClientId(null);
                }}
                className="h-8 px-2.5 rounded-xl bg-[#1a73e8] text-white text-[11px] font-bold shrink-0 cursor-pointer"
              >
                {isAr ? "اليوم" : "Auj."}
              </button>
            )}
          </div>

          {/* Weekday & Scheduled Sectors Strip + Google Multi-stop Route CTA */}
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
              {weekdayInfo && (
                <span className="shrink-0 rounded-lg bg-[#1a73e8]/10 text-[#1a73e8] dark:text-blue-300 px-2 py-0.5 font-extrabold">
                  {isAr ? weekdayInfo.labelAr : weekdayInfo.labelFr}
                </span>
              )}
              <span className="text-zinc-600 dark:text-zinc-300 font-bold truncate">
                {scheduledSectors.length > 0
                  ? `${isAr ? "السكتور:" : "Secteurs:"} ${scheduledSectors.join(" • ")}`
                  : isAr
                  ? "لا يوجد سكتور مبرمج لهذا اليوم"
                  : "Aucun secteur programmé ce jour"}
              </span>
              {withoutGpsCount > 0 && (
                <span className="text-[10px] text-zinc-400">
                  ({isAr ? `${withoutGpsCount} بدون GPS` : `${withoutGpsCount} sans GPS`})
                </span>
              )}
            </div>

            {orderedClients.length > 0 && (
              <button
                type="button"
                onClick={openGoogleMultiStopRoute}
                className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white px-2 py-1 text-[10px] font-bold cursor-pointer"
              >
                <Route className="h-3 w-3" />
                <span>{isAr ? "مسار Google" : "Itinéraire"}</span>
              </button>
            )}
          </div>

          {/* 4-Color Visit Recency Legend */}
          <div className="grid grid-cols-4 gap-1 text-[10px] font-bold pt-0.5">
            <span className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-50/80 dark:bg-blue-950/40 px-1 py-1 text-[#1a73e8] dark:text-blue-300 truncate">
              <span className="h-2.5 w-2.5 rounded-full bg-[#1a73e8] shrink-0" />
              <span className="truncate">{isAr ? `اليوم (${counts.blue})` : `Auj. (${counts.blue})`}</span>
            </span>
            <span className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-50/80 dark:bg-emerald-950/40 px-1 py-1 text-[#1e8e3e] dark:text-emerald-300 truncate">
              <span className="h-2.5 w-2.5 rounded-full bg-[#1e8e3e] shrink-0" />
              <span className="truncate">{isAr ? `< 4 أيام (${counts.green})` : `< 4j (${counts.green})`}</span>
            </span>
            <span className="inline-flex items-center justify-center gap-1 rounded-lg bg-orange-50/80 dark:bg-orange-950/40 px-1 py-1 text-[#ea580c] dark:text-orange-300 truncate">
              <span className="h-2.5 w-2.5 rounded-full bg-[#f97316] shrink-0" />
              <span className="truncate">{isAr ? `4–7 أيام (${counts.orange})` : `4–7j (${counts.orange})`}</span>
            </span>
            <span className="inline-flex items-center justify-center gap-1 rounded-lg bg-red-50/80 dark:bg-red-950/40 px-1 py-1 text-[#ea4335] dark:text-red-300 truncate">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ea4335] shrink-0" />
              <span className="truncate">{isAr ? `+أسبوع (${counts.red})` : `> 7j (${counts.red})`}</span>
            </span>
          </div>
        </div>

        {/* Sector visibility sidebar */}
<div className="mt-2 shrink-0 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-sm overflow-hidden flex flex-col">
  <button
    type="button"
    onClick={() => setSidebarOpen((o) => !o)}
    className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left bg-zinc-50 dark:bg-zinc-800 border-b border-zinc-200 dark:border-zinc-700 cursor-pointer"
  >
    <div className="flex items-center gap-2 min-w-0">
      <span className="text-[11px] font-bold text-zinc-900 dark:text-zinc-100 truncate">
        {isAr ? "القطاعات" : "Secteurs"}
      </span>
      <span className="text-[10px] text-zinc-500 dark:text-zinc-400 shrink-0">
        {scheduledSectors.length}
      </span>
    </div>
    {isAr ? (
      <ChevronLeft className={`h-4 w-4 shrink-0 transition-transform duration-200 ${!sidebarOpen ? "" : "-rotate-90"}`} />
    ) : (
      <ChevronRight className={`h-4 w-4 shrink-0 transition-transform duration-200 ${!sidebarOpen ? "" : "rotate-90"}`} />
    )}
  </button>
  {sidebarOpen && (
    <div className="p-2 max-h-[34vh] overflow-y-auto">
      {scheduledSectors.length === 0 ? (
        <p className="text-[11px] text-center text-zinc-500 dark:text-zinc-400">
          {isAr ? "لا يوجد سكتور مبرمج لهذا اليوم" : "Aucun secteur programmé ce jour"}
        </p>
      ) : (
        <div className="space-y-1">
          {scheduledSectors.map((sector) => {
            const count = sectorClientCounts.get(sector) || 0;
            const isVisible = visibleSectors.has(sector);
            return (
              <label
                key={sector}
                className={`flex items-center gap-2 ${isAr ? "row-reverse" : ""} rounded-lg border border-transparent p-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer ${isVisible ? "bg-[#1a73e8]/10 dark:bg-blue-950/20" : ""}`}
              >
                <span
                  className={`flex-1 text-[11px] font-medium text-zinc-900 dark:text-zinc-100 truncate ${isAr ? "text-right" : "text-left"}`}
                >
                  {sector}
                </span>
                <span className="text-[10px] text-zinc-500 dark:text-zinc-400 shrink-0">
                  {count}
                </span>
                <input
                  type="checkbox"
                  checked={isVisible}
                  onChange={() => toggleSector(sector)}
                  className="w-4 h-4 shrink-0 rounded border-zinc-300 dark:border-zinc-600 text-[#1a73e8] bg-zinc-50 dark:bg-zinc-800 focus:ring-2 focus:ring-[#1a73e8] focus:ring-offset-1 focus:ring-offset-white dark:focus:ring-offset-zinc-900"
                />
              </label>
            );
          })}
        </div>
      )}
    </div>
  )}
</div>
{/* Interactive Google-Style Map Area */}
        <div className="relative flex-1 min-h-0 bg-zinc-200 dark:bg-zinc-950">
          {loading ? (
            <div className="flex h-full items-center justify-center">
              <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-[#1a73e8]" />
            </div>
          ) : mapSrcDoc ? (
            <iframe
              ref={iframeRef}
              title={isAr ? "سجل الجولات" : "Journal des Trajets"}
              srcDoc={mapSrcDoc}
              className="h-full w-full border-0"
              sandbox="allow-scripts allow-same-origin"
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center text-zinc-500">
              <MapIcon className="h-10 w-10 mb-2 opacity-40" />
              <p className="text-sm font-bold">
                {scheduledSectors.length === 0
                  ? isAr
                    ? "لا يوجد سكتور مبرمج للزيارة في هذا التاريخ"
                    : "Aucun secteur programmé pour cette date"
                  : isAr
                  ? "لا يوجد زبناء بإحداثيات GPS في سكتورات هذا اليوم"
                  : "Aucun client géolocalisé pour les secteurs de ce jour"}
              </p>
            </div>
          )}

          {/* Selected Client Detail Bottom Sheet Card */}
          {selectedEntry && (
            <div className="absolute bottom-3 inset-x-3 z-[500] rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-2xl p-3.5 space-y-2.5 animate-in fade-in slide-in-from-bottom-2 duration-150">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-zinc-900 text-white text-[10px] font-black shrink-0">
                      {selectedEntry.stopOrder}
                    </span>
                    <h3 className="text-sm font-extrabold text-zinc-900 dark:text-zinc-100 truncate">
                      {selectedEntry.client.name}
                    </h3>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        BADGE_CLASSES[selectedEntry.classification.colorKey]
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: selectedEntry.classification.hex }}
                      />
                      {isAr
                        ? selectedEntry.classification.labelAr
                        : selectedEntry.classification.labelFr}
                    </span>
                    <VisitDelayBadge client={selectedEntry.client} isAr={isAr} compact />
                  </div>
                  <p className="text-[11px] text-zinc-500 flex items-center gap-1.5 mt-1 flex-wrap">
                    <span className="font-mono font-bold text-[#1a73e8]">
                      #{selectedEntry.client.code}
                    </span>
                    {selectedEntry.client.sector?.name && (
                      <span className="inline-flex items-center gap-0.5">
                        <MapPin className="h-3 w-3 text-[#e66712]" />
                        {selectedEntry.client.sector.name}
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

              <div className="grid grid-cols-3 gap-2 text-[11px] bg-zinc-50 dark:bg-zinc-800/70 rounded-xl p-2">
                <div>
                  <span className="text-zinc-400 block">
                    {isAr ? "الرصيد" : "Solde"}
                  </span>
                  <span className="font-mono font-extrabold text-zinc-900 dark:text-zinc-100">
                    {formatAmount(selectedEntry.client.balance || 0)} DH
                  </span>
                </div>
                <div>
                  <span className="text-zinc-400 block">
                    {isAr ? "آخر زيارة" : "Dernière visite"}
                  </span>
                  <span className="font-bold text-zinc-800 dark:text-zinc-200">
                    {selectedEntry.client.last_visit_at
                      ? selectedEntry.client.last_visit_at.slice(0, 10)
                      : isAr
                      ? "لم يُزر بعد"
                      : "Jamais visité"}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-400 block">
                    {isAr ? "معدل الزيارات" : "Fréq. réelle"}
                  </span>
                  <span className="font-bold text-indigo-700 dark:text-indigo-300">
                    {formatWeeklyVisitRate(selectedEntry.client.weekly_visit_rate, isAr)}
                  </span>
                </div>
              </div>

              {selectedEntry.client.address && (
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
                  {selectedEntry.client.address}
                </p>
              )}

              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() =>
                    router.push(
                      `/sales/new?clientId=${encodeURIComponent(selectedEntry.client.id)}&goCatalog=1`
                    )
                  }
                  className="flex-1 rounded-xl bg-[#f27a00] hover:bg-[#d96200] text-white font-bold py-2 px-3 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ShoppingCart className="h-3.5 w-3.5" />
                  <span>{isAr ? "فاتورة جديدة" : "Facture"}</span>
                </button>
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${selectedEntry.client.latitude},${selectedEntry.client.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl bg-[#1a73e8] hover:bg-[#1557b0] text-white font-bold py-2 px-3 text-xs flex items-center justify-center gap-1.5"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  <span>GPS</span>
                </a>
                {selectedEntry.client.phone && (
                  <a
                    href={`tel:${selectedEntry.client.phone}`}
                    className="rounded-xl bg-[#1e8e3e] hover:bg-[#177232] text-white font-bold py-2 px-3 text-xs flex items-center justify-center"
                    title={selectedEntry.client.phone}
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
