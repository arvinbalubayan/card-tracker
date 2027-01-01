import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility, SchedulableTriggerInputTypes } from 'expo-notifications';
import { Platform } from 'react-native';

import { ensureNotificationHandler } from './handler';

/**
 * Renewal and card-expiry reminders (Insights AC6 to AC9, AC13) on expo-notifications: local,
 * scheduled notifications only. No push token, no network, no exact alarms
 * (SCHEDULE_EXACT_ALARM and USE_EXACT_ALARM stay blocked, so Android 12+ may deliver one well
 * after its time, possibly an hour; the reconciler keeps a reminder that is due but not yet
 * delivered). expo-notifications keeps each scheduled request in its own app-private store and
 * re-registers future ones after a reboot with its non-exported NotificationsService receiver
 * (RECEIVE_BOOT_COMPLETED); ones that came due while the phone was off are caught up by the
 * reconciler.
 *
 * Nothing secret is ever passed here: the planner gives a name-only title and body and data
 * holding only an id. The "Reminders" channel is private on the lock screen. Screens never call
 * this module: the reminders feature does.
 */
export const REMINDER_CHANNEL_ID = 'reminders';

function supported(): boolean {
  return Platform.OS === 'android';
}

export interface ReminderChannelCopy {
  name: string;
  description: string;
}

/** Creates (or updates) the "Reminders" channel: default importance, private on the lock screen. */
export async function ensureReminderChannel(copy: ReminderChannelCopy): Promise<void> {
  if (!supported()) return;
  await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
    name: copy.name,
    description: copy.description,
    importance: AndroidImportance.DEFAULT,
    lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
    showBadge: false,
  });
}

/** Deletes the "Reminders" channel (Reset app data, AC13). */
export async function deleteReminderChannel(): Promise<void> {
  if (!supported()) return;
  await Notifications.deleteNotificationChannelAsync(REMINDER_CHANNEL_ID);
}

/** Whether the user turned the Reminders channel off in Android settings. False when it doesn't exist yet. */
export async function isReminderChannelBlocked(): Promise<boolean> {
  if (!supported()) return false;
  const channel = await Notifications.getNotificationChannelAsync(REMINDER_CHANNEL_ID);
  return channel !== null && channel.importance === AndroidImportance.NONE;
}

export type NotificationPermission = { granted: true } | { granted: false; canAskAgain: boolean };

export async function getNotificationPermission(): Promise<NotificationPermission> {
  if (!supported()) return { granted: false, canAskAgain: false };
  const status = await Notifications.getPermissionsAsync();
  return status.granted ? { granted: true } : { granted: false, canAskAgain: status.canAskAgain };
}

/** Shows Android's POST_NOTIFICATIONS prompt (Android 13+). */
export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!supported()) return { granted: false, canAskAgain: false };
  const status = await Notifications.requestPermissionsAsync();
  return status.granted ? { granted: true } : { granted: false, canAskAgain: status.canAskAgain };
}

/** A scheduled notification as the reconciler compares it. */
export interface ScheduledNotification {
  identifier: string;
  title: string | null;
  body: string | null;
  /** Epoch ms, for a date trigger; null otherwise. */
  fireAt: number | null;
}

function triggerTime(trigger: unknown): number | null {
  if (typeof trigger !== 'object' || trigger === null) return null;
  const value = (trigger as { value?: unknown; date?: unknown }).value ?? (trigger as { date?: unknown }).date;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date) return value.getTime();
  return null;
}

/** Every scheduled notification (the reconciler keeps only the reminder identifiers). */
export async function listScheduledNotifications(): Promise<ScheduledNotification[]> {
  if (!supported()) return [];
  const requests = await Notifications.getAllScheduledNotificationsAsync();
  return requests.map((r) => ({
    identifier: r.identifier,
    title: r.content.title ?? null,
    body: r.content.body ?? null,
    fireAt: triggerTime(r.trigger),
  }));
}

export interface ReminderRequest {
  identifier: string;
  title: string;
  body: string;
  /** Only the id (AC8). */
  data: { id: string };
  fireAt: number;
}

export async function scheduleReminder(request: ReminderRequest): Promise<void> {
  if (!supported()) return;
  ensureNotificationHandler();
  await Notifications.scheduleNotificationAsync({
    identifier: request.identifier,
    content: {
      title: request.title,
      body: request.body,
      data: { id: request.data.id },
      autoDismiss: true,
    },
    trigger: { type: SchedulableTriggerInputTypes.DATE, date: request.fireAt, channelId: REMINDER_CHANNEL_ID },
  });
}

export async function cancelReminder(identifier: string): Promise<void> {
  if (!supported()) return;
  await Notifications.cancelScheduledNotificationAsync(identifier);
}

/** Removes a reminder showing in the notification shade (after it was tapped). */
export async function dismissReminder(identifier: string): Promise<void> {
  if (!supported()) return;
  await Notifications.dismissNotificationAsync(identifier);
}

export interface ReminderTap {
  identifier: string;
  /** The id in the data, if it is a string. */
  id: string | null;
}

function tapOf(response: Notifications.NotificationResponse | null, isReminder: (identifier: string) => boolean): ReminderTap | null {
  if (!response) return null;
  const identifier = response.notification.request.identifier;
  if (!isReminder(identifier)) return null;
  const id = (response.notification.request.content.data as { id?: unknown } | null)?.id;
  return { identifier, id: typeof id === 'string' ? id : null };
}

/**
 * Calls `onTap` when a reminder is tapped, including the tap that opened the app. Other
 * notifications (the charge alert) are left to their own listener.
 */
export function addReminderTapListener(isReminder: (identifier: string) => boolean, onTap: (tap: ReminderTap) => void): () => void {
  if (!supported()) return () => undefined;
  const last = tapOf(Notifications.getLastNotificationResponse(), isReminder);
  if (last) {
    Notifications.clearLastNotificationResponse();
    onTap(last);
  }
  const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
    const tap = tapOf(response, isReminder);
    if (!tap) return;
    Notifications.clearLastNotificationResponse();
    onTap(tap);
  });
  return () => subscription.remove();
}

/** Reset app data (AC13): cancels every scheduled notification, reminders and anything else. */
export async function cancelAllScheduled(): Promise<void> {
  if (!supported()) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
}

/** The identifiers of the notifications showing in the shade. */
export async function listPresentedIdentifiers(): Promise<string[]> {
  if (!supported()) return [];
  const presented = await Notifications.getPresentedNotificationsAsync();
  return presented.map((n) => n.request.identifier);
}
