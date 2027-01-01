/**
 * @jest-environment ./test/timeZoneEnvironment.js
 * @jest-environment-options {"timeZone": "Asia/Manila"}
 */
import * as Notifications from 'expo-notifications';

import { addCard, createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';
import type { ReminderRequest, ScheduledNotification } from '../../../api/notifications/reminders';
import {
  getLastReminderPlan,
  onReminderPlanChanged,
  requestReminderSync,
  resetReminderSyncForTests,
  resumeReminderSync,
  stopAndClearReminders,
  type SyncDeps,
} from '../reminderSync';

// Made-up services and cards only.
let t: LedgerDb;
let store: Map<string, ScheduledNotification>;
let deps: SyncDeps;

beforeEach(async () => {
  resetReminderSyncForTests();
  t = await createLedgerDb();
  await addCard(t.db, { id: 'visa', nickname: 'Everyday Visa', last4: '1234' });
  store = new Map();
  deps = {
    openRepositories: async () => t.repos,
    now: () => new Date(2027, 0, 1, 8),
    bootTime: () => new Date(2026, 11, 25).getTime(),
    notificationsAllowed: async () => true,
    reconcile: {
      listScheduled: async () => [...store.values()],
      schedule: jest.fn(async (r: ReminderRequest) => {
        store.set(r.identifier, { identifier: r.identifier, title: r.title, body: r.body, fireAt: r.fireAt });
      }),
      cancel: jest.fn(async (id: string) => {
        store.delete(id);
      }),
      ensureChannel: jest.fn(async () => undefined),
    },
  };
});
afterEach(() => t.db.close());

const addStreamly = (reminderLeadDays: 0 | 7 | null = null) =>
  t.repos.subscriptions.create(
    {
      cardId: 'visa',
      serviceName: 'Streamly',
      amountMinor: 29900,
      currency: 'PHP',
      cycle: 'monthly',
      nextChargeDate: '2027-01-20',
      manageUrl: null,
      status: 'active',
      reminderLeadDays,
    },
    { origin: 'manual', serviceKey: 'streamly' },
  );

describe('requestReminderSync (AC9)', () => {
  it('reads the ledger and settings, schedules, and stores the log', async () => {
    const sub = await addStreamly();
    const listener = jest.fn();
    onReminderPlanChanged(listener);
    await requestReminderSync(deps);
    // The test card expires in August 2030.
    const ids = [`renewal:${sub.id}`, 'card-early:visa', 'card-month:visa'];
    expect([...store.keys()].sort()).toEqual([...ids].sort());
    expect(getLastReminderPlan()?.scheduled.map((r) => r.id)).toEqual(ids);
    expect(await t.repos.settings.getReminderLog()).toEqual({
      [`renewal:${sub.id}:2027-01-20`]: { at: new Date(2027, 0, 17, 9).getTime(), settled: false },
      'card-early:visa:2030-08': { at: new Date(2030, 6, 2, 9).getTime(), settled: false },
      'card-month:visa:2030-08': { at: new Date(2030, 7, 1, 9).getTime(), settled: false },
    });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('uses the Settings defaults and the per-subscription override', async () => {
    const sub = await addStreamly(7);
    await t.repos.settings.setMany({ reminderTime: '20:15' });
    await requestReminderSync(deps);
    expect(store.get(`renewal:${sub.id}`)?.fireAt).toBe(new Date(2027, 0, 13, 20, 15).getTime());
    await t.repos.subscriptions.setReminderLeadDays(sub.id, 0);
    await t.repos.settings.setMany({ expiryLeadDays: 0 });
    await requestReminderSync(deps);
    expect(store.size).toBe(0);
  });

  it('folds requests made during a run into one rerun', async () => {
    await addStreamly();
    const open = jest.fn(async () => t.repos);
    const d = { ...deps, openRepositories: open };
    await Promise.all([requestReminderSync(d), requestReminderSync(d), requestReminderSync(d)]);
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('does nothing without a database (never creates one) and never rejects', async () => {
    await expect(requestReminderSync({ ...deps, openRepositories: async () => null })).resolves.toBeUndefined();
    await expect(
      requestReminderSync({ ...deps, openRepositories: async () => Promise.reject(new Error('locked')) }),
    ).resolves.toBeUndefined();
    expect(deps.reconcile.schedule).not.toHaveBeenCalled();
  });

  it('never asks for the notification permission', async () => {
    await addStreamly();
    await requestReminderSync(deps);
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });
});

describe('stopAndClearReminders (AC13, Reset app data)', () => {
  it('cancels every scheduled notification, dismisses showing reminders and deletes the channel', async () => {
    jest.mocked(Notifications.getPresentedNotificationsAsync).mockResolvedValueOnce([
      { request: { identifier: 'renewal:s1' } },
      { request: { identifier: 'charge-recorded' } },
    ] as unknown as Notifications.Notification[]);
    await stopAndClearReminders();
    expect(Notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalled();
    expect(Notifications.dismissNotificationAsync).toHaveBeenCalledWith('renewal:s1');
    expect(Notifications.dismissNotificationAsync).not.toHaveBeenCalledWith('charge-recorded');
    expect(Notifications.deleteNotificationChannelAsync).toHaveBeenCalledWith('reminders');
    expect(getLastReminderPlan()).toBeNull();
  });

  it('pauses syncing until resumed', async () => {
    await addStreamly();
    await stopAndClearReminders();
    await requestReminderSync(deps);
    expect(store.size).toBe(0);
    resumeReminderSync();
    await requestReminderSync(deps);
    expect(store.size).toBe(3);
  });
});

describe('since when notifications were allowed (R3)', () => {
  it('is stored on the first allowed reconcile, kept, and cleared while blocked', async () => {
    await requestReminderSync(deps);
    const since = await t.repos.settings.getRemindersAllowedSince();
    expect(since).toBe(new Date(2027, 0, 1, 8).getTime());
    await requestReminderSync({ ...deps, now: () => new Date(2027, 0, 2, 8) });
    expect(await t.repos.settings.getRemindersAllowedSince()).toBe(since);
    await requestReminderSync({ ...deps, notificationsAllowed: async () => false });
    expect(await t.repos.settings.getRemindersAllowedSince()).toBeNull();
  });

  it('an in-flight reminder shows as due now (R6)', async () => {
    const { getLastInFlight } = jest.requireActual<typeof import('../reminderSync')>('../reminderSync');
    const sub = await addStreamly();
    // The reminder was scheduled for 09:00 on the 17th and is still listed at 09:30.
    const due = new Date(2027, 0, 17, 9).getTime();
    await t.repos.settings.setReminderLog({ [`renewal:${sub.id}:2027-01-20`]: { at: due, settled: false } });
    store.set(`renewal:${sub.id}`, { identifier: `renewal:${sub.id}`, title: 'Streamly renews in 3 days', body: 'Tap to see the details.', fireAt: due });
    await requestReminderSync({ ...deps, now: () => new Date(2027, 0, 17, 9, 30) });
    expect(getLastInFlight().has(`renewal:${sub.id}`)).toBe(true);
    expect(store.has(`renewal:${sub.id}`)).toBe(true);
  });
});


describe('reminder sync edge cases', () => {
  it('stops without writing when Reset pauses it while it reads', async () => {
    await addStreamly();
    const repos = {
      ...t.repos,
      settings: {
        ...t.repos.settings,
        getAll: async () => {
          void stopAndClearReminders();
          return t.repos.settings.getAll();
        },
      },
    };
    await requestReminderSync({ ...deps, openRepositories: async () => repos });
    expect(deps.reconcile.schedule).not.toHaveBeenCalled();
    expect(await t.repos.settings.getReminderLog()).toEqual({});
  });

  it('stops without writing the log when Reset pauses it while it reconciles', async () => {
    await addStreamly();
    const listScheduled = async () => {
      void stopAndClearReminders();
      return [];
    };
    await requestReminderSync({ ...deps, reconcile: { ...deps.reconcile, listScheduled } });
    expect(await t.repos.settings.getReminderLog()).toEqual({});
    expect(getLastReminderPlan()).toBeNull();
  });

  it('treats a failed permission read as not allowed', async () => {
    await requestReminderSync({ ...deps, notificationsAllowed: async () => Promise.reject(new Error('unavailable')) });
    expect(await t.repos.settings.getRemindersAllowedSince()).toBeNull();
  });

  it('stops telling a listener once it unsubscribes', async () => {
    const listener = jest.fn();
    const stop = onReminderPlanChanged(listener);
    stop();
    await requestReminderSync(deps);
    expect(listener).not.toHaveBeenCalled();
  });

  it('clears what it can on Reset even when each step fails', async () => {
    const fail = () => Promise.reject(new Error('unavailable'));
    jest.mocked(Notifications.cancelAllScheduledNotificationsAsync).mockImplementationOnce(fail);
    jest.mocked(Notifications.getPresentedNotificationsAsync).mockImplementationOnce(fail);
    jest.mocked(Notifications.deleteNotificationChannelAsync).mockImplementationOnce(fail);
    await expect(stopAndClearReminders()).resolves.toBeUndefined();

    jest.mocked(Notifications.getPresentedNotificationsAsync).mockResolvedValueOnce([
      { request: { identifier: 'renewal:s1' } },
    ] as unknown as Notifications.Notification[]);
    jest.mocked(Notifications.dismissNotificationAsync).mockImplementationOnce(fail);
    await expect(stopAndClearReminders()).resolves.toBeUndefined();
  });

  it('waits for a run under way before clearing', async () => {
    await addStreamly();
    const running = requestReminderSync(deps);
    await stopAndClearReminders();
    await running;
    expect(getLastReminderPlan()).toBeNull();
  });

  it('by default reads the real clock and the permission without asking', async () => {
    const { defaultSyncDeps } = jest.requireActual<typeof import('../reminderSync')>('../reminderSync');
    expect(defaultSyncDeps.now()).toBeInstanceOf(Date);
    await expect(defaultSyncDeps.notificationsAllowed()).resolves.toBe(false);
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });
});
