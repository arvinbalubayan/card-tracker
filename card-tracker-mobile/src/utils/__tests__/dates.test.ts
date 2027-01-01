import { addCycle, addDays, daysBetween, formatNextCharge, formatShortDate, isDateOnly, makeDateOnly } from '../dates';

describe('calendar dates', () => {
  it('reads "YYYY-MM-DD" as a local date', () => {
    expect(formatShortDate('2026-12-20', 'en-GB')).toBe('20 Dec 2026');
    expect(isDateOnly('2026-02-30')).toBe(false);
    expect(makeDateOnly(2028, 2, 29)).toBe('2028-02-29');
  });

  it('adds a cycle, clamping to the end of a shorter month', () => {
    expect(addCycle('2026-01-31', 'monthly')).toBe('2026-02-28');
    expect(addCycle('2026-12-20', 'monthly')).toBe('2027-01-20');
    expect(addCycle('2028-02-29', 'yearly')).toBe('2029-02-28');
    expect(addCycle('2026-12-28', 'weekly')).toBe('2027-01-04');
  });

  it('counts days and adds them', () => {
    expect(daysBetween('2026-11-20', '2026-12-20')).toBe(30);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('formats the next charge relative to today', () => {
    const today = new Date(2026, 11, 23);
    expect(formatNextCharge('2026-12-23', today)).toBe('Today');
    expect(formatNextCharge('2026-12-24', today)).toBe('Tomorrow');
    expect(formatNextCharge('2026-12-28', today)).toBe('in 5 days');
    expect(formatNextCharge('2026-12-18', today, 'en-GB')).toBe('Was due 18 Dec');
    expect(formatNextCharge('2027-03-01', today, 'en-GB')).toBe('1 Mar 2027');
  });
});
