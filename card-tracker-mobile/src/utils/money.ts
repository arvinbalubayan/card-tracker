import { currencyExponent, DEFAULT_CURRENCY, getCurrency } from '../constants/currencies';

/**
 * Money helpers. Amounts are integers in minor units (centavos, cents) everywhere. No value
 * is ever divided or multiplied as a float: conversions to and from text work on digit
 * strings, and totals use integer arithmetic with one rounding step.
 */

export type SubscriptionCycle = 'weekly' | 'monthly' | 'yearly';

/** The largest amount the form accepts, in major units. */
export const MAX_MAJOR_UNITS = 9_999_999;

/** The first amount too large, in minor units: 10,000,000.00 PHP is 1,000,000,000. */
export function maxAmountMinor(currency: string): number {
  return (MAX_MAJOR_UNITS + 1) * 10 ** currencyExponent(currency);
}

/**
 * The one amount rule for everything stored (forms, receipts, the repositories): a safe
 * integer number of minor units, above 0 and below 10 million major units.
 */
export function isAmountMinorInRange(amountMinor: number, currency: string): boolean {
  return Number.isSafeInteger(amountMinor) && amountMinor > 0 && amountMinor < maxAmountMinor(currency);
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** "1,247.00" for 124700 PHP, "1,500" for 1500 JPY. */
export function formatAmountNumber(minor: number, currency: string): string {
  const exponent = currencyExponent(currency);
  const negative = minor < 0;
  const digits = String(Math.abs(Math.trunc(minor))).padStart(exponent + 1, '0');
  const whole = exponent > 0 ? digits.slice(0, -exponent) : digits;
  const fraction = exponent > 0 ? digits.slice(-exponent) : '';
  const text = fraction ? `${groupThousands(whole)}.${fraction}` : groupThousands(whole);
  return negative ? `-${text}` : text;
}

/** "₱549.00" for PHP. Every other currency shows its ISO code, so "$" is never ambiguous: "USD 9.99". */
export function formatMoney(minor: number, currency: string): string {
  const amount = formatAmountNumber(minor, currency);
  if (currency === 'PHP') return amount.startsWith('-') ? `-₱${amount.slice(1)}` : `₱${amount}`;
  return `${currency} ${amount}`;
}

/** What TalkBack reads: "549.00 Philippine pesos", "9.99 US dollars". */
export function formatMoneyA11y(minor: number, currency: string): string {
  const plural = getCurrency(currency)?.plural ?? currency;
  return `${formatAmountNumber(minor, currency)} ${plural}`;
}

/** The symbol or code shown before the amount field: "₱" or "USD". */
export function currencyPrefix(currency: string): string {
  return currency === 'PHP' ? '₱' : currency;
}

/**
 * Builds minor units from the digits before and after the decimal point. Returns null when the
 * fraction has more digits than the currency allows (trailing zeros are fine: "549.500").
 */
export function toMinorUnits(wholeDigits: string, fractionDigits: string, currency: string): number | null {
  if (!/^\d+$/.test(wholeDigits) || !/^\d*$/.test(fractionDigits)) return null;
  const exponent = currencyExponent(currency);
  let fraction = fractionDigits;
  while (fraction.length > exponent && fraction.endsWith('0')) fraction = fraction.slice(0, -1);
  if (fraction.length > exponent) return null;
  const digits = `${wholeDigits}${fraction.padEnd(exponent, '0')}`.replace(/^0+(?=\d)/, '');
  if (digits.length > 15) return null;
  return Number.parseInt(digits, 10);
}

/** "1,299.00" or "1299.00" → ["1299", "00"]. Null when the separators are not valid. */
export function splitAmountText(text: string): [string, string] | null {
  const match = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d*))?$/.exec(text);
  if (!match) return null;
  return [(match[1] ?? '').replace(/,/g, ''), match[2] ?? ''];
}

export type AmountInputError = 'empty' | 'invalid' | 'zero' | 'decimals' | 'noDecimals' | 'tooLarge';

export type AmountInputResult = { ok: true; minor: number } | { ok: false; error: AmountInputError };

/**
 * Reads the Amount field. Accepts "549", "549.5", "549.50", "1,299.00", with an optional
 * leading "₱", "PHP", "$" or the chosen currency's code.
 */
export function parseAmountInput(text: string, currency: string = DEFAULT_CURRENCY): AmountInputResult {
  let value = text.replace(/\s+/g, '');
  if (value === '') return { ok: false, error: 'empty' };
  const prefixes = ['₱', 'PHP', '$', currency];
  for (const prefix of prefixes) {
    if (value.toUpperCase().startsWith(prefix.toUpperCase())) {
      value = value.slice(prefix.length);
      break;
    }
  }
  const parts = splitAmountText(value);
  if (!parts) return { ok: false, error: 'invalid' };
  const [whole, fraction] = parts;
  const exponent = currencyExponent(currency);
  const significantFraction = fraction.replace(/0+$/, '');
  if (significantFraction.length > exponent) {
    return { ok: false, error: exponent === 0 ? 'noDecimals' : 'decimals' };
  }
  const wholeValue = Number.parseInt(whole, 10);
  if (wholeValue > MAX_MAJOR_UNITS) return { ok: false, error: 'tooLarge' };
  const minor = toMinorUnits(whole, fraction, currency);
  if (minor === null) return { ok: false, error: 'invalid' };
  if (minor === 0) return { ok: false, error: 'zero' };
  return { ok: true, minor };
}

/** The amount as the form shows it for editing: "549.00", "1500". No grouping, so it re-parses. */
export function amountInputText(minor: number, currency: string): string {
  return formatAmountNumber(minor, currency).replace(/,/g, '');
}

export interface MonthlyTotal {
  currency: string;
  /** Monthly equivalent in minor units, rounded half up once. */
  monthlyMinor: number;
  count: number;
}

export interface TotalInput {
  amountMinor: number | null;
  currency: string | null;
  cycle: SubscriptionCycle | null;
}

/**
 * Monthly totals per currency: round_half_up((12·Σmonthly + Σyearly + 52·Σweekly) / 12).
 * One integer division and one rounding per currency, so there is no drift. Subscriptions
 * without an amount, currency or cycle are left out. PHP first, then A to Z by code.
 */
export function monthlyTotals(items: readonly TotalInput[]): MonthlyTotal[] {
  const sums = new Map<string, { twelfths: number; count: number }>();
  for (const item of items) {
    if (item.amountMinor === null || !item.currency || !item.cycle) continue;
    const factor = item.cycle === 'monthly' ? 12 : item.cycle === 'yearly' ? 1 : 52;
    const entry = sums.get(item.currency) ?? { twelfths: 0, count: 0 };
    entry.twelfths += factor * item.amountMinor;
    entry.count += 1;
    sums.set(item.currency, entry);
  }
  return [...sums.entries()]
    .map(([currency, { twelfths, count }]) => ({
      currency,
      // round half up of twelfths / 12, for non-negative integers.
      monthlyMinor: Math.floor((twelfths + 6) / 12),
      count,
    }))
    .sort((a, b) => {
      if (a.currency === b.currency) return 0;
      if (a.currency === 'PHP') return -1;
      if (b.currency === 'PHP') return 1;
      return a.currency.localeCompare(b.currency);
    });
}

export const CYCLE_LABELS: Record<SubscriptionCycle, string> = {
  weekly: 'Weekly',
  monthly: 'Monthly',
  yearly: 'Yearly',
};

/** "/ month" after an amount. */
export const CYCLE_SUFFIX: Record<SubscriptionCycle, string> = {
  weekly: '/ week',
  monthly: '/ month',
  yearly: '/ year',
};

export function isSubscriptionCycle(value: unknown): value is SubscriptionCycle {
  return value === 'weekly' || value === 'monthly' || value === 'yearly';
}
