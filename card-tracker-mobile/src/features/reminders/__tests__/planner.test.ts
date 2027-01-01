/**
 * @jest-environment ./test/timeZoneEnvironment.js
 * @jest-environment-options {"timeZone": "Asia/Manila"}
 */
import {
  CARD_COLLAPSE_DAYS,
  MAX_SCHEDULED_REMINDERS,
  effectiveLeadDays,
  localTime,
  parseReminderTime,
  planReminders,
  reminderKindOf,
  wantsRenewalReminder,
  type PlannerCard,
  type PlannerInput,
  type PlannerSubscription,
  type ReminderSettings,
} from '../planner';

// Made-up services and cards only.
const SETTINGS: ReminderSettings = { renewalLeadDays: 3, expiryLeadDays: 60, reminderTime: '09:00' };

/** A local wall-clock time in the file's zone (Asia/Manila, UTC+8, no daylight saving). */
const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min);

const sub = (over: Partial<PlannerSubscription> = {}): PlannerSubscription => ({
  id: 's1',
  serviceName: 'Streamly',
  status: 'active',
  nextChargeDate: '2027-01-20',
  reminderLeadDays: null,
  ...over,
});

const card = (over: Partial<PlannerCard> = {}): PlannerCard => ({ id: 'c1', expMonth: 8, expYear: 2027, ...over });

const plan = (over: Partial<PlannerInput>) =>
  planReminders({ subscriptions: [], cards: [], settings: SETTINGS, now: at(2027, 1, 1, 8), ...over });

describe('planReminders: renewals (AC6, AC7)', () => {
  it('uses the Settings default: 3 days before, at the reminder time', () => {
    const { scheduled, deferred } = plan({ subscriptions: [sub()] });
    expect(deferred).toEqual([]);
    expect(scheduled).toEqual([
      {
        id: 'renewal:s1',
        kind: 'renewal',
        targetId: 's1',
        occurrence: 'renewal:s1:2027-01-20',
        fireAt: at(2027, 1, 17, 9).getTime(),
        title: 'Streamly renews in 3 days',
        body: 'Tap to see the details.',
        data: { id: 's1' },
      },
    ]);
  });

  it('the subscription override wins over the default', () => {
    const [r] = plan({ subscriptions: [sub({ reminderLeadDays: 7 })] }).scheduled;
    expect(r?.fireAt).toBe(at(2027, 1, 13, 9).getTime());
    expect(r?.title).toBe('Streamly renews in 7 days');
    const [one] = plan({ subscriptions: [sub({ reminderLeadDays: 1 })] }).scheduled;
    expect(one?.title).toBe('Streamly renews tomorrow');
  });

  it('an override of Off means no reminder, whatever the default', () => {
    expect(plan({ subscriptions: [sub({ reminderLeadDays: 0 })] }).scheduled).toEqual([]);
  });

  it('a default of Off still reminds a subscription with its own lead time', () => {
    const settings = { ...SETTINGS, renewalLeadDays: 0 };
    expect(plan({ settings, subscriptions: [sub()] }).scheduled).toEqual([]);
    expect(plan({ settings, subscriptions: [sub({ reminderLeadDays: 14 })] }).scheduled.map((r) => r.fireAt)).toEqual([
      at(2027, 1, 6, 9).getTime(),
    ]);
  });

  it('skips cancelled subscriptions and ones without a next date', () => {
    expect(
      plan({ subscriptions: [sub({ status: 'cancelled' }), sub({ id: 's2', nextChargeDate: null })] }).scheduled,
    ).toEqual([]);
  });

  it('skips a renewal that has already passed', () => {
    expect(plan({ subscriptions: [sub({ nextChargeDate: '2026-12-31' })] }).scheduled).toEqual([]);
  });

  describe('catch-up (decision 1)', () => {
    it('a passed reminder day moves to today at the reminder time when that is still ahead', () => {
      const [r] = plan({ subscriptions: [sub({ nextChargeDate: '2027-01-02' })], now: at(2027, 1, 1, 8) }).scheduled;
      expect(r?.fireAt).toBe(at(2027, 1, 1, 9).getTime());
      expect(r?.title).toBe('Streamly renews tomorrow');
    });

    it('moves to tomorrow when today’s reminder time has passed', () => {
      const [r] = plan({ subscriptions: [sub({ nextChargeDate: '2027-01-02' })], now: at(2027, 1, 1, 10) }).scheduled;
      expect(r?.fireAt).toBe(at(2027, 1, 2, 9).getTime());
      expect(r?.title).toBe('Streamly renews today');
    });

    it('reminds on the renewal day itself, before the reminder time', () => {
      const [r] = plan({ subscriptions: [sub({ nextChargeDate: '2027-01-01' })], now: at(2027, 1, 1, 8) }).scheduled;
      expect(r?.fireAt).toBe(at(2027, 1, 1, 9).getTime());
      expect(r?.title).toBe('Streamly renews today');
    });

    it('gives up once the next reminder time is after the renewal', () => {
      expect(plan({ subscriptions: [sub({ nextChargeDate: '2027-01-01' })], now: at(2027, 1, 1, 10) }).scheduled).toEqual(
        [],
      );
    });

    it('never catches up an occurrence that has already fired', () => {
      const fired = new Set(['renewal:s1:2027-01-02']);
      expect(plan({ subscriptions: [sub({ nextChargeDate: '2027-01-02' })], fired }).scheduled).toEqual([]);
      // The next renewal is a new occurrence.
      expect(plan({ subscriptions: [sub({ nextChargeDate: '2027-02-02' })], fired }).scheduled).toHaveLength(1);
    });
  });

  it('a reminder exactly at "now" counts as passed', () => {
    const [r] = plan({ subscriptions: [sub({ nextChargeDate: '2027-01-04' })], now: at(2027, 1, 1, 9) }).scheduled;
    expect(r?.fireAt).toBe(at(2027, 1, 2, 9).getTime());
    expect(r?.title).toBe('Streamly renews in 2 days');
  });
});

describe('planReminders: card expiry (AC6, decision 2)', () => {
  it('60 days before the end of the expiry month, plus the 1st of the month', () => {
    const { scheduled } = plan({ cards: [card()] });
    expect(scheduled.map((r) => [r.id, r.occurrence, r.fireAt, r.title, r.body, r.data])).toEqual([
      [
        'card-early:c1',
        'card-early:c1:2027-08',
        at(2027, 7, 2, 9).getTime(),
        'A card expires soon',
        'Tap to see which card and update its subscriptions.',
        { id: 'c1' },
      ],
      [
        'card-month:c1',
        'card-month:c1:2027-08',
        at(2027, 8, 1, 9).getTime(),
        'A card expires soon',
        'It expires at the end of this month. Tap to see which one.',
        { id: 'c1' },
      ],
    ]);
  });

  it(`collapses the two when they are within ${CARD_COLLAPSE_DAYS} days: only the 1st-of-month one`, () => {
    const lead30 = { ...SETTINGS, expiryLeadDays: 30 };
    // March: 31 March less 30 days is 1 March, the same day.
    expect(plan({ settings: lead30, cards: [card({ expMonth: 3 })] }).scheduled.map((r) => r.id)).toEqual([
      'card-month:c1',
    ]);
    // February 2027: 28 February less 30 days is 29 January, 3 days before the 1st.
    expect(plan({ settings: lead30, cards: [card({ expMonth: 2 })] }).scheduled.map((r) => r.id)).toEqual([
      'card-month:c1',
    ]);
    // 14 days: 17 August, 16 days after the 1st, so both.
    expect(
      plan({ settings: { ...SETTINGS, expiryLeadDays: 14 }, cards: [card()] }).scheduled.map((r) => [r.id, r.fireAt]),
    ).toEqual([
      ['card-month:c1', at(2027, 8, 1, 9).getTime()],
      ['card-early:c1', at(2027, 8, 17, 9).getTime()],
    ]);
  });

  it('skips a card reminder that has passed (no catch-up) and cards already expired', () => {
    // January 2027: the 60-day one was 2 December.
    expect(plan({ cards: [card({ expMonth: 1 })] }).scheduled.map((r) => r.id)).toEqual(['card-month:c1']);
    expect(plan({ cards: [card({ expMonth: 12, expYear: 2026 })] }).scheduled).toEqual([]);
  });

  it('expiry reminders Off schedules none; a bad expiry is ignored', () => {
    expect(plan({ settings: { ...SETTINGS, expiryLeadDays: 0 }, cards: [card()] }).scheduled).toEqual([]);
    expect(plan({ cards: [card({ expMonth: 13 }), card({ id: 'c2', expMonth: 0 })] }).scheduled).toEqual([]);
  });
});

describe('planReminders: time and zone', () => {
  it('fires at the reminder time in the device zone (Asia/Manila is UTC+8)', () => {
    const [r] = plan({ settings: { ...SETTINGS, reminderTime: '07:30' }, subscriptions: [sub()] }).scheduled;
    expect(r?.fireAt).toBe(Date.UTC(2027, 0, 16, 23, 30));
  });

  it('parses "HH:mm" and falls back to 09:00', () => {
    expect(parseReminderTime('21:05')).toEqual({ hours: 21, minutes: 5 });
    expect(parseReminderTime('00:00')).toEqual({ hours: 0, minutes: 0 });
    for (const bad of ['24:00', '9:00', '09:60', '', 'nine']) expect(parseReminderTime(bad)).toEqual({ hours: 9, minutes: 0 });
    expect(localTime('2027-01-17', { hours: 9, minutes: 0 })).toBe(Date.UTC(2027, 0, 17, 1, 0));
  });
});

describe('planReminders: order and cap (AC9)', () => {
  it('soonest first, then by identifier', () => {
    const { scheduled } = plan({
      subscriptions: [
        sub({ id: 'b', nextChargeDate: '2027-01-10' }),
        sub({ id: 'a', nextChargeDate: '2027-01-10' }),
        sub({ id: 'c', nextChargeDate: '2027-01-05' }),
      ],
      cards: [card({ expMonth: 1 })],
    });
    expect(scheduled.map((r) => r.id)).toEqual(['card-month:c1', 'renewal:c', 'renewal:a', 'renewal:b']);
  });

  it(`schedules at most ${MAX_SCHEDULED_REMINDERS}, keeping the rest as deferred`, () => {
    const subscriptions = Array.from({ length: 60 }, (_, i) =>
      sub({ id: `s${String(i).padStart(2, '0')}`, nextChargeDate: `2027-0${1 + Math.floor(i / 28)}-${String((i % 28) + 1).padStart(2, '0')}` }),
    );
    const { scheduled, deferred } = plan({ subscriptions, now: at(2026, 12, 1) });
    expect(scheduled).toHaveLength(MAX_SCHEDULED_REMINDERS);
    expect(deferred).toHaveLength(10);
    const times = [...scheduled, ...deferred].map((r) => r.fireAt);
    expect(times).toEqual([...times].sort((x, y) => x - y));
    expect(Math.max(...scheduled.map((r) => r.fireAt))).toBeLessThanOrEqual(Math.min(...deferred.map((r) => r.fireAt)));
    expect(MAX_SCHEDULED_REMINDERS).toBeLessThan(500);
  });

  it('honours a smaller limit', () => {
    const { scheduled, deferred } = plan({ subscriptions: [sub(), sub({ id: 's2' })], limit: 1 });
    expect(scheduled.map((r) => r.id)).toEqual(['renewal:s1']);
    expect(deferred.map((r) => r.id)).toEqual(['renewal:s2']);
  });
});

describe('planReminders: content (AC8)', () => {
  it('holds only the name and the id: no amount, card digits, nickname or bank', () => {
    const { scheduled } = plan({ subscriptions: [sub()], cards: [card()] });
    for (const r of scheduled) {
      expect(Object.keys(r.data)).toEqual(['id']);
      expect(`${r.title} ${r.body}`).not.toMatch(/\d{4}|₱|PHP|USD|Visa|Mastercard|Bank/);
    }
  });
});

describe('helpers', () => {
  it('effectiveLeadDays and wantsRenewalReminder', () => {
    expect(effectiveLeadDays({ reminderLeadDays: null }, SETTINGS)).toBe(3);
    expect(effectiveLeadDays({ reminderLeadDays: 0 }, SETTINGS)).toBe(0);
    expect(wantsRenewalReminder(sub(), SETTINGS)).toBe(true);
    expect(wantsRenewalReminder(sub({ reminderLeadDays: 0 }), SETTINGS)).toBe(false);
    expect(wantsRenewalReminder(sub({ status: 'cancelled' }), SETTINGS)).toBe(false);
    expect(wantsRenewalReminder(sub({ nextChargeDate: 'soon' }), SETTINGS)).toBe(false);
  });

  it('reminderKindOf tells reminders from the charge alert', () => {
    expect(reminderKindOf('renewal:s1')).toBe('renewal');
    expect(reminderKindOf('card-early:c1')).toBe('card-early');
    expect(reminderKindOf('card-month:c1')).toBe('card-month');
    expect(reminderKindOf('charge-recorded')).toBeNull();
  });
});
