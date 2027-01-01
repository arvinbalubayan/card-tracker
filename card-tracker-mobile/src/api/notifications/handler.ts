import * as Notifications from 'expo-notifications';

let handlerSet = false;

/**
 * How notifications show while the app is in the foreground: as a banner. Shared by the charge
 * alert (posted only while the app is locked or closed) and the reminders (shown the same way
 * open or closed, Insights design 6.2: their content is name-only).
 */
export function ensureNotificationHandler(): void {
  if (handlerSet) return;
  handlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}
