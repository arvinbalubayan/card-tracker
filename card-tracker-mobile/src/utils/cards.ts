import type { CardBrand } from '../constants/cardBrands';
import type { Card } from '../features/cards/types';
import { getExpiryStatus, type ExpiryStatus } from './expiry';

const STATUS_RANK: Record<ExpiryStatus, number> = { expired: 0, soon: 1, ok: 2 };

/** Expired first, then expires soon, then A to Z by nickname. Returns a new array. */
export function sortCards(cards: readonly Card[], today: Date = new Date()): Card[] {
  return cards
    .map((card) => ({ card, rank: STATUS_RANK[getExpiryStatus(card.expMonth, card.expYear, today)] }))
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        a.card.nickname.localeCompare(b.card.nickname, undefined, { sensitivity: 'base' }) ||
        a.card.createdAt.localeCompare(b.card.createdAt),
    )
    .map(({ card }) => card);
}

/** Cards with the same brand and last 4, excluding the card being edited. */
export function findDuplicateCards(
  cards: readonly Card[],
  candidate: { brand: CardBrand; last4: string },
  excludeId?: string,
): Card[] {
  return cards.filter(
    (card) => card.id !== excludeId && card.brand === candidate.brand && card.last4 === candidate.last4,
  );
}

export interface AttentionCounts {
  expired: number;
  soon: number;
}

export function countAttention(cards: readonly Card[], today: Date = new Date()): AttentionCounts {
  let expired = 0;
  let soon = 0;
  for (const card of cards) {
    const status = getExpiryStatus(card.expMonth, card.expYear, today);
    if (status === 'expired') expired += 1;
    else if (status === 'soon') soon += 1;
  }
  return { expired, soon };
}

/** "1 card has expired and 1 expires soon". Null when nothing applies. */
export function attentionMessage({ expired, soon }: AttentionCounts): string | null {
  const expiredPart =
    expired > 0 ? `${expired} ${expired === 1 ? 'card has' : 'cards have'} expired` : null;
  if (soon === 0) return expiredPart;
  if (expiredPart) return `${expiredPart} and ${soon} ${soon === 1 ? 'expires' : 'expire'} soon`;
  return `${soon} ${soon === 1 ? 'card expires' : 'cards expire'} soon`;
}

export function maskedLast4(last4: string): string {
  return `•••• ${last4}`;
}

/**
 * The card number with only the first and last 4 shown. Amex cards have 15 digits, so 7
 * hidden digits: "3712 ••••••• 1234", or "••••••• 1234" with no first 4. Every other brand
 * has 8: "1234 •••• •••• 5678", or "•••• •••• •••• 5678".
 */
export function maskedNumber(first4: string | null, last4: string, brand?: CardBrand | null): string {
  if (brand === 'amex') return first4 ? `${first4} ••••••• ${last4}` : `••••••• ${last4}`;
  return first4 ? `${first4} •••• •••• ${last4}` : `•••• •••• •••• ${last4}`;
}
