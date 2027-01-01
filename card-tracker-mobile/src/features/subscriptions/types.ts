import type { CardBrand } from '../../constants/cardBrands';
import type { ChargeSource, SmsOrigin } from '../../constants/sources';
import type { SubscriptionCycle } from '../../utils/money';

export type SubscriptionStatus = 'active' | 'cancelled';
/** From receipts, or added by hand ("From: Receipts" / "Added by hand"). */
export type SubscriptionOrigin = 'receipt' | 'manual';

/**
 * A subscription's own renewal reminder (Insights AC12): null is "Use default" (the Settings
 * value), 0 is Off, otherwise the days before the renewal.
 */
export type ReminderLeadDays = 0 | 1 | 3 | 7 | 14;

export interface Subscription {
  id: string;
  cardId: string | null;
  serviceName: string;
  serviceKey: string;
  amountMinor: number | null;
  currency: string | null;
  cycle: SubscriptionCycle | null;
  /** Calendar date, "YYYY-MM-DD". */
  nextChargeDate: string | null;
  manageUrl: string | null;
  status: SubscriptionStatus;
  origin: SubscriptionOrigin;
  reminderLeadDays: ReminderLeadDays | null;
  createdAt: string;
  updatedAt: string;
}

/** What the add and edit forms save. */
export interface SubscriptionInput {
  cardId: string | null;
  serviceName: string;
  amountMinor: number;
  currency: string;
  cycle: SubscriptionCycle;
  nextChargeDate: string | null;
  manageUrl: string | null;
  status: SubscriptionStatus;
  /** Absent keeps the stored value on an update and means "Use default" on a create. */
  reminderLeadDays?: ReminderLeadDays | null;
}

/**
 * One charge. Only parsed fields are stored: never the text it was read from. `cardBrand`,
 * `cardFirst4` and `cardLast4` are what the receipt said, kept to explain the match.
 */
/** Whether a charge has been confirmed (AC19). */
export type ReviewState = 'confirmed' | 'unconfirmed';

export interface Charge {
  id: string;
  cardId: string | null;
  subscriptionId: string | null;
  merchant: string;
  serviceKey: string;
  amountMinor: number;
  currency: string;
  /** Calendar date, "YYYY-MM-DD". */
  chargedAt: string;
  cardBrand: CardBrand | null;
  cardFirst4: string | null;
  cardLast4: string | null;
  sources: ChargeSource[];
  /**
   * For `sms-notification`: which kinds of app reported it (Messages, the bank's app). Absent or
   * empty for charges from share or paste only.
   */
  smsOrigins?: SmsOrigin[];
  /**
   * 'unconfirmed' for a charge whose only source is a Messages-app text (AC19): a sender ID can
   * be faked, so it is never part of a subscription until a bank-app alert, a shared or pasted
   * copy, or the user confirms it. Absent means confirmed.
   */
  reviewState?: ReviewState;
  /** True once the card it was on has been deleted. */
  cardRemoved: boolean;
  createdAt: string;
}

export type NewCharge = Omit<Charge, 'id' | 'createdAt' | 'cardRemoved'>;
