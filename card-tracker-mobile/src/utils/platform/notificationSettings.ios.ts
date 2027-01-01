// iOS has no notification access, and Bank SMS has no entry points there.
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
