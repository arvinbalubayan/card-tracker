import type { SubscriptionCycle } from './money';

/** "August 2027" in the device locale (or the given one, for tests). */
export function formatMonthYear(month: number, year: number, locale?: string): string {
  return new Date(year, month - 1, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Calendar dates ("2026-12-20") are read as local dates, never as UTC midnight. */
function toDate(value: string): Date {
  const parsed = parseDateOnly(value);
  return parsed ?? new Date(value);
}

/** "22 Dec 2026" style date in the device locale. Takes a full ISO timestamp or a calendar date. */
export function formatShortDate(iso: string, locale?: string): string {
  const date = toDate(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** "20 December 2026", for screen readers. */
export function formatLongDate(iso: string, locale?: string): string {
  const date = toDate(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
}

export function isDateOnly(value: unknown): value is string {
  return typeof value === 'string' && parseDateOnly(value) !== null;
}

/** A local Date at midnight for "YYYY-MM-DD", or null when it is not a real calendar date. */
export function parseDateOnly(value: string): Date | null {
  const match = DATE_ONLY.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

/** "YYYY-MM-DD" for a year, month (1 to 12) and day, or null when the date doesn't exist. */
export function makeDateOnly(year: number, month: number, day: number): string | null {
  const text = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return parseDateOnly(text) ? text : null;
}

/** The local calendar date of a Date. */
export function toDateOnly(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function dayNumber(value: string): number {
  const match = DATE_ONLY.exec(value);
  if (!match) return Number.NaN;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86_400_000;
}

/** Whole days from `from` to `to` (calendar dates). Negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from);
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/**
 * The date one cycle later. A month later keeps the day, or uses the last day of a shorter
 * month (31 Jan → 28 Feb). A year after 29 Feb is 28 Feb.
 */
export function addCycle(date: string, cycle: SubscriptionCycle): string {
  const match = DATE_ONLY.exec(date);
  if (!match) return date;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (cycle === 'weekly') {
    return toDateOnly(new Date(year, month - 1, day + 7));
  }
  const nextYear = cycle === 'yearly' ? year + 1 : month === 12 ? year + 1 : year;
  const nextMonth = cycle === 'yearly' ? month : month === 12 ? 1 : month + 1;
  const nextDay = Math.min(day, daysInMonth(nextYear, nextMonth));
  return makeDateOnly(nextYear, nextMonth, nextDay) ?? date;
}

/**
 * The next charge, relative to today: "Today", "Tomorrow", "in 5 days" (2 to 30 days), the
 * short date beyond that, and "Was due 18 Dec" for a past date.
 */
export function formatNextCharge(date: string, today: Date = new Date(), locale?: string): string {
  const days = daysBetween(toDateOnly(today), date);
  if (Number.isNaN(days)) return '';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days >= 2 && days <= 30) return `in ${days} days`;
  if (days < 0) {
    const parsed = toDate(date);
    return `Was due ${parsed.toLocaleDateString(locale, { day: 'numeric', month: 'short' })}`;
  }
  return formatShortDate(date, locale);
}

/** The spoken form of formatNextCharge: "tomorrow, 24 December 2026". */
export function formatNextChargeA11y(date: string, today: Date = new Date(), locale?: string): string {
  const days = daysBetween(toDateOnly(today), date);
  const long = formatLongDate(date, locale);
  if (days === 0) return `today, ${long}`;
  if (days === 1) return `tomorrow, ${long}`;
  if (days >= 2 && days <= 30) return `in ${days} days, ${long}`;
  if (days < 0) return `was due ${long}`;
  return long;
}

/** The calendar date `days` later (or earlier, when negative). */
export function addDays(date: string, days: number): string {
  const parsed = parseDateOnly(date);
  if (!parsed) return date;
  return toDateOnly(new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate() + days));
}
