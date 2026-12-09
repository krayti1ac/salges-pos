import { getTodayLocalDate } from "./date-range";
import { classifyClientPinColor } from "./route-history-map";

export type ClientListTab =
  | "OVERDUE_WEEK"
  | "TODAY"
  | "WEEK_UNSCHEDULED"
  | "VISITED"
  | "CLOSED";

export interface FilterableClientItem<T = unknown> {
  client: T & {
    last_visit_at?: string | null;
    dernierVisite?: string | null;
    last_visit_outcome?: string | null;
    shop_status?: string | null;
    is_active?: boolean | null;
    notes?: string | null;
  };
  isScheduledToday: boolean;
}

/**
 * Returns true if the client is permanently closed (FERME / inactive) OR
 * was marked via the Red Eye button in Direct Sales (/sales/new) as closed / no-sale.
 */
export function isClientClosedOrNoSale(
  client: FilterableClientItem["client"]
): boolean {
  if (!client) return false;
  if (client.shop_status === "FERME" || client.is_active === false) {
    return true;
  }
  return String(client.last_visit_outcome || "").toUpperCase() === "NO_SALE";
}

/**
 * Classifies a client item into its exact tab membership flags.
 */
export function evaluateClientTabFlags(
  item: FilterableClientItem,
  todayDate?: string
): {
  daysSinceVisit: number | null;
  isClosed: boolean;
  isVisitedToday: boolean;
  isTodayUnvisited: boolean;
  isWeekUnscheduled: boolean;
  isOverdueWeek: boolean;
} {
  const today = (todayDate || getTodayLocalDate()).trim();
  const isClosed = isClientClosedOrNoSale(item.client);
  const { daysSinceVisit } = classifyClientPinColor(item.client, today);

  if (isClosed) {
    return {
      daysSinceVisit,
      isClosed: true,
      isVisitedToday: false,
      isTodayUnvisited: false,
      isWeekUnscheduled: false,
      isOverdueWeek: false,
    };
  }

  const isVisitedToday = daysSinceVisit === 0;
  const isTodayUnvisited = !isVisitedToday && item.isScheduledToday;
  const isWeekUnscheduled =
    !isVisitedToday &&
    !item.isScheduledToday &&
    daysSinceVisit !== null &&
    daysSinceVisit >= 1 &&
    daysSinceVisit <= 3;
  const isOverdueWeek =
    !isVisitedToday &&
    !item.isScheduledToday &&
    (daysSinceVisit === null || daysSinceVisit > 3);

  return {
    daysSinceVisit,
    isClosed: false,
    isVisitedToday,
    isTodayUnvisited,
    isWeekUnscheduled,
    isOverdueWeek,
  };
}

/**
 * Computes exact tab counters for the 5 client list filters.
 */
export function computeClientListCounters(
  items: FilterableClientItem[],
  todayDate?: string
): {
  activeTotal: number;
  overdueWeek: number;
  today: number;
  weekUnscheduled: number;
  visited: number;
  closed: number;
  totalScheduledToday: number;
  coveragePct: number;
} {
  let overdueWeek = 0;
  let today = 0;
  let weekUnscheduled = 0;
  let visited = 0;
  let closed = 0;
  let scheduledVisitedToday = 0;

  for (const item of items) {
    const flags = evaluateClientTabFlags(item, todayDate);
    if (flags.isClosed) {
      closed++;
      continue;
    }
    if (flags.isOverdueWeek) overdueWeek++;
    if (flags.isTodayUnvisited) today++;
    if (flags.isWeekUnscheduled) weekUnscheduled++;
    if (flags.isVisitedToday) {
      visited++;
      if (item.isScheduledToday) scheduledVisitedToday++;
    }
  }

  const activeTotal = overdueWeek + today + weekUnscheduled + visited;
  const totalScheduledToday = today + scheduledVisitedToday;
  const coveragePct =
    totalScheduledToday > 0
      ? Math.min(100, Math.round((scheduledVisitedToday / totalScheduledToday) * 100))
      : 0;

  return {
    activeTotal,
    overdueWeek,
    today,
    weekUnscheduled,
    visited,
    closed,
    totalScheduledToday,
    coveragePct,
  };
}

/**
 * Filters a list of client items for the selected tab.
 */
export function filterClientsForTab<T extends FilterableClientItem>(
  items: T[],
  tab: ClientListTab,
  todayDate?: string
): T[] {
  const matched = items.filter((item) => {
    const flags = evaluateClientTabFlags(item, todayDate);
    if (tab === "CLOSED") return flags.isClosed;
    if (flags.isClosed) return false;
    if (tab === "TODAY") return flags.isTodayUnvisited;
    if (tab === "WEEK_UNSCHEDULED") return flags.isWeekUnscheduled;
    if (tab === "VISITED") return flags.isVisitedToday;
    if (tab === "OVERDUE_WEEK") {
      if (item.isScheduledToday || flags.isTodayUnvisited) return false;
      return flags.isOverdueWeek;
    }
    return true;
  });

  if (tab === "OVERDUE_WEEK") {
    return [...matched].sort((a, b) => {
      const da = evaluateClientTabFlags(a, todayDate).daysSinceVisit;
      const db = evaluateClientTabFlags(b, todayDate).daysSinceVisit;
      const scoreA = da === null ? 999999 : da;
      const scoreB = db === null ? 999999 : db;
      return scoreA - scoreB;
    });
  }

  return matched;
}

export type OverdueDurationBucketKey =
  | "over_3d"
  | "over_1w"
  | "over_2w"
  | "over_1m"
  | "never";

export interface OverdueDurationGroup<T> {
  key: OverdueDurationBucketKey;
  labelAr: string;
  labelFr: string;
  items: T[];
}

const OVERDUE_BUCKET_DEFS: {
  key: OverdueDurationBucketKey;
  labelAr: string;
  labelFr: string;
}[] = [
  { key: "over_3d", labelAr: "أكثر من 3 أيام", labelFr: "Plus de 3 jours" },
  { key: "over_1w", labelAr: "أكثر من أسبوع", labelFr: "Plus d'une semaine" },
  { key: "over_2w", labelAr: "أكثر من أسبوعين", labelFr: "Plus de 2 semaines" },
  { key: "over_1m", labelAr: "أكثر من شهر", labelFr: "Plus d'un mois" },
  { key: "never", labelAr: "لم يُزر بعد", labelFr: "Jamais visité" },
];

export function getOverdueDurationBucket(
  daysSinceVisit: number | null
): OverdueDurationBucketKey {
  if (daysSinceVisit === null) return "never";
  if (daysSinceVisit > 30) return "over_1m";
  if (daysSinceVisit > 14) return "over_2w";
  if (daysSinceVisit > 7) return "over_1w";
  return "over_3d";
}

export function groupOverdueClientsByDuration<T extends FilterableClientItem>(
  items: T[],
  todayDate?: string
): OverdueDurationGroup<T>[] {
  const buckets = new Map<OverdueDurationBucketKey, { item: T; days: number | null }[]>();
  for (const def of OVERDUE_BUCKET_DEFS) {
    buckets.set(def.key, []);
  }

  for (const item of items) {
    const { daysSinceVisit } = evaluateClientTabFlags(item, todayDate);
    const key = getOverdueDurationBucket(daysSinceVisit);
    buckets.get(key)!.push({ item, days: daysSinceVisit });
  }

  const groups: OverdueDurationGroup<T>[] = [];
  for (const def of OVERDUE_BUCKET_DEFS) {
    const entries = buckets.get(def.key) || [];
    if (entries.length === 0) continue;
    entries.sort((a, b) => (a.days ?? 999999) - (b.days ?? 999999));
    groups.push({
      key: def.key,
      labelAr: def.labelAr,
      labelFr: def.labelFr,
      items: entries.map((e) => e.item),
    });
  }

  return groups;
}

/**
 * Formats how long a closed/no-sale client has been closed ("مغلق منذ X يوم").
 * Uses `closed_at` first, falling back to `last_visit_at` / `dernierVisite`.
 */
export function formatClosedSince(
  client: {
    closed_at?: string | null;
    last_visit_at?: string | null;
    dernierVisite?: string | null;
  },
  isAr: boolean,
  todayDate?: string
): string {
  const refIso = client.closed_at || client.last_visit_at || client.dernierVisite || null;
  if (!refIso) {
    return isAr ? "مغلق" : "Fermé";
  }

  const { daysSinceVisit } = classifyClientPinColor(
    { last_visit_at: refIso },
    todayDate || getTodayLocalDate()
  );

  if (daysSinceVisit === null) {
    return isAr ? "مغلق" : "Fermé";
  }
  if (daysSinceVisit <= 0) {
    return isAr ? "مغلق منذ اليوم" : "Fermé depuis aujourd'hui";
  }
  if (daysSinceVisit === 1) {
    return isAr ? "مغلق منذ يوم واحد" : "Fermé depuis 1 jour";
  }
  if (daysSinceVisit === 2) {
    return isAr ? "مغلق منذ يومين" : "Fermé depuis 2 jours";
  }
  return isAr
    ? `مغلق منذ ${daysSinceVisit} يوم`
    : `Fermé depuis ${daysSinceVisit} jours`;
}
