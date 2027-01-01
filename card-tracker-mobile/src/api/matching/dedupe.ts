import { daysBetween } from '../../utils/dates';

/** Charges this many days apart (or fewer) can be the same charge (AC9). */
export const MERGE_WINDOW_DAYS = 2;

export interface ChargeKey {
  cardId: string | null;
  serviceKey: string;
  amountMinor: number;
  currency: string;
  chargedAt: string;
}

/**
 * The same merchant, amount and currency on the same card within ±2 days is one charge,
 * tagged with all its sources. Charges with no card are compared with other charges with no
 * card.
 */
export function isSameCharge(a: ChargeKey, b: ChargeKey): boolean {
  return (
    a.cardId === b.cardId &&
    a.serviceKey === b.serviceKey &&
    a.amountMinor === b.amountMinor &&
    a.currency === b.currency &&
    Math.abs(daysBetween(a.chargedAt, b.chargedAt)) <= MERGE_WINDOW_DAYS
  );
}

/**
 * Whether a new charge from `source` may merge into a saved charge that `isSameCharge` matched
 * (review S4). Across sources (a bank text and a shared or pasted copy) the ±2-day rule alone
 * decides. Two bank texts read by Bank SMS are separate purchases (their fingerprints differ: a
 * repeat of the same text never gets here), unless one came from a Messages app and the other
 * from the bank's app: the same purchase reported twice.
 */
export function canMergeInto(
  saved: { sources: readonly string[]; smsOrigins?: readonly string[] },
  source: string,
  smsOrigin?: string,
): boolean {
  if (source !== 'sms-notification' || !saved.sources.includes('sms-notification')) return true;
  if (!smsOrigin) return false;
  const origins = saved.smsOrigins ?? [];
  return origins.length > 0 && !origins.includes(smsOrigin);
}
