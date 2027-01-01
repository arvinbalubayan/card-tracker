import * as Application from 'expo-application';
import { Linking } from 'react-native';

import { openIntakeSettings } from '../../api/sources/notificationIntake';

/**
 * Android settings pages for Bank SMS (design spec 2). Each returns false when nothing could be
 * opened, so the screen can explain where to go instead.
 */

/** Card Tracker's own Notification access switch (Android 11+), or the list of apps. */
export function openNotificationAccessSettings(): boolean {
  return openIntakeSettings('access');
}

/** Card Tracker's notification settings (for a refused alert permission). */
export function openAppNotificationSettings(): boolean {
  return openIntakeSettings('appNotifications');
}

/** Card Tracker's App info page (the restricted-settings help). */
export function openAppInfo(): boolean {
  return openIntakeSettings('appInfo');
}

/**
 * The "Reminders" channel's own settings page (ACTION_CHANNEL_NOTIFICATION_SETTINGS), falling
 * back to Card Tracker's notification settings. Resolves false when nothing could be opened.
 */
export async function openReminderChannelSettings(channelId: string): Promise<boolean> {
  const pkg = Application.applicationId;
  if (pkg) {
    try {
      await Linking.sendIntent('android.settings.CHANNEL_NOTIFICATION_SETTINGS', [
        { key: 'android.provider.extra.APP_PACKAGE', value: pkg },
        { key: 'android.provider.extra.CHANNEL_ID', value: channelId },
      ]);
      return true;
    } catch {
      // Fall through to the app's notification settings.
    }
  }
  return openAppNotificationSettings();
}
