import { getRepositories, type Repositories } from '../../api/db';
import { InvalidChargeError } from '../../api/db/chargesRepository';
import { isSameCharge } from '../../api/matching/dedupe';
import { nextChargeAfter, repeatCycle, YEARLY_GAP } from '../../api/matching/subscriptionDetection';
import { serviceKeyFor } from '../../api/parsing/knownServices';
import { daysBetween, isDateOnly, toDateOnly } from '../../utils/dates';
import { isAmountMinorInRange, type SubscriptionCycle } from '../../utils/money';
import type { Card } from '../cards/types';
import { attachSubscription, type ReadReceipt } from '../receipts/receiptService';
import type { Charge, ReminderLeadDays, Subscription, SubscriptionInput } from './types';
import { validateServiceName } from './validation';

/**
 * Reads and changes to subscriptions and charges outside the receipt preview: the lists, the
 * Unassigned inbox, moving and deleting charges, and the subscription forms.
 */

async function repositories(repos?: Repositories): Promise<Repositories> {
  return repos ?? getRepositories();
}

// ---------------------------------------------------------------------------------------------
// Unassigned inbox (AC16)

export type UnassignedItem =
  | { kind: 'charge'; key: string; charge: Charge; latest: string }
  | { kind: 'group'; key: string; subscription: Subscription; charges: Charge[]; latest: string };

/**
 * Charges with no card. A subscription's charges are grouped into one item, so a deleted card
 * with six Netflix charges is one decision. Newest first. The badge counts these items.
 */
export async function listUnassignedItems(repos?: Repositories): Promise<UnassignedItem[]> {
  const r = await repositories(repos);
  const charges = await r.charges.listUnassigned();
  const groups = new Map<string, Charge[]>();
  const items: UnassignedItem[] = [];
  for (const charge of charges) {
    if (charge.subscriptionId) {
      const list = groups.get(charge.subscriptionId) ?? [];
      list.push(charge);
      groups.set(charge.subscriptionId, list);
    } else {
      items.push({ kind: 'charge', key: `charge:${charge.id}`, charge, latest: charge.chargedAt });
    }
  }
  for (const [subscriptionId, list] of groups) {
    const subscription = await r.subscriptions.get(subscriptionId);
    if (!subscription) {
      for (const charge of list) items.push({ kind: 'charge', key: `charge:${charge.id}`, charge, latest: charge.chargedAt });
      continue;
    }
    const latest = list.reduce((max, c) => (c.chargedAt > max ? c.chargedAt : max), '');
    items.push({ kind: 'group', key: `group:${subscriptionId}`, subscription, charges: list, latest });
  }
  return items.sort((a, b) => b.latest.localeCompare(a.latest) || a.key.localeCompare(b.key));
}

export function unassignedItemCharges(item: UnassignedItem): Charge[] {
  return item.kind === 'charge' ? [item.charge] : item.charges;
}

/** Why an item has no card (5.9). */
export function unassignedReason(item: UnassignedItem, cards: readonly Pick<Card, 'last4'>[]): string {
  const charges = unassignedItemCharges(item);
  if (charges.some((c) => c.cardRemoved)) return 'Its card was removed.';
  const last4 = charges.find((c) => c.cardLast4)?.cardLast4;
  if (!last4) return "The receipt doesn't say which card.";
  const count = cards.filter((c) => c.last4 === last4).length;
  if (count >= 2) return `${count} of your cards end in ${last4}.`;
  if (count === 1) return `The receipt says the card ends in ${last4}.`;
  return `No card ending in ${last4}.`;
}

/**
 * Puts an inbox item on a card: its charges, and its subscription when it has one, then
 * remembers the card for the service (AC8, AC16).
 */
export async function assignItem(item: UnassignedItem, cardId: string, repos?: Repositories): Promise<void> {
  const r = await repositories(repos);
  const charges = unassignedItemCharges(item);
  await r.transaction(async () => {
    await r.charges.setCard(
      charges.map((c) => c.id),
      cardId,
    );
    if (item.kind === 'group') await r.subscriptions.setCard(item.subscription.id, cardId);
    const serviceKey = item.kind === 'group' ? item.subscription.serviceKey : item.charge.serviceKey;
    await r.assignments.set(serviceKey, cardId);
  });
}

/** Dismiss deletes the item's charges. A group's subscription stays in the list (5.9). */
export async function dismissItem(item: UnassignedItem, repos?: Repositories): Promise<number> {
  const r = await repositories(repos);
  const ids = unassignedItemCharges(item).map((c) => c.id);
  // In the queue: the charges and their fingerprints go together, or neither does.
  await r.transaction(() => r.charges.remove(ids));
  return ids.length;
}

// ---------------------------------------------------------------------------------------------
// Fixing one charge (AC22)

/**
 * Moves a charge to another card and remembers that card for the service (AC8). A charge
 * belongs to a subscription on its own card, so a charge that leaves its subscription's card
 * leaves the subscription too, and joins the service's active subscription on the new card,
 * if there is one.
 */
export async function moveCharge(charge: Charge, cardId: string, repos?: Repositories): Promise<void> {
  const r = await repositories(repos);
  await r.transaction(() => moveChargeWithin(r, charge, cardId).then(() => undefined));
}

/** The move rules, inside a transaction the caller holds. Returns the charge's subscription after the move. */
async function moveChargeWithin(r: Repositories, charge: Charge, cardId: string): Promise<string | null> {
  await r.charges.setCard([charge.id], cardId);
  let subscriptionId = charge.subscriptionId;
  if (charge.subscriptionId) {
    const subscription = await r.subscriptions.get(charge.subscriptionId);
    if (subscription && subscription.cardId !== cardId) {
      const target = await r.subscriptions.findActive(subscription.serviceKey, cardId);
      subscriptionId = target?.id ?? null;
      await r.charges.setSubscription([charge.id], subscriptionId);
    }
  } else if (charge.reviewState !== 'unconfirmed') {
    const target = await r.subscriptions.findActive(charge.serviceKey, cardId);
    if (target) {
      await r.charges.setSubscription([charge.id], target.id);
      subscriptionId = target.id;
    }
  }
  await r.assignments.set(charge.serviceKey, cardId);
  return subscriptionId;
}

// ---------------------------------------------------------------------------------------------
// Charges by hand (Insights AC4, AC5)

/** What the charge form saves. Amounts in minor units, the date as "YYYY-MM-DD". */
export interface ChargeInput {
  merchant: string;
  amountMinor: number;
  currency: string;
  chargedAt: string;
  /** Null: Unassigned. */
  cardId: string | null;
}

/** Checked again here, whatever the form did (defence in depth). Throws InvalidChargeError. */
function checkChargeInput(input: ChargeInput, today: string): void {
  if (validateServiceName(input.merchant)) throw new InvalidChargeError('merchant');
  if (!/^[A-Z]{3}$/.test(input.currency) || !isAmountMinorInRange(input.amountMinor, input.currency)) {
    throw new InvalidChargeError('amountMinor');
  }
  if (!isDateOnly(input.chargedAt) || daysBetween(today, input.chargedAt) > 0) throw new InvalidChargeError('chargedAt');
}

function manualReceipt(input: Pick<ChargeInput, 'merchant' | 'amountMinor' | 'currency' | 'chargedAt'>, serviceKey: string): ReadReceipt {
  return {
    merchant: input.merchant.trim(),
    serviceKey,
    amountMinor: input.amountMinor,
    currency: input.currency,
    chargedAt: input.chargedAt,
    source: 'rules',
    confidence: 1,
    messageId: 'manual',
  };
}

/**
 * A charge that may already be here (design 5.3.4): the same card (or both Unassigned), the
 * same merchant, amount and currency within ±2 days, confirmed or not. The form asks before
 * adding another; nothing is ever merged into it.
 */
export async function findPossibleDuplicate(input: ChargeInput, repos?: Repositories): Promise<Charge | null> {
  const r = await repositories(repos);
  const key = {
    cardId: input.cardId,
    serviceKey: serviceKeyFor(input.merchant.trim()),
    amountMinor: input.amountMinor,
    currency: input.currency,
    chargedAt: input.chargedAt,
  };
  const matches = await r.charges.listSameCharges(key);
  return matches.find((c) => isSameCharge(key, c)) ?? null;
}

export type AddChargeOutcome =
  | { kind: 'oneTime'; chargeId: string; cardId: string | null }
  /** It joined the service's active subscription on that card. */
  | { kind: 'joined'; chargeId: string; subscriptionId: string }
  /** It repeats an earlier confirmed charge, so a subscription was made (AC10 detection). */
  | { kind: 'created'; chargeId: string; subscriptionId: string; cycle: SubscriptionCycle };

/**
 * Adds a one-time charge by hand (AC4): confirmed, source "Added by hand", never merged. Then the
 * same detection a confirmed receipt gets: it joins the service's active subscription on the
 * card, or, when it repeats an earlier confirmed charge about a month or a year apart, a
 * subscription is made that the earlier charges join.
 */
export async function addCharge(
  input: ChargeInput,
  repos?: Repositories,
  today: string = toDateOnly(new Date()),
): Promise<AddChargeOutcome> {
  const r = await repositories(repos);
  checkChargeInput(input, today);
  const serviceKey = serviceKeyFor(input.merchant.trim());
  const receipt = manualReceipt(input, serviceKey);
  const result: { outcome?: AddChargeOutcome } = {};
  await r.transaction(async () => {
    let subscriptionId: string | null = null;
    let made: { kind: 'joined' } | { kind: 'created'; cycle: SubscriptionCycle } | null = null;
    const active = await r.subscriptions.findActive(serviceKey, input.cardId);
    if (active) {
      const attached = await attachSubscription(r, receipt, input.cardId, active.cycle ?? 'monthly', null, 'manual');
      subscriptionId = attached.subscriptionId;
      made = { kind: 'joined' };
    } else {
      const nearby = await r.charges.listNearby(input.cardId, serviceKey, input.chargedAt, YEARLY_GAP.max);
      const cycle = nearby.map((c) => repeatCycle(c.chargedAt, input.chargedAt)).find((c) => c !== null) ?? null;
      if (cycle) {
        const attached = await attachSubscription(r, receipt, input.cardId, cycle, null, 'manual');
        subscriptionId = attached.subscriptionId;
        made = { kind: 'created', cycle };
      }
    }
    const charge = await r.charges.insert({
      cardId: input.cardId,
      subscriptionId,
      merchant: receipt.merchant,
      serviceKey,
      amountMinor: input.amountMinor,
      currency: input.currency,
      chargedAt: input.chargedAt,
      cardBrand: null,
      cardFirst4: null,
      cardLast4: null,
      sources: ['manual'],
      smsOrigins: [],
      reviewState: 'confirmed',
    });
    if (made?.kind === 'joined' && subscriptionId) result.outcome = { kind: 'joined', chargeId: charge.id, subscriptionId };
    else if (made?.kind === 'created' && subscriptionId) {
      result.outcome = { kind: 'created', chargeId: charge.id, subscriptionId, cycle: made.cycle };
    } else result.outcome = { kind: 'oneTime', chargeId: charge.id, cardId: input.cardId };
  });
  if (!result.outcome) throw new Error('Charge not saved');
  return result.outcome;
}

export interface EditChargeOutcome {
  /** The card changed (moved with the Move rules). */
  moved: boolean;
  /** Its subscription's amount, currency or next date were updated (it is the newest charge). */
  subscriptionUpdated: boolean;
  /** Still unconfirmed: editing never confirms (AC5). */
  unconfirmed: boolean;
}

/**
 * Edit charge (AC5). The merchant, amount, currency and date change in place; the review state
 * never does. A new card follows the "Move to another card" rules (a charge never goes back to
 * Unassigned). Renaming a subscription's charge keeps it in that subscription (decision 5).
 * When the charge is (or becomes) its subscription's newest, the subscription takes its
 * amount, currency and the next charge date one cycle after it.
 */
export async function editCharge(
  chargeId: string,
  input: ChargeInput,
  repos?: Repositories,
  today: string = toDateOnly(new Date()),
): Promise<EditChargeOutcome> {
  const r = await repositories(repos);
  checkChargeInput(input, today);
  const result: { outcome?: EditChargeOutcome } = {};
  await r.transaction(async () => {
    const before = await r.charges.get(chargeId);
    if (!before) throw new InvalidChargeError('id');
    if (before.cardId !== null && input.cardId === null) throw new InvalidChargeError('cardId');
    // A subscription's charge keeps the subscription's service; a one-time charge follows its name.
    const serviceKey = before.subscriptionId ? before.serviceKey : serviceKeyFor(input.merchant.trim());
    const wasNewest = before.subscriptionId
      ? (await r.charges.listForSubscription(before.subscriptionId))[0]?.id === chargeId
      : false;
    await r.charges.update(chargeId, {
      merchant: input.merchant.trim(),
      serviceKey,
      amountMinor: input.amountMinor,
      currency: input.currency,
      chargedAt: input.chargedAt,
    });
    const moved = input.cardId !== null && input.cardId !== before.cardId;
    let subscriptionId = before.subscriptionId;
    if (moved && input.cardId) {
      const edited = await r.charges.get(chargeId);
      if (edited) subscriptionId = await moveChargeWithin(r, edited, input.cardId);
    }
    let subscriptionUpdated = false;
    if (subscriptionId) {
      subscriptionUpdated = await followNewestCharge(r, subscriptionId, chargeId, wasNewest && subscriptionId === before.subscriptionId);
    }
    // Moved out of its subscription while it was the newest: the one it left follows the charge
    // that is its newest now (N4).
    if (before.subscriptionId && subscriptionId !== before.subscriptionId && wasNewest) {
      await followNewestCharge(r, before.subscriptionId, chargeId, true);
    }
    result.outcome = { moved, subscriptionUpdated, unconfirmed: before.reviewState === 'unconfirmed' };
  });
  if (!result.outcome) throw new Error('Charge not saved');
  return result.outcome;
}

/**
 * When `chargeId` is (or, before the edit, was) the subscription's newest charge, the
 * subscription takes the newest charge's amount and currency, and its next charge one cycle
 * after it. Inside a transaction.
 */
async function followNewestCharge(
  r: Repositories,
  subscriptionId: string,
  chargeId: string,
  wasNewest: boolean,
): Promise<boolean> {
  const subscription = await r.subscriptions.get(subscriptionId);
  if (!subscription) return false;
  const charges = await r.charges.listForSubscription(subscriptionId);
  const newest = charges[0];
  if (!newest || (newest.id !== chargeId && !wasNewest)) return false;
  const cycle = subscription.cycle ?? 'monthly';
  const next = nextChargeAfter(newest.chargedAt, cycle);
  if (
    subscription.amountMinor === newest.amountMinor &&
    subscription.currency === newest.currency &&
    subscription.nextChargeDate === next
  ) {
    return false;
  }
  await r.subscriptions.applyCharge(subscriptionId, {
    amountMinor: newest.amountMinor,
    currency: newest.currency,
    cycle,
    nextChargeDate: next,
  });
  return true;
}

export interface ChargeFormData {
  charge: Charge | null;
  subscription: Subscription | null;
  /** Edit: whether this is the subscription's newest charge (the banner, 5.3.3). */
  newest: boolean;
}

/** What the edit form needs when it opens. */
export async function loadChargeForm(chargeId: string, repos?: Repositories): Promise<ChargeFormData> {
  const r = await repositories(repos);
  const charge = await r.charges.get(chargeId);
  if (!charge) return { charge: null, subscription: null, newest: false };
  const subscription = charge.subscriptionId ? await r.subscriptions.get(charge.subscriptionId) : null;
  const newest = subscription ? (await r.charges.listForSubscription(subscription.id))[0]?.id === charge.id : false;
  return { charge, subscription, newest };
}

/** For the card-change helper (5.3.3): the service's active subscription on a card, if any. */
export async function findActiveSubscription(
  serviceKey: string,
  cardId: string,
  repos?: Repositories,
): Promise<Subscription | null> {
  const r = await repositories(repos);
  return r.subscriptions.findActive(serviceKey, cardId);
}

export async function deleteCharge(chargeId: string, repos?: Repositories): Promise<void> {
  const r = await repositories(repos);
  await r.transaction(() => r.charges.remove([chargeId]));
}

// ---------------------------------------------------------------------------------------------
// Subscriptions (AC13, AC14, AC24)

export async function addSubscription(input: SubscriptionInput, repos?: Repositories): Promise<Subscription> {
  const r = await repositories(repos);
  const result: { created?: Subscription } = {};
  // In the queue, so the write never lands inside another caller's open transaction.
  await r.transaction(async () => {
    result.created = await r.subscriptions.create(input, { origin: 'manual' });
  });
  if (!result.created) throw new Error('Subscription not saved');
  return result.created;
}

/**
 * Saves the edit form. A new card is remembered for the service (AC24), and the
 * subscription's charges that have no card go with it.
 */
export async function updateSubscription(
  id: string,
  input: SubscriptionInput,
  repos?: Repositories,
): Promise<Subscription> {
  const r = await repositories(repos);
  const result: { saved?: Subscription } = {};
  await r.transaction(async () => {
    const before = await r.subscriptions.get(id);
    const saved = await r.subscriptions.update(id, input);
    result.saved = saved;
    if (before && input.cardId && before.cardId !== input.cardId) {
      await moveSubscriptionCharges(r, id, input.cardId);
      await r.assignments.set(saved.serviceKey, input.cardId);
    }
  });
  if (!result.saved) throw new Error('Subscription not saved');
  return result.saved;
}

async function moveSubscriptionCharges(r: Repositories, subscriptionId: string, cardId: string): Promise<void> {
  const charges = await r.charges.listForSubscription(subscriptionId);
  await r.charges.setCard(
    charges.filter((c) => c.cardId === null).map((c) => c.id),
    cardId,
  );
}

/** "Choose card" on an Unassigned subscription: saves at once and remembers it (AC8). */
export async function setSubscriptionCard(subscription: Subscription, cardId: string, repos?: Repositories): Promise<void> {
  const r = await repositories(repos);
  await r.transaction(async () => {
    await r.subscriptions.setCard(subscription.id, cardId);
    await moveSubscriptionCharges(r, subscription.id, cardId);
    await r.assignments.set(subscription.serviceKey, cardId);
  });
}

/** The subscription's own reminder (Insights AC12), from the detail screen. */
export async function setSubscriptionReminder(
  id: string,
  value: ReminderLeadDays | null,
  repos?: Repositories,
): Promise<void> {
  const r = await repositories(repos);
  await r.transaction(() => r.subscriptions.setReminderLeadDays(id, value));
}

/** Deletes a subscription. Its charges stay, as one-offs (AC13). */
export async function deleteSubscription(id: string, repos?: Repositories): Promise<void> {
  const r = await repositories(repos);
  await r.transaction(() => r.subscriptions.remove(id));
}

// ---------------------------------------------------------------------------------------------
// Reads for the screens

export interface SubscriptionsOverview {
  subscriptions: Subscription[];
  unassignedCount: number;
}

export async function loadOverview(repos?: Repositories): Promise<SubscriptionsOverview> {
  const r = await repositories(repos);
  const [subscriptions, items] = await Promise.all([r.subscriptions.list(), listUnassignedItems(r)]);
  return { subscriptions, unassignedCount: items.length };
}

export const RECENT_CHARGES_LIMIT = 20;

export interface CardLedger {
  subscriptions: Subscription[];
  charges: Charge[];
}

export async function loadCardLedger(cardId: string, repos?: Repositories): Promise<CardLedger> {
  const r = await repositories(repos);
  const [subscriptions, charges] = await Promise.all([
    r.subscriptions.listForCard(cardId),
    r.charges.listRecentForCard(cardId, RECENT_CHARGES_LIMIT),
  ]);
  return { subscriptions, charges };
}

export interface SubscriptionDetail {
  subscription: Subscription | null;
  charges: Charge[];
}

export async function loadSubscriptionDetail(id: string, repos?: Repositories): Promise<SubscriptionDetail> {
  const r = await repositories(repos);
  const subscription = await r.subscriptions.get(id);
  const charges = subscription ? await r.charges.listForSubscription(id) : [];
  return { subscription, charges };
}

export interface SubscriptionFormData {
  /** Every subscription, for the duplicate check. */
  existing: Subscription[];
  /** Edit only: the subscription, or null when it no longer exists. */
  subscription: Subscription | null;
  /** Edit only: its charges, for the Delete dialog. */
  chargeCount: number;
}

/** What the add or edit form needs when it opens (5.8). */
export async function loadSubscriptionForm(editId?: string, repos?: Repositories): Promise<SubscriptionFormData> {
  const r = await repositories(repos);
  const existing = await r.subscriptions.list();
  if (!editId) return { existing, subscription: null, chargeCount: 0 };
  const subscription = existing.find((s) => s.id === editId) ?? null;
  const chargeCount = subscription ? await r.charges.countForSubscription(editId) : 0;
  return { existing, subscription, chargeCount };
}

export interface CardCounts {
  subscriptions: number;
  charges: number;
}

/** How many subscriptions and charges move to Unassigned if the card is deleted (AC18). */
export async function countForCard(cardId: string, repos?: Repositories): Promise<CardCounts> {
  const r = await repositories(repos);
  const [subscriptions, charges] = await Promise.all([r.subscriptions.countForCard(cardId), r.charges.countForCard(cardId)]);
  return { subscriptions, charges };
}
