"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Map as MapIcon,
  RefreshCw,
  Save,
  Trash2,
  Edit3,
  Plus,
  Users,
  MapPin,
  Palette,
  Eye,
  EyeOff,
  ChevronLeft,
  ChevronRight,
  Settings,
  Undo2,
  Redo2,
} from "lucide-react";
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getClientsByAgency } from "@/lib/actions/clients";
import type { Client } from "@/lib/types/sales";
import type { SectorPolygon, GeoPoint } from "@/lib/sector-polygons";

const COLORS = [
  { name: "Blue", value: "#1a73e8" },
  { name: "Green", value: "#1e8e3e" },
  { name: "Orange", value: "#f97316" },
  { name: "Red", value: "#ea4335" },
  { name: "Purple", value: "#9333ea" },
  { name: "Teal", value: "#0d9488" },
  { name: "Pink", value: "#ec4899" },
  { name: "Indigo", value: "#4f46e5" },
];

const DEFAULT_FILL_OPACITY = 0.2;
const DEFAULT_STROKE_OPACITY = 0.9;
const DEFAULT_STROKE_WEIGHT = 3;

interface MapSectorPolygon {
  id: string;
  sectorId: string;
  sectorName: string;
  sectorCode: string;
  name: string;
  representativeId: string;
  representativeName: string;
  color: string;
  fillOpacity: number;
  strokeOpacity: number;
  strokeWeight: number;
  coordinates: GeoPoint[];
  createdAt: string;
  updatedAt: string;
}

export default function SectorPolygonsPage() {
  const router = useRouter();
  const { seller, agency, isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [polygons, setPolygons] = useState<MapSectorPolygon[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedPolygonId, setSelectedPolygonId] = useState<string | null>(null);
  const [drawingMode, setDrawingMode] = useState<"idle" | "drawing" | "editing">("idle");
  const [newPolygonCoords, setNewPolygonCoords] = useState<GeoPoint[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    sectorId: "",
    sectorName: "",
    sectorCode: "",
    representativeId: "",
    representativeName: "",
    color: COLORS[0].value,
    fillOpacity: DEFAULT_FILL_OPACITY,
    strokeOpacity: DEFAULT_STROKE_OPACITY,
    strokeWeight: DEFAULT_STROKE_WEIGHT,
  });
  const [editMode, setEditMode] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [sectorsList, setSectorsList] = useState<Array<{id: string; code: string; name: string}>>([]);
  const [representatives, setRepresentatives] = useState<Array<{id: string; name: string}>>([]);
  const [showPolygons, setShowPolygons] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [visibleSectorIds, setVisibleSectorIds] = useState<Set<string>>(new Set());
  const [mapView, setMapView] = useState<"road" | "satellite">("road");
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);

  const ownerCode = seller?.seller_code || "";

  useEffect(() => {
    setVisibleSectorIds(new Set(polygons.map((p) => p.sectorId || p.id)));
  }, [polygons]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [polygonsRes, clientsRes, sectorsRes] = await Promise.all([
        fetch(`/api/sector-polygons`, { cache: "no-store" }).then(r => r.json()),
        getClientsByAgency(agency?.code || agency?.name || agency?.id || "", seller?.seller_code).catch(() => []),
        fetch(`/api/sync-sectors?ownerCode=${encodeURIComponent(ownerCode)}`, { cache: "no-store" }).then(r => r.json()),
      ]);

      setPolygons(polygonsRes.polygons || []);
      setClients(clientsRes || []);

      const allSectors = (sectorsRes.allSectors || []) as Array<{id: string; code: string; name: string}>;
      const uniqueSectors = Array.from(
        new Map(allSectors.map((s) => [s.id, { id: s.id, code: s.code, name: s.name }])).values()
      );
      setSectorsList(uniqueSectors);

      const uniqueReps = Array.from(
        new Map((clientsRes || []).map((c: Client) => [c.id, { id: c.id, name: c.name }])).values()
      );
      setRepresentatives(uniqueReps);
    } catch {
      toast.error(isAr ? "تعذر تحميل بيانات المضلعات" : "Erreur de chargement des polygones");
    } finally {
      setLoading(false);
    }
  }, [agency?.code, agency?.name, agency?.id, seller?.seller_code, ownerCode, isAr]);

  useEffect(() => {
    if (isAuthenticated) void load();
  }, [isAuthenticated, load]);

  const selectedPolygon = useMemo(
    () => polygons.find(p => p.id === selectedPolygonId) || null,
    [polygons, selectedPolygonId]
  );

  const requestUserLocation = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.warning(isAr ? "تحديد الموقع غير مدعوم" : "Géolocalisation non supportée");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(coords);
        iframeRef.current?.contentWindow?.postMessage(
          { type: "SALGES_POLYGON_USER_LOCATION", lat: coords.lat, lng: coords.lng },
          "*"
        );
      },
      () => toast.error(isAr ? "تعذر تحديد موقعك" : "Impossible d'obtenir votre position"),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [isAr]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!event.data) return;
      if (event.data.type === "SALGES_POLYGON_COORDS") {
        setNewPolygonCoords(event.data.coordinates);
        if (event.data.complete) {
          setDrawingMode("idle");
          setShowForm(true);
          setFormData(prev => ({
            ...prev,
            coordinates: event.data.coordinates,
          }));
        }
      } else if (event.data.type === "SALGES_POLYGON_SELECT") {
        setSelectedPolygonId(event.data.polygonId);
        setShowForm(false);
      } else if (event.data.type === "SALGES_POLYGON_REQUEST_GPS") {
        requestUserLocation();
      } else if (event.data.type === "SALGES_POLYGON_VERTEX_DRAG") {
        const { polygonId, coordinates } = event.data;
        if (!polygonId || !coordinates) return;
        setPolygons(prev => prev.map(p => {
          if (p.id !== polygonId) return p;
          return { ...p, coordinates, updatedAt: new Date().toISOString() };
        }));
        // Persist vertex changes to backend
        fetch("/api/sector-polygons", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update",
            id: polygonId,
            coordinates,
            updatedAt: new Date().toISOString()
          })
        }).catch(() => {});
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [requestUserLocation]);

  const startDrawing = useCallback(() => {
    setDrawingMode("drawing");
    setNewPolygonCoords([]);
    setShowForm(false);
    setSelectedPolygonId(null);
    iframeRef.current?.contentWindow?.postMessage(
      { type: "SALGES_POLYGON_START_DRAW" },
      "*"
    );
  }, []);

  const cancelDrawing = useCallback(() => {
    setDrawingMode("idle");
    setNewPolygonCoords([]);
    iframeRef.current?.contentWindow?.postMessage(
      { type: "SALGES_POLYGON_CANCEL_DRAW" },
      "*"
    );
  }, []);

  const handleFormSubmit = useCallback(async () => {
    if (!formData.name.trim() || !formData.sectorId || newPolygonCoords.length < 3) {
      toast.warning(isAr ? "أكمل جميع الحقول وارسم مضلعاً صحيحاً" : "Complétez tous les champs et dessinez un polygone valide");
      return;
    }

    const sector = sectorsList.find(s => s.id === formData.sectorId);
    const rep = representatives.find(r => r.id === formData.representativeId);

    const payload = {
      action: editMode ? "update" : "create",
      id: editMode ? selectedPolygonId : undefined,
      sectorId: formData.sectorId,
      sectorName: sector?.name || "",
      sectorCode: sector?.code || "",
      name: formData.name,
      representativeId: formData.representativeId || "",
      representativeName: rep?.name || "",
      color: formData.color,
      fillOpacity: formData.fillOpacity,
      strokeOpacity: formData.strokeOpacity,
      strokeWeight: formData.strokeWeight,
      coordinates: newPolygonCoords,
    };

    try {
      const res = await fetch("/api/sector-polygons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        setPolygons(json.polygons);
        toast.success(isAr ? (editMode ? "تم تحديث المضلع" : "تم إنشاء المضلع") : (editMode ? "Polygone mis à jour" : "Polygone créé"));
        setShowForm(false);
        setEditMode(false);
        setSelectedPolygonId(null);
        setNewPolygonCoords([]);
        setFormData({
          name: "",
          sectorId: "",
          sectorName: "",
          sectorCode: "",
          representativeId: "",
          representativeName: "",
          color: COLORS[0].value,
          fillOpacity: DEFAULT_FILL_OPACITY,
          strokeOpacity: DEFAULT_STROKE_OPACITY,
          strokeWeight: DEFAULT_STROKE_WEIGHT,
        });
      } else {
        toast.error(json.error || (isAr ? "فشل الحفظ" : "Erreur d'enregistrement"));
      }
    } catch {
      toast.error(isAr ? "خطأ في الاتصال" : "Erreur de connexion");
    }
  }, [formData, newPolygonCoords, editMode, selectedPolygonId, sectorsList, representatives, isAr]);

  const deletePolygon = useCallback(async (id: string) => {
    if (!confirm(isAr ? "هل تريد حذف هذا المضلع؟" : "Supprimer ce polygone ?")) return;
    try {
      const res = await fetch("/api/sector-polygons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", id }),
      });
      const json = await res.json();
      if (json.success) {
        setPolygons(json.polygons);
        toast.success(isAr ? "تم الحذف" : "Supprimé");
        if (selectedPolygonId === id) setSelectedPolygonId(null);
      } else {
        toast.error(json.error || (isAr ? "فشل الحذف" : "Erreur de suppression"));
      }
    } catch {
      toast.error(isAr ? "خطأ في الاتصال" : "Erreur de connexion");
    }
  }, [selectedPolygonId, isAr]);

  const editPolygon = useCallback((polygon: MapSectorPolygon) => {
    setEditMode(true);
    setSelectedPolygonId(polygon.id);
    setNewPolygonCoords(polygon.coordinates);
    setFormData({
      name: polygon.name,
      sectorId: polygon.sectorId,
      sectorName: polygon.sectorName,
      sectorCode: polygon.sectorCode,
      representativeId: polygon.representativeId,
      representativeName: polygon.representativeName,
      color: polygon.color,
      fillOpacity: polygon.fillOpacity,
      strokeOpacity: polygon.strokeOpacity,
      strokeWeight: polygon.strokeWeight,
    });
    setShowForm(true);
    iframeRef.current?.contentWindow?.postMessage(
      { type: "SALGES_POLYGON_EDIT", polygonId: polygon.id, coordinates: polygon.coordinates },
      "*"
    );
  }, []);

  const assignClientsToPolygons = useCallback(async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/sector-polygons/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ownerCode }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(isAr ? `تم ربط ${json.assigned} زبون بسكتوراتهم` : `${json.assigned} clients liés à leurs secteurs`);
        await load();
      } else {
        toast.error(json.error || (isAr ? "فشل الربط" : "Erreur d'association"));
      }
    } catch {
      toast.error(isAr ? "خطأ في الاتصال" : "Erreur de connexion");
    } finally {
      setSaving(false);
    }
  }, [ownerCode, isAr, load]);

  const mapSrcDoc = useMemo(() => {
    const visiblePolygons = showPolygons ? polygons : [];
    const markers = clients
      .filter(c => 
        typeof c.latitude === "number" &&
        typeof c.longitude === "number" &&
        Number.isFinite(c.latitude) &&
        Number.isFinite(c.longitude) &&
        (c.latitude !== 0 || c.longitude !== 0)
      )
      .map(c => ({
        id: c.id,
        name: c.name || "",
        code: c.code || "",
        sector: c.sector?.name || "",
        lat: c.latitude!,
        lng: c.longitude!,
      }));

    const safePolygons = JSON.stringify(visiblePolygons).replace(/</g, "\\u003c");
    const safeMarkers = JSON.stringify(markers).replace(/</g, "\\u003c");
    const langCode = isAr ? "ar" : "fr";

    const labels = {
      draw: isAr ? "رسم" : "Dessiner",
      edit: isAr ? "تعديل" : "Modifier",
      delete: isAr ? "حذف" : "Supprimer",
      save: isAr ? "حفظ" : "Enregistrer",
      cancel: isAr ? "إلغاء" : "Annuler",
      assign: isAr ? "ربط الزبائن" : "Associer clients",
      road: isAr ? "خريطة" : "Plan",
      satellite: isAr ? "قمر صناعي" : "Satellite",
      myLoc: isAr ? "موقعي" : "Ma position",
      fit: isAr ? "إظهار الكل" : "Tout voir",
      you: isAr ? "موقعك الحالي" : "Votre position",
      polygons: isAr ? "المضلعات" : "Polygones",
      clients: isAr ? "الزبائن" : "Clients",
      clickToAdd: isAr ? "انقر لإضافة نقطة" : "Cliquez pour ajouter un point",
      enterToFinish: isAr ? "Enter لإنهاء الرسم" : "Entrée pour terminer",
      escToCancel: isAr ? "Echap pour annuler" : "Échap pour annuler",
    };
    const safeLabels = JSON.stringify(labels).replace(/</g, "\\u003c");

    return `<!DOCTYPE html>
<html dir="${isAr ? "rtl" : "ltr"}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<link rel="stylesheet" href="https://unpkg.com/leaflet-draw@1.0.4/dist/leaflet.draw.css" />
<style>
  * { box-sizing: border-box; }
  html, body, #map {
    margin: 0; padding: 0; width: 100%; height: 100%;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
    background: #e5e3df;
  }
  .polygon-controls {
    position: absolute; top: 10px; inset-inline-start: 10px; z-index: 1000;
    display: flex; gap: 6px; flex-wrap: wrap;
  }
  .polygon-btn-group {
    display: inline-flex; background: rgba(255,255,255,0.96);
    border-radius: 10px; padding: 2px;
    box-shadow: 0 2px 6px rgba(60,64,67,0.28); border: 1px solid rgba(0,0,0,0.06);
  }
  .polygon-btn {
    border: 0; background: transparent; color: #3c4043;
    font-size: 11px; font-weight: 700; padding: 6px 10px;
    border-radius: 8px; cursor: pointer; display: inline-flex;
    align-items: center; gap: 4px; white-space: nowrap;
  }
  .polygon-btn.active {
    background: #1a73e8; color: #ffffff;
  }
  .polygon-btn.danger { color: #ea4335; }
  .polygon-btn.danger.active { background: #ea4335; color: #fff; }
  .polygon-side-controls {
    position: absolute; top: 10px; inset-inline-end: 10px; z-index: 1000;
    display: flex; flex-direction: column; gap: 8px;
  }
  .polygon-fab {
    width: 38px; height: 38px; border-radius: 10px;
    border: 1px solid rgba(0,0,0,0.06);
    background: rgba(255,255,255,0.96); color: #3c4043;
    box-shadow: 0 2px 6px rgba(60,64,67,0.28);
    display: flex; align-items: center; justify-content: center;
    cursor: pointer; font-size: 16px; font-weight: 700; padding: 0;
  }
  .polygon-fab:active { background: #f1f3f4; }
  .polygon-zoom-stack {
    display: flex; flex-direction: column;
    background: rgba(255,255,255,0.96);
    border-radius: 10px;
    box-shadow: 0 2px 6px rgba(60,64,67,0.28);
    border: 1px solid rgba(0,0,0,0.06); overflow: hidden;
  }
  .polygon-zoom-btn {
    width: 38px; height: 34px; border: 0; background: transparent;
    color: #3c4043; font-size: 18px; font-weight: 700;
    cursor: pointer; display: flex; align-items: center; justify-content: center;
  }
  .polygon-zoom-btn + .polygon-zoom-btn { border-top: 1px solid #e8eaed; }
  .polygon-user-dot {
    width: 18px; height: 18px; border-radius: 50%;
    background: #1a73e8; border: 3px solid #ffffff;
    box-shadow: 0 0 0 6px rgba(26,115,232,0.25), 0 2px 6px rgba(0,0,0,0.3);
  }
  .leaflet-control-attribution { font-size: 9px !important; background: rgba(255,255,255,0.75) !important; }
  .leaflet-draw-toolbar { z-index: 1100 !important; }
  .leaflet-draw-toolbar a { background: rgba(255,255,255,0.96) !important; border: 1px solid rgba(0,0,0,0.06) !important; }
  .leaflet-draw-toolbar a:hover { background: #1a73e8 !important; color: #fff !important; }
  .drawing-instructions {
    position: absolute; bottom: 10px; left: 50%; transform: translateX(-50%);
    background: rgba(26,115,232,0.95); color: white;
    padding: 8px 16px; border-radius: 8px; font-size: 12px; font-weight: 600;
    box-shadow: 0 2px 8px rgba(0,0,0,0.3); z-index: 1000;
    pointer-events: none;
  }
  .vertex-marker {
    background: #fff; border: 2px solid #1a73e8; border-radius: 50%;
    width: 12px; height: 12px; box-shadow: 0 1px 3px rgba(0,0,0,0.3);
  }
  .vertex-marker:hover { background: #1a73e8; border-color: #fff; }
</style>
</head>
<body>
<div id="map"></div>
<div class="polygon-controls">
  <div class="polygon-btn-group">
    <button id="btn-draw" class="polygon-btn" type="button" title="${labels.draw}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg><span>${labels.draw}</span></button>
    <button id="btn-edit" class="polygon-btn" type="button" title="${labels.edit}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg><span>${labels.edit}</span></button>
    <button id="btn-delete" class="polygon-btn danger" type="button" title="${labels.delete}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg><span>${labels.delete}</span></button>
  </div>
  <div class="polygon-btn-group">
    <button id="btn-assign" class="polygon-btn" type="button" title="${labels.assign}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg><span>${labels.assign}</span></button>
  </div>
</div>
<div class="polygon-side-controls">
  <div class="polygon-btn-group">
    <button id="btn-road" class="polygon-btn active" type="button">${labels.road}</button>
    <button id="btn-sat" class="polygon-btn" type="button">${labels.satellite}</button>
  </div>
  <button id="btn-loc" class="polygon-fab" type="button" title="${labels.myLoc}">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1a73e8" stroke-width="2.2"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>
  </button>
  <button id="btn-fit" class="polygon-fab" type="button" title="${labels.fit}">
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>
  </button>
  <div class="polygon-zoom-stack">
    <button id="btn-zin" class="polygon-zoom-btn" type="button">+</button>
    <button id="btn-zout" class="polygon-zoom-btn" type="button">−</button>
  </div>
</div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script src="https://unpkg.com/leaflet-draw@1.0.4/dist/leaflet.draw.js"></script>
<script>
  const polygonsData = ${safePolygons};
  const markersData = ${safeMarkers};
  const labels = ${safeLabels};

  document.getElementById('btn-draw').textContent = labels.draw;
  document.getElementById('btn-edit').textContent = labels.edit;
  document.getElementById('btn-delete').textContent = labels.delete;
  document.getElementById('btn-assign').textContent = labels.assign;
  document.getElementById('btn-road').textContent = labels.road;
  document.getElementById('btn-sat').textContent = labels.satellite;
  document.getElementById('btn-loc').title = labels.myLoc;
  document.getElementById('btn-fit').title = labels.fit;

  const map = L.map('map', { zoomControl: false, attributionControl: true });

  const googleRoad = L.tileLayer('https://{s}.google.com/vt/lyrs=m&hl=${langCode}&x={x}&y={y}&z={z}', {
    subdomains: ['mt0','mt1','mt2','mt3'], maxZoom: 20, attribution: '&copy; Google Maps'
  });
  const googleSat = L.tileLayer('https://{s}.google.com/vt/lyrs=y&hl=${langCode}&x={x}&y={y}&z={z}', {
    subdomains: ['mt0','mt1','mt2','mt3'], maxZoom: 20, attribution: '&copy; Google Satellite'
  });
  const osmFallback = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; OpenStreetMap'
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

  const drawnItems = new L.FeatureGroup();
  map.addLayer(drawnItems);

  const drawControl = new L.Control.Draw({
    position: 'topleft',
    draw: {
      polygon: {
        allowIntersection: false,
        showArea: true,
        metric: true,
        shapeOptions: { color: '#1a73e8', weight: 3, opacity: 0.9, fillOpacity: 0.2 }
      },
      polyline: false, rectangle: false, circle: false, marker: false, circlemarker: false
    },
    edit: { featureGroup: drawnItems, remove: false }
  });
  map.addControl(drawControl);

  let drawMode = false;
  let editMode = false;
  let deleteMode = false;
  let selectedPolygonId = '';
  let userMarker = null;
  let clientMarkers = {};

  function stylePolygon(poly, isSelected) {
    return {
      color: poly.color,
      weight: isSelected ? poly.strokeWeight + 1 : poly.strokeWeight,
      opacity: isSelected ? Math.min(1, poly.strokeOpacity + 0.1) : poly.strokeOpacity,
      fillColor: poly.color,
      fillOpacity: isSelected ? Math.min(0.4, poly.fillOpacity + 0.1) : poly.fillOpacity,
      dashArray: isSelected ? '8, 4' : null,
    };
  }

  function buildPopupContent(poly) {
    return '<div style="min-width:180px;max-width:280px;padding:4px;">' +
      '<div style="font-weight:800;font-size:13px;color:#1a73e8;margin-bottom:4px;">' + (poly.name || 'Sans nom') + '</div>' +
      '<div style="font-size:11px;color:#555;margin-bottom:2px;">Secteur: ' + (poly.sectorName || '') + '</div>' +
      '<div style="font-size:11px;color:#555;margin-bottom:2px;">Responsable: ' + (poly.representativeName || '-') + '</div>' +
      '<div style="font-size:11px;color:#555;margin-bottom:6px;">Points: ' + poly.coordinates.length + '</div>' +
      '<button onclick="window.parent.postMessage({type:\'SALGES_POLYGON_SELECT\',polygonId:\'' + poly.id + '\'},\'*\')" style="background:#1a73e8;color:#fff;border:0;padding:4px 10px;border-radius:4px;font-size:11px;font-weight:700;cursor:pointer;">' + labels.edit + '</button>' +
      '</div>';
  }

  function addPolygonToMap(poly) {
    const latlngs = poly.coordinates.map(c => [c.lat, c.lng]);
    const polygon = L.polygon(latlngs, stylePolygon(poly, false)).addTo(drawnItems);
    polygon.bindPopup(buildPopupContent(poly));
    polygon._polygonData = poly;
    polygon.on('click', function(e) {
      if (deleteMode) {
        window.parent.postMessage({ type: 'SALGES_POLYGON_DELETE', polygonId: poly.id }, '*');
        return;
      }
      if (editMode) {
        window.parent.postMessage({ type: 'SALGES_POLYGON_EDIT', polygonId: poly.id, coordinates: poly.coordinates }, '*');
        return;
      }
      selectedPolygonId = poly.id;
      drawnItems.eachLayer(function(layer) {
        if (layer._polygonData) {
          layer.setStyle(stylePolygon(layer._polygonData, layer._polygonData.id === poly.id));
        }
      });
      polygon.openPopup();
    });
    return polygon;
  }

  polygonsData.forEach(addPolygonToMap);

  markersData.forEach(function(m) {
    const marker = L.circleMarker([m.lat, m.lng], {
      radius: 6, color: '#fff', weight: 1.5, fillColor: '#1a73e8', fillOpacity: 0.9
    }).addTo(map);
    marker.bindPopup('<strong>' + m.name + '</strong><br/>#' + m.code + '<br/>' + m.sector);
    clientMarkers[m.id] = marker;
  });

  const bounds = [];
  polygonsData.forEach(function(p) {
    p.coordinates.forEach(function(c) { bounds.push([c.lat, c.lng]); });
  });
  markersData.forEach(function(m) { bounds.push([m.lat, m.lng]); });

  function fitAll() {
    if (bounds.length === 1) map.setView(bounds[0], 16);
    else if (bounds.length > 1) map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    else map.setView([31.5, -5.5], 6);
  }
  fitAll();

  function showUserLocation(lat, lng) {
    if (userMarker) userMarker.setLatLng([lat, lng]);
    else {
      userMarker = L.marker([lat, lng], {
        icon: L.divIcon({ className: '', html: '<div class="polygon-user-dot"></div>', iconSize: [18,18], iconAnchor: [9,9] }),
        zIndexOffset: 900
      }).addTo(map);
      userMarker.bindTooltip(labels.you);
    }
    map.flyTo([lat, lng], 15, { duration: 0.6 });
  }

  const btnRoad = document.getElementById('btn-road');
  const btnSat = document.getElementById('btn-sat');
  const btnDraw = document.getElementById('btn-draw');
  const btnEdit = document.getElementById('btn-edit');
  const btnDelete = document.getElementById('btn-delete');
  const btnAssign = document.getElementById('btn-assign');
  let instructionsEl = null;

  btnRoad.addEventListener('click', function() {
    btnRoad.classList.add('active'); btnSat.classList.remove('active');
    if (map.hasLayer(googleSat)) map.removeLayer(googleSat);
    if (!fallbackActivated && !map.hasLayer(googleRoad)) googleRoad.addTo(map);
  });
  btnSat.addEventListener('click', function() {
    btnSat.classList.add('active'); btnRoad.classList.remove('active');
    if (map.hasLayer(googleRoad)) map.removeLayer(googleRoad);
    if (!fallbackActivated && !map.hasLayer(googleSat)) googleSat.addTo(map);
  });

  function showInstructions(text) {
    if (instructionsEl) instructionsEl.remove();
    instructionsEl = document.createElement('div');
    instructionsEl.className = 'drawing-instructions';
    instructionsEl.textContent = text;
    document.body.appendChild(instructionsEl);
  }
  function hideInstructions() { if (instructionsEl) { instructionsEl.remove(); instructionsEl = null; } }

  btnDraw.addEventListener('click', function() {
    if (drawMode) {
      drawControl._toolbars.draw._modes.polygon.handler.disable();
      drawMode = false;
      btnDraw.classList.remove('active');
      hideInstructions();
    } else {
      drawMode = true; editMode = false; deleteMode = false;
      btnDraw.classList.add('active');
      btnEdit.classList.remove('active');
      btnDelete.classList.remove('active');
      drawControl._toolbars.draw._modes.polygon.handler.enable();
      showInstructions(labels.clickToAdd + ' • ' + labels.enterToFinish + ' • ' + labels.escToCancel);
    }
  });

  btnEdit.addEventListener('click', function() {
    if (editMode) {
      editMode = false;
      btnEdit.classList.remove('active');
      drawnItems.eachLayer(function(layer) { if (layer.editing) layer.editing.disable(); });
    } else {
      editMode = true; drawMode = false; deleteMode = false;
      btnEdit.classList.add('active');
      btnDraw.classList.remove('active');
      btnDelete.classList.remove('active');
      if (drawControl._toolbars.draw._modes.polygon.handler.enabled()) {
        drawControl._toolbars.draw._modes.polygon.handler.disable();
        drawMode = false;
        btnDraw.classList.remove('active');
      }
      drawnItems.eachLayer(function(layer) {
        if (layer._polygonData) {
          layer.editing.enable();
          layer.on('edit', function(e) {
            const latlngs = layer.getLatLngs()[0];
            const coords = latlngs.map(function(ll) { return { lat: ll.lat, lng: ll.lng }; });
            window.parent.postMessage({ type: 'SALGES_POLYGON_VERTEX_DRAG', polygonId: layer._polygonData.id, coordinates: coords }, '*');
          });
        }
      });
    }
  });

  btnDelete.addEventListener('click', function() {
    if (deleteMode) {
      deleteMode = false;
      btnDelete.classList.remove('active');
    } else {
      deleteMode = true; drawMode = false; editMode = false;
      btnDelete.classList.add('active');
      btnDraw.classList.remove('active');
      btnEdit.classList.remove('active');
      if (drawControl._toolbars.draw._modes.polygon.handler.enabled()) {
        drawControl._toolbars.draw._modes.polygon.handler.disable();
        drawMode = false;
        btnDraw.classList.remove('active');
      }
    }
  });

  btnAssign.addEventListener('click', function() {
    window.parent.postMessage({ type: 'SALGES_POLYGON_ASSIGN' }, '*');
  });

  map.on(L.Draw.Event.CREATED, function(e) {
    const layer = e.layer;
    const latlngs = layer.getLatLngs()[0];
    const coords = latlngs.map(function(ll) { return { lat: ll.lat, lng: ll.lng }; });
    drawnItems.addLayer(layer);
    layer._polygonData = { id: 'temp-' + Date.now(), coordinates: coords, color: '#1a73e8', fillOpacity: 0.2, strokeOpacity: 0.9, strokeWeight: 3 };
    layer.setStyle(stylePolygon(layer._polygonData, false));
    window.parent.postMessage({ type: 'SALGES_POLYGON_COORDS', coordinates: coords, complete: true }, '*');
    drawMode = false;
    btnDraw.classList.remove('active');
    drawControl._toolbars.draw._modes.polygon.handler.disable();
    hideInstructions();
  });

  map.on(L.Draw.Event.EDITED, function(e) {
    const layers = e.layers;
    layers.eachLayer(function(layer) {
      if (layer._polygonData) {
        const latlngs = layer.getLatLngs()[0];
        const coords = latlngs.map(function(ll) { return { lat: ll.lat, lng: ll.lng }; });
        window.parent.postMessage({ type: 'SALGES_POLYGON_VERTEX_DRAG', polygonId: layer._polygonData.id, coordinates: coords }, '*');
      }
    });
  });

  document.getElementById('btn-loc').addEventListener('click', function() {
    window.parent.postMessage({ type: 'SALGES_POLYGON_REQUEST_GPS' }, '*');
  });
  document.getElementById('btn-fit').addEventListener('click', fitAll);
  document.getElementById('btn-zin').addEventListener('click', function() { map.zoomIn(); });
  document.getElementById('btn-zout').addEventListener('click', function() { map.zoomOut(); });

  window.addEventListener('message', function(event) {
    if (!event || !event.data) return;
    if (event.data.type === 'SALGES_POLYGON_START_DRAW') {
      btnDraw.click();
    } else if (event.data.type === 'SALGES_POLYGON_CANCEL_DRAW') {
      if (drawMode) btnDraw.click();
    } else if (event.data.type === 'SALGES_POLYGON_EDIT') {
      const { polygonId, coordinates } = event.data;
      drawnItems.eachLayer(function(layer) {
        if (layer._polygonData && layer._polygonData.id === polygonId) {
          map.removeLayer(layer);
          const newPoly = L.polygon(coordinates.map(c => [c.lat, c.lng]), stylePolygon({...layer._polygonData, coordinates}, true)).addTo(drawnItems);
          newPoly._polygonData = {...layer._polygonData, coordinates};
          newPoly.bindPopup(buildPopupContent(newPoly._polygonData));
        }
      });
    } else if (event.data.type === 'SALGES_POLYGON_USER_LOCATION') {
      showUserLocation(Number(event.data.lat), Number(event.data.lng));
    } else if (event.data.type === 'SALGES_POLYGON_HIGHLIGHT') {
      const { polygonId } = event.data;
      drawnItems.eachLayer(function(layer) {
        if (layer._polygonData) {
          layer.setStyle(stylePolygon(layer._polygonData, layer._polygonData.id === polygonId));
        }
      });
    }
  });
</script>
</body>
</html>`;
  }, [polygons, clients, showPolygons, isAr, mapView, selectedPolygonId]);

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
        title={isAr ? "مضلعات السكتورات" : "Polygones des Secteurs"}
        subtitle={isAr ? `${polygons.length} مضلع — ${ownerCode}` : `${polygons.length} polygones — ${ownerCode}`}
        code="POL"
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
      <div dir={isAr ? "rtl" : "ltr"} className="max-w-md mx-auto w-full flex-1 flex flex-col min-h-0">
        {/* Drawing Controls Bar */}
        <div className="shrink-0 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-3 py-2 space-y-2 shadow-2xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={startDrawing}
                disabled={drawingMode !== "idle" || showForm}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                  drawingMode === "drawing"
                    ? "bg-[#1a73e8] text-white"
                    : "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isAr ? "رسم مضلع جديد" : "Nouveau polygone"}</span>
              </button>
              <button
                type="button"
                onClick={assignClientsToPolygons}
                disabled={saving || polygons.length === 0}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                  polygons.length === 0
                    ? "bg-zinc-100 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-600 cursor-not-allowed"
                    : "bg-amber-600 hover:bg-amber-700 text-white"
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>{isAr ? "ربط الزبائن تلقائياً" : "Lier clients auto."}</span>
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPolygons}
                  onChange={(e) => setShowPolygons(e.target.checked)}
                  className="h-4 w-4 rounded border-zinc-300 text-[#1a73e8] focus:ring-[#1a73e8]"
                />
                <span>{isAr ? "إظهار المضلعات" : "Afficher polygones"}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mapView === "satellite"}
                  onChange={(e) => setMapView(e.target.checked ? "satellite" : "road")}
                  className="h-4 w-4 rounded border-zinc-300 text-amber-600 focus:ring-amber-600"
                />
                <span>{isAr ? "قمر صناعي" : "Satellite"}</span>
              </label>
            </div>
          </div>

          {drawingMode === "drawing" && (
            <div className="rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 p-2.5 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-blue-800 dark:text-blue-200 flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" />
                {isAr ? "انقر على الخريطة لإضافة نقاط المضلع" : "Cliquez sur la carte pour ajouter des points"}
              </span>
              <button
                type="button"
                onClick={cancelDrawing}
                className="rounded-lg bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 px-3 py-1 text-xs font-bold text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                {isAr ? "إلغاء" : "Annuler"}
              </button>
            </div>
          )}
        </div>

        {/* Map Area */}
        <div className="relative flex-1 min-h-0 bg-zinc-200 dark:bg-zinc-950">
          {sidebarOpen && (
            <div className="absolute top-2 left-2 z-20 w-56 max-h-[60vh] overflow-y-auto rounded-lg border border-border bg-card/95 backdrop-blur p-2 shadow">
              <div className="text-sm font-bold mb-2">{isAr ? "سكتورات اليوم" : "Secteurs du jour"}</div>
              {polygons.map((p) => {
                const key = p.sectorId || p.id;
                const checked = visibleSectorIds.has(key);
                return (
                  <label key={p.id} className="flex items-center gap-2 py-1 text-xs">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        setVisibleSectorIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(key)) next.delete(key);
                          else next.add(key);
                          return next;
                        });
                      }}
                    />
                    <span className="w-3 h-3 rounded" style={{ background: p.color }} />
                    <span className="truncate">{p.sectorName || p.name}</span>
                  </label>
                );
              })}
            </div>
          )}
          {loading ? (
            <div className="flex h-full items-center justify-center">
              <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-[#1a73e8]" />
            </div>
          ) : mapSrcDoc ? (
            <iframe
              ref={iframeRef}
              title={isAr ? "مضلعات السكتورات" : "Polygones des secteurs"}
              srcDoc={mapSrcDoc}
              className="h-full w-full border-0"
              sandbox="allow-scripts allow-same-origin"
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center text-zinc-500">
              <MapIcon className="h-10 w-10 mb-2 opacity-40" />
              <p className="text-sm font-bold">
                {isAr ? "لا توجد بيانات للعرض" : "Aucune donnée à afficher"}
              </p>
            </div>
          )}

          {/* Polygon Form Overlay */}
          {showForm && (
            <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-2 sm:p-4">
              <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
                <div className="px-3.5 py-2.5 bg-gradient-to-r from-[#003d82] via-[#0052ab] to-[#0066cc] text-white flex items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold truncate flex items-center gap-1.5">
                    <MapIcon className="h-4 w-4 shrink-0" />
                    <span>{editMode ? (isAr ? "تعديل المضلع" : "Modifier le polygone") : (isAr ? "مضلع جديد" : "Nouveau polygone")}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => { setShowForm(false); setNewPolygonCoords([]); cancelDrawing(); }}
                    className="h-8 w-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                      {isAr ? "اسم المضلع" : "Nom du polygone"}
                    </label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                      placeholder={isAr ? "مثال: حدود حي الأمل" : "Ex: Limites quartier Espoir"}
                      className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm font-bold text-zinc-900 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 outline-none focus:border-[#1a73e8]"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                      {isAr ? "السكتور المرتبط" : "Secteur associé"}
                    </label>
                    <select
                      value={formData.sectorId}
                      onChange={(e) => {
                        const sector = sectorsList.find(s => s.id === e.target.value);
                        setFormData(prev => ({
                          ...prev,
                          sectorId: e.target.value,
                          sectorName: sector?.name || "",
                          sectorCode: sector?.code || "",
                        }));
                      }}
                      className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm font-bold text-zinc-900 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 outline-none focus:border-[#1a73e8]"
                    >
                      <option value="">{isAr ? "اختر السكتور" : "Choisir le secteur"}</option>
                      {sectorsList.map(s => (
                        <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                      {isAr ? "المندوب المسؤول" : "Responsable"}
                    </label>
                    <select
                      value={formData.representativeId}
                      onChange={(e) => {
                        const rep = representatives.find(r => r.id === e.target.value);
                        setFormData(prev => ({
                          ...prev,
                          representativeId: e.target.value,
                          representativeName: rep?.name || "",
                        }));
                      }}
                      className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm font-bold text-zinc-900 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 outline-none focus:border-[#1a73e8]"
                    >
                      <option value="">{isAr ? "بدون مندوب" : "Sans responsable"}</option>
                      {representatives.map(r => (
                        <option key={r.id} value={r.id}>{r.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1 flex items-center gap-1.5">
                      <Palette className="h-3.5 w-3.5" />
                      {isAr ? "لون المضلع" : "Couleur du polygone"}
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {COLORS.map(c => (
                        <button
                          key={c.value}
                          type="button"
                          onClick={() => setFormData(prev => ({ ...prev, color: c.value }))}
                          className={`h-10 w-10 rounded-lg border-2 transition cursor-pointer ${
                            formData.color === c.value
                              ? "border-zinc-900 dark:border-zinc-100 ring-2 ring-zinc-900 dark:ring-zinc-100 scale-105"
                              : "border-zinc-200 dark:border-zinc-700 hover:scale-105"
                          }`}
                          style={{ backgroundColor: c.value }}
                          title={c.name}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-zinc-600 dark:text-zinc-400">
                        {isAr ? "شفافية التعبئة" : "Opacité remplissage"}
                      </label>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={formData.fillOpacity}
                        onChange={(e) => setFormData(prev => ({ ...prev, fillOpacity: parseFloat(e.target.value) }))}
                        className="w-full h-2 accent-[#1a73e8]"
                      />
                      <span className="text-[10px] text-zinc-500 font-mono">
                        {Math.round(formData.fillOpacity * 100)}%
                      </span>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-zinc-600 dark:text-zinc-400">
                        {isAr ? "شفافية الحد" : "Opacité bordure"}
                      </label>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={formData.strokeOpacity}
                        onChange={(e) => setFormData(prev => ({ ...prev, strokeOpacity: parseFloat(e.target.value) }))}
                        className="w-full h-2 accent-[#1a73e8]"
                      />
                      <span className="text-[10px] text-zinc-500 font-mono">
                        {Math.round(formData.strokeOpacity * 100)}%
                      </span>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-zinc-600 dark:text-zinc-400">
                        {isAr ? "سمك الحد" : "Épaisseur bordure"}
                      </label>
                      <input
                        type="range"
                        min="1"
                        max="6"
                        step="1"
                        value={formData.strokeWeight}
                        onChange={(e) => setFormData(prev => ({ ...prev, strokeWeight: parseInt(e.target.value) }))}
                        className="w-full h-2 accent-[#1a73e8]"
                      />
                      <span className="text-[10px] text-zinc-500 font-mono">
                        {formData.strokeWeight}px
                      </span>
                    </div>
                  </div>

                  {newPolygonCoords.length > 0 && (
                    <div className="rounded-lg bg-zinc-50 dark:bg-zinc-800/50 p-2 border border-zinc-200 dark:border-zinc-700">
                      <p className="text-[11px] font-bold text-zinc-700 dark:text-zinc-300 mb-1 flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5" />
                        {isAr ? `${newPolygonCoords.length} نقاط` : `${newPolygonCoords.length} points`}
                      </p>
                      <p className="text-[10px] text-zinc-500 font-mono">
                        {newPolygonCoords.map((c, i) => `${i + 1}: ${c.lat.toFixed(6)}, ${c.lng.toFixed(6)}`).join(" • ")}
                      </p>
                    </div>
                  )}
                </div>

                <div className="border-t border-zinc-200 dark:border-zinc-800 px-3.5 py-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { setShowForm(false); setNewPolygonCoords([]); cancelDrawing(); }}
                    className="flex-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 font-bold py-2.5 px-3 text-sm cursor-pointer"
                  >
                    {isAr ? "إلغاء" : "Annuler"}
                  </button>
                  <button
                    type="button"
                    onClick={handleFormSubmit}
                    disabled={saving}
                    className="flex-1 rounded-xl bg-[#1a73e8] hover:bg-[#1557b0] text-white font-bold py-2.5 px-3 text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    <span>{isAr ? (editMode ? "تحديث" : "إنشاء") : (editMode ? "Mettre à jour" : "Créer")}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Polygon List Sidebar */}
          {polygons.length > 0 && (
            <div className="absolute bottom-3 inset-x-3 z-[400] max-h-[40vh]">
              <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl p-2.5 max-h-64 overflow-y-auto">
                <p className="text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-2 px-1">
                  {isAr ? `المضلعات (${polygons.length})` : `Polygones (${polygons.length})`}
                </p>
                <div className="space-y-1.5">
                  {polygons.map(poly => (
                    <button
                      key={poly.id}
                      type="button"
                      onClick={() => {
                        setSelectedPolygonId(poly.id === selectedPolygonId ? null : poly.id);
                        iframeRef.current?.contentWindow?.postMessage(
                          { type: 'SALGES_POLYGON_HIGHLIGHT', polygonId: poly.id },
                          '*'
                        );
                      }}
                      className={`w-full rounded-xl p-2.5 flex items-center justify-between gap-2 transition ${
                        selectedPolygonId === poly.id
                          ? "border-[#1a73e3] bg-blue-50/70 dark:bg-blue-950/30"
                          : "border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50/50"
                      }`}
                      style={{ borderLeft: `4px solid ${poly.color}` }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: poly.color }}
                          />
                          <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                            {poly.name}
                          </span>
                          <span className="text-[10px] text-zinc-500 font-mono shrink-0">
                            #{poly.sectorCode}
                          </span>
                        </div>
                        <p className="text-[10px] text-zinc-500 mt-0.5 truncate">
                          {poly.representativeName || (isAr ? "بدون مندوب" : "Sans responsable")}
                        </p>
                        <p className="text-[10px] text-zinc-400 font-mono">
                          {poly.coordinates.length} {isAr ? "نقاط" : "points"}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); editPolygon(poly); }}
                          className="h-7 w-7 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-400 cursor-pointer"
                          title={isAr ? "تعديل" : "Modifier"}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); deletePolygon(poly.id); }}
                          className="h-7 w-7 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center justify-center text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          title={isAr ? "حذف" : "Supprimer"}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}