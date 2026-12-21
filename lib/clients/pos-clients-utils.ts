import type { Client } from "@/lib/types/sales";
import type { ClientVisitEvaluation } from "@/lib/visit-scheduler";
import {
  computeClientListCounters,
  filterClientsForTab,
  groupOverdueClientsByDuration,
  isClientClosedOrNoSale,
  type ClientListTab,
  type OverdueDurationBucketKey,
} from "@/lib/client-list-filters";
import {
  normalizeSectorKey,
  type SectorScheduleLike,
} from "@/lib/route-history-map";

export type VisitFilterType = ClientListTab;

export type PosMdfStatus = "CONFORME" | "CONCURRENTS" | "NETTOYAGE" | "PANNE";

export interface MdfAuditRecord {
  tempC: string;
  status: string;
  serial: string;
  codeFrigo?: string;
  problemType?: string;
  date: string;
}

export interface EvaluatedPosClient {
  client: Client;
  eval: ClientVisitEvaluation;
  isSectorScheduledToday: boolean;
  isScheduledToday: boolean;
}

export interface PosClientsCounters {
  activeTotal: number;
  overdueWeek: number;
  today: number;
  weekUnscheduled: number;
  visited: number;
  closed: number;
  salesVisits: number;
  noSaleVisits: number;
  totalScheduledToday: number;
  coveragePct: number;
  hitRatePct: number;
  soldeGlobale: number;
}

export interface PosClientSectionGroup {
  key: string;
  title: string;
  isDurationGroup: boolean;
  durationKey?: OverdueDurationBucketKey;
  items: EvaluatedPosClient[];
}

export const NO_SALE_REASONS = [
  { id: "closed", labelAr: "المحل مغلق", labelFr: "Magasin fermé" },
  { id: "has_stock", labelAr: "لديه مخزون كافٍ", labelFr: "Stock suffisant" },
  { id: "fridge_broken", labelAr: "ثلاجة معطلة", labelFr: "Frigo en panne" },
  { id: "owner_absent", labelAr: "غياب صاحب المحل", labelFr: "Propriétaire absent" },
  { id: "payment_issue", labelAr: "رصيد معلق / تأجيل الدفع", labelFr: "Problème de crédit" },
] as const;

export const OVERDUE_FRAME_STYLES: Record<
  OverdueDurationBucketKey,
  { section: string; icon: string; title: string; badge: string }
> = {
  over_3d: {
    section: "border-amber-300 bg-amber-50/50",
    icon: "text-amber-600",
    title: "text-amber-900",
    badge: "bg-amber-100 text-amber-800 border-amber-300",
  },
  over_1w: {
    section: "border-orange-300 bg-orange-50/50",
    icon: "text-orange-600",
    title: "text-orange-900",
    badge: "bg-orange-100 text-orange-800 border-orange-300",
  },
  over_2w: {
    section: "border-red-300 bg-red-50/50",
    icon: "text-red-600",
    title: "text-red-900",
    badge: "bg-red-100 text-red-800 border-red-300",
  },
  over_1m: {
    section: "border-rose-400 bg-rose-50/60",
    icon: "text-rose-700",
    title: "text-rose-950",
    badge: "bg-rose-100 text-rose-900 border-rose-300",
  },
  never: {
    section: "border-zinc-400 bg-zinc-100/70",
    icon: "text-zinc-700",
    title: "text-zinc-900",
    badge: "bg-zinc-200 text-zinc-800 border-zinc-300",
  },
};

export function isClosedClient(c?: Client | null): boolean {
  if (!c) return false;
  return isClientClosedOrNoSale(c);
}

export function resolveInitialFilterTab(filterParam: string | null): VisitFilterType {
  if (filterParam === "TODAY") return "TODAY";
  if (filterParam === "OVERDUE") return "OVERDUE_WEEK";
  if (filterParam === "WEEK") return "WEEK_UNSCHEDULED";
  if (filterParam === "VISITED") return "VISITED";
  if (filterParam === "CLOSED") return "CLOSED";
  return "TODAY";
}

export function hasValidClientGps(
  client?: Pick<Client, "latitude" | "longitude"> | null
): boolean {
  if (!client) return false;
  return (
    typeof client.latitude === "number" &&
    typeof client.longitude === "number" &&
    Number.isFinite(client.latitude) &&
    Number.isFinite(client.longitude) &&
    (client.latitude !== 0 || client.longitude !== 0)
  );
}

export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function formatDistanceLabel(distanceKm: number): string {
  if (distanceKm < 1) return `${Math.round(distanceKm * 1000)} m`;
  return `${distanceKm.toFixed(1)} km`;
}

export function computePosClientsCounters(
  clientsWithEvaluation: EvaluatedPosClient[],
  todayDate: string
): PosClientsCounters {
  const tabCounts = computeClientListCounters(clientsWithEvaluation, todayDate);
  let salesVisits = 0;
  let noSaleVisits = 0;
  let soldeGlobale = 0;

  for (const { client: c, eval: ev } of clientsWithEvaluation) {
    if (!isClosedClient(c)) {
      const bal = Number(c.balance || 0);
      if (Number.isFinite(bal)) soldeGlobale += bal;
    }
    if (c.last_visit_outcome === "NO_SALE") {
      noSaleVisits++;
    } else if (ev.isVisitedToday) {
      salesVisits++;
    }
  }

  const hitRatePct =
    tabCounts.visited > 0
      ? Math.min(100, Math.round((salesVisits / tabCounts.visited) * 100))
      : 0;

  return {
    activeTotal: tabCounts.activeTotal,
    overdueWeek: tabCounts.overdueWeek,
    today: tabCounts.today,
    weekUnscheduled: tabCounts.weekUnscheduled,
    visited: tabCounts.visited,
    closed: tabCounts.closed,
    salesVisits,
    noSaleVisits,
    totalScheduledToday: tabCounts.totalScheduledToday,
    coveragePct: tabCounts.coveragePct,
    hitRatePct,
    soldeGlobale: Number(soldeGlobale.toFixed(2)),
  };
}

export function filterAndSortPosClients(
  clientsWithEvaluation: EvaluatedPosClient[],
  options: {
    activeFilter: VisitFilterType;
    searchQuery: string;
    sortByDistance: boolean;
    userLocation: { lat: number; lng: number } | null;
    todayDate: string;
  }
): EvaluatedPosClient[] {
  const { activeFilter, searchQuery, sortByDistance, userLocation, todayDate } = options;

  const statusScoped =
    activeFilter === "CLOSED"
      ? clientsWithEvaluation.filter(({ client }) => isClosedClient(client))
      : clientsWithEvaluation.filter(({ client }) => !isClosedClient(client));

  const trimmed = searchQuery.trim().toLowerCase();
  const afterSearch = trimmed
    ? statusScoped.filter(({ client: c }) => {
        return (
          c.name.toLowerCase().includes(trimmed) ||
          c.code.toLowerCase().includes(trimmed) ||
          Boolean(c.address && c.address.toLowerCase().includes(trimmed)) ||
          Boolean(c.notes && c.notes.toLowerCase().includes(trimmed)) ||
          Boolean(c.phone && c.phone.toLowerCase().includes(trimmed)) ||
          Boolean(c.sector?.name && c.sector.name.toLowerCase().includes(trimmed))
        );
      })
    : statusScoped;

  const afterTab = filterClientsForTab(afterSearch, activeFilter, todayDate);

  if (!sortByDistance) {
    return afterTab;
  }

  const withGps = afterTab.filter((item) => hasValidClientGps(item.client));
  const withoutGps = afterTab.filter((item) => !hasValidClientGps(item.client));

  if (userLocation) {
    withGps.sort((a, b) => {
      const distA = calculateDistanceKm(
        userLocation.lat,
        userLocation.lng,
        a.client.latitude!,
        a.client.longitude!
      );
      const distB = calculateDistanceKm(
        userLocation.lat,
        userLocation.lng,
        b.client.latitude!,
        b.client.longitude!
      );
      return distA - distB;
    });
  }

  return [...withGps, ...withoutGps];
}

export function groupPosClientsForDisplay(
  filteredList: EvaluatedPosClient[],
  activeFilter: VisitFilterType,
  isAr: boolean,
  todayDate?: string
): PosClientSectionGroup[] {
  if (activeFilter === "OVERDUE_WEEK") {
    return groupOverdueClientsByDuration(filteredList, todayDate).map((g) => ({
      key: g.key,
      title: isAr ? g.labelAr : g.labelFr,
      isDurationGroup: true,
      durationKey: g.key,
      items: g.items,
    }));
  }

  const bySector = new Map<string, EvaluatedPosClient[]>();
  for (const item of filteredList) {
    const sectorName = item.client.sector?.name || (isAr ? "بدون سكتور" : "Sans secteur");
    const bucket = bySector.get(sectorName);
    if (bucket) {
      bucket.push(item);
    } else {
      bySector.set(sectorName, [item]);
    }
  }

  return Array.from(bySector.entries()).map(([sectorName, items]) => ({
    key: sectorName,
    title: sectorName,
    isDurationGroup: false,
    items,
  }));
}

export function buildMultiStopTourneeMapsUrl(
  filteredList: EvaluatedPosClient[],
  userLocation: { lat: number; lng: number } | null
): string | null {
  const stops = filteredList
    .filter(({ client, eval: ev }) => !ev.isVisitedToday && hasValidClientGps(client))
    .slice(0, 9)
    .map(({ client }) => `${client.latitude},${client.longitude}`);

  if (stops.length === 0) return null;

  const destination = stops[stops.length - 1];
  const waypoints = stops.slice(0, -1).join("|");
  const originParam = userLocation ? `&origin=${userLocation.lat},${userLocation.lng}` : "";
  const waypointsParam = waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : "";
  return `https://www.google.com/maps/dir/?api=1${originParam}&destination=${encodeURIComponent(
    destination
  )}${waypointsParam}&travelmode=driving`;
}

export function resolveMdfEffectiveProblem(params: {
  mdfStatus: PosMdfStatus;
  mdfProblemType: string;
  mdfNote: string;
  mdfTempC: string;
}): { effectiveProblem: string; hasHighTemp: boolean; hasProblem: boolean } {
  const { mdfStatus, mdfProblemType, mdfNote, mdfTempC } = params;
  const tempVal = parseFloat(mdfTempC);
  const hasHighTemp = !isNaN(tempVal) && tempVal >= 8;
  const pType = mdfProblemType.trim();
  const note = mdfNote.trim();
  const hasProblem = mdfStatus !== "CONFORME" || Boolean(pType) || hasHighTemp;

  let effectiveProblem: string;
  if (pType && note && note.toLowerCase() !== pType.toLowerCase()) {
    effectiveProblem = `${pType} (${note})`;
  } else if (pType) {
    effectiveProblem = pType;
  } else if (mdfStatus === "PANNE") {
    effectiveProblem = note || "PANNE FRIGO";
  } else if (mdfStatus === "CONCURRENTS") {
    effectiveProblem = note ? `PRODUITS CONCURRENTS (${note})` : "PRODUITS CONCURRENTS";
  } else if (mdfStatus === "NETTOYAGE") {
    effectiveProblem = note ? `BESOIN NETTOYAGE (${note})` : "BESOIN NETTOYAGE";
  } else if (hasHighTemp) {
    effectiveProblem = note
      ? `TEMPÉRATURE ${mdfTempC}°C (${note})`
      : `TEMPÉRATURE ÉLEVÉE (${mdfTempC}°C)`;
  } else {
    effectiveProblem = note
      ? `CONTRÔLE OK ${mdfTempC}°C (${note})`
      : `CONTRÔLE CONFORME (${mdfTempC}°C)`;
  }

  return { effectiveProblem, hasHighTemp, hasProblem };
}

export function mergeSectorSchedules(
  customAffectations: SectorScheduleLike[] | undefined,
  scheduleMap: Record<string, SectorScheduleLike & { secteur?: string }> | undefined
): SectorScheduleLike[] {
  const merged: SectorScheduleLike[] = [];
  const seen = new Set<string>();

  if (Array.isArray(customAffectations)) {
    for (const row of customAffectations) {
      if (!row?.secteur) continue;
      const k = normalizeSectorKey(row.secteur);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      merged.push(row);
    }
  }

  if (scheduleMap && typeof scheduleMap === "object") {
    for (const info of Object.values(scheduleMap)) {
      if (!info?.secteur) continue;
      const k = normalizeSectorKey(info.secteur);
      if (!k || seen.has(k)) continue;
      seen.add(k);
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

  return merged;
}
