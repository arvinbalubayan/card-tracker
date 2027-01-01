// Fallback used by TypeScript and by platforms without a specific file.
// Metro resolves notificationSettings.android.ts / .ios.ts first on those platforms.
export function openNotificationAccessSettings(): boolean {
  return false;
}

export function openAppNotificationSettings(): boolean {
  return false;
}

export function openAppInfo(): boolean {
  return false;
}

export function openReminderChannelSettings(_channelId: string): Promise<boolean> {
  return Promise.resolve(false);
}
