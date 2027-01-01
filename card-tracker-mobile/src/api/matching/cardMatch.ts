import type { CardBrand } from '../../constants/cardBrands';
import type { Card } from '../../features/cards/types';

/** What the receipt says about the card. */
export interface ReceiptCard {
  last4?: string;
  first4?: string;
  brand?: CardBrand;
}

export type MatchReason =
  /** The last 4 matched one card (and nothing contradicted it). */
  | 'last4'
  /** The last 4 and the brand (or first 4) matched one card. */
  | 'last4-brand'
  /** No digits in the text: the card remembered for this service. */
  | 'remembered'
  /** No digits in the text, and nothing remembered. */
  | 'no-digits'
  /** The last 4 matched none of the cards. */
  | 'no-card'
  /** Two or more cards matched. */
  | 'ambiguous';

export interface CardMatch {
  cardId: string | null;
  reason: MatchReason;
  /** How many cards matched, for "2 of your cards end in 4821". */
  matchCount: number;
}

type MatchCard = Pick<Card, 'id' | 'brand' | 'first4' | 'last4'>;

/**
 * Matches a receipt to a card (AC7), in this order:
 * 1. The last 4 digits match, and the brand and first 4 digits match whenever both sides have
 *    them. A card saved with brand "Other" has no brand to compare.
 * 2. If the text has no last 4, the card remembered for this service.
 * 3. No card matches, or two or more match: no card (Unassigned).
 */
export function matchCard(
  receipt: ReceiptCard,
  cards: readonly MatchCard[],
  rememberedCardId: string | null,
): CardMatch {
  if (!receipt.last4) {
    const remembered = rememberedCardId ? cards.find((c) => c.id === rememberedCardId) : undefined;
    return remembered
      ? { cardId: remembered.id, reason: 'remembered', matchCount: 1 }
      : { cardId: null, reason: 'no-digits', matchCount: 0 };
  }
  const candidates = cards.filter((card) => {
    if (card.last4 !== receipt.last4) return false;
    if (receipt.brand && card.brand !== 'other' && card.brand !== receipt.brand) return false;
    if (receipt.first4 && card.first4 && card.first4 !== receipt.first4) return false;
    return true;
  });
  if (candidates.length === 0) return { cardId: null, reason: 'no-card', matchCount: 0 };
  if (candidates.length > 1) return { cardId: null, reason: 'ambiguous', matchCount: candidates.length };
  const card = candidates[0] as MatchCard;
  const confirmed =
    (receipt.brand !== undefined && card.brand === receipt.brand) ||
    (receipt.first4 !== undefined && card.first4 === receipt.first4);
  return { cardId: card.id, reason: confirmed ? 'last4-brand' : 'last4', matchCount: 1 };
}
