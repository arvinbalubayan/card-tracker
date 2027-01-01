import { requireOptionalNativeModule } from 'expo';

/**
 * Card Tracker's notification listener (Android, Bank SMS). See
 * android/src/main/java/expo/modules/notificationintake. The listener hands bank texts to JS as
 * a headless task (HeadlessDispatcher.kt), not through this module; this module only reports
 * whether Android's notification access is on and opens the settings pages. On platforms
 * without it (iOS, Jest) access is never granted and nothing opens.
 */
export type NotificationIntakeSettingsPage = 'access' | 'appInfo' | 'appNotifications';

interface NotificationIntakeNativeModule {
  isAccessGranted(): boolean;
  openSettings(page: NotificationIntakeSettingsPage): boolean;
  bootTimeMs(): number;
  alarmsRestoredAtMs(): number | null;
}

const native = requireOptionalNativeModule<NotificationIntakeNativeModule>('NotificationIntake');

/** The headless JS task the listener starts for each bank text (HeadlessDispatcher.TASK_KEY). */
export const BANK_NOTIFICATION_TASK = 'CardTrackerBankNotification';

/** The longest text the listener passes on (IntakeFilter.MAX_TEXT_CHARS). */
export const BANK_NOTIFICATION_MAX_CHARS = 4000;

export function isNotificationIntakeAvailable(): boolean {
  return native !== null;
}

export function isAccessGranted(): boolean {
  return native?.isAccessGranted() ?? false;
}

/** False when the page could not be opened (no such settings screen on this phone). */
export function openSettings(page: NotificationIntakeSettingsPage): boolean {
  return native?.openSettings(page) ?? false;
}

/**
 * When the phone last started, in epoch ms (wall clock less elapsed realtime, which counts deep
 * sleep). Null where the module isn't available.
 */
export function bootTimeMs(): number | null {
  const value = native?.bootTimeMs();
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** When BOOT_COMPLETED last arrived (AlarmsRestoredReceiver), in epoch ms, or null. */
export function alarmsRestoredAtMs(): number | null {
  const value = native?.alarmsRestoredAtMs();
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}
