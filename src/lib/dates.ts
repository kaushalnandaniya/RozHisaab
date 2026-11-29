/**
 * Timezone-safe date helpers.
 *
 * RozHisaab is used in India, but `new Date().toISOString()` returns the UTC date.
 * Between 00:00 and 05:30 IST that is still *yesterday*, which silently filed
 * early-morning milk/water deliveries under the previous day. Every "today"
 * computation (client and server) must go through these helpers instead.
 *
 * All values are plain `YYYY-MM-DD` / `YYYY-MM` strings, matching the DB columns.
 */

export const APP_TIMEZONE = 'Asia/Kolkata';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

/** Calendar date (YYYY-MM-DD) of `d` in India Standard Time. */
export function toISODate(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function todayISO(): string {
  return toISODate(new Date());
}

export function isValidISODate(value: unknown): value is string {
  return typeof value === 'string' && ISO_DATE_RE.test(value);
}

export function isValidMonth(value: unknown): value is string {
  return typeof value === 'string' && MONTH_RE.test(value);
}

/** Add/subtract whole days from a YYYY-MM-DD string (pure calendar math, no TZ drift). */
export function shiftISODate(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** YYYY-MM for a date string (defaults to the current IST month). */
export function monthOf(iso: string = todayISO()): string {
  return iso.slice(0, 7);
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Inclusive first/last day of a month, as YYYY-MM-DD strings (string-comparable). */
export function monthRange(month: string): { start: string; end: string } {
  return {
    start: `${month}-01`,
    end: `${month}-${String(daysInMonth(month)).padStart(2, '0')}`,
  };
}

/** Day of week of the 1st of the month, Monday = 0 … Sunday = 6. */
export function firstWeekdayMondayBased(month: string): number {
  const [y, m] = month.split('-').map(Number);
  const sundayBased = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return (sundayBased + 6) % 7;
}

/** "November 2026" */
export function formatMonthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** "27 Nov" */
export function formatDayLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}
