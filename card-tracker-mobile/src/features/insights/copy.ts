import { getCurrency } from '../../constants/currencies';
import { formatMoney, formatMoneyA11y } from '../../utils/money';
import type { MonthKey } from './types';

/** Insights and Payment history copy (design 5.1, 5.2). */

function monthDate(month: MonthKey): Date {
  const [y, m] = month.split('-').map(Number);
  return new Date(y ?? 2000, (m ?? 1) - 1, 1);
}

/** "December 2026". */
export function monthLabel(month: MonthKey, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(monthDate(month));
}

/** "Dec 2026", for chips. */
export function shortMonthLabel(month: MonthKey, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric' }).format(monthDate(month));
}

export function chargeCount(n: number): string {
  return n === 1 ? '1 charge' : `${n} charges`;
}

export function unconfirmedLine(n: number): string {
  return n === 1 ? '1 unconfirmed charge, not counted' : `${n} unconfirmed charges, not counted`;
}

/** "peso spending" for PHP, else the currency's plural: "US dollar spending". */
export function spendingWord(currency: string): string {
  if (currency === 'PHP') return 'peso';
  const info = getCurrency(currency);
  return info ? info.name : currency;
}

export const INSIGHTS = {
  title: 'Insights',
  spent: 'Spent this month',
  subscriptions: 'Subscriptions',
  oneTime: 'One-time',
  caption: (month: string) => `Confirmed charges dated in ${month}. Currencies aren't added together.`,
  unconfirmedSub: "From bank texts you haven't confirmed yet",
  unconfirmedHint: 'Shows them in payment history',
  historyLabel: 'Payment history',
  historySub: 'Every charge, with search and filters',
  byCard: 'By card',
  topMerchants: 'Top merchants',
  unassigned: 'Unassigned',
  backToThisMonth: 'Back to this month',
  addCharge: 'Add charge',
  addChargeA11y: 'Add a one-time charge',
  rowHint: 'Shows these charges',
  previous: (month: string) => `Previous month, ${month}`,
  next: (month: string) => `Next month, ${month}`,
  loading: (month: string) => `Loading ${month}`,
  emptyTitle: 'Nothing to show yet',
  emptyBody:
    'Insights show what you spend each month. Share, paste or add a charge, or turn on Bank SMS, and your spending will show here.',
  emptyMonthTitle: (month: string) => `No charges in ${month}`,
  emptyMonthBody: 'Use the arrows to see another month, or add a charge.',
  onlyUnconfirmedTitle: (month: string) => `No confirmed charges in ${month}`,
  onlyUnconfirmedBody: "Unconfirmed charges aren't counted until you confirm them.",
  errorTitle: "We couldn't load your insights",
  errorBody: 'Something went wrong reading the secure storage on this phone.',
  tryAgain: 'Try again',
} as const;

/** The currency block's spoken label (5.1). */
export function currencyBlockA11y(t: { currency: string; totalMinor: number; subscriptionMinor: number; oneTimeMinor: number; count: number }): string {
  const plural = getCurrency(t.currency)?.plural ?? t.currency;
  return `${plural}. ${formatMoneyA11y(t.totalMinor, t.currency)} spent, from ${chargeCount(t.count)}. Subscriptions, ${formatMoneyA11y(
    t.subscriptionMinor,
    t.currency,
  )}. One-time, ${formatMoneyA11y(t.oneTimeMinor, t.currency)}.`;
}

/** "₱3,215.50 · USD 20.00 confirmed", or "Nothing confirmed". */
export function monthTotalsLine(totals: readonly { currency: string; totalMinor: number }[]): string {
  if (totals.length === 0) return 'Nothing confirmed';
  return `${totals.map((t) => formatMoney(t.totalMinor, t.currency)).join(' · ')} confirmed`;
}

export function monthTotalsA11y(month: string, totals: readonly { currency: string; totalMinor: number }[]): string {
  if (totals.length === 0) return `${month}. Nothing confirmed.`;
  const parts = totals.map((t) => formatMoneyA11y(t.totalMinor, t.currency));
  const joined = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`;
  return `${month}. Confirmed total for the charges shown: ${joined}.`;
}

export const HISTORY = {
  title: 'Payment history',
  search: 'Search merchants',
  clearSearch: 'Clear search',
  clearAll: 'Clear all',
  summary: (filters: number, count: number) => `${filters === 1 ? '1 filter' : `${filters} filters`} · ${chargeCount(count)}`,
  found: (n: number) => (n === 0 ? 'No charges found' : `${chargeCount(n)} found`),
  card: 'Card',
  month: 'Month',
  source: 'Source',
  status: 'Status',
  cardSheet: 'Filter by card',
  monthSheet: 'Filter by month',
  sourceSheet: 'Filter by source',
  statusSheet: 'Filter by status',
  anyCard: 'Any card',
  anyMonth: 'Any month',
  anySource: 'Any source',
  anyStatus: 'Any status',
  confirmed: 'Confirmed',
  notConfirmed: 'Not confirmed',
  unassigned: 'Unassigned',
  loading: 'Loading charges',
  loadingMore: 'Loading more…',
  moreFailed: "Couldn't load more charges.",
  emptyTitle: 'No charges yet',
  emptyBody: 'Charges you share, paste, add by hand or get from bank texts will show here.',
  noMatchTitle: 'No charges match',
  noMatchBody: 'Try another search, or clear the filters.',
  errorTitle: "We couldn't load your charges",
  errorBody: 'Something went wrong reading the secure storage on this phone.',
} as const;
