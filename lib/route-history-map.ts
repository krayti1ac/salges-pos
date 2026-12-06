import { getTodayLocalDate, toLocalDateKey } from "./date-range";

export type WeekdayKey =
  | "lundi"
  | "mardi"
  | "mercredi"
  | "jeudi"
  | "vendredi"
  | "samedi"
  | "dimanche";

export type PinColorKey = "blue" | "green" | "orange" | "red";

export interface SectorScheduleLike {
  secteur: string;
  lundi?: boolean;
  mardi?: boolean;
  mercredi?: boolean;
  jeudi?: boolean;
  vendredi?: boolean;
  samedi?: boolean;
  dimanche?: boolean;
}

export interface MapClientLike {
  id: string;
  code: string;
  name: string;
  latitude?: number | null;
  longitude?: number | null;
  last_visit_at?: string | null;
  dernierVisite?: string | null;
  sector?: { name?: string | null } | null;
  visit_days?: number[] | null;
  shop_status?: string | null;
  is_active?: boolean | null;
  balance?: number | null;
  address?: string | null;
  phone?: string | null;
}

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

const WEEKDAY_MAP: Record<
  number,
  { key: WeekdayKey; dayNum: number; labelAr: string; labelFr: string }
> = {
  0: { key: "dimanche", dayNum: 0, labelAr: "الأحد", labelFr: "Dimanche" },
  1: { key: "lundi", dayNum: 1, labelAr: "الإثنين", labelFr: "Lundi" },
  2: { key: "mardi", dayNum: 2, labelAr: "الثلاثاء", labelFr: "Mardi" },
  3: { key: "mercredi", dayNum: 3, labelAr: "الأربعاء", labelFr: "Mercredi" },
  4: { key: "jeudi", dayNum: 4, labelAr: "الخميس", labelFr: "Jeudi" },
  5: { key: "vendredi", dayNum: 5, labelAr: "الجمعة", labelFr: "Vendredi" },
  6: { key: "samedi", dayNum: 6, labelAr: "السبت", labelFr: "Samedi" },
};

const ALL_WEEKDAY_KEYS: WeekdayKey[] = [
  "lundi",
  "mardi",
  "mercredi",
  "jeudi",
  "vendredi",
  "samedi",
  "dimanche",
];

function parseDateParts(dateStr: string): [number, number, number] | null {
  const match = DATE_ONLY_REGEX.exec((dateStr || "").trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(year, month - 1, day);
  if (
    probe.getFullYear() !== year ||
    probe.getMonth() !== month - 1 ||
    probe.getDate() !== day
  ) {
    return null;
  }
  return [year, month, day];
}

export function normalizeSectorKey(name?: string | null): string {
  return String(name || "")
    .replace(/\s+/g, " ")
    .replace(/\s*\+\s*/g, "+")
    .trim()
    .toLowerCase();
}

export function resolveWeekdayFromDate(
  dateStr: string
): { key: WeekdayKey; dayNum: number; labelAr: string; labelFr: string } | null {
  const parts = parseDateParts(dateStr);
  if (!parts) return null;
  const [y, m, d] = parts;
  const local = new Date(y, m - 1, d);
  return WEEKDAY_MAP[local.getDay()] || null;
}

export function shiftLocalDate(dateStr: string, deltaDays: number): string {
  const parts = parseDateParts(dateStr);
  if (!parts) return getTodayLocalDate();
  const [y, m, d] = parts;
  return getTodayLocalDate(new Date(y, m - 1, d + deltaDays));
}

export function getScheduledSectorsForDate(
  dateStr: string,
  schedules: SectorScheduleLike[]
): string[] {
  const weekday = resolveWeekdayFromDate(dateStr);
  if (!weekday) return [];

  const seen = new Set<string>();
  const sectors: string[] = [];
  for (const row of schedules) {
    if (!row?.secteur || !row[weekday.key]) continue;
    const trimmed = row.secteur.trim();
    const key = normalizeSectorKey(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    sectors.push(trimmed);
  }
  return sectors;
}

export function filterScheduledClientsForDate<T extends MapClientLike>(
  clients: T[],
  dateStr: string,
  schedules: SectorScheduleLike[]
): { gpsClients: T[]; withoutGpsCount: number; scheduledSectors: string[] } {
  const weekday = resolveWeekdayFromDate(dateStr);
  if (!weekday) {
    return { gpsClients: [], withoutGpsCount: 0, scheduledSectors: [] };
  }

  const scheduleMap = new Map<string, SectorScheduleLike>();
  for (const row of schedules) {
    if (!row?.secteur) continue;
    const key = normalizeSectorKey(row.secteur);
    if (!key) continue;
    const existing = scheduleMap.get(key);
    if (!existing) {
      scheduleMap.set(key, { ...row });
    } else {
      const merged: SectorScheduleLike = { ...existing };
      for (const dk of ALL_WEEKDAY_KEYS) {
        merged[dk] = Boolean(existing[dk] || row[dk]);
      }
      scheduleMap.set(key, merged);
    }
  }

  const scheduledSectors = getScheduledSectorsForDate(dateStr, schedules);
  const gpsClients: T[] = [];
  let withoutGpsCount = 0;

  for (const client of clients) {
    if (client.shop_status === "FERME" || client.is_active === false) {
      continue;
    }

    const secKey = normalizeSectorKey(client.sector?.name);
    let isScheduled = false;
    if (secKey && scheduleMap.has(secKey)) {
      isScheduled = Boolean(scheduleMap.get(secKey)![weekday.key]);
    } else {
      isScheduled =
        Array.isArray(client.visit_days) &&
        client.visit_days.includes(weekday.dayNum);
    }

    if (!isScheduled) continue;

    const hasGps =
      typeof client.latitude === "number" &&
      typeof client.longitude === "number" &&
      Number.isFinite(client.latitude) &&
      Number.isFinite(client.longitude) &&
      (client.latitude !== 0 || client.longitude !== 0);

    if (hasGps) {
      gpsClients.push(client);
    } else {
      withoutGpsCount += 1;
    }
  }

  return { gpsClients, withoutGpsCount, scheduledSectors };
}

export function classifyClientPinColor(
  client: Pick<MapClientLike, "last_visit_at" | "dernierVisite">,
  todayDateStr?: string
): {
  colorKey: PinColorKey;
  hex: string;
  strokeHex: string;
  daysSinceVisit: number | null;
  labelAr: string;
  labelFr: string;
} {
  const todayKey = (todayDateStr || getTodayLocalDate()).trim();
  const visitKey = toLocalDateKey(client.last_visit_at || client.dernierVisite);

  if (!visitKey) {
    return {
      colorKey: "red",
      hex: "#ea4335",
      strokeHex: "#b31412",
      daysSinceVisit: null,
      labelAr: "لم يُزر بعد (> أسبوع)",
      labelFr: "Jamais visité (> 7j)",
    };
  }

  const todayParts = parseDateParts(todayKey);
  const visitParts = parseDateParts(visitKey);

  if (!todayParts || !visitParts) {
    return {
      colorKey: "red",
      hex: "#ea4335",
      strokeHex: "#b31412",
      daysSinceVisit: null,
      labelAr: "لم يُزر بعد (> أسبوع)",
      labelFr: "Jamais visité (> 7j)",
    };
  }

  const todayNoon = Date.UTC(todayParts[0], todayParts[1] - 1, todayParts[2], 12, 0, 0);
  const visitNoon = Date.UTC(visitParts[0], visitParts[1] - 1, visitParts[2], 12, 0, 0);
  const days = Math.round((todayNoon - visitNoon) / 86400000);

  if (days <= 0) {
    return {
      colorKey: "blue",
      hex: "#1a73e8",
      strokeHex: "#0d47a1",
      daysSinceVisit: 0,
      labelAr: "تمت زيارته اليوم",
      labelFr: "Visité aujourd'hui",
    };
  }

  if (days >= 1 && days <= 3) {
    return {
      colorKey: "green",
      hex: "#1e8e3e",
      strokeHex: "#0d652d",
      daysSinceVisit: days,
      labelAr: `تمت زيارته منذ ${days} أيام`,
      labelFr: `Visité il y a ${days}j`,
    };
  }

  if (days >= 4 && days <= 7) {
    return {
      colorKey: "orange",
      hex: "#f97316",
      strokeHex: "#c2410c",
      daysSinceVisit: days,
      labelAr: `لم يُزر منذ ${days} أيام`,
      labelFr: `Non visité (${days}j)`,
    };
  }

  return {
    colorKey: "red",
    hex: "#ea4335",
    strokeHex: "#b31412",
    daysSinceVisit: days,
    labelAr: `لم يُزر منذ ${days} يوماً`,
    labelFr: `Non visité (${days}j)`,
  };
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function orderStopsNearestNeighbor<
  T extends { latitude?: number | null; longitude?: number | null }
>(clients: T[], origin?: { lat: number; lng: number } | null): T[] {
  if (clients.length <= 1) return [...clients];

  const remaining = [...clients];
  const ordered: T[] = [];

  let curLat: number;
  let curLng: number;

  if (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng)) {
    curLat = origin.lat;
    curLng = origin.lng;
  } else {
    const first = remaining.shift()!;
    ordered.push(first);
    curLat = Number(first.latitude) || 0;
    curLng = Number(first.longitude) || 0;
  }

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const lat = Number(remaining[i].latitude) || 0;
      const lng = Number(remaining[i].longitude) || 0;
      const d = haversineKm(curLat, curLng, lat, lng);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const [next] = remaining.splice(bestIdx, 1);
    ordered.push(next);
    curLat = Number(next.latitude) || 0;
    curLng = Number(next.longitude) || 0;
  }

  return ordered;
}
