import type { CardBrand, CardType } from '../constants/cardBrands';
import { BANK_MAX, NICKNAME_MAX } from '../constants/limits';

export const messages = {
  digitsOnly: 'Use numbers only (0–9).',
  last4TooLong: 'Enter only the last 4 digits. We never need your full card number.',
  first4TooLong: 'Enter only the first 4 digits. We never need your full card number.',
  fourDigitsIncomplete: 'Enter all 4 digits.',
  last4Required: 'Enter the last 4 digits of your card.',
  expiryRequired: 'Enter the expiry date (MM/YY).',
  expiryFormat: 'Use the format MM/YY, for example 08/27.',
  expiryMonth: 'Month must be between 01 and 12.',
  nicknameRequired: 'Give this card a nickname.',
  nicknameTooLong: `Use ${NICKNAME_MAX} characters or fewer.`,
  bankTooLong: `Use ${BANK_MAX} characters or fewer.`,
  brandRequired: 'Choose the card brand.',
  typeRequired: 'Choose Credit or Debit.',
  looksLikeCardNumber: 'This looks like a card number. Use a name instead.',
} as const;

const DIGITS_ONLY = /^\d*$/;
const FOUR_DIGITS = /^\d{4}$/;

export type FourDigitRejection = 'non-digit' | 'too-long';

export interface FourDigitInputResult {
  /** The value to keep in state. Never more than 4 digits, never a non-digit. */
  value: string;
  rejection: FourDigitRejection | null;
}

/**
 * Sanitises a change to a "4 digits" field (first 4 or last 4) before it reaches state.
 *
 * - Only digits, 4 or fewer: accepted.
 * - More than 4 digits, even with spaces or dashes in between (a pasted card number):
 *   rejected, the previous value is kept and none of the new digits are kept.
 * - Any other non-digit: rejected, the previous value is kept.
 *
 * It never cuts a value down to 4 digits, so a pasted full number is never partly stored.
 */
export function sanitizeFourDigitInput(next: string, previous: string): FourDigitInputResult {
  if (next === '') return { value: '', rejection: null };
  const digitCount = next.replace(/\D/g, '').length;
  if (digitCount > 4) return { value: previous, rejection: 'too-long' };
  if (!DIGITS_ONLY.test(next)) return { value: previous, rejection: 'non-digit' };
  return { value: next, rejection: null };
}

export const sanitizeLast4Input = sanitizeFourDigitInput;
export const sanitizeFirst4Input = sanitizeFourDigitInput;

export function rejectionMessage(rejection: FourDigitRejection, field: 'first4' | 'last4'): string {
  if (rejection === 'non-digit') return messages.digitsOnly;
  return field === 'first4' ? messages.first4TooLong : messages.last4TooLong;
}

/** Returns an error message, or null when the value is exactly 4 digits. */
export function validateLast4(value: string): string | null {
  if (value === '') return messages.last4Required;
  if (!DIGITS_ONLY.test(value)) {
    return value.replace(/\D/g, '').length > 4 ? messages.last4TooLong : messages.digitsOnly;
  }
  if (value.length > 4) return messages.last4TooLong;
  if (!FOUR_DIGITS.test(value)) return messages.fourDigitsIncomplete;
  return null;
}

/** First 4 is optional: empty is valid. Otherwise it must be exactly 4 digits. */
export function validateFirst4(value: string): string | null {
  if (value === '') return null;
  if (!DIGITS_ONLY.test(value)) {
    return value.replace(/\D/g, '').length > 4 ? messages.first4TooLong : messages.digitsOnly;
  }
  if (value.length > 4) return messages.first4TooLong;
  if (!FOUR_DIGITS.test(value)) return messages.fourDigitsIncomplete;
  return null;
}

/**
 * Formats typing in the expiry field as MM/YY.
 * - Non-digits are ignored.
 * - A first digit of 2 to 9 becomes "0X/".
 * - After two digits a "/" is inserted.
 * - Backspace over the "/" removes the slash and the digit before it.
 * - At most 4 digits ("MM/YY"). A change that carries more (a paste, or a fifth digit) is
 *   rejected and the previous value is kept, like the 4-digit fields.
 */
export function formatExpiryInput(next: string, previous: string): string {
  if (previous.endsWith('/') && next === previous.slice(0, -1)) {
    return previous.slice(0, -2);
  }
  const digits = next.replace(/\D/g, '');
  if (digits.length > 4) return previous;
  if (digits.length === 0) return '';
  if (digits.length === 1) {
    return digits >= '2' ? `0${digits}/` : digits;
  }
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export interface ParsedExpiry {
  month: number;
  /** Full year, read as 20YY. */
  year: number;
}

export function parseExpiry(value: string): ParsedExpiry | null {
  const match = /^(\d{2})\/(\d{2})$/.exec(value);
  if (!match) return null;
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { month, year };
}

export function formatExpiry(month: number, year: number): string {
  return `${String(month).padStart(2, '0')}/${String(year % 100).padStart(2, '0')}`;
}

/** The month error, shown as soon as two month digits are typed. */
export function getExpiryMonthError(value: string): string | null {
  const mm = /^(\d{2})/.exec(value)?.[1];
  if (mm === undefined) return null;
  const month = Number(mm);
  return month < 1 || month > 12 ? messages.expiryMonth : null;
}

export function validateExpiry(value: string): string | null {
  if (value === '') return messages.expiryRequired;
  const monthError = getExpiryMonthError(value);
  if (monthError) return monthError;
  if (!parseExpiry(value)) return messages.expiryFormat;
  return null;
}

/**
 * A run of 12 or more digits, ignoring spaces and dashes between them, is treated as a card
 * number typed into a free-text field. Card numbers are 12 to 19 digits.
 */
const CARD_NUMBER_LIKE = /\d(?:[ -]*\d){11,}/;

export function looksLikeCardNumber(value: string): boolean {
  return CARD_NUMBER_LIKE.test(value);
}

export function validateNickname(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return messages.nicknameRequired;
  if (trimmed.length > NICKNAME_MAX) return messages.nicknameTooLong;
  if (looksLikeCardNumber(trimmed)) return messages.looksLikeCardNumber;
  return null;
}

export function validateBank(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length > BANK_MAX) return messages.bankTooLong;
  if (looksLikeCardNumber(trimmed)) return messages.looksLikeCardNumber;
  return null;
}

export function validateBrand(value: CardBrand | null): string | null {
  return value ? null : messages.brandRequired;
}

export function validateType(value: CardType | null): string | null {
  return value ? null : messages.typeRequired;
}
