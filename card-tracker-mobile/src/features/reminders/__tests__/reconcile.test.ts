/**
 * @jest-environment ./test/timeZoneEnvironment.js
 * @jest-environment-options {"timeZone": "Asia/Manila"}
 */
import type { ReminderLog } from '../../../api/db';
import type { ReminderRequest, ScheduledNotification } from '../../../api/notifications/reminders';
import type { PlannerCard, PlannerSubscription, ReminderSettings } from '../planner';
import {
  FIRED_KEEP_MS,
  firedOccurrences,
  identifierOf,
  IN_FLIGHT_MAX_MS,
  reconcileReminders,
  type ReconcileDeps,
  type ReconcileInput,
} from '../reconcile';

// Made-up services and cards only.
const SETTINGS: ReminderSettings = { renewalLeadDays: 3, expiryLeadDays: 60, reminderTime: '09:00' };
const NOW = new Date(2027, 0, 1, 8);
const at = (y: number, m: number, d: number, h = 9, min = 0) => new Date(y, m - 1, d, h, min).getTime();
/** The phone started a week before NOW. */
const BOOT = at(2026, 12, 25, 0);

const sub = (id: string, nextChargeDate: string, over: Partial<PlannerSubscription> = {}): PlannerSubscription => ({
  id,
  serviceName: `Service ${id}`,
  status: 'active',
  nextChargeDate,
  reminderLeadDays: null,
  ...over,
});

/** A fake expo-notifications store. */
function fakeDeps(initial: ScheduledNotification[] = []) {
  const store = new Map(initial.map((n) => [n.identifier, n]));
  const calls: string[] = [];
  const deps: ReconcileDeps & { failOn?: string } = {
    listScheduled: jest.fn(async () => [...store.values()]),
    schedule: jest.fn(async (r: ReminderRequest) => {
      if (deps.failOn === r.identifier) throw new Error('alarm limit');
      calls.push(`schedule ${r.identifier}`);
      store.set(r.identifier, { identifier: r.identifier, title: r.title, body: r.body, fireAt: r.fireAt });
    }),
    cancel: jest.fn(async (identifier: string) => {
      calls.push(`cancel ${identifier}`);
      store.delete(identifier);
    }),
    ensureChannel: jest.fn(async () => undefined),
  };
  return { deps, store, calls };
}

const input = (
  subscriptions: PlannerSubscription[],
  log: ReminderLog = {},
  now = NOW,
  over: Partial<ReconcileInput> = {},
): ReconcileInput => ({
  subscriptions,
  cards: [],
  settings: SETTINGS,
  log,
  now,
  bootTime: BOOT,
  notificationsAllowed: true,
  // Allowed since long before NOW.
  allowedSince: 0,
  ...over,
});

describe('reconcileReminders (AC9)', () => {
  it('schedules what is missing, creating the Reminders channel first', async () => {
    const { deps, store } = fakeDeps();
    const result = await reconcileReminders(input([sub('a', '2027-01-20')]), deps);
    expect(result.scheduled).toEqual(['renewal:a']);
    expect(deps.ensureChannel).toHaveBeenCalledWith(expect.objectContaining({ name: 'Reminders' }));
    expect(deps.schedule).toHaveBeenCalledWith({
      identifier: 'renewal:a',
      title: 'Service a renews in 3 days',
      body: 'Tap to see the details.',
      data: { id: 'a' },
      fireAt: at(2027, 1, 17),
    });
    expect(store.size).toBe(1);
    expect(result.log).toEqual({ 'renewal:a:2027-01-20': { at: at(2027, 1, 17), settled: false } });
  });

  it('leaves an unchanged reminder alone and never creates the channel for nothing', async () => {
    const { deps } = fakeDeps();
    const first = await reconcileReminders(input([sub('a', '2027-01-20')]), deps);
    jest.mocked(deps.schedule).mockClear();
    jest.mocked(deps.ensureChannel).mockClear();
    const second = await reconcileReminders(input([sub('a', '2027-01-20')], first.log), deps);
    expect(second.scheduled).toEqual([]);
    expect(second.cancelled).toEqual([]);
    expect(deps.schedule).not.toHaveBeenCalled();
    expect(deps.ensureChannel).not.toHaveBeenCalled();
  });

  it('replaces a reminder whose date changed, and cancels one no longer wanted', async () => {
    const { deps, calls } = fakeDeps();
    await reconcileReminders(input([sub('a', '2027-01-20'), sub('b', '2027-01-25')]), deps);
    calls.length = 0;
    const result = await reconcileReminders(
      input([sub('a', '2027-01-22'), sub('b', '2027-01-25', { status: 'cancelled' })]),
      deps,
    );
    expect(calls).toEqual(['cancel renewal:a', 'cancel renewal:b', 'schedule renewal:a']);
    expect(result.cancelled).toEqual(['renewal:a', 'renewal:b']);
  });

  it('turning reminders off cancels them (override Off)', async () => {
    const { deps, store } = fakeDeps();
    await reconcileReminders(input([sub('a', '2027-01-20')]), deps);
    await reconcileReminders(input([sub('a', '2027-01-20', { reminderLeadDays: 0 })]), deps);
    expect(store.size).toBe(0);
  });

  it('never touches notifications without a reminder prefix (the charge alert)', async () => {
    const alert = { identifier: 'charge-recorded', title: 'New charge recorded', body: null, fireAt: null };
    const { deps, store } = fakeDeps([alert]);
    await reconcileReminders(input([]), deps);
    expect(deps.cancel).not.toHaveBeenCalled();
    expect(store.get('charge-recorded')).toBe(alert);
  });

  it('a reminder that failed to schedule is tried again, and not logged', async () => {
    const { deps } = fakeDeps();
    deps.failOn = 'renewal:a';
    const result = await reconcileReminders(input([sub('a', '2027-01-20'), sub('b', '2027-01-21')]), deps);
    expect(result.failed).toEqual(['renewal:a']);
    expect(result.scheduled).toEqual(['renewal:b']);
    expect(Object.keys(result.log)).toEqual(['renewal:b:2027-01-21']);
  });

  it('a delivered reminder is settled and not caught up again', async () => {
    const { deps, store } = fakeDeps();
    const first = await reconcileReminders(input([sub('a', '2027-01-02')]), deps);
    expect(first.plan.scheduled[0]?.fireAt).toBe(at(2027, 1, 1));
    store.clear(); // It fires; expo-notifications drops the request.
    const second = await reconcileReminders(input([sub('a', '2027-01-02')], first.log, new Date(2027, 0, 1, 10)), deps);
    expect(second.scheduled).toEqual([]);
    expect(second.log).toEqual({ 'renewal:a:2027-01-02': { at: at(2027, 1, 1), settled: true } });
  });

  it('prunes entries after 45 days and drops future entries no longer planned', async () => {
    const now = NOW.getTime();
    const log: ReminderLog = {
      'renewal:old:2026-11-01': { at: now - FIRED_KEEP_MS - 1, settled: true },
      'renewal:recent:2026-12-31': { at: now - 1000, settled: true },
      'renewal:future:2027-02-01': { at: now + 1000, settled: false },
    };
    const result = await reconcileReminders(input([], log), fakeDeps().deps);
    expect(result.log).toEqual({ 'renewal:recent:2026-12-31': { at: now - 1000, settled: true } });
  });

  it('identifierOf strips the occurrence date', () => {
    expect(identifierOf('renewal:abc:2027-01-20')).toBe('renewal:abc');
    expect(identifierOf('card-month:c1:2027-08')).toBe('card-month:c1');
  });
});

describe('in-flight reminders (B1)', () => {
  // Scheduled for 09:00 on the 1st for a renewal on the 4th; Android hasn't delivered it at 09:05.
  const due = at(2027, 1, 1, 9);
  const at905 = new Date(2027, 0, 1, 9, 5);
  const listed = (over: Partial<ScheduledNotification> = {}): ScheduledNotification => ({
    identifier: 'renewal:a',
    title: 'Service a renews in 3 days',
    body: 'Tap to see the details.',
    fireAt: due,
    ...over,
  });
  const log: ReminderLog = { 'renewal:a:2027-01-04': { at: due, settled: false } };

  it('a reminder still listed after its time is neither cancelled nor replaced', async () => {
    const { deps, store } = fakeDeps([listed()]);
    const result = await reconcileReminders(input([sub('a', '2027-01-04')], log, at905), deps);
    expect(deps.cancel).not.toHaveBeenCalled();
    expect(deps.schedule).not.toHaveBeenCalled();
    expect(result.inFlight).toEqual(['renewal:a']);
    expect(store.get('renewal:a')?.fireAt).toBe(due);
    expect(result.log['renewal:a:2027-01-04']).toEqual({ at: due, settled: false });
  });

  it('is settled once Android has delivered it', async () => {
    const { deps } = fakeDeps([listed()]);
    const first = await reconcileReminders(input([sub('a', '2027-01-04')], log, at905), deps);
    const { deps: after } = fakeDeps(); // Delivered: no longer listed.
    const second = await reconcileReminders(input([sub('a', '2027-01-04')], first.log, new Date(2027, 0, 1, 10)), after);
    expect(after.schedule).not.toHaveBeenCalled();
    expect(second.log['renewal:a:2027-01-04']).toEqual({ at: due, settled: true });
  });

  it('still listed 3 hours after its time: taken as stuck, cancelled and caught up (R1)', async () => {
    expect(IN_FLIGHT_MAX_MS).toBe(2 * 60 * 60 * 1000);
    const { deps, calls, store } = fakeDeps([listed()]);
    const result = await reconcileReminders(input([sub('a', '2027-01-04')], log, new Date(2027, 0, 1, 12)), deps);
    expect(result.inFlight).toEqual([]);
    expect(calls).toEqual(['cancel renewal:a', 'schedule renewal:a']);
    // The catch-up: tomorrow at the reminder time.
    expect(store.get('renewal:a')?.fireAt).toBe(at(2027, 1, 2));
    expect(result.log['renewal:a:2027-01-04']).toEqual({ at: at(2027, 1, 2), settled: false });
  });

  it('is cancelled when its subscription changed date, was cancelled or deleted', async () => {
    for (const subscriptions of [[sub('a', '2027-01-05')], [sub('a', '2027-01-04', { status: 'cancelled' })], []]) {
      const { deps } = fakeDeps([listed()]);
      await reconcileReminders(input(subscriptions, log, at905), deps);
      expect(deps.cancel).toHaveBeenCalledWith('renewal:a');
    }
  });

  it('a card reminder in flight is kept while the card keeps its expiry', async () => {
    const card: PlannerCard = { id: 'c1', expMonth: 1, expYear: 2027 };
    const cardLog: ReminderLog = { 'card-month:c1:2027-01': { at: due, settled: false } };
    const notification = listed({ identifier: 'card-month:c1', title: 'A card expires soon' });
    const kept = fakeDeps([notification]);
    await reconcileReminders({ ...input([], cardLog, at905), cards: [card] }, kept.deps);
    expect(kept.deps.cancel).not.toHaveBeenCalled();
    const changed = fakeDeps([notification]);
    await reconcileReminders({ ...input([], cardLog, at905), cards: [{ ...card, expYear: 2028 }] }, changed.deps);
    expect(changed.deps.cancel).toHaveBeenCalledWith('card-month:c1');
  });
});

describe('missed while the phone was off (B2)', () => {
  // A reminder for 09:00 on 1 Jan, for a renewal on the 4th. The phone was off from 08:00 to 11:00.
  const due = at(2027, 1, 1, 9);
  const bootAfter = at(2027, 1, 1, 11);
  const now = new Date(2027, 0, 1, 11, 30);

  it('due before the restart and never delivered: caught up at the next reminder time', async () => {
    const { deps } = fakeDeps();
    const log: ReminderLog = { 'renewal:a:2027-01-04': { at: due, settled: false } };
    const result = await reconcileReminders(input([sub('a', '2027-01-04')], log, now, { bootTime: bootAfter }), deps);
    expect(result.scheduled).toEqual(['renewal:a']);
    expect(result.plan.scheduled[0]?.fireAt).toBe(at(2027, 1, 2));
    // The catch-up overwrites the entry, so it is not caught up twice.
    expect(result.log['renewal:a:2027-01-04']).toEqual({ at: at(2027, 1, 2), settled: false });
  });

  it('delivered before the restart (settled): not caught up', async () => {
    const { deps } = fakeDeps();
    const log: ReminderLog = { 'renewal:a:2027-01-04': { at: due, settled: true } };
    const result = await reconcileReminders(input([sub('a', '2027-01-04')], log, now, { bootTime: bootAfter }), deps);
    expect(result.scheduled).toEqual([]);
  });

  it('due after the restart and no longer scheduled: delivered, not caught up', async () => {
    const { deps } = fakeDeps();
    const log: ReminderLog = { 'renewal:a:2027-01-04': { at: due, settled: false } };
    const result = await reconcileReminders(input([sub('a', '2027-01-04')], log, now, { bootTime: BOOT }), deps);
    expect(result.scheduled).toEqual([]);
    expect(result.log['renewal:a:2027-01-04']?.settled).toBe(true);
  });

  it('missed, but the renewal has passed: skipped', async () => {
    const { deps } = fakeDeps();
    const log: ReminderLog = { 'renewal:a:2027-01-01': { at: at(2026, 12, 29), settled: false } };
    const later = new Date(2027, 0, 2, 8);
    const result = await reconcileReminders(input([sub('a', '2027-01-01')], log, later, { bootTime: at(2027, 1, 2, 7) }), deps);
    expect(result.scheduled).toEqual([]);
  });

  it('while notifications are not allowed nothing settles, so it catches up once they are (N3)', async () => {
    const { deps, store } = fakeDeps();
    const log: ReminderLog = { 'renewal:a:2027-01-04': { at: due, settled: false } };
    const blocked = await reconcileReminders(
      input([sub('a', '2027-01-04')], log, now, { bootTime: BOOT, notificationsAllowed: false }),
      deps,
    );
    expect(blocked.scheduled).toEqual(['renewal:a']);
    expect(store.get('renewal:a')?.fireAt).toBe(at(2027, 1, 2));
  });

  it('came due while blocked; the first reconcile after they are allowed catches it up (R3)', async () => {
    const { deps } = fakeDeps();
    const log: ReminderLog = { 'renewal:a:2027-01-04': { at: due, settled: false } };
    // Blocked at 08:00: allowedSince is cleared.
    const blocked = await reconcileReminders(
      input([sub('a', '2027-01-04')], {}, new Date(2027, 0, 1, 8), { notificationsAllowed: false }),
      fakeDeps().deps,
    );
    expect(blocked.allowedSince).toBeNull();
    // Allowed again; first reconcile at 11:30, after the 09:00 reminder came due (and wasn't listed).
    const allowed = await reconcileReminders(
      input([sub('a', '2027-01-04')], log, now, { allowedSince: blocked.allowedSince }),
      deps,
    );
    expect(allowed.allowedSince).toBe(now.getTime());
    expect(allowed.scheduled).toEqual(['renewal:a']);
    expect(allowed.log['renewal:a:2027-01-04']).toEqual({ at: at(2027, 1, 2), settled: false });
  });

  it('allowedSince is kept while allowed and set when it was unknown', async () => {
    const kept = await reconcileReminders(input([], {}, now, { allowedSince: 123 }), fakeDeps().deps);
    expect(kept.allowedSince).toBe(123);
    const unknown = await reconcileReminders(input([], {}, now, { allowedSince: null }), fakeDeps().deps);
    expect(unknown.allowedSince).toBe(now.getTime());
  });

  it('firedOccurrences: settled, or after the boot with notifications allowed', () => {
    const log: ReminderLog = {
      settled: { at: due, settled: true },
      afterBoot: { at: due, settled: false },
      future: { at: at(2027, 2, 1), settled: false },
    };
    expect([...firedOccurrences(log, now, BOOT)].sort()).toEqual(['afterBoot', 'settled']);
    expect([...firedOccurrences(log, now, bootAfter)]).toEqual(['settled']);
    expect([...firedOccurrences(log, now, BOOT, null)]).toEqual(['settled']);
  });
});
