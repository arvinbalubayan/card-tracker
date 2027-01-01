import { EXPIRES_SOON_DAYS } from '../constants/limits';

export type ExpiryStatus = 'expired' | 'soon' | 'ok';

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** The last day of the expiry month, local time zone. A card is valid through this day. */
export function lastValidDay(month: number, year: number): Date {
  return new Date(year, month, 0);
}

/** Whole days from today to the last valid day. Negative once expired. */
export function daysUntilExpiry(month: number, year: number, today: Date = new Date()): number {
  const diff = lastValidDay(month, year).getTime() - startOfDay(today).getTime();
  // Rounding absorbs daylight-saving shifts.
  return Math.round(diff / DAY_MS);
}

/**
 * - `expired` when today is after the last day of the expiry month.
 * - `soon` when that day is 0 to 60 days away.
 * - `ok` otherwise.
 */
export function getExpiryStatus(month: number, year: number, today: Date = new Date()): ExpiryStatus {
  const days = daysUntilExpiry(month, year, today);
  if (days < 0) return 'expired';
  if (days <= EXPIRES_SOON_DAYS) return 'soon';
  return 'ok';
}

export function isExpiringThisMonth(month: number, year: number, today: Date = new Date()): boolean {
  return today.getFullYear() === year && today.getMonth() + 1 === month;
}
