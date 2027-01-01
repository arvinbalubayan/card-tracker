import { addDays, daysBetween, isDateOnly, makeDateOnly, toDateOnly } from '../../utils/dates';
import { NOTIFICATION } from './copy';

/**
 * The reminder planner (Insights AC6, AC7, AC8, AC9): a pure function. Subscriptions, cards,
 * the reminder settings and "now" go in; the reminders that should be scheduled come out, each
 * with its identifier, fire time, name-only title and body, and data holding only an id. The
 * reconciler (reconcile.ts) makes the expo-notifications calls.
 *
 * Times are local: a reminder fires at the reminder time on its calendar day in the device's
 * time zone (`new Date(y, m, d, hh, mm)`), so a daylight-saving change moves the clock time
 * the way the phone does (a 02:30 reminder on a spring-forward day fires at 03:30).
 */

export type ReminderKind = 'renewal' | 'card-early' | 'card-month';

/** Identifier prefixes. Charge alerts use "charge-recorded", so they never collide. */
export const REMINDER_PREFIX: Record<ReminderKind, string> = {
  renewal: 'renewal:',
  'card-early': 'card-early:',
  'card-month': 'card-month:',
};

/**
 * Android caps an app's pending alarms (500 on most phones, fewer on some), and expo-notifications
 * uses one alarm per scheduled notification. Card Tracker keeps well under that: the soonest
 * reminders are scheduled, the rest wait for a later reconcile (AC9).
 */
export const MAX_SCHEDULED_REMINDERS = 50;

/** Two card reminders this close together are one: only the 1st-of-month one (decision 2). */
export const CARD_COLLAPSE_DAYS = 3;

export interface PlannerSubscription {
  id: string;
  serviceName: string;
  status: 'active' | 'cancelled';
  nextChargeDate: string | null;
  /** Null: use the Settings default. 0: off. */
  reminderLeadDays: number | null;
}

export interface PlannerCard {
  id: string;
  expMonth: number;
  expYear: number;
}

export interface ReminderSettings {
  /** 0 (off), 1, 3, 7 or 14. */
  renewalLeadDays: number;
  /** 0 (off), 14, 30 or 60. */
  expiryLeadDays: number;
  /** "HH:mm". */
  reminderTime: string;
}

export interface PlannedReminder {
  /** The notification identifier: "renewal:<id>", "card-early:<id>" or "card-month:<id>". */
  id: string;
  kind: ReminderKind;
  /** The subscription or card id. */
  targetId: string;
  /**
   * Which occurrence this is ("renewal:<id>:2027-01-17", "card-month:<id>:2027-08"), so one
   * that has fired is never scheduled again as a catch-up.
   */
  occurrence: string;
  /** Epoch milliseconds. */
  fireAt: number;
  title: string;
  body: string;
  /** Only the id: never an amount, card detail or name (AC8). */
  data: { id: string };
}

export interface ReminderPlan {
  /** Soonest first, at most `limit`. */
  scheduled: PlannedReminder[];
  /** Wanted, but past the limit: scheduled by a later reconcile, closer to the date. */
  deferred: PlannedReminder[];
}

export interface PlannerInput {
  subscriptions: readonly PlannerSubscription[];
  cards: readonly PlannerCard[];
  settings: ReminderSettings;
  now: Date;
  /** Occurrences that have already fired (see the reconciler's log). */
  fired?: ReadonlySet<string>;
  limit?: number;
}

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "HH:mm" as hours and minutes; 09:00 when it isn't valid. */
export function parseReminderTime(value: string): { hours: number; minutes: number } {
  const match = TIME.exec(value);
  if (!match) return { hours: 9, minutes: 0 };
  return { hours: Number(match[1]), minutes: Number(match[2]) };
}

/** The epoch time of a calendar date at hh:mm in the device's time zone. */
export function localTime(date: string, time: { hours: number; minutes: number }): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1, time.hours, time.minutes, 0, 0).getTime();
}

/** The effective lead time: the subscription's own, or the default. */
export function effectiveLeadDays(subscription: Pick<PlannerSubscription, 'reminderLeadDays'>, settings: ReminderSettings): number {
  return subscription.reminderLeadDays ?? settings.renewalLeadDays;
}

/** Whether a subscription would get a renewal reminder at all (F7's automatic ask). */
export function wantsRenewalReminder(subscription: PlannerSubscription, settings: ReminderSettings): boolean {
  return (
    subscription.status === 'active' &&
    subscription.nextChargeDate !== null &&
    isDateOnly(subscription.nextChargeDate) &&
    effectiveLeadDays(subscription, settings) > 0
  );
}

function renewalReminder(
  subscription: PlannerSubscription,
  settings: ReminderSettings,
  now: Date,
  time: { hours: number; minutes: number },
): PlannedReminder | null {
  if (!wantsRenewalReminder(subscription, settings) || !subscription.nextChargeDate) return null;
  const renewal = subscription.nextChargeDate;
  const today = toDateOnly(now);
  // Renewals already past are skipped (decision 1).
  if (daysBetween(today, renewal) < 0) return null;
  const lead = effectiveLeadDays(subscription, settings);
  let fireAt = localTime(addDays(renewal, -lead), time);
  if (fireAt <= now.getTime()) {
    // Catch-up (decision 1): the planned day has passed but the renewal hasn't, so the next
    // reminder time, if it is still on or before the renewal day.
    const todayAt = localTime(today, time);
    fireAt = todayAt > now.getTime() ? todayAt : localTime(addDays(today, 1), time);
    if (daysBetween(toDateOnly(new Date(fireAt)), renewal) < 0) return null;
  }
  const days = daysBetween(toDateOnly(new Date(fireAt)), renewal);
  return {
    id: `${REMINDER_PREFIX.renewal}${subscription.id}`,
    kind: 'renewal',
    targetId: subscription.id,
    occurrence: `${REMINDER_PREFIX.renewal}${subscription.id}:${renewal}`,
    fireAt,
    title: NOTIFICATION.renewalTitle(subscription.serviceName, days),
    body: NOTIFICATION.renewalBody,
    data: { id: subscription.id },
  };
}

function cardReminders(
  card: PlannerCard,
  settings: ReminderSettings,
  now: Date,
  time: { hours: number; minutes: number },
): PlannedReminder[] {
  const lead = settings.expiryLeadDays;
  if (lead <= 0) return [];
  if (!Number.isInteger(card.expMonth) || card.expMonth < 1 || card.expMonth > 12 || !Number.isInteger(card.expYear)) {
    return [];
  }
  const first = makeDateOnly(card.expYear, card.expMonth, 1);
  const lastDay = new Date(card.expYear, card.expMonth, 0).getDate();
  const end = makeDateOnly(card.expYear, card.expMonth, lastDay);
  if (!first || !end) return [];
  const month = first.slice(0, 7);
  const earlyDate = addDays(end, -lead);
  const out: PlannedReminder[] = [];
  const make = (kind: 'card-early' | 'card-month', date: string, body: string): PlannedReminder => ({
    id: `${REMINDER_PREFIX[kind]}${card.id}`,
    kind,
    targetId: card.id,
    occurrence: `${REMINDER_PREFIX[kind]}${card.id}:${month}`,
    fireAt: localTime(date, time),
    title: NOTIFICATION.cardTitle,
    body,
    data: { id: card.id },
  });
  // Within 3 days of each other: only the 1st-of-month one (decision 2).
  if (Math.abs(daysBetween(earlyDate, first)) > CARD_COLLAPSE_DAYS) {
    out.push(make('card-early', earlyDate, NOTIFICATION.cardEarlyBody));
  }
  out.push(make('card-month', first, NOTIFICATION.cardMonthBody));
  // Card reminders have no catch-up: a past one is skipped.
  return out.filter((r) => r.fireAt > now.getTime());
}

export function planReminders(input: PlannerInput): ReminderPlan {
  const time = parseReminderTime(input.settings.reminderTime);
  const fired = input.fired ?? new Set<string>();
  const wanted: PlannedReminder[] = [];
  for (const subscription of input.subscriptions) {
    const reminder = renewalReminder(subscription, input.settings, input.now, time);
    if (reminder) wanted.push(reminder);
  }
  for (const card of input.cards) wanted.push(...cardReminders(card, input.settings, input.now, time));
  const pending = wanted
    .filter((r) => !fired.has(r.occurrence))
    .sort((a, b) => a.fireAt - b.fireAt || a.id.localeCompare(b.id));
  const limit = Math.max(0, Math.trunc(input.limit ?? MAX_SCHEDULED_REMINDERS));
  return { scheduled: pending.slice(0, limit), deferred: pending.slice(limit) };
}

/** The kind of a notification identifier, or null when it isn't a reminder (a charge alert). */
export function reminderKindOf(identifier: string): ReminderKind | null {
  for (const kind of Object.keys(REMINDER_PREFIX) as ReminderKind[]) {
    if (identifier.startsWith(REMINDER_PREFIX[kind])) return kind;
  }
  return null;
}
