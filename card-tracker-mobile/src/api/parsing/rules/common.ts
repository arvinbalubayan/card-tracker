import { addCycle } from '../../../utils/dates';
import {
  CHARGE_DATE_LABELS,
  findAmount,
  findCardDigits,
  findChargeDate,
  findCycle,
  findLabelledDate,
  findMerchantAfter,
  NEXT_DATE_LABELS,
  type DateOrder,
} from '../extract';
import { findKnownService, getKnownService, merchantKey, type KnownService } from '../knownServices';
import type { ReceiptRule, RuleContext, RuleResult } from './types';

/** Labels before the amount on a service receipt. */
export const TOTAL_LABELS = /total(?: charged| paid| amount)?|amount(?: charged| paid| due)?|price|charged|you paid|paid/i;

/** Labels before the amount in a bank alert. */
export const ALERT_AMOUNT_LABELS =
  /purchase of|transaction of|payment of|amount(?: of)?|amounting to|charged(?: with| for)?|used for|for|of/i;

function cardFields(text: string): Pick<RuleResult, 'cardLast4' | 'cardFirst4' | 'cardBrand'> {
  const card = findCardDigits(text);
  const fields: Pick<RuleResult, 'cardLast4' | 'cardFirst4' | 'cardBrand'> = {};
  if (card.last4) fields.cardLast4 = card.last4;
  if (card.first4) fields.cardFirst4 = card.first4;
  if (card.brand) fields.cardBrand = card.brand;
  return fields;
}

/** Fills in what a known service adds: its name, key, manage link and subscription defaults. */
function withService(
  result: RuleResult,
  service: KnownService,
  text: string,
  options: { subscription?: boolean } = {},
): RuleResult {
  const subscription = options.subscription ?? service.subscription;
  const next: RuleResult = {
    ...result,
    serviceKey: result.serviceKey ?? service.key,
    manageUrl: service.manageUrl,
    isSubscription: subscription,
  };
  if (subscription) {
    const cycle = findCycle(text) ?? service.defaultCycle;
    next.cycle = cycle;
    if (!next.nextChargeDate) next.nextChargeDate = addCycle(next.chargedAt, cycle);
  }
  return next;
}

export interface ServiceRuleOptions {
  id: string;
  serviceKey: string;
  /** Says the text is this service's own receipt (not just a mention of it). */
  detect: RegExp;
  /** Extra signal that must also be present, for example "receipt" or "membership". */
  receiptWords?: RegExp;
  order?: DateOrder;
  /** Whether this receipt is a subscription. Defaults to the service's setting. */
  isSubscription?: (text: string) => boolean;
  /** A more specific name, for example the app bought on Google Play. */
  itemName?: (text: string) => string | null;
}

const RECEIPT_WORDS =
  /receipt|invoice|membership|subscription|your plan|billing|payment|order|renew|charged|thank(?:s| you)/i;

/** A rule for a service's own receipt email. */
export function serviceRule(options: ServiceRuleOptions): ReceiptRule {
  const service = getKnownService(options.serviceKey);
  if (!service) throw new Error(`Unknown service: ${options.serviceKey}`);
  return {
    id: options.id,
    kind: 'service',
    matches: (text) => options.detect.test(text) && (options.receiptWords ?? RECEIPT_WORDS).test(text),
    parse(text: string, context: RuleContext) {
      const money = findAmount(text, TOTAL_LABELS);
      if (!money) return null;
      const order = options.order ?? 'mdy';
      const nextMatch = findLabelledDate(text, NEXT_DATE_LABELS, order);
      const chargedAt =
        findChargeDate(text, { order, labels: CHARGE_DATE_LABELS, exclude: nextMatch }) ?? context.receivedOn;
      const item = options.itemName?.(text) ?? null;
      const base: RuleResult = {
        merchant: item ?? service.name,
        amountMinor: money.amountMinor,
        currency: money.currency,
        chargedAt,
        ...cardFields(text),
      };
      if (item) base.serviceKey = `${service.key}:${merchantKey(item).slice(2)}`;
      if (nextMatch && nextMatch.date > chargedAt) base.nextChargeDate = nextMatch.date;
      const subscription = options.isSubscription ? options.isSubscription(text) : service.subscription;
      const result = withService(base, service, text, { subscription });
      if (!subscription) {
        delete result.cycle;
        delete result.nextChargeDate;
      }
      return result;
    },
  };
}

export interface BankRuleOptions {
  id: string;
  /** The bank's name as it appears in its alerts. */
  bank: RegExp;
  order?: DateOrder;
  /** Words before the merchant name. "at" by default; some banks write "to" or "Merchant:". */
  merchantLeads?: readonly RegExp[];
}

/** A card was used: the phrases charge alerts use. */
const CHARGE_PHRASES =
  /was used|has been used|purchase of|transaction of|payment of|was charged|has been charged|charged to|charged (?:php|usd|₱|\$)|you(?:'ve| have) (?:made|paid)|you paid|successful(?:ly)? (?:purchase|payment)|purchase:|transaction:/i;

const OTP_KINDS =
  'otp|one[- ]time (?:pin|password|passcode|code)|verification code|authentication code|security code|activation code';

/**
 * Safety notes banks add to charge alerts ("Never share your OTP", "BDO will never ask for your
 * PIN", "Not you? Call us"). They are not about this charge, so they are left out before the
 * text is classified or read.
 */
export const SAFETY_NOTE =
  /\b(?:never (?:share|give|disclose|ask|call|text|send|request)|(?:do not|don't|dont) (?:share|give|disclose|reply|send)|will never|beware|scams?|phishing|fraud(?:ulent)?|not you|unauthori[sz]ed|did not make|didn't make|report (?:it|this)|keep your (?:otp|pin|password))\b/i;

/** "Available balance is PHP 5,000.00": a balance line. */
const BALANCE_LINE =
  /\b(?:(?:available|outstanding|current|statement|account|ending|remaining) balance (?:is|as of|was)|your balance (?:is|as of)|(?:available|remaining) bal(?:ance)?[:.])/i;

/**
 * Splits a text into sentences and lines without a regex (linear, nothing to backtrack). A
 * sentence ends at a line break or at . ! ? followed by a space or the end, so "279.00" and
 * "NETFLIX.COM" stay whole. Joining the parts gives back the text exactly.
 */
function sentences(text: string): string[] {
  const parts: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    const end = ch === '\n' || ((ch === '.' || ch === '!' || ch === '?') && (next === undefined || /\s/.test(next)));
    if (end) {
      parts.push(text.slice(start, i + 1));
      start = i + 1;
    }
  }
  if (start < text.length) parts.push(text.slice(start));
  return parts;
}

/**
 * One sentence without its safety note (review R1). A sentence with no charge in it and a
 * safety note ("Never share your OTP.") goes whole. A sentence with a charge is never dropped:
 * it is cut where a safety note starts after the charge ("…at NETFLIX.COM, not you? Call us",
 * "…12/20 Never share your OTP" with no full stop), so the charge stays readable. A note
 * before the charge ("Fraud alert: your card was charged…") leaves the sentence whole.
 */
function cutSafetyNote(part: string): string {
  const charge = CHARGE_PHRASES.exec(part);
  if (!charge) return SAFETY_NOTE.test(part) ? '' : part;
  const after = part.slice(charge.index);
  const note = SAFETY_NOTE.exec(after);
  return note ? part.slice(0, charge.index + note.index) : part;
}

/** The text without its safety notes. */
export function withoutSafetyNotes(text: string): string {
  return sentences(text).map(cutSafetyNote).join('');
}

/**
 * The part of a charge alert to read the charge from: no safety notes, and no balance line
 * after the charge ("Available balance is PHP …"), so its amount is never taken for the charge.
 */
export function chargeText(text: string): string {
  return sentences(text)
    .map(cutSafetyNote)
    .filter((part) => !(BALANCE_LINE.test(part) && !CHARGE_PHRASES.test(part)))
    .join('');
}

/**
 * Bank messages that name an amount or a merchant but are not a card charge (Bank SMS AC5):
 * one-time PINs (an OTP text often names the purchase it is for), payments and credits
 * received, statement alerts, promotions, and declined or reversed transactions. Balance lines
 * are handled apart (`isNonChargeAlert`). Literal alternations and bounded gaps only: each test
 * is linear in the text length.
 */
const NOT_A_CHARGE: readonly RegExp[] = [
  // One-time PINs, only with the code itself: "Your OTP is 219384", "735102 is your one-time PIN",
  // "Your OTP for the purchase of PHP 549.00 at NETFLIX.COM is 482913".
  new RegExp(`\\b(?:${OTP_KINDS})(?: \\(otp\\))?(?: is|:)? ?\\d{4,8}\\b`, 'i'),
  new RegExp(`\\b\\d{4,8} is your (?:${OTP_KINDS})\\b`, 'i'),
  new RegExp(`\\b(?:${OTP_KINDS})\\b[^\\n]{0,80} is:? ?\\d{4,8}\\b`, 'i'),
  // Payments, deposits and transfers received.
  /\b(?:received your (?:payment|remittance)|payment (?:was |has been )?(?:received|posted|credited)|thank you for (?:your|the) payment|(?:has|have) been credited|credited to your|deposit(?:ed)? to your|you(?:'ve| have) received|incoming (?:fund )?transfer)\b/i,
  // "Payment of PHP 1,000.00 has been received": a bounded gap, no nested quantifier.
  /\bpayment of\b[^\n]{0,60}\b(?:was|has been) (?:received|posted|credited)\b/i,
  // Statement alerts.
  /\b(?:statement of account|minimum (?:amount|payment) due|payment due date|total amount due)\b/i,
  // Promotions.
  /\b(?:promo|promotion|get up to|cash ?back|rewards? points|raffle|exclusive offer|limited time|special offer|apply now|sign up now|per dti|dti fair trade)\b|% off\b/i,
  // Declined, failed or reversed.
  /\b(?:declined|not (?:been )?approved|unsuccessful|failed|reversed|reversal|refunded|refund of|cancelled transaction)\b/i,
];

/**
 * Whether a bank text is one of the non-charge kinds above, so no charge is read from it. Safety
 * notes are left out first ("Never share your OTP" is not an OTP). A balance line counts only
 * when no charge comes before it: "…was charged PHP 279.00 at SAMPLE CAFE. Available balance is
 * PHP 5,000.00" is a charge; "Your available balance is PHP 45,210.00" is not.
 */
export function isNonChargeAlert(text: string): boolean {
  const body = withoutSafetyNotes(text);
  if (NOT_A_CHARGE.some((pattern) => pattern.test(body))) return true;
  const balance = BALANCE_LINE.exec(body);
  return balance !== null && !CHARGE_PHRASES.test(body.slice(0, balance.index));
}

/** A rule for a bank's card charge alert (SMS or email text). */
export function bankRule(options: BankRuleOptions): ReceiptRule {
  const leads = options.merchantLeads ?? [/\bat\b/i];
  return {
    id: options.id,
    kind: 'bank',
    matches: (text) => options.bank.test(text) && CHARGE_PHRASES.test(text) && !isNonChargeAlert(text),
    parse(fullText: string, context: RuleContext) {
      const text = chargeText(fullText);
      const money = findAmount(text, ALERT_AMOUNT_LABELS);
      if (!money) return null;
      let merchant: string | null = null;
      for (const lead of leads) {
        merchant = findMerchantAfter(text, lead);
        if (merchant) break;
      }
      if (!merchant) return null;
      const chargedAt = findChargeDate(text, { order: options.order ?? 'mdy', exclude: null }) ?? context.receivedOn;
      const base: RuleResult = {
        merchant,
        serviceKey: merchantKey(merchant),
        amountMinor: money.amountMinor,
        currency: money.currency,
        chargedAt,
        isSubscription: false,
        ...cardFields(text),
      };
      const service = findKnownService(merchant);
      if (!service) return base;
      return withService({ ...base, merchant: service.name, serviceKey: service.key }, service, text);
    },
  };
}
