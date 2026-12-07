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
  const isTodayUnvisited = item.isScheduledToday && !isVisitedToday;
  const isWeekUnscheduled =
    !item.isScheduledToday &&
    daysSinceVisit !== null &&
    daysSinceVisit >= 0 &&
    daysSinceVisit <= 7;
  const isOverdueWeek = daysSinceVisit === null || daysSinceVisit > 7;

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

  const totalScheduledToday = today + scheduledVisitedToday;
  const coveragePct =
    totalScheduledToday > 0
      ? Math.min(100, Math.round((scheduledVisitedToday / totalScheduledToday) * 100))
      : 0;

  return {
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
    if (tab === "OVERDUE_WEEK") return flags.isOverdueWeek;
    return true;
  });

  if (tab === "OVERDUE_WEEK") {
    return [...matched].sort((a, b) => {
      const da = evaluateClientTabFlags(a, todayDate).daysSinceVisit;
      const db = evaluateClientTabFlags(b, todayDate).daysSinceVisit;
      const scoreA = da === null ? 999999 : da;
      const scoreB = db === null ? 999999 : db;
      return scoreB - scoreA;
    });
  }

  return matched;
}
