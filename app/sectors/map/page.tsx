"use client";

import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Map as MapIcon, RefreshCw, Save, X, Circle, Pentagon, Trash2 } from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getClientsByAgency } from "@/lib/actions/clients";
import type { Client } from "@/lib/types/sales";

interface SectorPoly {
  id: string;
  name: string;
  color: string;
  coords: [number, number][];
}

const STORAGE_KEY = "salges_sector_polygons";

function loadPolys(): SectorPoly[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function savePolys(polys: SectorPoly[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(polys));
  } catch {}
}

// Ray casting point-in-polygon
function pointInPolygon(lat: number, lng: number, coords: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = coords.length - 1; i < coords.length; j = i++) {
    const xi = coords[i][1], yi = coords[i][0];
    const xj = coords[j][1], yj = coords[j][0];
    const intersect = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export default function SectorMapPage() {
  const router = useRouter();
  const { seller, agency } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [clients, setClients] = useState<Client[]>([]);
  const [polys, setPolys] = useState<SectorPoly[]>([]);
  const [selectedPoly, setSelectedPoly] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState("#2563EB");
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    setPolys(loadPolys());
  }, []);

  useEffect(() => {
    const agencyKey = agency?.code || agency?.name || agency?.id || "";
    getClientsByAgency(agencyKey, seller?.seller_code)
      .then((list) => setClients(Array.isArray(list) ? list : []))
      .catch(() => setClients([]));
  }, [agency, seller]);

  // Auto-assign clients to sectors
  const sectorStats = useMemo(() => {
    return polys.map((p) => {
      const inside = clients.filter(
        (c) =>
          typeof c.latitude === "number" &&
          typeof c.longitude === "number" &&
          pointInPolygon(c.latitude, c.longitude, p.coords)
      );
      return { id: p.id, count: inside.length, clients: inside };
    });
  }, [polys, clients]);

  const mapSrcDoc = useMemo(() => {
    const gpsClients = clients.filter(
      (c) =>
        typeof c.latitude === "number" &&
        typeof c.longitude === "number" &&
        (c.latitude !== 0 || c.longitude !== 0)
    );
    return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet.draw/1.0.4/leaflet.draw.css"/>
<style>html,body,#map{margin:0;padding:0;width:100%;height:100%;}</style>
</head><body><div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet.draw/1.0.4/leaflet.draw.js"></script>
<script>
const map = L.map('map', { zoomControl: true, drawControl: true });
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OSM' }).addTo(map);
const drawnItems = new L.FeatureGroup();
map.addLayer(drawnItems);
const drawControl = new L.Control.Draw({
  draw: { polygon: { allowIntersection: false, showArea: true }, circle: true, polyline: false, rectangle: true, marker: false },
  edit: { featureGroup: drawnItems }
});
map.addControl(drawControl);

const polys = ${JSON.stringify(polys)};
polys.forEach(p => {
  const latlngs = p.coords.map(c => L.latLng(c[0], c[1]));
  const poly = L.polygon(latlngs, { color: p.color, fillColor: p.color, fillOpacity: 0.2, weight: 2 });
  poly.bindPopup('<b>'+p.name+'</b><br/>'+ (p.coords.length) + ' points');
  drawnItems.addLayer(poly);
});

const clients = ${JSON.stringify(gpsClients.map((c) => ({ id: c.id, lat: c.latitude, lng: c.longitude, name: c.name })))};
clients.forEach(c => {
  const m = L.circleMarker([c.lat, c.lng], { radius: 5, color: '#1f2937', fillColor: '#fbbf24', fillOpacity: 0.9 });
  m.bindTooltip(c.name, { permanent: false });
  drawnItems.addLayer(m);
});

map.on(L.Draw.Event.CREATED, function(e) {
  const layer = e.layer;
  drawnItems.addLayer(layer);
  let coords = [];
  if (layer.getLatLngs) {
    coords = layer.getLatLngs()[0].map(ll => [ll.lat, ll.lng]);
  } else if (layer.getLatLng) {
    const c = layer.getLatLng();
    const r = layer.getRadius();
    // approximate circle as polygon
    const pts = [];
    for (let i=0;i<32;i++){ const a=i*Math.PI*2/32; pts.push([c.lat + (r/111000)*Math.cos(a), c.lng + (r/(111000*Math.cos(c.lat*Math.PI/180)))*Math.sin(a)]); }
    coords = pts;
  }
  window.parent.postMessage({ type: 'sector-drawn', coords }, '*');
});

if (clients.length > 0) {
  const bounds = L.latLngBounds(clients.map(c=>[c.lat,c.lng]));
  map.fitBounds(bounds, { padding: [30,30], maxZoom: 14 });
} else {
  map.setView([35.17, -2.93], 12);
}
</script></body></html>`;
  }, [clients, polys]);

  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (e.data && e.data.type === "sector-drawn") {
        const coords = e.data.coords as [number, number][];
        if (!coords || coords.length < 3) return;
        const name = newName.trim() || `Secteur ${polys.length + 1}`;
        const poly: SectorPoly = {
          id: `sec_${Date.now()}`,
          name,
          color: newColor,
          coords,
        };
        const next = [...polys, poly];
        setPolys(next);
        savePolys(next);
        setNewName("");
        toast.success(isAr ? "تم حفظ السكتور" : "Secteur enregistré");
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [polys, newName, newColor, isAr]);

  const deletePoly = (id: string) => {
    const next = polys.filter((p) => p.id !== id);
    setPolys(next);
    savePolys(next);
    toast.success(isAr ? "تم الحذف" : "Supprimé");
  };

  return (
    <div className="flex flex-col h-[100dvh] bg-background">
      <PdaHeader title={isAr ? "رسم السكتورات" : "Dessin des secteurs"} />
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-card flex-wrap">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder={isAr ? "اسم السكتور" : "Nom du secteur"}
          className="flex-1 min-w-[120px] px-3 py-2 rounded-md border border-border bg-background text-sm"
        />
        <input
          type="color"
          value={newColor}
          onChange={(e) => setNewColor(e.target.value)}
          className="h-9 w-12 rounded border border-border"
        />
        <span className="text-xs text-muted-foreground">
          {isAr ? "ارسم مضلعاً على الخريطة" : "Dessinez un polygone sur la carte"}
        </span>
      </div>
      <div className="flex-1 relative">
        <iframe ref={iframeRef} srcDoc={mapSrcDoc} className="w-full h-full border-0" title="sectormap" />
      </div>
      <div className="max-h-40 overflow-y-auto border-t border-border bg-card">
        {polys.length === 0 ? (
          <div className="p-3 text-sm text-muted-foreground text-center">
            {isAr ? "لا توجد سكتورات مرسومة" : "Aucun secteur dessiné"}
          </div>
        ) : (
          polys.map((p) => {
            const st = sectorStats.find((s) => s.id === p.id);
            return (
              <div key={p.id} className="flex items-center gap-2 px-3 py-2 border-b border-border">
                <span className="w-4 h-4 rounded" style={{ background: p.color }} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{p.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {isAr ? "نقاط بيع:" : "POS:"} {st?.count ?? 0}
                  </div>
                </div>
                <button onClick={() => deletePoly(p.id)} className="p-1 text-red-500">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
