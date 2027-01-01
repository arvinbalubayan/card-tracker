import { getExistingRepositories, type Repositories } from '../../api/db';
import {
  cancelAllScheduled,
  cancelReminder,
  deleteReminderChannel,
  dismissReminder,
  ensureReminderChannel,
  getNotificationPermission,
  listPresentedIdentifiers,
  listScheduledNotifications,
  scheduleReminder,
} from '../../api/notifications/reminders';
import { getRestartCutoffMs } from '../../api/system/bootTime';
import { reminderKindOf, type ReminderPlan } from './planner';
import { reconcileReminders, type ReconcileDeps } from './reconcile';

/**
 * When reminders are reconciled (AC9): on app start (settings loaded), after any subscription,
 * card, charge or settings change (the store listener in store/index.ts), when the app comes
 * back to the foreground, and in the background after Bank SMS saves a charge (it dispatches
 * ledgerChanged too). After a reboot expo-notifications re-registers what was scheduled; the
 * next app start reconciles the rest.
 *
 * One reconcile runs at a time; requests during one are folded into a single rerun. It opens
 * the database only with getExistingRepositories, which never creates a key or a database, and
 * never asks for the notification permission (background saves never prompt, AC10).
 */
export interface SyncDeps {
  openRepositories: () => Promise<Repositories | null>;
  reconcile: ReconcileDeps;
  now: () => Date;
  /** The restart cut-off (epoch ms): boot, or when reminders were put back after it. Null when unknown. */
  bootTime: () => number | null;
  /** Whether notifications can show (never asks). */
  notificationsAllowed: () => Promise<boolean>;
}

export const defaultSyncDeps: SyncDeps = {
  openRepositories: () => getExistingRepositories(),
  reconcile: {
    listScheduled: listScheduledNotifications,
    schedule: scheduleReminder,
    cancel: cancelReminder,
    ensureChannel: ensureReminderChannel,
  },
  now: () => new Date(),
  bootTime: getRestartCutoffMs,
  notificationsAllowed: () => getNotificationPermission().then((p) => p.granted),
};

let running: Promise<void> | null = null;
let again = false;
let paused = false;
let lastPlan: ReminderPlan | null = null;
let lastInFlight = new Set<string>();
const planListeners = new Set<() => void>();

async function syncOnce(deps: SyncDeps): Promise<void> {
  const repos = await deps.openRepositories();
  if (!repos || paused) return;
  const [settings, subscriptions, cards, log, allowedSince] = await Promise.all([
    repos.settings.getAll(),
    repos.subscriptions.list(),
    repos.cards.list(),
    repos.settings.getReminderLog(),
    repos.settings.getRemindersAllowedSince(),
  ]);
  if (paused) return;
  const notificationsAllowed = await deps.notificationsAllowed().catch(() => false);
  const result = await reconcileReminders(
    {
      subscriptions,
      cards,
      settings: {
        renewalLeadDays: settings.renewalLeadDays,
        expiryLeadDays: settings.expiryLeadDays,
        reminderTime: settings.reminderTime,
      },
      log,
      now: deps.now(),
      bootTime: deps.bootTime(),
      notificationsAllowed,
      allowedSince,
    },
    deps.reconcile,
  );
  if (paused) return;
  await repos.transaction(async () => {
    await repos.settings.setReminderLog(result.log);
    if (result.allowedSince !== allowedSince) await repos.settings.setRemindersAllowedSince(result.allowedSince);
  });
  lastPlan = result.plan;
  lastInFlight = new Set(result.inFlight);
  planListeners.forEach((listener) => listener());
}

/** Asks for a reconcile. Resolves when it (and any rerun it was folded into) is done. Never rejects. */
export function requestReminderSync(deps: SyncDeps = defaultSyncDeps): Promise<void> {
  if (paused) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  const run = (async () => {
    do {
      again = false;
      await syncOnce(deps).catch(() => undefined);
    } while (again && !paused);
  })().finally(() => {
    running = null;
  });
  running = run;
  return run;
}

/** The plan from the last reconcile (the detail screen's "Next: …" line), or null before the first. */
export function getLastReminderPlan(): ReminderPlan | null {
  return lastPlan;
}

/** Reminders due but not yet delivered at the last reconcile (identifiers, R6). */
export function getLastInFlight(): ReadonlySet<string> {
  return lastInFlight;
}

/** Called after each reconcile. Returns the unsubscribe. */
export function onReminderPlanChanged(listener: () => void): () => void {
  planListeners.add(listener);
  return () => planListeners.delete(listener);
}

/**
 * Reset app data (AC13, F10): stops reconciling (and waits for one under way), cancels every
 * scheduled reminder, removes reminders showing, and deletes the "Reminders" channel.
 */
export async function stopAndClearReminders(): Promise<void> {
  paused = true;
  await (running ?? Promise.resolve()).catch(() => undefined);
  lastPlan = null;
  lastInFlight = new Set();
  await cancelAllScheduled().catch(() => undefined);
  const showing = await listPresentedIdentifiers().catch((): string[] => []);
  for (const identifier of showing) {
    if (reminderKindOf(identifier) !== null) await dismissReminder(identifier).catch(() => undefined);
  }
  await deleteReminderChannel().catch(() => undefined);
}

export function resumeReminderSync(): void {
  paused = false;
}

/** Test helper. */
export function resetReminderSyncForTests(): void {
  running = null;
  again = false;
  paused = false;
  lastPlan = null;
  lastInFlight = new Set();
  planListeners.clear();
}
