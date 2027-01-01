import type { CardBrand } from '../../constants/cardBrands';
import type { InboundMessage } from '../sources/MessageSource';

/** Who produced a parse. Rule results are trusted; AI results start as "Needs review". */
export type ParseSource = 'rules' | 'on-device-ai' | 'cloud-ai';

export type BillingCycle = 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'one-time' | 'unknown';

export interface ParsedReceipt {
  merchant: string;
  /**
   * A stable key for the service or merchant ("netflix", or a normalised merchant name).
   * Remembered card assignments, de-duplication and subscriptions use it.
   */
  serviceKey?: string;
  /** Amount in minor units (cents) to avoid floating point. */
  amountMinor: number;
  /** ISO 4217, for example "PHP" or "USD". Each charge keeps its own currency. */
  currency: string;
  /** ISO 8601: a calendar date ("2026-12-20") from the rules parser. */
  chargedAt: string;
  cardLast4?: string;
  cardFirst4?: string;
  cardBrand?: CardBrand;
  isSubscription?: boolean;
  cycle?: BillingCycle;
  nextChargeDate?: string;
  manageUrl?: string;
  source: ParseSource;
  /** 0 to 1. */
  confidence: number;
  /** The message this came from. */
  messageId: string;
}

export interface ReceiptParser {
  readonly id: string;
  /** Returns null when this parser cannot read the message. */
  parse(message: InboundMessage): Promise<ParsedReceipt | null> | ParsedReceipt | null;
}
