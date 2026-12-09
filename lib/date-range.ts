const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Returns today's date formatted as local YYYY-MM-DD (safe for <input type="date">).
 */
export function getTodayLocalDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Normalizes a date string, timestamp, or Date instance to local YYYY-MM-DD.
 * Plain YYYY-MM-DD strings are returned as-is to avoid UTC midnight shifts.
 */
export function toLocalDateKey(
  value: string | number | Date | null | undefined
): string {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return "";
    if (DATE_ONLY_REGEX.test(trimmed)) return trimmed;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return getTodayLocalDate(date);
}

/**
 * Inclusive date-range filter comparing local YYYY-MM-DD keys.
 */
export function isDateInRange(
  value: string | number | Date | null | undefined,
  startDate?: string,
  endDate?: string
): boolean {
  const from = (startDate || "").trim();
  const to = (endDate || "").trim();
  if (!from && !to) return true;

  const key = toLocalDateKey(value);
  if (!key) return false;

  const minDate = from && to && from > to ? to : from;
  const maxDate = from && to && from > to ? from : to;

  if (minDate && key < minDate) return false;
  if (maxDate && key > maxDate) return false;
  return true;
}
