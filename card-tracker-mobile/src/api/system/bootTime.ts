import { Platform } from 'react-native';

import { alarmsRestoredAtMs, bootTimeMs } from '../../../modules/notification-intake';

/**
 * When the phone last started, for reminder catch-up (Insights B2, R2, R5). Read from the
 * notification-intake module: no permission, no network. Null where it isn't available (iOS,
 * tests): then nothing counts as missed.
 *
 * - The boot time is the wall clock less elapsed realtime (which counts deep sleep). Both clocks
 *   are read a moment apart and the wall clock can be corrected, so the value drifts by a few
 *   milliseconds, or jumps when the clock is changed. Within one boot (values within a minute of
 *   each other) the smallest seen is kept (R5), in memory only.
 * - The receiver's BOOT_COMPLETED time is when expo-notifications put the scheduled reminders
 *   back, so a reminder due between the boot and then was missed too. The cut-off is the later
 *   of the two; a stamp from an earlier boot is older than the boot time, so it doesn't count.
 *
 * What remains: a wall-clock change of more than a minute reads as a new boot (the cut-off moves
 * and a reminder due just before it may show once more), and a BOOT_COMPLETED that never
 * arrives leaves only the boot time.
 */
const SAME_BOOT_MS = 60_000;
let smallestBoot: number | null = null;

export function getBootTimeMs(): number | null {
  if (Platform.OS !== 'android') return null;
  let value: number | null;
  try {
    value = bootTimeMs();
  } catch {
    return smallestBoot;
  }
  if (value === null) return null;
  if (smallestBoot !== null && Math.abs(value - smallestBoot) <= SAME_BOOT_MS) {
    smallestBoot = Math.min(smallestBoot, value);
  } else {
    smallestBoot = value;
  }
  return smallestBoot;
}

/**
 * The settle cut-off: a reminder due before this and never delivered was missed while the phone
 * was off or starting. Null when unknown.
 */
export function getRestartCutoffMs(): number | null {
  const boot = getBootTimeMs();
  if (boot === null) return null;
  let restored: number | null = null;
  try {
    restored = alarmsRestoredAtMs();
  } catch {
    restored = null;
  }
  return restored !== null && restored > boot ? restored : boot;
}

/** Test helper. */
export function resetBootTimeForTests(): void {
  smallestBoot = null;
}
