import { AppRegistry, Platform } from 'react-native';

import {
  BANK_NOTIFICATION_MAX_CHARS,
  BANK_NOTIFICATION_TASK,
  isAccessGranted,
  isNotificationIntakeAvailable,
  openSettings,
  type NotificationIntakeSettingsPage,
} from '../../../modules/notification-intake';

/**
 * The notification listener's native module, wrapped for the app (screens never import native
 * modules directly). See modules/notification-intake. Android only: on iOS everything reports
 * "not available".
 */
export { BANK_NOTIFICATION_MAX_CHARS, BANK_NOTIFICATION_TASK };
export type { NotificationIntakeSettingsPage };

/** Whether this platform can read bank notifications at all (Android with the module). */
export function isBankSmsSupported(): boolean {
  return Platform.OS === 'android' && isNotificationIntakeAvailable();
}

/** Android's notification access for Card Tracker's listener, read from the system each time. */
export function isNotificationAccessGranted(): boolean {
  return isBankSmsSupported() && isAccessGranted();
}

/** Opens a settings page. False when nothing could be opened. */
export function openIntakeSettings(page: NotificationIntakeSettingsPage): boolean {
  return isBankSmsSupported() && openSettings(page);
}

/** Registers the headless task the listener starts for each bank text (index.ts). */
export function registerBankNotificationTask(handler: (data: unknown) => Promise<void>): void {
  AppRegistry.registerHeadlessTask(BANK_NOTIFICATION_TASK, () => handler);
}
