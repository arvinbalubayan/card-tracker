import type { ReminderLog } from '../../api/db';
import type { ReminderChannelCopy, ReminderRequest, ScheduledNotification } from '../../api/notifications/reminders';
import { CHANNEL } from './copy';
import {
  effectiveLeadDays,
  planReminders,
  reminderKindOf,
  type PlannedReminder,
  type PlannerCard,
  type PlannerSubscription,
  type ReminderPlan,
  type ReminderSettings,
} from './planner';

/**
 * The thin layer over the planner (AC9): compares what should be scheduled with what is, then
 * cancels what is no longer wanted (or has changed) and schedules what is missing. Only
 * notifications with a reminder identifier prefix are touched, so the charge alert is never
 * affected.
 *
 * What has been delivered comes from the log (expo-notifications drops a request once it
 * fires, so it can't be read back):
 * - A reminder still scheduled is authoritative, even after its time: Android's inexact alarms
 *   can arrive well after it (an hour, or more). It is kept while its subscription or card still
 *   wants that occurrence, and never replaced by a catch-up (B1), for up to 2 hours; after that
 *   it is taken as stuck, cancelled and caught up (R1).
 * - Once its time has passed, it is no longer scheduled, it came due after the last restart
 *   cut-off, and after notifications were last allowed (R3), it is settled: delivered, never
 *   caught up.
 * - One whose time passed before the last restart and that never settled was missed while the
 *   phone was off (expo-notifications drops a past trigger at boot), so it is caught up (B2). The
 *   trade-off: one that fired just before a restart, with the app not opened in between, shows
 *   once more.
 * - While notifications aren't allowed nothing settles, so reminders catch up once they are (N3).
 */
export interface ReconcileDeps {
  listScheduled: () => Promise<ScheduledNotification[]>;
  schedule: (request: ReminderRequest) => Promise<void>;
  cancel: (identifier: string) => Promise<void>;
  ensureChannel: (copy: ReminderChannelCopy) => Promise<void>;
}

export interface ReconcileInput {
  subscriptions: readonly PlannerSubscription[];
  cards: readonly PlannerCard[];
  settings: ReminderSettings;
  /** What earlier reconciles scheduled. */
  log: ReminderLog;
  now: Date;
  /**
   * The restart cut-off (epoch ms): the later of the boot time and when the scheduled
   * notifications were put back after it. Null when unknown (nothing counts as missed).
   */
  bootTime: number | null;
  /** Whether notifications can show. While they can't, nothing is logged as delivered. */
  notificationsAllowed: boolean;
  /** Since when notifications have been allowed, as stored by the last reconcile (R3). */
  allowedSince: number | null;
  limit?: number;
}

export interface ReconcileResult {
  plan: ReminderPlan;
  /** The log to store. */
  log: ReminderLog;
  cancelled: string[];
  scheduled: string[];
  /** Reminders that couldn't be scheduled this time (tried again on the next reconcile). */
  failed: string[];
  /** Due but not yet delivered, left scheduled (B1). */
  inFlight: string[];
  /** To store: since when notifications have been allowed, or null while they aren't. */
  allowedSince: number | null;
}

/** How long a reminder may stay scheduled past its time before it counts as stuck (R1). */
export const IN_FLIGHT_MAX_MS = 2 * 60 * 60 * 1000;

/** Log entries are kept this long after their time, well past any renewal they were for. */
export const FIRED_KEEP_MS = 45 * 24 * 60 * 60 * 1000;

function same(existing: ScheduledNotification, wanted: PlannedReminder): boolean {
  return existing.title === wanted.title && existing.body === wanted.body && existing.fireAt === wanted.fireAt;
}

/** "renewal:<id>:2027-01-17" → "renewal:<id>" (ids have no colon). */
export function identifierOf(occurrence: string): string {
  return occurrence.slice(0, occurrence.lastIndexOf(':'));
}

/** Whether the subscription or card an occurrence is for still wants exactly that occurrence. */
function stillWanted(occurrence: string, input: ReconcileInput): boolean {
  const identifier = identifierOf(occurrence);
  const tail = occurrence.slice(identifier.length + 1);
  const kind = reminderKindOf(identifier);
  const id = kind ? identifier.slice(identifier.indexOf(':') + 1) : '';
  if (kind === 'renewal') {
    const sub = input.subscriptions.find((s) => s.id === id);
    return (
      !!sub && sub.status === 'active' && sub.nextChargeDate === tail && effectiveLeadDays(sub, input.settings) > 0
    );
  }
  if (kind === 'card-early' || kind === 'card-month') {
    const card = input.cards.find((c) => c.id === id);
    return (
      !!card &&
      input.settings.expiryLeadDays > 0 &&
      `${card.expYear}-${String(card.expMonth).padStart(2, '0')}` === tail
    );
  }
  return false;
}

/**
 * Whether a past reminder that is no longer scheduled can be taken as delivered: it came due
 * after the restart cut-off and while notifications were allowed.
 */
export function canSettle(at: number, bootTime: number | null, allowedSince: number | null): boolean {
  return allowedSince !== null && at >= allowedSince && (bootTime === null || at >= bootTime);
}

/** The occurrences that count as delivered, so the planner skips them. */
export function firedOccurrences(
  log: ReminderLog,
  now: Date,
  bootTime: number | null = null,
  allowedSince: number | null = 0,
): Set<string> {
  const at = now.getTime();
  return new Set(
    Object.entries(log)
      .filter(([, e]) => e.at <= at && (e.settled || canSettle(e.at, bootTime, allowedSince)))
      .map(([key]) => key),
  );
}

export async function reconcileReminders(input: ReconcileInput, deps: ReconcileDeps): Promise<ReconcileResult> {
  const now = input.now.getTime();
  const existing = new Map(
    (await deps.listScheduled()).filter((n) => reminderKindOf(n.identifier) !== null).map((n) => [n.identifier, n]),
  );
  const scheduledNow = (key: string, at: number) => existing.get(identifierOf(key))?.fireAt === at;
  // R3: set the first time notifications are seen allowed (after being blocked, or unknown);
  // cleared while they are blocked.
  const allowedSince = input.notificationsAllowed ? (input.allowedSince ?? now) : null;

  // Settle what has been delivered; find what is in flight.
  const log: ReminderLog = {};
  const fired = new Set<string>();
  const keep = new Set<string>();
  for (const [key, entry] of Object.entries(input.log)) {
    if (entry.at > now) continue; // Future: the plan below decides.
    if (entry.at <= now - FIRED_KEEP_MS) continue;
    if (scheduledNow(key, entry.at)) {
      // Due, still scheduled, not delivered yet (B1), and not stuck for hours (R1).
      if (stillWanted(key, input) && now - entry.at < IN_FLIGHT_MAX_MS) {
        keep.add(identifierOf(key));
        fired.add(key);
        log[key] = { at: entry.at, settled: false };
      } else {
        // Cancelled below; not delivered, so it is caught up if its renewal is still ahead.
        log[key] = { at: entry.at, settled: false };
      }
      continue;
    }
    const delivered = entry.settled || canSettle(entry.at, input.bootTime, allowedSince);
    log[key] = { at: entry.at, settled: delivered };
    // Not delivered: missed while the phone was off, or notifications weren't allowed. Left out of
    // `fired`, so the planner catches it up if its renewal is still ahead.
    if (delivered) fired.add(key);
  }

  const plan = planReminders({
    subscriptions: input.subscriptions,
    cards: input.cards,
    settings: input.settings,
    now: input.now,
    fired,
    limit: input.limit,
  });
  const wanted = new Map(plan.scheduled.filter((r) => !keep.has(r.id)).map((r) => [r.id, r]));

  const cancelled: string[] = [];
  for (const [identifier, notification] of existing) {
    if (keep.has(identifier)) continue;
    const want = wanted.get(identifier);
    if (want && same(notification, want)) continue;
    await deps.cancel(identifier);
    cancelled.push(identifier);
  }

  const toSchedule = [...wanted.values()].filter((r) => {
    const current = existing.get(r.id);
    return !current || !same(current, r);
  });
  if (toSchedule.length > 0) await deps.ensureChannel(CHANNEL);
  const scheduled: string[] = [];
  const failed: string[] = [];
  for (const reminder of toSchedule) {
    try {
      await deps.schedule({
        identifier: reminder.id,
        title: reminder.title,
        body: reminder.body,
        data: { id: reminder.data.id },
        fireAt: reminder.fireAt,
      });
      scheduled.push(reminder.id);
    } catch {
      failed.push(reminder.id);
    }
  }

  const failedIds = new Set(failed);
  for (const reminder of wanted.values()) {
    // A catch-up overwrites the missed entry's time, so it is never caught up twice.
    if (!failedIds.has(reminder.id)) log[reminder.occurrence] = { at: reminder.fireAt, settled: false };
  }
  return { plan, log, cancelled, scheduled, failed, inFlight: [...keep], allowedSince };
}
