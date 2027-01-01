import { getRepositories, type AppSettings } from '../../api/db';
import {
  ensureReminderChannel,
  getNotificationPermission,
  isReminderChannelBlocked,
  requestNotificationPermission,
} from '../../api/notifications/reminders';
import type { AppDispatch } from '../../store';
import { saveSettings } from '../settings/settingsSlice';
import { ASK, CHANNEL } from './copy';
import { effectiveLeadDays, wantsRenewalReminder, type PlannerSubscription } from './planner';

/**
 * The notification permission for reminders (AC10, F7). Reminders use the POST_NOTIFICATIONS
 * permission the charge alert already has. It is asked:
 * - once on its own, after the first save (form or Preview) of a subscription that will get a
 *   reminder (`noticeAfterSubscriptionSave`);
 * - after that only on an explicit action: turning a default on in Settings, picking a day value
 *   in the override, or "Allow notifications" (`askForNotifications`).
 * Never for a charge saved in the background: nothing in Bank SMS calls this module.
 */
export type ReminderPermissionState = 'checking' | 'allowed' | 'notAsked' | 'blocked' | 'channelOff';

export async function readReminderPermission(): Promise<Exclude<ReminderPermissionState, 'checking'>> {
  const permission = await getNotificationPermission();
  if (!permission.granted) return permission.canAskAgain ? 'notAsked' : 'blocked';
  return (await isReminderChannelBlocked()) ? 'channelOff' : 'allowed';
}

/** An explicit ask: shows Android's prompt only if it isn't granted and Android will still ask. */
export async function askForNotifications(dispatch: AppDispatch, now: () => Date = () => new Date()): Promise<boolean> {
  await ensureReminderChannel(CHANNEL).catch(() => undefined);
  const permission = await getNotificationPermission();
  if (permission.granted) return true;
  if (!permission.canAskAgain) return false;
  await dispatch(saveSettings({ reminderPermissionAskedAt: now().toISOString() }))
    .unwrap()
    .catch(() => undefined);
  return (await requestNotificationPermission()).granted;
}

/**
 * After a subscription is saved from the form or the Preview: the automatic ask, once (F7).
 * Returns the snackbar message: `base` alone when nothing was asked, with the reminder line when
 * the user allowed it, or with the "can't show" line when they refused.
 */
type AskSettings = Pick<AppSettings, 'renewalLeadDays' | 'expiryLeadDays' | 'reminderTime' | 'reminderPermissionAskedAt'>;

async function automaticAsk(
  subscription: PlannerSubscription,
  base: string,
  settings: AskSettings,
  dispatch: AppDispatch,
  now: () => Date,
): Promise<{ message: string; asked: boolean }> {
  const none = { message: base, asked: false };
  if (settings.reminderPermissionAskedAt !== '') return none;
  if (!wantsRenewalReminder(subscription, settings)) return none;
  const permission = await getNotificationPermission();
  if (permission.granted || !permission.canAskAgain) return none;
  await dispatch(saveSettings({ reminderPermissionAskedAt: now().toISOString() }))
    .unwrap()
    .catch(() => undefined);
  await ensureReminderChannel(CHANNEL).catch(() => undefined);
  const result = await requestNotificationPermission();
  return {
    message: result.granted
      ? `${base} ${ASK.allowed(effectiveLeadDays(subscription, settings))}`
      : `${base} ${ASK.refusedSuffix}`,
    asked: true,
  };
}

export async function noticeAfterSubscriptionSave(
  subscription: PlannerSubscription,
  base: string,
  settings: AskSettings,
  dispatch: AppDispatch,
  now: () => Date = () => new Date(),
): Promise<string> {
  return (await automaticAsk(subscription, base, settings, dispatch, now)).message;
}

/**
 * The subscription form's save (N2): the automatic ask as above, and, when the user picked a
 * day value in Reminder (`overrideRaised`), the explicit ask that picking it is, unless the
 * automatic one just asked.
 */
export async function noticeAfterSubscriptionFormSave(
  subscription: PlannerSubscription,
  base: string,
  settings: AskSettings,
  dispatch: AppDispatch,
  overrideRaised: boolean,
  now: () => Date = () => new Date(),
): Promise<string> {
  const { message, asked } = await automaticAsk(subscription, base, settings, dispatch, now);
  if (!asked && overrideRaised) await askForNotifications(dispatch, now).catch(() => false);
  return message;
}

/** The same, for a subscription known by id (the Preview and Add charge saves). */
export async function noticeForSavedSubscription(
  subscriptionId: string,
  base: string,
  settings: Parameters<typeof noticeAfterSubscriptionSave>[2],
  dispatch: AppDispatch,
): Promise<string> {
  const repos = await getRepositories();
  const subscription = await repos.subscriptions.get(subscriptionId);
  return subscription ? noticeAfterSubscriptionSave(subscription, base, settings, dispatch) : base;
}
