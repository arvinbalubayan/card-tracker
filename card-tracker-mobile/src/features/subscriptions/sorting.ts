import type { Subscription } from './types';

const byName = (a: Subscription, b: Subscription) =>
  a.serviceName.localeCompare(b.serviceName, undefined, { sensitivity: 'base' });

/**
 * Active subscriptions by next charge date, earliest first (past dates first, so "Was due"
 * sits at the top). Those with no date come last, A to Z (5.1).
 */
export function sortActive(subscriptions: readonly Subscription[]): Subscription[] {
  return subscriptions
    .filter((s) => s.status === 'active')
    .sort((a, b) => {
      if (a.nextChargeDate && b.nextChargeDate) {
        return a.nextChargeDate.localeCompare(b.nextChargeDate) || byName(a, b);
      }
      if (a.nextChargeDate) return -1;
      if (b.nextChargeDate) return 1;
      return byName(a, b);
    });
}

/** Cancelled subscriptions, A to Z. */
export function sortCancelled(subscriptions: readonly Subscription[]): Subscription[] {
  return subscriptions.filter((s) => s.status === 'cancelled').sort(byName);
}
