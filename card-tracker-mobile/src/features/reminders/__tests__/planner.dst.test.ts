/**
 * @jest-environment ./test/timeZoneEnvironment.js
 * @jest-environment-options {"timeZone": "America/New_York"}
 */
import { planReminders, type PlannerSubscription, type ReminderSettings } from '../planner';

// A zone with daylight saving: in 2027 New York moves to EDT (UTC-4) on 14 March at 02:00
// and back to EST (UTC-5) on 7 November. Made-up service only.
const sub = (nextChargeDate: string): PlannerSubscription => ({
  id: 's1',
  serviceName: 'Streamly',
  status: 'active',
  nextChargeDate,
  reminderLeadDays: null,
});

const plan = (nextChargeDate: string, reminderTime = '09:00', now = new Date(Date.UTC(2027, 0, 1, 12))) =>
  planReminders({
    subscriptions: [sub(nextChargeDate)],
    cards: [],
    settings: { renewalLeadDays: 3, expiryLeadDays: 60, reminderTime } satisfies ReminderSettings,
    now,
  }).scheduled[0]?.fireAt;

describe('planReminders in a daylight-saving zone', () => {
  it('keeps the wall-clock time on both sides of the spring change', () => {
    expect(plan('2027-03-13')).toBe(Date.UTC(2027, 2, 10, 14, 0)); // 09:00 EST
    expect(plan('2027-03-17')).toBe(Date.UTC(2027, 2, 14, 13, 0)); // 09:00 EDT, the change day
  });

  it('a time skipped by the change fires an hour later, as the phone clock does', () => {
    // 02:30 doesn't exist on 14 March: it becomes 03:30 EDT.
    expect(plan('2027-03-17', '02:30')).toBe(Date.UTC(2027, 2, 14, 7, 30));
  });

  it('keeps the wall-clock time across the autumn change', () => {
    expect(plan('2027-11-10', '09:00', new Date(Date.UTC(2027, 9, 1)))).toBe(Date.UTC(2027, 10, 7, 14, 0)); // 09:00 EST
    expect(plan('2027-11-09', '09:00', new Date(Date.UTC(2027, 9, 1)))).toBe(Date.UTC(2027, 10, 6, 13, 0)); // 09:00 EDT
  });
});
