import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { readReminderPermission, type ReminderPermissionState } from './permission';

/**
 * The notification state for reminders (5.6.1): read on mount, when the app comes back to the
 * foreground (from phone settings), and whenever `refresh` is called (Settings focus).
 */
export function useReminderPermission(): { state: ReminderPermissionState; refresh: () => void } {
  const [state, setState] = useState<ReminderPermissionState>('checking');
  const active = useRef(true);

  const refresh = useCallback(() => {
    void readReminderPermission()
      .then((next) => {
        if (active.current) setState(next);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    active.current = true;
    refresh();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') refresh();
    });
    return () => {
      active.current = false;
      sub.remove();
    };
  }, [refresh]);

  return { state, refresh };
}
