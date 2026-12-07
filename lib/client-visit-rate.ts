import { getTodayLocalDate, toLocalDateKey } from "./date-range";

export interface VisitRateClientLike {
  id: string;
  code?: string | null;
  last_visit_at?: string | null;
  dernierVisite?: string | null;
}

export interface RealVisitEvent {
  clientId?: string | null;
  clientCode?: string | null;
  date: string | null | undefined;
  cancelled?: boolean;
}

export interface ClientVisitRateResult {
  weeklyRate: number;
  visitDaysCount: number;
  effectiveWeeks: number;
}

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseUtcNoon(dateKey: string): number | null {
  const m = DATE_ONLY_REGEX.exec((dateKey || "").trim());
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
}

function diffDays(fromKey: string, toKey: string): number | null {
  const fromMs = parseUtcNoon(fromKey);
  const toMs = parseUtcNoon(toKey);
  if (fromMs === null || toMs === null) return null;
  return Math.round((toMs - fromMs) / 86400000);
}

function normalizeKey(v?: string | null): string {
  return String(v || "").trim().toLowerCase();
}

/**
 * Computes each client's REAL average weekly visit rate strictly from actual
 * invoice (sales) records and real visit logs — never from sector schedules.
 *
 * Multiple invoices/visits on the same calendar day count as 1 distinct visit day.
 * Uses a rolling 4-week (28-day) window, automatically scaling down to 1..4 weeks
 * when the available history is shorter than 4 weeks.
 */
export function computeClientWeeklyVisitRates(
  clients: VisitRateClientLike[],
  events: RealVisitEvent[],
  options: {
    todayDate?: string;
    windowWeeks?: number;
  } = {}
): Map<string, ClientVisitRateResult> {
  const today = (options.todayDate || getTodayLocalDate()).trim();
  const windowWeeks = Math.max(1, options.windowWeeks ?? 4);
  const windowDays = windowWeeks * 7;

  // Map normalized client id/code -> canonical client.id
  const lookupToClientId = new Map<string, string>();
  const visitDaysByClient = new Map<string, Set<string>>();

  for (const c of clients) {
    visitDaysByClient.set(c.id, new Set<string>());
    const idKey = normalizeKey(c.id);
    if (idKey) lookupToClientId.set(idKey, c.id);
    const codeKey = normalizeKey(c.code);
    if (codeKey) lookupToClientId.set(codeKey, c.id);
  }

  let oldestAgeDaysInWindow = 0;

  const recordDateForClient = (canonicalId: string, rawDate: string | null | undefined) => {
    const dateKey = toLocalDateKey(rawDate);
    if (!dateKey) return;
    const age = diffDays(dateKey, today);
    if (age === null || age < 0 || age >= windowDays) return;
    visitDaysByClient.get(canonicalId)?.add(dateKey);
    if (age > oldestAgeDaysInWindow) {
      oldestAgeDaysInWindow = age;
    }
  };

  for (const ev of events) {
    if (ev.cancelled) continue;
    const idKey = normalizeKey(ev.clientId);
    const codeKey = normalizeKey(ev.clientCode);
    const canonicalId =
      (idKey ? lookupToClientId.get(idKey) : undefined) ||
      (codeKey ? lookupToClientId.get(codeKey) : undefined);
    if (!canonicalId) continue;
    recordDateForClient(canonicalId, ev.date);
  }

  // Include each client's recorded last_visit_at / dernierVisite if inside the window
  for (const c of clients) {
    const lv = c.last_visit_at || c.dernierVisite;
    if (lv) {
      recordDateForClient(c.id, lv);
    }
  }

  const effectiveWeeks = Math.max(
    1,
    Math.min(windowWeeks, Math.ceil((oldestAgeDaysInWindow + 1) / 7))
  );

  const results = new Map<string, ClientVisitRateResult>();
  for (const c of clients) {
    const count = visitDaysByClient.get(c.id)?.size || 0;
    const weeklyRate = Math.round((count / effectiveWeeks) * 10) / 10;
    results.set(c.id, {
      weeklyRate,
      visitDaysCount: count,
      effectiveWeeks,
    });
  }

  return results;
}

export function formatWeeklyVisitRate(
  rate: number | null | undefined,
  isAr: boolean
): string {
  const num = typeof rate === "number" && Number.isFinite(rate) ? Math.max(0, rate) : 0;
  const formatted = Number.isInteger(num) ? String(num) : num.toFixed(1);
  return isAr ? `${formatted} زيارة/أسبوع` : `${formatted} vis./sem.`;
}
