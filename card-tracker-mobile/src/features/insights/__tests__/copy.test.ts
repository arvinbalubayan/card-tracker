import {
  HISTORY,
  INSIGHTS,
  monthTotalsA11y,
  monthTotalsLine,
  shortMonthLabel,
  spendingWord,
  unconfirmedLine,
} from '../copy';
import { isMonthKey, nextMonth, previousMonth } from '../types';

// Insights copy with logic in it (design 5.1, 5.2), and the month helpers.
describe('Insights copy', () => {
  it('counts one and many', () => {
    expect(unconfirmedLine(1)).toBe('1 unconfirmed charge, not counted');
    expect(unconfirmedLine(3)).toBe('3 unconfirmed charges, not counted');
    expect(HISTORY.summary(1, 1)).toBe('1 filter · 1 charge');
    expect(HISTORY.summary(2, 5)).toBe('2 filters · 5 charges');
    expect(HISTORY.found(0)).toBe('No charges found');
    expect(HISTORY.found(2)).toBe('2 charges found');
  });

  it('names the spending by currency', () => {
    expect(spendingWord('PHP')).toBe('peso');
    expect(spendingWord('USD')).toBe('US dollar');
    expect(spendingWord('XYZ')).toBe('XYZ');
  });

  it('shows and says the month totals', () => {
    expect(monthTotalsLine([])).toBe('Nothing confirmed');
    expect(monthTotalsLine([{ currency: 'PHP', totalMinor: 321550 }, { currency: 'USD', totalMinor: 2000 }])).toBe(
      '₱3,215.50 · USD 20.00 confirmed',
    );
    expect(monthTotalsA11y('December 2026', [])).toBe('December 2026. Nothing confirmed.');
    expect(monthTotalsA11y('December 2026', [{ currency: 'PHP', totalMinor: 100 }])).toBe(
      'December 2026. Confirmed total for the charges shown: 1.00 Philippine pesos.',
    );
    expect(
      monthTotalsA11y('December 2026', [
        { currency: 'PHP', totalMinor: 100 },
        { currency: 'USD', totalMinor: 200 },
        { currency: 'JPY', totalMinor: 300 },
      ]),
    ).toBe('December 2026. Confirmed total for the charges shown: 1.00 Philippine pesos, 2.00 US dollars, and 300 Japanese yen.');
  });

  it('labels a month for a chip', () => {
    expect(shortMonthLabel('2026-12', 'en-GB')).toBe('Dec 2026');
    expect(INSIGHTS.emptyMonthTitle('December 2026')).toBe('No charges in December 2026');
  });
});

describe('month keys', () => {
  it('steps across the year', () => {
    expect(nextMonth('2026-12')).toBe('2027-01');
    expect(nextMonth('2026-09')).toBe('2026-10');
    expect(previousMonth('2027-01')).toBe('2026-12');
    expect(previousMonth('2026-10')).toBe('2026-09');
  });

  it('leaves a value that is not a month alone', () => {
    expect(isMonthKey('2026-13')).toBe(false);
    expect(nextMonth('soon' as never)).toBe('soon');
    expect(previousMonth('soon' as never)).toBe('soon');
  });
});
