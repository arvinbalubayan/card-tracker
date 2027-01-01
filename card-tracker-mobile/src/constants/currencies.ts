/**
 * Currencies offered in the subscription form (design spec 5.8). PHP first, then USD, then A
 * to Z. Each charge keeps its own currency; totals are never converted.
 */
export interface CurrencyInfo {
  code: string;
  /** Singular name, used in the form list: "Philippine peso (PHP)". */
  name: string;
  /** Plural name, read by TalkBack: "549.00 Philippine pesos". */
  plural: string;
  /** Digits after the decimal point (ISO 4217 minor unit). */
  exponent: number;
}

export const DEFAULT_CURRENCY = 'PHP';

export const CURRENCIES: readonly CurrencyInfo[] = [
  { code: 'PHP', name: 'Philippine peso', plural: 'Philippine pesos', exponent: 2 },
  { code: 'USD', name: 'US dollar', plural: 'US dollars', exponent: 2 },
  { code: 'AUD', name: 'Australian dollar', plural: 'Australian dollars', exponent: 2 },
  { code: 'CAD', name: 'Canadian dollar', plural: 'Canadian dollars', exponent: 2 },
  { code: 'CHF', name: 'Swiss franc', plural: 'Swiss francs', exponent: 2 },
  { code: 'CNY', name: 'Chinese yuan', plural: 'Chinese yuan', exponent: 2 },
  { code: 'EUR', name: 'Euro', plural: 'euros', exponent: 2 },
  { code: 'GBP', name: 'British pound', plural: 'British pounds', exponent: 2 },
  { code: 'HKD', name: 'Hong Kong dollar', plural: 'Hong Kong dollars', exponent: 2 },
  // IDR has a minor unit in ISO 4217 but is never written with decimals in practice.
  { code: 'IDR', name: 'Indonesian rupiah', plural: 'Indonesian rupiahs', exponent: 0 },
  { code: 'INR', name: 'Indian rupee', plural: 'Indian rupees', exponent: 2 },
  { code: 'JPY', name: 'Japanese yen', plural: 'Japanese yen', exponent: 0 },
  { code: 'KRW', name: 'South Korean won', plural: 'South Korean won', exponent: 0 },
  { code: 'MYR', name: 'Malaysian ringgit', plural: 'Malaysian ringgits', exponent: 2 },
  { code: 'NZD', name: 'New Zealand dollar', plural: 'New Zealand dollars', exponent: 2 },
  { code: 'SGD', name: 'Singapore dollar', plural: 'Singapore dollars', exponent: 2 },
  { code: 'THB', name: 'Thai baht', plural: 'Thai baht', exponent: 2 },
  { code: 'TWD', name: 'New Taiwan dollar', plural: 'New Taiwan dollars', exponent: 2 },
  { code: 'VND', name: 'Vietnamese dong', plural: 'Vietnamese dong', exponent: 0 },
];

const ISO_CODE = /^[A-Z]{3}$/;

export function isCurrencyCode(value: unknown): value is string {
  return typeof value === 'string' && ISO_CODE.test(value);
}

export function getCurrency(code: string): CurrencyInfo | undefined {
  return CURRENCIES.find((c) => c.code === code);
}

/** Digits after the decimal point. Unknown codes use 2, the ISO default. */
export function currencyExponent(code: string): number {
  return getCurrency(code)?.exponent ?? 2;
}

/** "Philippine peso (PHP)", or the bare code for a currency not on the list. */
export function currencyOptionLabel(code: string): string {
  const info = getCurrency(code);
  return info ? `${info.name} (${info.code})` : code;
}

/** The list for the form, plus `extra` (a parsed currency not on the list) when given. */
export function currencyOptions(extra?: string | null): { id: string; label: string }[] {
  const options = CURRENCIES.map((c) => ({ id: c.code, label: currencyOptionLabel(c.code) }));
  if (extra && isCurrencyCode(extra) && !getCurrency(extra)) options.push({ id: extra, label: extra });
  return options;
}
