import { getRepositories, type Repositories } from '../../api/db';
import { HISTORY_PAGE_SIZE } from '../../api/db/chargesRepository';
import type { Charge } from '../subscriptions/types';
import type {
  CardBreakdown,
  CurrencySummary,
  HistoryCursor,
  HistoryFilters,
  MerchantBreakdown,
  MonthCurrencyTotal,
  MonthKey,
} from './types';

/**
 * Insights and Payment history reads (AC1 to AC3). Every sum is an SQL SUM over integer minor
 * units of confirmed charges only (review_state null or 'confirmed'); currencies are never added
 * together. A charge counts as Subscription when it has a subscription, One-time otherwise.
 */

async function repositories(repos?: Repositories): Promise<Repositories> {
  return repos ?? getRepositories();
}

/** PHP first, then A to Z by code (design 4). */
export function compareCurrency(a: string, b: string): number {
  if (a === b) return 0;
  if (a === 'PHP') return -1;
  if (b === 'PHP') return 1;
  return a.localeCompare(b);
}

/** round_half_up(part × 100 / total) in integers, as text: "50%", or "<1%" for a non-zero share that rounds to 0. */
export function sharePercent(part: number, total: number): { text: string; value: number } {
  if (total <= 0 || part <= 0) return { text: '0%', value: 0 };
  const value = Math.floor((part * 200 + total) / (2 * total));
  return value === 0 ? { text: '<1%', value: 0 } : { text: `${value}%`, value };
}

export interface MonthSummary {
  month: MonthKey;
  totals: CurrencySummary[];
  /** Per currency, by amount (largest first), Unassigned last in its currency. */
  byCard: CardBreakdown[];
  /** Per currency, the top 5: higher total, then more charges, then A to Z. */
  topMerchants: MerchantBreakdown[];
  unconfirmedCount: number;
  /** The first and last month that have any charge; null with no charges at all. */
  bounds: { earliest: MonthKey; latest: MonthKey } | null;
}

export const TOP_MERCHANTS = 5;

export async function loadMonthSummary(month: MonthKey, repos?: Repositories): Promise<MonthSummary> {
  const r = await repositories(repos);
  const [rows, bounds] = await Promise.all([r.charges.monthSummary(month), r.charges.dateBounds()]);
  const totals = [...rows.totals].sort((a, b) => compareCurrency(a.currency, b.currency));
  const byCard = [...rows.byCard].sort(
    (a, b) =>
      compareCurrency(a.currency, b.currency) ||
      Number(a.cardId === null) - Number(b.cardId === null) ||
      b.totalMinor - a.totalMinor ||
      (a.cardId ?? '').localeCompare(b.cardId ?? ''),
  );
  const sortedMerchants = [...rows.merchants].sort(
    (a, b) =>
      compareCurrency(a.currency, b.currency) ||
      b.totalMinor - a.totalMinor ||
      b.count - a.count ||
      a.merchant.localeCompare(b.merchant),
  );
  const perCurrency = new Map<string, number>();
  const topMerchants = sortedMerchants.filter((m) => {
    const n = perCurrency.get(m.currency) ?? 0;
    perCurrency.set(m.currency, n + 1);
    return n < TOP_MERCHANTS;
  });
  return {
    month,
    totals,
    byCard,
    topMerchants,
    unconfirmedCount: rows.unconfirmedCount,
    bounds: bounds ? { earliest: bounds.earliest.slice(0, 7), latest: bounds.latest.slice(0, 7) } : null,
  };
}

export interface HistoryPage {
  charges: Charge[];
  /** The cursor for the next page, or null at the end. */
  next: HistoryCursor | null;
}

export async function loadHistoryPage(
  filters: HistoryFilters,
  cursor: HistoryCursor | null,
  repos?: Repositories,
  limit: number = HISTORY_PAGE_SIZE,
): Promise<HistoryPage> {
  const r = await repositories(repos);
  const charges = await r.charges.listHistory(filters, cursor, limit);
  const last = charges[charges.length - 1];
  return {
    charges,
    next: charges.length === limit && last ? { chargedAt: last.chargedAt, createdAt: last.createdAt, id: last.id } : null,
  };
}

export interface HistoryMeta {
  /** Matching charges (the "3 charges" count). */
  count: number;
  /** Whether there are any charges at all (the "No charges yet" state). */
  anyCharges: boolean;
  /** Confirmed totals per month and currency for the same filters (group headers). */
  monthTotals: MonthCurrencyTotal[];
  /** Every month that has a charge, newest first (the Month filter). */
  months: MonthKey[];
}

export async function loadHistoryMeta(filters: HistoryFilters, repos?: Repositories): Promise<HistoryMeta> {
  const r = await repositories(repos);
  const [count, monthTotals, months] = await Promise.all([
    r.charges.countHistory(filters),
    r.charges.historyMonthTotals(filters),
    r.charges.listMonths(),
  ]);
  return { count, anyCharges: months.length > 0, monthTotals, months };
}

/** How many filters are set; search counts as one (5.2.2). */
export function activeFilterCount(filters: HistoryFilters): number {
  return [filters.cardId, filters.month, filters.source, filters.status, filters.search?.trim() || undefined].filter(
    (v) => v !== undefined && v !== '',
  ).length;
}
