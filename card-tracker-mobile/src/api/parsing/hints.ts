import { CHARGE_DATE_LABELS, findAmount, findCardDigits, findChargeDate } from './extract';

/**
 * What can still be found in a text no rule could read (AC4): an amount, a date and the card's
 * last 4. Shown as "We found" and used to fill in Add by hand. Never a merchant: a guess there
 * would be wrong too often.
 */
export interface ReceiptHints {
  amountMinor?: number;
  currency?: string;
  chargedAt?: string;
  cardLast4?: string;
}

export function extractHints(text: string): ReceiptHints {
  const hints: ReceiptHints = {};
  const money = findAmount(text);
  if (money) {
    hints.amountMinor = money.amountMinor;
    hints.currency = money.currency;
  }
  const date = findChargeDate(text, { labels: CHARGE_DATE_LABELS });
  if (date) hints.chargedAt = date;
  const card = findCardDigits(text);
  if (card.last4) hints.cardLast4 = card.last4;
  return hints;
}

export function hasHints(hints: ReceiptHints): boolean {
  return hints.amountMinor !== undefined || hints.chargedAt !== undefined || hints.cardLast4 !== undefined;
}
