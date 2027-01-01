import {
  addCycle,
  addDays,
  daysBetween,
  formatLongDate,
  formatNextCharge,
  formatNextChargeA11y,
  formatShortDate,
  isDateOnly,
  makeDateOnly,
} from '../dates';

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

describe('calendar date edge cases', () => {
  afterEach(() => jest.useRealTimers());

  it('formats full timestamps, and returns "" for text that is not a date', () => {
    expect(formatShortDate('2026-12-20T10:00:00', 'en-GB')).toBe('20 Dec 2026');
    expect(formatShortDate('not a date')).toBe('');
    expect(formatLongDate('2026-12-20', 'en-GB')).toBe('20 December 2026');
    expect(formatLongDate('2026-13-45')).toBe('');
  });

  it('leaves text that is not a calendar date alone', () => {
    expect(addCycle('soon', 'monthly')).toBe('soon');
    expect(addDays('2026-02-30', 1)).toBe('2026-02-30');
    expect(Number.isNaN(daysBetween('2026-12-01', 'later'))).toBe(true);
    expect(formatNextCharge('later', new Date(2026, 11, 23))).toBe('');
  });

  it('moves a monthly date in December into January', () => {
    expect(addCycle('2026-12-31', 'monthly')).toBe('2027-01-31');
    expect(addCycle('2026-03-31', 'monthly')).toBe('2026-04-30');
  });

  it('uses the current date when no "today" is given', () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 23, 9, 0) });
    expect(formatNextCharge('2026-12-24')).toBe('Tomorrow');
    expect(formatNextChargeA11y('2026-12-23', undefined, 'en-GB')).toBe('today, 23 December 2026');
  });

  it('says the next charge out loud', () => {
    const today = new Date(2026, 11, 23);
    expect(formatNextChargeA11y('2026-12-23', today, 'en-GB')).toBe('today, 23 December 2026');
    expect(formatNextChargeA11y('2026-12-24', today, 'en-GB')).toBe('tomorrow, 24 December 2026');
    expect(formatNextChargeA11y('2026-12-28', today, 'en-GB')).toBe('in 5 days, 28 December 2026');
    expect(formatNextChargeA11y('2027-01-22', today, 'en-GB')).toBe('in 30 days, 22 January 2027');
    expect(formatNextChargeA11y('2027-01-23', today, 'en-GB')).toBe('23 January 2027');
    expect(formatNextChargeA11y('2026-12-18', today, 'en-GB')).toBe('was due 18 December 2026');
  });

  it('switches from "in N days" to the date after 30 days', () => {
    const today = new Date(2026, 11, 23);
    expect(formatNextCharge('2027-01-22', today)).toBe('in 30 days');
    expect(formatNextCharge('2027-01-23', today, 'en-GB')).toBe('23 Jan 2027');
  });
});
