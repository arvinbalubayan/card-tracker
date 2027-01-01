import type { CardBrand } from '../constants/cardBrands';

type DetectableBrand = Exclude<CardBrand, 'other'>;

interface PrefixRange {
  brand: DetectableBrand;
  /** Inclusive range over the first `length` digits. */
  from: number;
  to: number;
  length: number;
}

/**
 * Card-number prefix ranges (IIN) agreed for brand detection.
 * Listed longest prefix first so a more specific range wins.
 */
const RANGES: readonly PrefixRange[] = [
  { brand: 'mastercard', from: 2221, to: 2720, length: 4 },
  { brand: 'jcb', from: 3528, to: 3589, length: 4 },
  { brand: 'discover', from: 6011, to: 6011, length: 4 },
  { brand: 'discover', from: 644, to: 649, length: 3 },
  { brand: 'mastercard', from: 51, to: 55, length: 2 },
  { brand: 'amex', from: 34, to: 34, length: 2 },
  { brand: 'amex', from: 37, to: 37, length: 2 },
  { brand: 'discover', from: 65, to: 65, length: 2 },
  { brand: 'unionpay', from: 62, to: 62, length: 2 },
  { brand: 'visa', from: 4, to: 4, length: 1 },
];

/**
 * Detects the brand from the first 4 digits of a card number.
 * Returns null unless the input is exactly 4 digits and matches a known range.
 */
export function detectBrand(first4: string): DetectableBrand | null {
  if (!/^\d{4}$/.test(first4)) return null;
  for (const range of RANGES) {
    const prefix = Number(first4.slice(0, range.length));
    if (prefix >= range.from && prefix <= range.to) return range.brand;
  }
  return null;
}
