import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { isBankSmsSupported, isNotificationAccessGranted } from '../../api/sources/notificationIntake';
import { useAppSelector } from '../../store/hooks';

/**
 * Bank SMS status (AC2, AC15; design spec 2). Worked out each time from Android's notification
 * access and Card Tracker's own consent flag; never cached across app starts.
 *
 * - `unavailable`: iOS (or no listener module).
 * - `on`: access granted and consent given. Only then is anything recorded.
 * - `paused`: access granted but no consent (after Reset app data). Shown as Off.
 * - `off`: access not granted.
 * - `checking`: not read yet.
 */
export type SmsAccessStatus = 'checking' | 'unavailable' | 'on' | 'paused' | 'off';

export function smsAccessStatus(supported: boolean, granted: boolean | null, consented: boolean): SmsAccessStatus {
  if (!supported) return 'unavailable';
  if (granted === null) return 'checking';
  if (!granted) return 'off';
  return consented ? 'on' : 'paused';
}

function readGranted(): boolean | null {
  try {
    return isNotificationAccessGranted();
  } catch {
    return null;
  }
}

/**
 * The status, read on mount and again whenever the app comes back to the foreground (returning
 * from Android settings, AC2). Screens also call `refresh` when they get focus.
 */
export function useSmsAccessStatus(): { status: SmsAccessStatus; granted: boolean | null; refresh: () => boolean | null } {
  const consented = useAppSelector((s) => s.settings.smsConsentAt !== '');
  const [granted, setGranted] = useState<boolean | null>(readGranted);
  const supported = isBankSmsSupported();

  const refresh = useCallback(() => {
    const next = readGranted();
    setGranted(next);
    return next;
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  return { status: smsAccessStatus(supported, granted, consented), granted, refresh };
}
