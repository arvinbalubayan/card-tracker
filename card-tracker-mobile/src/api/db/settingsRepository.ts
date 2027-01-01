import * as Crypto from 'expo-crypto';

import { fromHex, toHex } from '../security/hmac';
import type { SqlDriver } from './driver';
import { queuedTransaction } from './transactionQueue';

export interface AppSettings {
  onboardingDone: boolean;
  /** On by default (AC9). Onboarding sets it explicitly. */
  appLockEnabled: boolean;
  /**
   * Bank SMS consent (AC15): when the user last tapped Continue (or Turn on) on the disclosure,
   * as an ISO timestamp; '' when never. Bank texts are recorded only with this set and Android's
   * notification access on. Reset app data clears it with everything else.
   */
  smsConsentAt: string;
  /** The Subscriptions tab's Bank SMS banner was dismissed, or Bank SMS was turned on (AC3). */
  smsBannerDismissed: boolean;
  /** "Notify me when a charge is recorded". Off by default (AC11). */
  chargeAlertsEnabled: boolean;
  /** Insights AC6, AC11: days before a renewal for its reminder. 0 (off), 1, 3, 7 or 14. */
  renewalLeadDays: number;
  /** Insights AC7: days before the end of a card's expiry month. 0 (off), 14, 30 or 60. */
  expiryLeadDays: number;
  /** Insights AC11: when reminders show on the day, "HH:mm" (24-hour, device time zone). */
  reminderTime: string;
  /**
   * Insights AC10: when Card Tracker last asked for notifications on its own (after the first
   * save of a subscription that gets a reminder), as an ISO timestamp; '' when never. It limits
   * that automatic prompt to once.
   */
  reminderPermissionAskedAt: string;
}

export const RENEWAL_LEAD_CHOICES = [0, 1, 3, 7, 14] as const;
export const EXPIRY_LEAD_CHOICES = [0, 14, 30, 60] as const;
const REMINDER_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isReminderTime(value: unknown): value is string {
  return typeof value === 'string' && REMINDER_TIME.test(value);
}

export const DEFAULT_SETTINGS: AppSettings = {
  onboardingDone: false,
  appLockEnabled: true,
  smsConsentAt: '',
  smsBannerDismissed: false,
  chargeAlertsEnabled: false,
  renewalLeadDays: 3,
  // Decision 2 (2026-12-25): 60 days, plus the 1st of the expiry month.
  expiryLeadDays: 60,
  reminderTime: '09:00',
  reminderPermissionAskedAt: '',
};

type SettingKey = keyof AppSettings;
const KEYS: readonly SettingKey[] = [
  'onboardingDone',
  'appLockEnabled',
  'smsConsentAt',
  'smsBannerDismissed',
  'chargeAlertsEnabled',
  'renewalLeadDays',
  'expiryLeadDays',
  'reminderTime',
  'reminderPermissionAskedAt',
];

/** Values that have the right type but aren't one of the choices are ignored (the default wins). */
function validValue(key: SettingKey, value: unknown): boolean {
  if (typeof value !== typeof DEFAULT_SETTINGS[key]) return false;
  switch (key) {
    case 'renewalLeadDays':
      return (RENEWAL_LEAD_CHOICES as readonly unknown[]).includes(value);
    case 'expiryLeadDays':
      return (EXPIRY_LEAD_CHOICES as readonly unknown[]).includes(value);
    case 'reminderTime':
      return isReminderTime(value);
    default:
      return true;
  }
}

/**
 * What each reminder occurrence was scheduled for (Insights AC6, AC9): occurrence key (for
 * example "renewal:<id>:2027-01-17") to `at`, the fire time in epoch ms, and `settled`, true once
 * it is known to have been delivered (its time passed after the phone last started, with
 * notifications allowed, and it is no longer scheduled). Only opaque ids and dates; never a
 * name, amount or card detail. A settled occurrence is never caught up; an unsettled one whose
 * time passed before the last restart was missed and is.
 */
export interface ReminderLogEntry {
  at: number;
  settled: boolean;
}
export type ReminderLog = Record<string, ReminderLogEntry>;
export const REMINDER_LOG_SETTING = 'reminderLog';
/** Since when notifications have been allowed, as the reconciler saw it (epoch ms). */
export const REMINDERS_ALLOWED_SINCE_SETTING = 'remindersAllowedSince';
const REMINDER_LOG_MAX = 500;

export interface SettingsRepository {
  getAll(): Promise<AppSettings>;
  setMany(values: Partial<AppSettings>): Promise<void>;
  /**
   * The 32-byte key for receipt fingerprints (AC9), created on first use. It lives in the
   * encrypted database, so Reset app data deletes it; it is never shown or logged.
   */
  fingerprintKey(): Promise<Uint8Array>;
  /** The reminder log (see ReminderLog). Empty when none or unreadable. */
  getReminderLog(): Promise<ReminderLog>;
  /** Replaces the reminder log. One statement, so it never needs the queue. */
  setReminderLog(log: ReminderLog): Promise<void>;
  /** Since when notifications have been allowed (Insights R3), or null (blocked or unknown). */
  getRemindersAllowedSince(): Promise<number | null>;
  /** One statement. */
  setRemindersAllowedSince(value: number | null): Promise<void>;
}

export const FINGERPRINT_KEY_SETTING = 'fingerprintKey';
const FINGERPRINT_KEY_BYTES = 32;

function isSettingKey(key: string): key is SettingKey {
  return (KEYS as readonly string[]).includes(key);
}

export function createSettingsRepository(
  db: SqlDriver,
  randomBytes: (n: number) => Promise<Uint8Array> = (n) => Crypto.getRandomBytesAsync(n),
): SettingsRepository {
  /** The stored key when it is valid: 64 hex characters that decode to 32 bytes. */
  async function readKey(): Promise<Uint8Array | null> {
    const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?;', [
      FINGERPRINT_KEY_SETTING,
    ]);
    const key = row ? fromHex(row.value) : null;
    return key && key.length === FINGERPRINT_KEY_BYTES ? key : null;
  }

  return {
    async fingerprintKey() {
      const existing = await readKey();
      if (existing) return existing;
      const result: { key: Uint8Array | null } = { key: null };
      // In the queue, so two first uses can't both write a key, and the check and the write are
      // one transaction. Never call this from inside a queued transaction (it would wait forever).
      await queuedTransaction(db, async () => {
        result.key = await readKey();
        if (result.key) return; // Another caller created it while this one waited.
        const fresh = await randomBytes(FINGERPRINT_KEY_BYTES);
        if (fresh.length !== FINGERPRINT_KEY_BYTES) throw new Error('Could not create the fingerprint key.');
        // Written when there is no key or the stored value is not a valid key (by the same check
        // as readKey, so a damaged 64-character value is replaced too). Replacing a key makes
        // every saved fingerprint useless: a receipt saved before can no longer be recognised as
        // shared twice. That is the only safe choice once the key can't be read.
        await db.runAsync(
          'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value;',
          [FINGERPRINT_KEY_SETTING, toHex(fresh)],
        );
        result.key = await readKey();
      });
      if (!result.key) throw new Error('Could not read the fingerprint key.');
      return result.key;
    },

    async getAll() {
      const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings;', []);
      const settings: AppSettings = { ...DEFAULT_SETTINGS };
      for (const row of rows) {
        if (!isSettingKey(row.key)) continue;
        let parsed: unknown;
        try {
          parsed = JSON.parse(row.value);
        } catch {
          continue;
        }
        if (validValue(row.key, parsed)) {
          (settings as unknown as Record<SettingKey, unknown>)[row.key] = parsed;
        }
      }
      return settings;
    },

    async getReminderLog() {
      const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?;', [
        REMINDER_LOG_SETTING,
      ]);
      if (!row) return {};
      try {
        const parsed: unknown = JSON.parse(row.value);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
        const log: ReminderLog = {};
        for (const [key, entry] of Object.entries(parsed as Record<string, unknown>)) {
          if (key.length > 120) continue;
          // The first format stored the time alone; treat those as delivered (never repeat one).
          if (typeof entry === 'number' && Number.isFinite(entry)) log[key] = { at: entry, settled: true };
          else if (typeof entry === 'object' && entry !== null) {
            const { at, settled } = entry as { at?: unknown; settled?: unknown };
            if (typeof at === 'number' && Number.isFinite(at) && typeof settled === 'boolean') log[key] = { at, settled };
          }
        }
        return log;
      } catch {
        return {};
      }
    },

    async setReminderLog(log) {
      const entries = Object.entries(log)
        .sort((a, b) => b[1].at - a[1].at)
        .slice(0, REMINDER_LOG_MAX);
      await db.runAsync(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value;',
        [REMINDER_LOG_SETTING, JSON.stringify(Object.fromEntries(entries))],
      );
    },

    async getRemindersAllowedSince() {
      const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?;', [
        REMINDERS_ALLOWED_SINCE_SETTING,
      ]);
      if (!row) return null;
      try {
        const parsed: unknown = JSON.parse(row.value);
        return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : null;
      } catch {
        return null;
      }
    },

    async setRemindersAllowedSince(value) {
      await db.runAsync(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value;',
        [REMINDERS_ALLOWED_SINCE_SETTING, JSON.stringify(value)],
      );
    },

    async setMany(values) {
      const entries = Object.entries(values).filter(
        (entry): entry is [SettingKey, AppSettings[SettingKey]] =>
          isSettingKey(entry[0]) && entry[1] !== undefined && validValue(entry[0], entry[1]),
      );
      if (entries.length === 0) return;
      await queuedTransaction(db, async () => {
        for (const [key, value] of entries) {
          await db.runAsync(
            'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value;',
            [key, JSON.stringify(value)],
          );
        }
      });
    },
  };
}
