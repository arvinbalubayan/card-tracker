import { ensureNotificationHandler } from '../../api/notifications/handler';
import { addReminderTapListener, dismissReminder } from '../../api/notifications/reminders';
import { reminderKindOf } from './planner';

/**
 * Reminder taps (F9, AC8). The tap is captured as soon as the app starts (RootNavigator), even
 * while LockGate shows the lock screen, and waits here, in memory only, until the app is
 * unlocked (ReminderTapHandler, inside LockGate, takes it). It is never stored.
 */
export interface ReminderTarget {
  kind: 'renewal' | 'card';
  id: string;
}

let pending: ReminderTarget | null = null;
const listeners = new Set<() => void>();

export function startReminderTapCapture(): () => void {
  // The foreground handler is installed at app start, not on the first schedule call, so a
  // reminder that comes due while the app is open still shows (B3).
  ensureNotificationHandler();
  return addReminderTapListener(
    (identifier) => reminderKindOf(identifier) !== null,
    (tap) => {
      const kind = reminderKindOf(tap.identifier);
      // The id comes from the identifier; the data must say the same (it only holds the id).
      const fromIdentifier = kind ? tap.identifier.slice(tap.identifier.indexOf(':') + 1) : '';
      if (!kind || !fromIdentifier || (tap.id !== null && tap.id !== fromIdentifier)) return;
      pending = { kind: kind === 'renewal' ? 'renewal' : 'card', id: fromIdentifier };
      void dismissReminder(tap.identifier).catch(() => undefined);
      listeners.forEach((listener) => listener());
    },
  );
}

/** The waiting tap, if any. It is cleared once taken. */
export function takePendingReminderTap(): ReminderTarget | null {
  const target = pending;
  pending = null;
  return target;
}

/** Puts a tap back to wait (the app wasn't ready to open it), unless a newer one came in. */
export function restorePendingReminderTap(target: ReminderTarget): void {
  if (!pending) pending = target;
}

export function onReminderTap(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Test helper. */
export function setPendingReminderTapForTests(target: ReminderTarget | null): void {
  pending = target;
}
