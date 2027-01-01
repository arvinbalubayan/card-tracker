import { daysUntilExpiry, getExpiryStatus, isExpiringThisMonth, lastValidDay } from '../expiry';

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 10, 30);

describe('lastValidDay', () => {
  it('is the last day of the expiry month', () => {
    expect(lastValidDay(2, 2028).getDate()).toBe(29); // leap year
    expect(lastValidDay(2, 2027).getDate()).toBe(28);
    expect(lastValidDay(12, 2026).getDate()).toBe(31);
    expect(lastValidDay(4, 2027).getDate()).toBe(30);
  });
});

describe('getExpiryStatus', () => {
  const today = day(2026, 12, 22);

  it('is still soon (not expired) on the last day of the expiry month, and expired the day after', () => {
    expect(getExpiryStatus(12, 2026, day(2026, 12, 31))).toBe('soon');
    expect(getExpiryStatus(12, 2026, day(2027, 1, 1))).toBe('expired');
  });

  it('expired when the month has passed', () => {
    expect(getExpiryStatus(11, 2026, today)).toBe('expired');
    expect(getExpiryStatus(3, 2026, today)).toBe('expired');
  });

  it('soon when the last valid day is 0 to 60 days away', () => {
    expect(getExpiryStatus(12, 2026, today)).toBe('soon'); // 9 days
    expect(getExpiryStatus(1, 2027, today)).toBe('soon'); // 40 days
    expect(getExpiryStatus(2, 2027, today)).toBe('ok'); // 68 days
  });

  it('boundary: exactly 60 days is soon, 61 is ok', () => {
    // 31 Jan 2027 is 60 days after 2 Dec 2026, and 61 days after 1 Dec 2026.
    expect(daysUntilExpiry(1, 2027, day(2026, 12, 2))).toBe(60);
    expect(getExpiryStatus(1, 2027, day(2026, 12, 2))).toBe('soon');
    expect(daysUntilExpiry(1, 2027, day(2026, 12, 1))).toBe(61);
    expect(getExpiryStatus(1, 2027, day(2026, 12, 1))).toBe('ok');
  });

  it('ok when far away', () => {
    expect(getExpiryStatus(8, 2027, today)).toBe('ok');
  });
});

describe('isExpiringThisMonth', () => {
  it('matches the current month only', () => {
    expect(isExpiringThisMonth(12, 2026, day(2026, 12, 22))).toBe(true);
    expect(isExpiringThisMonth(1, 2027, day(2026, 12, 22))).toBe(false);
  });
});
