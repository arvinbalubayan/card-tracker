import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications';
import { Platform } from 'react-native';

import { ensureNotificationHandler } from './handler';

/**
 * The optional "New charge recorded" alert (Bank SMS AC11, AC18), on expo-notifications. Local
 * notifications only: no push token is ever requested, Firebase is not initialised (its
 * components are removed from the manifest by plugins/withNoPushMessaging) and nothing here
 * uses the network.
 *
 * What the alert shows never includes the amount, shop, card or bank: only a count. The
 * notification carries no data (`data: {}`), and its channel is set to private visibility on
 * the lock screen. One notification with a fixed identifier is updated in place.
 */
export const CHARGE_CHANNEL_ID = 'charge-recorded';
export const CHARGE_ALERT_ID = 'charge-recorded';

export const CHARGE_ALERT_COPY = {
  channelName: 'Charge alerts',
  channelDescription:
    'A private alert when Card Tracker records a charge from a bank text. It never shows the amount, shop, card or bank.',
  titleOne: 'New charge recorded',
  titleMany: (count: number) => `${count} new charges recorded`,
  bodyOne: 'Open Card Tracker to see it.',
  bodyMany: 'Open Card Tracker to see them.',
} as const;

const MAX_COUNT = 99;

function supported(): boolean {
  return Platform.OS === 'android';
}

/** Lets the alert show while the app is open but locked (it is never posted when unlocked). */
const ensureHandler = ensureNotificationHandler;

/** Creates the "Charge alerts" channel (when the switch is first turned on, not at install). */
export async function ensureChargeChannel(): Promise<void> {
  if (!supported()) return;
  await Notifications.setNotificationChannelAsync(CHARGE_CHANNEL_ID, {
    name: CHARGE_ALERT_COPY.channelName,
    description: CHARGE_ALERT_COPY.channelDescription,
    importance: AndroidImportance.DEFAULT,
    lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
    showBadge: false,
  });
}

/**
 * Deletes the "Charge alerts" channel (Reset app data, security review AC20), so a reset phone
 * keeps no trace of the feature in Android's notification settings. Turning the alert on again
 * creates it again.
 */
export async function deleteChargeChannel(): Promise<void> {
  if (!supported()) return;
  await Notifications.deleteNotificationChannelAsync(CHARGE_CHANNEL_ID);
}

export type AlertPermission = { granted: true } | { granted: false; canAskAgain: boolean };

export async function getAlertPermission(): Promise<AlertPermission> {
  if (!supported()) return { granted: false, canAskAgain: false };
  const status = await Notifications.getPermissionsAsync();
  return status.granted ? { granted: true } : { granted: false, canAskAgain: status.canAskAgain };
}

/** Asks for POST_NOTIFICATIONS (Android 13+). Only called when the user turns the switch on. */
export async function requestAlertPermission(): Promise<AlertPermission> {
  if (!supported()) return { granted: false, canAskAgain: false };
  const status = await Notifications.requestPermissionsAsync();
  return status.granted ? { granted: true } : { granted: false, canAskAgain: status.canAskAgain };
}

/** Whether an alert would show: notifications allowed for the app and the channel not turned off. */
export async function alertsAllowed(): Promise<boolean> {
  if (!supported()) return false;
  const permission = await getAlertPermission();
  if (!permission.granted) return false;
  const channel = await Notifications.getNotificationChannelAsync(CHARGE_CHANNEL_ID);
  return channel !== null && channel.importance !== AndroidImportance.NONE;
}

let count = 0;

/** The count on an alert still showing, read back from its title (after the app was restarted). */
async function presentedCount(): Promise<number> {
  const presented = await Notifications.getPresentedNotificationsAsync();
  const alert = presented.find((n) => n.request.identifier === CHARGE_ALERT_ID);
  if (!alert) return 0;
  const title = alert.request.content.title ?? '';
  const many = /^(\d{1,2}) new charges/.exec(title);
  return many ? Number(many[1]) : 1;
}

/** Posts the alert, or updates the one showing to the new count ("2 new charges recorded"). */
export async function postChargeAlert(): Promise<void> {
  if (!supported()) return;
  ensureHandler();
  const showing = await presentedCount().catch(() => 0);
  count = Math.min(MAX_COUNT, Math.max(count, showing) + 1);
  await Notifications.scheduleNotificationAsync({
    identifier: CHARGE_ALERT_ID,
    content: {
      title: count === 1 ? CHARGE_ALERT_COPY.titleOne : CHARGE_ALERT_COPY.titleMany(count),
      body: count === 1 ? CHARGE_ALERT_COPY.bodyOne : CHARGE_ALERT_COPY.bodyMany,
      data: {},
      autoDismiss: true,
    },
    trigger: { channelId: CHARGE_CHANNEL_ID },
  });
}

/** Clears the alert and its count (the app came to the foreground unlocked). */
export async function dismissChargeAlert(): Promise<void> {
  count = 0;
  if (!supported()) return;
  await Notifications.dismissNotificationAsync(CHARGE_ALERT_ID);
}

/** Calls `onTap` when the user taps the charge alert, including the tap that opened the app. */
export function addChargeAlertTapListener(onTap: () => void): () => void {
  if (!supported()) return () => undefined;
  const isAlert = (response: Notifications.NotificationResponse | null) =>
    response?.notification.request.identifier === CHARGE_ALERT_ID;
  const last = Notifications.getLastNotificationResponse();
  if (isAlert(last)) {
    Notifications.clearLastNotificationResponse();
    onTap();
  }
  const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
    if (!isAlert(response)) return;
    Notifications.clearLastNotificationResponse();
    onTap();
  });
  return () => subscription.remove();
}
