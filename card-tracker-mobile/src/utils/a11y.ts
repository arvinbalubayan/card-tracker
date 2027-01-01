import { getBrandLabel, getCardTypeLabel } from '../constants/cardBrands';
import { formatSourcesSpoken, type ChargeSource } from '../constants/sources';
import type { Card } from '../features/cards/types';
import { formatLongDate, formatMonthYear, formatNextChargeA11y } from './dates';
import { getExpiryStatus } from './expiry';
import { CYCLE_LABELS, formatMoneyA11y, type SubscriptionCycle } from './money';

/** "1234" → "1 2 3 4", so screen readers read digits one by one. */
export function spellDigits(digits: string): string {
  return digits.split('').join(' ');
}

type LabelCard = Pick<Card, 'nickname' | 'brand' | 'type' | 'bank' | 'last4' | 'expMonth' | 'expYear'>;

/**
 * "Everyday Visa. Visa credit card ending in 1 2 3 4. Expires August 2027. Expires soon. BDO."
 */
export function getCardA11yLabel(card: LabelCard, today: Date = new Date(), locale?: string): string {
  const status = getExpiryStatus(card.expMonth, card.expYear, today);
  const monthYear = formatMonthYear(card.expMonth, card.expYear, locale);
  const parts = [
    card.nickname,
    `${getBrandLabel(card.brand)} ${getCardTypeLabel(card.type).toLowerCase()} card ending in ${spellDigits(card.last4)}`,
    status === 'expired' ? `Expired ${monthYear}` : `Expires ${monthYear}`,
  ];
  if (status === 'expired') parts.push('Expired');
  if (status === 'soon') parts.push('Expires soon');
  if (card.bank) parts.push(card.bank);
  return `${parts.join('. ')}.`;
}

type CardRef = Pick<Card, 'nickname' | 'last4'>;

/** "Everyday Visa •••• 1234", or "Unassigned" with no card. */
export function cardLabel(card: CardRef | null | undefined): string {
  return card ? `${card.nickname} •••• ${card.last4}` : 'Unassigned';
}

/** "Everyday Visa, ending in 1 2 3 4", or "No card assigned". */
export function cardLabelA11y(card: CardRef | null | undefined): string {
  return card ? `${card.nickname}, ending in ${spellDigits(card.last4)}` : 'No card assigned';
}

interface SubscriptionLabelInput {
  serviceName: string;
  amountMinor: number | null;
  currency: string | null;
  cycle: SubscriptionCycle | null;
  nextChargeDate: string | null;
  status: 'active' | 'cancelled';
}

function amountPhrase(sub: Pick<SubscriptionLabelInput, 'amountMinor' | 'currency' | 'cycle'>): string | null {
  if (sub.amountMinor === null || !sub.currency) return null;
  const amount = formatMoneyA11y(sub.amountMinor, sub.currency);
  return sub.cycle ? `${amount} ${CYCLE_LABELS[sub.cycle].toLowerCase()}` : amount;
}

/**
 * "Netflix, 549.00 Philippine pesos monthly, next charge tomorrow, 24 December 2026, on
 * Everyday Visa ending in 1 2 3 4." Cancelled: "Netflix, cancelled, 549.00 Philippine pesos monthly."
 */
export function getSubscriptionA11yLabel(
  sub: SubscriptionLabelInput,
  card: CardRef | null | undefined,
  options: { today?: Date; showCard?: boolean; locale?: string } = {},
): string {
  const amount = amountPhrase(sub);
  if (sub.status === 'cancelled') {
    return `${[sub.serviceName, 'cancelled', amount].filter(Boolean).join(', ')}.`;
  }
  const parts = [sub.serviceName];
  if (amount) parts.push(amount);
  parts.push(
    sub.nextChargeDate
      ? `next charge ${formatNextChargeA11y(sub.nextChargeDate, options.today, options.locale)}`
      : 'no next charge date',
  );
  if (options.showCard !== false) {
    parts.push(card ? `on ${card.nickname} ending in ${spellDigits(card.last4)}` : 'no card assigned');
  }
  return `${parts.join(', ')}.`;
}

interface ChargeLabelInput {
  merchant: string;
  amountMinor: number;
  currency: string;
  chargedAt: string;
  subscriptionId: string | null;
  sources: readonly ChargeSource[];
  reviewState?: 'confirmed' | 'unconfirmed';
}

/** "Netflix, 549.00 Philippine pesos, 20 December 2026, subscription charge, from shared text and pasted text." */
export function getChargeA11yLabel(
  charge: ChargeLabelInput,
  options: { showMerchant?: boolean; locale?: string; card?: CardRef | null } = {},
): string {
  const parts: string[] = [];
  if (options.showMerchant !== false) parts.push(charge.merchant);
  parts.push(formatMoneyA11y(charge.amountMinor, charge.currency));
  parts.push(formatLongDate(charge.chargedAt, options.locale));
  parts.push(charge.subscriptionId ? 'subscription charge' : 'one-time charge');
  // Payment history (Insights 5.2.3): the card is said too.
  if (options.card !== undefined) {
    parts.push(options.card ? `on ${options.card.nickname} ending in ${spellDigits(options.card.last4)}` : 'Unassigned');
  }
  const spoken = formatSourcesSpoken(charge.sources);
  if (spoken) parts.push(spoken);
  // AC19: said out loud, not only shown.
  if (charge.reviewState === 'unconfirmed') parts.push('not confirmed');
  return `${parts.join(', ')}.`;
}
