export type CardBrand = 'visa' | 'mastercard' | 'amex' | 'jcb' | 'discover' | 'unionpay' | 'other';

export interface CardBrandInfo {
  id: CardBrand;
  /** Display name, also used in screen reader labels. */
  label: string;
}

/** Order used in the Brand dropdown. */
export const CARD_BRANDS: readonly CardBrandInfo[] = [
  { id: 'visa', label: 'Visa' },
  { id: 'mastercard', label: 'Mastercard' },
  { id: 'amex', label: 'Amex' },
  { id: 'jcb', label: 'JCB' },
  { id: 'discover', label: 'Discover' },
  { id: 'unionpay', label: 'UnionPay' },
  { id: 'other', label: 'Other' },
];

export function getBrandLabel(brand: CardBrand): string {
  return CARD_BRANDS.find((b) => b.id === brand)?.label ?? 'Other';
}

export function isCardBrand(value: unknown): value is CardBrand {
  return typeof value === 'string' && CARD_BRANDS.some((b) => b.id === value);
}

export type CardType = 'credit' | 'debit';

export const CARD_TYPES: readonly { id: CardType; label: string }[] = [
  { id: 'credit', label: 'Credit' },
  { id: 'debit', label: 'Debit' },
];

export function getCardTypeLabel(type: CardType): string {
  return type === 'credit' ? 'Credit' : 'Debit';
}

export function isCardType(value: unknown): value is CardType {
  return value === 'credit' || value === 'debit';
}
