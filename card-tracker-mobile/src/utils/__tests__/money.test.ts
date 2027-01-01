import {
  amountInputText,
  formatMoney,
  formatMoneyA11y,
  monthlyTotals,
  parseAmountInput,
} from '../money';

describe('formatMoney (design spec 4)', () => {
  it('shows ₱ for PHP and the ISO code for other currencies', () => {
    expect(formatMoney(54900, 'PHP')).toBe('₱549.00');
    expect(formatMoney(999, 'USD')).toBe('USD 9.99');
    expect(formatMoney(123456789, 'PHP')).toBe('₱1,234,567.89');
  });

  it('uses no fraction digits for zero-exponent currencies', () => {
    expect(formatMoney(1500, 'JPY')).toBe('JPY 1,500');
    expect(formatMoney(5, 'PHP')).toBe('₱0.05');
  });

  it('reads the currency name for screen readers', () => {
    expect(formatMoneyA11y(54900, 'PHP')).toBe('549.00 Philippine pesos');
    expect(formatMoneyA11y(999, 'USD')).toBe('9.99 US dollars');
  });
});

describe('parseAmountInput', () => {
  it.each([
    ['549', 54900],
    ['549.5', 54950],
    ['549.50', 54950],
    ['1,299.00', 129900],
    ['₱549', 54900],
    ['PHP 549', 54900],
    ['$9.99', 999],
  ])('reads %s', (text, minor) => {
    expect(parseAmountInput(text, 'PHP')).toEqual({ ok: true, minor });
  });

  it('rejects empty, invalid, zero, too many decimals and too large', () => {
    expect(parseAmountInput('  ', 'PHP')).toEqual({ ok: false, error: 'empty' });
    expect(parseAmountInput('12,34', 'PHP')).toEqual({ ok: false, error: 'invalid' });
    expect(parseAmountInput('0.00', 'PHP')).toEqual({ ok: false, error: 'zero' });
    expect(parseAmountInput('1.234', 'PHP')).toEqual({ ok: false, error: 'decimals' });
    expect(parseAmountInput('1.5', 'JPY')).toEqual({ ok: false, error: 'noDecimals' });
    expect(parseAmountInput('10000000', 'PHP')).toEqual({ ok: false, error: 'tooLarge' });
  });

  it('round-trips the edit text', () => {
    expect(amountInputText(129900, 'PHP')).toBe('1299.00');
    expect(parseAmountInput(amountInputText(129900, 'PHP'), 'PHP')).toEqual({ ok: true, minor: 129900 });
  });
});

describe('monthlyTotals (AC11)', () => {
  it('adds per currency in integers with one rounding, PHP first', () => {
    const totals = monthlyTotals([
      { amountMinor: 54900, currency: 'PHP', cycle: 'monthly' },
      { amountMinor: 120000, currency: 'PHP', cycle: 'yearly' },
      { amountMinor: 999, currency: 'USD', cycle: 'monthly' },
      { amountMinor: 100, currency: 'USD', cycle: 'weekly' },
      { amountMinor: null, currency: 'PHP', cycle: 'monthly' },
    ]);
    // PHP: (12·54900 + 120000) / 12 = 64900. USD: (12·999 + 52·100) / 12 = 1432.33… → 1432.
    expect(totals).toEqual([
      { currency: 'PHP', monthlyMinor: 64900, count: 2 },
      { currency: 'USD', monthlyMinor: 1432, count: 2 },
    ]);
  });

  it('rounds half up', () => {
    // 6 / 12 = 0.5 → 1
    expect(monthlyTotals([{ amountMinor: 6, currency: 'PHP', cycle: 'yearly' }])[0]?.monthlyMinor).toBe(1);
  });
});
