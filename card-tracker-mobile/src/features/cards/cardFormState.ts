import type { CardBrand, CardType } from '../../constants/cardBrands';
import { DEFAULT_CARD_COLOR, type CardColorId } from '../../constants/cardColors';
import { detectBrand } from '../../utils/brandDetection';
import {
  formatExpiry,
  getExpiryMonthError,
  parseExpiry,
  validateBank,
  validateBrand,
  validateExpiry,
  validateFirst4,
  validateLast4,
  validateNickname,
  validateType,
} from '../../utils/validation';
import type { Card, CardInput } from './types';

export interface CardFormValues {
  nickname: string;
  brand: CardBrand | null;
  /** True when the brand was set from the first 4 digits (shows the "Detected" note). */
  brandDetected: boolean;
  type: CardType | null;
  first4: string;
  last4: string;
  expiry: string;
  bank: string;
  colorId: CardColorId;
}

export type CardFormField = 'nickname' | 'brand' | 'type' | 'first4' | 'last4' | 'expiry' | 'bank';

/**
 * Field order, top to bottom. Used to focus the first invalid field. First 4 and last 4 are
 * the two segments of the one Card number field, which sits above Brand.
 */
export const FIELD_ORDER: readonly CardFormField[] = [
  'nickname',
  'first4',
  'last4',
  'brand',
  'type',
  'expiry',
  'bank',
];

export function initialValues(card?: Card): CardFormValues {
  if (!card) {
    return {
      nickname: '',
      brand: null,
      brandDetected: false,
      type: null,
      first4: '',
      last4: '',
      expiry: '',
      bank: '',
      colorId: DEFAULT_CARD_COLOR,
    };
  }
  const first4 = card.first4 ?? '';
  return {
    nickname: card.nickname,
    brand: card.brand,
    brandDetected: first4 !== '' && detectBrand(first4) === card.brand,
    type: card.type,
    first4,
    last4: card.last4,
    expiry: formatExpiry(card.expMonth, card.expYear),
    bank: card.bank ?? '',
    colorId: card.colorId,
  };
}

export function validateField(field: CardFormField, values: CardFormValues): string | null {
  switch (field) {
    case 'nickname':
      return validateNickname(values.nickname);
    case 'brand':
      return validateBrand(values.brand);
    case 'type':
      return validateType(values.type);
    case 'first4':
      return validateFirst4(values.first4);
    case 'last4':
      return validateLast4(values.last4);
    case 'expiry':
      return validateExpiry(values.expiry);
    case 'bank':
      return validateBank(values.bank);
  }
}

export function validateAll(values: CardFormValues): Partial<Record<CardFormField, string>> {
  const errors: Partial<Record<CardFormField, string>> = {};
  for (const field of FIELD_ORDER) {
    const error = validateField(field, values);
    if (error) errors[field] = error;
  }
  return errors;
}

/** Errors to show for a field now: on blur (non-empty values) or after a Save attempt. */
export function visibleError(
  field: CardFormField,
  values: CardFormValues,
  touched: Partial<Record<CardFormField, boolean>>,
  submitted: boolean,
): string | null {
  if (field === 'expiry') {
    const monthError = getExpiryMonthError(values.expiry);
    if (monthError) return monthError;
  }
  const value = values[field];
  const show = submitted || (touched[field] === true && value !== '' && value !== null);
  return show ? validateField(field, values) : null;
}

/** Converts valid form values to a card input. Returns null if anything is invalid. */
export function toCardInput(values: CardFormValues): CardInput | null {
  if (Object.keys(validateAll(values)).length > 0) return null;
  const expiry = parseExpiry(values.expiry);
  if (!expiry || !values.brand || !values.type) return null;
  const bank = values.bank.trim();
  return {
    nickname: values.nickname.trim(),
    brand: values.brand,
    type: values.type,
    bank: bank.length > 0 ? bank : null,
    first4: values.first4 === '' ? null : values.first4,
    last4: values.last4,
    expMonth: expiry.month,
    expYear: expiry.year,
    colorId: values.colorId,
  };
}

export function isDirty(current: CardFormValues, initial: CardFormValues): boolean {
  return (
    current.nickname !== initial.nickname ||
    current.brand !== initial.brand ||
    current.type !== initial.type ||
    current.first4 !== initial.first4 ||
    current.last4 !== initial.last4 ||
    current.expiry !== initial.expiry ||
    current.bank !== initial.bank ||
    current.colorId !== initial.colorId
  );
}

/**
 * Applies an edit to the first segment of the Card number field (above Brand).
 * - A recognised prefix sets the brand and marks it detected, replacing whatever brand was
 *   there, including one picked by hand earlier. Typing in First 4 is the newer choice.
 * - An unrecognised prefix clears a detected brand, so the user picks it.
 * - An unrecognised prefix keeps a brand the user picked by hand.
 * A brand picked by hand after First 4 is never changed until First 4 is edited again.
 */
export function applyFirst4(values: CardFormValues, first4: string): CardFormValues {
  const detected = detectBrand(first4);
  if (detected) return { ...values, first4, brand: detected, brandDetected: true };
  if (values.brandDetected) return { ...values, first4, brand: null, brandDetected: false };
  return { ...values, first4 };
}
