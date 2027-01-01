import { getRepositories, type Repositories } from '../../api/db';
import { matchCard, type CardMatch } from '../../api/matching/cardMatch';
import { canMergeInto, isSameCharge, type ChargeKey } from '../../api/matching/dedupe';
import {
  applyCharge,
  nextChargeAfter,
  repeatCycle,
  YEARLY_GAP,
  type SubscriptionSnapshot,
} from '../../api/matching/subscriptionDetection';
import { fingerprintText } from '../../api/parsing/fingerprint';
import { extractHints, type ReceiptHints } from '../../api/parsing/hints';
import { findKnownService, getKnownService, serviceKeyFor } from '../../api/parsing/knownServices';
import { createDefaultPipeline, type ParserPipeline } from '../../api/parsing/ParserPipeline';
import type { ParsedReceipt } from '../../api/parsing/ReceiptParser';
import { checkReceiptText, messageText } from '../../api/parsing/text';
import type { InboundMessage } from '../../api/sources/MessageSource';
import type { ChargeSource, SmsOrigin } from '../../constants/sources';
import { isSubscriptionCycle, type SubscriptionCycle } from '../../utils/money';
import type { Card } from '../cards/types';
import type { Charge, Subscription } from '../subscriptions/types';

/**
 * Reading, checking and saving a shared or pasted receipt (AC1 to AC10).
 *
 * The text is only a local value inside `readReceipt`: it is parsed, fingerprinted and then
 * dropped. What comes out (and what the preview session keeps) is the parsed fields and the
 * HMAC-SHA-256 fingerprint. The text is never logged, stored, put in Redux or in navigation params.
 */

/** A receipt the rules could read, with the fields Card Tracker relies on filled in. */
export interface ReadReceipt extends ParsedReceipt {
  serviceKey: string;
}

export type ReadOutcome =
  | { kind: 'empty' }
  | { kind: 'tooLong' }
  | { kind: 'unreadable'; fingerprint: string; hints: ReceiptHints }
  | { kind: 'parsed'; fingerprint: string; receipt: ReadReceipt };

export async function readReceipt(
  message: InboundMessage,
  pipeline: ParserPipeline = createDefaultPipeline(),
  repos?: Repositories,
): Promise<ReadOutcome> {
  if (message.tooLong) return { kind: 'tooLong' };
  const text = messageText(message);
  const check = checkReceiptText(text);
  if (check === 'empty') return { kind: 'empty' };
  if (check === 'tooLong') return { kind: 'tooLong' };
  const r = repos ?? (await getRepositories());
  const key = await r.settings.fingerprintKey();
  const [fingerprint, parsed] = await Promise.all([fingerprintText(text, key), pipeline.parse(message)]);
  if (!parsed) return { kind: 'unreadable', fingerprint, hints: extractHints(text) };
  return { kind: 'parsed', fingerprint, receipt: { ...parsed, serviceKey: parsed.serviceKey ?? serviceKeyFor(parsed.merchant) } };
}

/** The cycle a parsed receipt names, if it is one the app tracks. */
export function receiptCycle(receipt: ParsedReceipt): SubscriptionCycle | null {
  return isSubscriptionCycle(receipt.cycle) ? receipt.cycle : null;
}

/** Whether a receipt looks like a subscription: it says so, or it repeats an earlier charge (AC10). */
export function detectedSubscription(receipt: ParsedReceipt, repeat: CardOutlook['repeat']): boolean {
  return receipt.isSubscription === true || repeat !== null;
}

/** The cycle used when the user hasn't picked one: the receipt's, the repeat's, or monthly. */
export function defaultCycle(receipt: ParsedReceipt, repeat: CardOutlook['repeat']): SubscriptionCycle {
  return receiptCycle(receipt) ?? repeat?.cycle ?? 'monthly';
}

/** The next charge for a cycle: the receipt's own date when it names that cycle, else the date plus the cycle. */
export function receiptNextChargeDate(receipt: ParsedReceipt, cycle: SubscriptionCycle): string {
  return cycle === receiptCycle(receipt) && receipt.nextChargeDate && receipt.nextChargeDate > receipt.chargedAt
    ? receipt.nextChargeDate
    : nextChargeAfter(receipt.chargedAt, cycle);
}

export interface DuplicateInfo {
  /** The charge saved from this text before, if it is still there. */
  charge: Charge | null;
}

/** First look, before the preview shows: an exact duplicate, and the card match (AC7, AC9). */
export interface ReceiptAnalysis {
  duplicate: DuplicateInfo | null;
  match: CardMatch;
}

export async function analyseReceipt(
  receipt: ReadReceipt,
  fingerprint: string,
  cards: readonly Card[],
  repos?: Repositories,
): Promise<ReceiptAnalysis> {
  const r = repos ?? (await getRepositories());
  const saved = await r.charges.findFingerprint(fingerprint);
  const duplicate = saved ? { charge: saved.chargeId ? await r.charges.get(saved.chargeId) : null } : null;
  const remembered = receipt.cardLast4 ? null : await r.assignments.get(receipt.serviceKey);
  const match = matchCard(
    { last4: receipt.cardLast4, first4: receipt.cardFirst4, brand: receipt.cardBrand },
    cards,
    remembered,
  );
  return { duplicate, match };
}

/** What saving on a given card would do: merge into a charge, or repeat an earlier one (AC9, AC10). */
export interface CardOutlook {
  mergeWith: Charge | null;
  repeat: { cycle: SubscriptionCycle; previous: Charge } | null;
  /** Whether the service already has an active subscription on this card. */
  hasSubscription: boolean;
  /** What saving as a subscription starts from: see `plannedSubscription` (R7). */
  plan: SubscriptionPlanInputs;
}

/**
 * What a save as a subscription folds the new charge into: the active subscription on the card
 * (with its newest charge), or, when there is none, the earlier one-off charges that join the
 * new subscription (AC10).
 */
export interface SubscriptionPlanInputs {
  existing: { subscription: Subscription; snapshot: SubscriptionSnapshot } | null;
  earlier: Charge[];
}

const EMPTY_SNAPSHOT: SubscriptionSnapshot = {
  amountMinor: null,
  currency: null,
  cycle: null,
  nextChargeDate: null,
  latestChargeAt: null,
};

async function loadPlanInputs(r: Repositories, receipt: ReadReceipt, cardId: string | null): Promise<SubscriptionPlanInputs> {
  const subscription = await r.subscriptions.findActive(receipt.serviceKey, cardId);
  if (subscription) {
    const charges = await r.charges.listForSubscription(subscription.id);
    const snapshot: SubscriptionSnapshot = {
      amountMinor: subscription.amountMinor,
      currency: subscription.currency,
      cycle: subscription.cycle,
      nextChargeDate: subscription.nextChargeDate,
      latestChargeAt: charges[0]?.chargedAt ?? null,
    };
    return { existing: { subscription, snapshot }, earlier: [] };
  }
  const nearby = await r.charges.listNearby(cardId, receipt.serviceKey, receipt.chargedAt, YEARLY_GAP.max);
  const earlier = nearby.filter((c) => c.subscriptionId === null && repeatCycle(c.chargedAt, receipt.chargedAt));
  return { existing: null, earlier };
}

/**
 * The subscription's amount, currency and next charge after saving this receipt: the newest of
 * the existing subscription's charges (or the earlier one-offs that join it) and this one wins,
 * so an older text pasted after a newer one doesn't set a past date or an old amount. The save
 * and the preview both use this, so the preview shows the date the save will store (R7).
 */
export function plannedSubscription(
  receipt: ReadReceipt,
  plan: SubscriptionPlanInputs,
  cycle: SubscriptionCycle,
  nextChargeDate: string | null,
): SubscriptionSnapshot {
  const charge = {
    amountMinor: receipt.amountMinor,
    currency: receipt.currency,
    chargedAt: receipt.chargedAt,
    cycle,
    nextChargeDate,
  };
  if (plan.existing) return applyCharge(plan.existing.snapshot, charge);
  let snapshot = applyCharge(EMPTY_SNAPSHOT, charge);
  for (const c of plan.earlier) {
    snapshot = applyCharge(snapshot, { amountMinor: c.amountMinor, currency: c.currency, chargedAt: c.chargedAt, cycle });
  }
  return snapshot;
}

/** Where a new charge comes from, for the merge rule (`canMergeInto`). Share and paste by default. */
export interface MergeSource {
  source: ChargeSource;
  smsOrigin?: SmsOrigin;
}

/**
 * The saved charge a new one merges into, if any (AC9; review S4). A share or paste takes the
 * nearest match; a bank text skips SMS charges it must stay apart from.
 */
async function findMergeTarget(r: Repositories, key: ChargeKey, from?: MergeSource): Promise<Charge | null> {
  if (!from || from.source !== 'sms-notification') {
    const same = await r.charges.findSameCharge(key);
    return same && isSameCharge(key, same) ? same : null;
  }
  const candidates = await r.charges.listSameCharges(key);
  return candidates.find((c) => isSameCharge(key, c) && canMergeInto(c, from.source, from.smsOrigin)) ?? null;
}

export async function outlookForCard(
  receipt: ReadReceipt,
  cardId: string | null,
  repos?: Repositories,
  from?: MergeSource,
): Promise<CardOutlook> {
  const r = repos ?? (await getRepositories());
  const key = { cardId, serviceKey: receipt.serviceKey, amountMinor: receipt.amountMinor, currency: receipt.currency, chargedAt: receipt.chargedAt };
  const mergeWith = await findMergeTarget(r, key, from);
  let repeat: CardOutlook['repeat'] = null;
  if (!mergeWith) {
    const nearby = await r.charges.listNearby(cardId, receipt.serviceKey, receipt.chargedAt, YEARLY_GAP.max);
    for (const previous of nearby) {
      const cycle = repeatCycle(previous.chargedAt, receipt.chargedAt);
      if (cycle) {
        repeat = { cycle, previous };
        break;
      }
    }
  }
  const plan = await loadPlanInputs(r, receipt, cardId);
  return { mergeWith, repeat, hasSubscription: plan.existing !== null, plan };
}

export interface SaveChoices {
  cardId: string | null;
  /** The user picked the card (Change card), so it is remembered for the service (AC8). */
  cardChosen: boolean;
  isSubscription: boolean;
  cycle: SubscriptionCycle;
  /** The next charge the receipt itself gives (or its date plus the cycle); see `plannedSubscription`. */
  nextChargeDate: string | null;
  /** For a bank text read by Bank SMS: the kind of app that posted it (review S4). */
  smsOrigin?: SmsOrigin;
}

/** A save that was called off before it wrote anything (Bank SMS paused or timed out, review B3). */
export class SaveCancelledError extends Error {
  constructor() {
    super('The save was called off.');
    this.name = 'SaveCancelledError';
  }
}

export type SaveOutcome =
  | { kind: 'duplicate' }
  /** `confirmed`: the new copy confirmed a charge that was unconfirmed (AC19). */
  | { kind: 'merged'; chargeId: string; confirmed?: boolean }
  | { kind: 'subscriptionCreated'; subscriptionId: string; cardId: string | null }
  | { kind: 'subscriptionUpdated'; subscriptionId: string; nextChargeDate: string | null }
  | { kind: 'oneTime'; chargeId: string; cardId: string | null };

/**
 * Whether a charge from this source is saved unconfirmed (AC19): a text read from a Messages
 * app. A bank's SMS sender ID can be faked, so such a charge is never part of a subscription
 * until something else confirms it. A bank-app alert, a share and a paste are confirmed.
 */
export function savesUnconfirmed(source: ChargeSource, smsOrigin?: SmsOrigin): boolean {
  return source === 'sms-notification' && smsOrigin !== 'bank-app';
}

/**
 * Puts a confirmed charge's receipt on a subscription (AC10): the active one for the service on
 * the card (updated with `plannedSubscription`), or a new one that the earlier one-off charges
 * join. Inside a transaction. Returns the subscription and what happened. Also used for a
 * charge added by hand (Insights AC4), with `origin` 'manual'.
 */
export async function attachSubscription(
  r: Repositories,
  receipt: ReadReceipt,
  cardId: string | null,
  cycle: SubscriptionCycle,
  nextChargeDate: string | null,
  origin: 'receipt' | 'manual' = 'receipt',
): Promise<Extract<SaveOutcome, { kind: 'subscriptionCreated' | 'subscriptionUpdated' }>> {
  const plan = await loadPlanInputs(r, receipt, cardId);
  const after = plannedSubscription(receipt, plan, cycle, nextChargeDate);
  if (plan.existing) {
    const { subscription: existing, snapshot: before } = plan.existing;
    if (after !== before && after.nextChargeDate && after.cycle && after.amountMinor !== null && after.currency) {
      await r.subscriptions.applyCharge(existing.id, {
        amountMinor: after.amountMinor,
        currency: after.currency,
        cycle: after.cycle,
        nextChargeDate: after.nextChargeDate,
      });
    }
    return { kind: 'subscriptionUpdated', subscriptionId: existing.id, nextChargeDate: after.nextChargeDate };
  }
  // A repeat (AC10): the earlier one-off charges from this merchant join the subscription.
  const created = await r.subscriptions.create(
    {
      cardId,
      serviceName: receipt.merchant.slice(0, 40),
      amountMinor: after.amountMinor ?? receipt.amountMinor,
      currency: after.currency ?? receipt.currency,
      cycle,
      nextChargeDate: after.nextChargeDate ?? nextChargeAfter(receipt.chargedAt, cycle),
      manageUrl: receipt.manageUrl ?? null,
      status: 'active',
    },
    { serviceKey: receipt.serviceKey, origin },
  );
  await r.charges.setSubscription(
    plan.earlier.map((c) => c.id),
    created.id,
  );
  return { kind: 'subscriptionCreated', subscriptionId: created.id, cardId };
}

/**
 * Confirms an unconfirmed charge, then runs subscription detection as if it had just been saved
 * confirmed (AC19): a known subscription service, or a repeat of an earlier confirmed charge,
 * puts it on its subscription. `choices` are the caller's when a preview or a save is
 * confirming it. Inside a transaction.
 */
async function confirmAndLink(
  r: Repositories,
  charge: Charge,
  receipt: ReadReceipt,
  choices?: Pick<SaveChoices, 'isSubscription' | 'cycle' | 'nextChargeDate'>,
): Promise<void> {
  await r.charges.confirm(charge.id);
  if (charge.subscriptionId) return;
  // The saved charge's own fields: the confirming copy may be dated a day apart.
  const at: ReadReceipt = {
    ...receipt,
    serviceKey: charge.serviceKey,
    amountMinor: charge.amountMinor,
    currency: charge.currency,
    chargedAt: charge.chargedAt,
  };
  let repeat: CardOutlook['repeat'] = null;
  const nearby = await r.charges.listNearby(charge.cardId, charge.serviceKey, charge.chargedAt, YEARLY_GAP.max);
  for (const previous of nearby) {
    if (previous.id === charge.id) continue;
    const cycle = repeatCycle(previous.chargedAt, at.chargedAt);
    if (cycle) {
      repeat = { cycle, previous };
      break;
    }
  }
  const chosen = choices?.isSubscription === true;
  if (!chosen && !detectedSubscription(at, repeat)) return;
  const cycle = chosen && choices ? choices.cycle : defaultCycle(at, repeat);
  const next = chosen && choices?.nextChargeDate ? choices.nextChargeDate : receiptNextChargeDate(at, cycle);
  const attached = await attachSubscription(r, at, charge.cardId, cycle, next);
  await r.charges.setSubscription([charge.id], attached.subscriptionId);
}

/** Saves the parsed fields and the fingerprint, in one transaction (AC6, AC9, AC10, AC19). */
export async function saveReceipt(
  receipt: ReadReceipt,
  fingerprint: string,
  source: ChargeSource,
  choices: SaveChoices,
  repos?: Repositories,
  options: { proceed?: () => boolean } = {},
): Promise<SaveOutcome> {
  const r = repos ?? (await getRepositories());
  let outcome: SaveOutcome = { kind: 'duplicate' };
  await r.transaction(async () => {
    // Checked once the transaction has its turn: nothing is written after a pause or timeout.
    if (options.proceed && !options.proceed()) throw new SaveCancelledError();
    if (await r.charges.findFingerprint(fingerprint)) {
      outcome = { kind: 'duplicate' };
      return;
    }
    if (choices.cardChosen && choices.cardId) await r.assignments.set(receipt.serviceKey, choices.cardId);

    const unconfirmed = savesUnconfirmed(source, choices.smsOrigin);
    const key = {
      cardId: choices.cardId,
      serviceKey: receipt.serviceKey,
      amountMinor: receipt.amountMinor,
      currency: receipt.currency,
      chargedAt: receipt.chargedAt,
    };
    const same = await findMergeTarget(r, key, { source, smsOrigin: choices.smsOrigin });
    if (same) {
      await r.charges.addSource(same.id, source, choices.smsOrigin);
      await r.charges.addFingerprint(fingerprint, same.id);
      // A bank-app alert, or a shared or pasted copy, confirms a charge read from Messages (AC19).
      const confirms = same.reviewState === 'unconfirmed' && !unconfirmed;
      if (confirms) await confirmAndLink(r, same, receipt, choices);
      outcome = { kind: 'merged', chargeId: same.id, confirmed: confirms };
      return;
    }

    // Unconfirmed (AC19): a one-off only, never a new or updated subscription.
    const isSubscription = choices.isSubscription && !unconfirmed;
    let subscriptionId: string | null = null;
    if (isSubscription) {
      const attached = await attachSubscription(r, receipt, choices.cardId, choices.cycle, choices.nextChargeDate);
      subscriptionId = attached.subscriptionId;
      outcome = attached;
    }

    const charge = await r.charges.insert({
      cardId: choices.cardId,
      subscriptionId,
      merchant: receipt.merchant,
      serviceKey: receipt.serviceKey,
      amountMinor: receipt.amountMinor,
      currency: receipt.currency,
      chargedAt: receipt.chargedAt,
      cardBrand: receipt.cardBrand ?? null,
      cardFirst4: receipt.cardFirst4 ?? null,
      cardLast4: receipt.cardLast4 ?? null,
      sources: [source],
      smsOrigins: source === 'sms-notification' && choices.smsOrigin ? [choices.smsOrigin] : [],
      reviewState: unconfirmed ? 'unconfirmed' : 'confirmed',
    });
    await r.charges.addFingerprint(fingerprint, charge.id);
    if (!isSubscription) outcome = { kind: 'oneTime', chargeId: charge.id, cardId: choices.cardId };
  });
  return outcome;
}

/**
 * "Confirm" in a charge's actions (AC19): the user checked it. Detection then runs from what
 * was saved: a known subscription service, or a repeat of an earlier confirmed charge.
 */
export async function confirmCharge(chargeId: string, repos?: Repositories): Promise<void> {
  const r = repos ?? (await getRepositories());
  await r.transaction(async () => {
    const charge = await r.charges.get(chargeId);
    if (!charge || charge.reviewState !== 'unconfirmed') return;
    const service = getKnownService(charge.serviceKey) ?? findKnownService(charge.merchant);
    const receipt: ReadReceipt = {
      merchant: charge.merchant,
      serviceKey: charge.serviceKey,
      amountMinor: charge.amountMinor,
      currency: charge.currency,
      chargedAt: charge.chargedAt,
      isSubscription: service?.subscription === true,
      cycle: service?.subscription ? service.defaultCycle : undefined,
      manageUrl: service?.manageUrl,
      source: 'rules',
      confidence: 1,
      messageId: charge.id,
    };
    await confirmAndLink(r, charge, receipt);
  });
}

/**
 * What saving would do with no one to ask (Bank SMS): the matched (or remembered) card, never a
 * "chosen" one, and the same subscription defaults the preview starts with.
 */
export function defaultSaveChoices(receipt: ReadReceipt, cardId: string | null, outlook: CardOutlook): SaveChoices {
  const isSubscription = detectedSubscription(receipt, outlook.repeat);
  const cycle = defaultCycle(receipt, outlook.repeat);
  return {
    cardId,
    cardChosen: false,
    isSubscription,
    cycle,
    nextChargeDate: isSubscription ? receiptNextChargeDate(receipt, cycle) : null,
  };
}

export type RecordOutcome =
  /** Not a charge the rules can read (an OTP, a balance alert, a promo...): nothing was saved. */
  | { kind: 'notCharge' }
  /** This text was saved before (a re-post or an update of the same notification). */
  | { kind: 'duplicate' }
  /** Called off before anything was written (`proceed` said stop). */
  | { kind: 'cancelled' }
  | { kind: 'saved'; outcome: Exclude<SaveOutcome, { kind: 'duplicate' }> };

/**
 * Reads and saves a message with no preview (Bank SMS, AC6, AC7): the same read, card match,
 * remembered card, ±2-day merge, subscription detection and fingerprint as a shared receipt.
 * The text is only a local value in `readReceipt`; nothing of it is kept.
 */
export async function recordReceipt(
  message: InboundMessage,
  source: ChargeSource,
  options: {
    pipeline: ParserPipeline;
    repos?: Repositories;
    /** For Bank SMS: the kind of app that posted the text (review S4). */
    smsOrigin?: SmsOrigin;
    /** Asked before the write; false calls the save off (review B3). */
    proceed?: () => boolean;
  },
): Promise<RecordOutcome> {
  const r = options.repos ?? (await getRepositories());
  const read = await readReceipt(message, options.pipeline, r);
  if (read.kind !== 'parsed') return { kind: 'notCharge' };
  const cards = await r.cards.list();
  const analysis = await analyseReceipt(read.receipt, read.fingerprint, cards, r);
  if (analysis.duplicate) return { kind: 'duplicate' };
  const from: MergeSource = { source, smsOrigin: options.smsOrigin };
  const outlook = await outlookForCard(read.receipt, analysis.match.cardId, r, from);
  if (options.proceed && !options.proceed()) return { kind: 'cancelled' };
  let saved: SaveOutcome;
  try {
    saved = await saveReceipt(
      read.receipt,
      read.fingerprint,
      source,
      { ...defaultSaveChoices(read.receipt, analysis.match.cardId, outlook), smsOrigin: options.smsOrigin },
      r,
      { proceed: options.proceed },
    );
  } catch (error) {
    if (error instanceof SaveCancelledError) return { kind: 'cancelled' };
    throw error;
  }
  return saved.kind === 'duplicate' ? { kind: 'duplicate' } : { kind: 'saved', outcome: saved };
}
