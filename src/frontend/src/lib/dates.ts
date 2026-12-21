/**
 * Invoice dates are plain `YYYY-MM-DD` text (no timezone math).
 * Keep them as strings end to end; only format for display.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function dateFromIsoParts(year: number, month: number, day: number): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

/** True when `value` is a real calendar date in `YYYY-MM-DD` form. */
export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = dateFromIsoParts(year, month, day);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** Format `YYYY-MM-DD` for display (e.g. `Nov 20, 2023`); falls back to raw text. */
export function formatInvoiceDate(value: string): string {
  if (!isValidIsoDate(value)) return value || "—";
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(dateFromIsoParts(year, month, day));
}

/** Today as `YYYY-MM-DD` in the user's local calendar. */
export function todayIsoDate(): string {
  const now = new Date();
  const month = `${now.getMonth() + 1}`.padStart(2, "0");
  const day = `${now.getDate()}`.padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}
