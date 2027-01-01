import type { ChargeSource } from '../../constants/sources';

/** "YYYY-MM": a calendar month, from `charged_at` (a calendar date, so never time-zone shifted). */
export type MonthKey = string;

/**
 * Payment history filters (design spec 2). Parsed fields only, never receipt text. `cardId`
 * 'unassigned' is charges with no card (including those whose card was deleted).
 */
export interface HistoryFilters {
  cardId?: string | 'unassigned';
  month?: MonthKey;
  source?: ChargeSource;
  status?: 'confirmed' | 'unconfirmed';
  search?: string;
}

/** The keyset cursor: the last row of the page before (newest first). */
export interface HistoryCursor {
  chargedAt: string;
  createdAt: string;
  id: string;
}

/** Confirmed total for one currency in one month (minor units). */
export interface MonthCurrencyTotal {
  month: MonthKey;
  currency: string;
  totalMinor: number;
  count: number;
}

export interface CurrencySummary {
  currency: string;
  totalMinor: number;
  subscriptionMinor: number;
  oneTimeMinor: number;
  count: number;
}

export interface CardBreakdown {
  currency: string;
  /** Null: Unassigned. */
  cardId: string | null;
  totalMinor: number;
  count: number;
}

export interface MerchantBreakdown {
  currency: string;
  serviceKey: string;
  /** The merchant name on the newest of these charges. */
  merchant: string;
  totalMinor: number;
  count: number;
}

export interface MonthSummaryRows {
  totals: CurrencySummary[];
  byCard: CardBreakdown[];
  merchants: MerchantBreakdown[];
  unconfirmedCount: number;
}

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isMonthKey(value: unknown): value is MonthKey {
  return typeof value === 'string' && MONTH.test(value);
}

/** "2026-12" → "2027-01". */
export function nextMonth(month: MonthKey): MonthKey {
  const match = MONTH.exec(month);
  if (!match) return month;
  const year = Number(match[1]);
  const m = Number(match[2]);
  return m === 12 ? `${year + 1}-01` : `${year}-${String(m + 1).padStart(2, '0')}`;
}

/** "2026-12" → "2026-11". */
export function previousMonth(month: MonthKey): MonthKey {
  const match = MONTH.exec(month);
  if (!match) return month;
  const year = Number(match[1]);
  const m = Number(match[2]);
  return m === 1 ? `${year - 1}-12` : `${year}-${String(m - 1).padStart(2, '0')}`;
}

/** The month of a calendar date or a Date (local). */
export function monthOf(date: string | Date): MonthKey {
  if (typeof date === 'string') return date.slice(0, 7);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}
