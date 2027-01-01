import { addCycle, daysBetween } from '../../utils/dates';
import type { SubscriptionCycle } from '../../utils/money';

/** About a month apart (AC10). */
export const MONTHLY_GAP = { min: 26, max: 35 } as const;
/** About a year apart (AC10). */
export const YEARLY_GAP = { min: 350, max: 380 } as const;

/**
 * The cycle implied by two charges from the same merchant on the same card: monthly when they
 * are 26 to 35 days apart, yearly when 350 to 380. Null otherwise.
 */
export function repeatCycle(earlier: string, later: string): SubscriptionCycle | null {
  const gap = Math.abs(daysBetween(earlier, later));
  if (gap >= MONTHLY_GAP.min && gap <= MONTHLY_GAP.max) return 'monthly';
  if (gap >= YEARLY_GAP.min && gap <= YEARLY_GAP.max) return 'yearly';
  return null;
}

/** The next charge: the last charge plus one cycle (AC10). */
export function nextChargeAfter(lastCharge: string, cycle: SubscriptionCycle): string {
  return addCycle(lastCharge, cycle);
}

export interface SubscriptionSnapshot {
  amountMinor: number | null;
  currency: string | null;
  cycle: SubscriptionCycle | null;
  nextChargeDate: string | null;
  /** The newest charge already on the subscription, if any. */
  latestChargeAt: string | null;
}

export interface NewCharge {
  amountMinor: number;
  currency: string;
  chargedAt: string;
  cycle: SubscriptionCycle;
  /** From the receipt, when it says. */
  nextChargeDate?: string | null;
}

/**
 * The subscription's fields after a charge is added (AC10). The amount, currency, cycle and
 * next charge date come from the newest charge; an older charge (shared late) changes nothing.
 */
export function applyCharge(current: SubscriptionSnapshot, charge: NewCharge): SubscriptionSnapshot {
  if (current.latestChargeAt && charge.chargedAt < current.latestChargeAt) return current;
  const next =
    charge.nextChargeDate && charge.nextChargeDate > charge.chargedAt
      ? charge.nextChargeDate
      : nextChargeAfter(charge.chargedAt, charge.cycle);
  return {
    amountMinor: charge.amountMinor,
    currency: charge.currency,
    cycle: charge.cycle,
    nextChargeDate: next,
    latestChargeAt: charge.chargedAt,
  };
}
