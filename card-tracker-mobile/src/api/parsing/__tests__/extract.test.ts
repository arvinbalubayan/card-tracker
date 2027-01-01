import {
  cleanMerchant,
  displayMerchant,
  findAmount,
  findAmounts,
  findBrand,
  findCardDigits,
  findChargeDate,
  findCycle,
  findDates,
  findLabelledDate,
  findMerchantAfter,
  NEXT_DATE_LABELS,
} from '../extract';

// Made-up snippets only.
const one = (text: string) => findAmounts(text).map(({ amountMinor, currency }) => ({ amountMinor, currency }));

describe('findAmounts (AC5)', () => {
  it.each([
    ['Total: ₱549.00', 54900, 'PHP'],
    ['Total: PHP 549.00', 54900, 'PHP'],
    ['Total: Php549.00', 54900, 'PHP'],
    ['total: php 549.00', 54900, 'PHP'],
    ['Paid 549.00 php.', 54900, 'PHP'],
    ['Paid 549php today', 54900, 'PHP'],
    ['Paid 549.00 Php today', 54900, 'PHP'],
    ['Paid 549.00 PHP today', 54900, 'PHP'],
    ['Charged $9.99', 999, 'USD'],
    ['Charged US$9.99', 999, 'USD'],
    ['Charged 9.99 USD', 999, 'USD'],
    ['Charged SGD 12.00', 1200, 'SGD'],
    ['Amount JPY 1,500', 1500, 'JPY'],
    ['Bought P549.00 worth', 54900, 'PHP'],
    ['Total PHP 1,299.50', 129950, 'PHP'],
  ])('%s', (text, amountMinor, currency) => {
    expect(one(text)).toEqual([{ amountMinor, currency }]);
  });

  it('does not read a lower-case "php" followed by another word as a currency (R6)', () => {
    expect(one('Attached are 2 php files for review')).toEqual([]);
    expect(one('Paid 549.00 php today')).toEqual([]);
    expect(one('Fixed 2 php bugs, 3 left')).toEqual([]);
  });

  it('ignores zero and amounts with more than 15 digits', () => {
    expect(one('Total: PHP 0.00')).toEqual([]);
    expect(one('Total: PHP 1234567890123456.00')).toEqual([]);
  });

  it('refuses European-format amounts instead of misreading them', () => {
    expect(one('Total EUR 1.299,00')).toEqual([]);
    expect(one('Total 1.299,00 EUR')).toEqual([]);
    expect(one('Total €1.299,00')).toEqual([]);
  });

  it('refuses JPY with decimals beyond its exponent', () => {
    expect(one('JPY 1500.50')).toEqual([]);
  });

  it('does not read a bare P without two decimals or a P inside a word', () => {
    expect(one('Ref P1A2 and P549')).toEqual([]);
    expect(one('APP549.00')).toEqual([]);
  });

  it('prefers the labelled total over an available credit amount', () => {
    const text = 'Available credit: PHP 50,000.00. Total amount: PHP 549.00 at SAMPLE SHOP.';
    expect(findAmount(text, /total amount/i)).toMatchObject({ amountMinor: 54900, currency: 'PHP' });
  });
});

describe('findDates', () => {
  it('reads numeric dates month first by default, day first when asked', () => {
    expect(findDates('on 03/04/2026').map((d) => d.date)).toEqual(['2026-03-04']);
    expect(findDates('on 03/04/2026', 'dmy').map((d) => d.date)).toEqual(['2026-04-03']);
  });

  it('treats a first number above 12 as the day', () => {
    expect(findDates('on 20/12/2026').map((d) => d.date)).toEqual(['2026-12-20']);
    expect(findDates('on 12/20/2026', 'dmy').map((d) => d.date)).toEqual(['2026-12-20']);
  });

  it('reads ISO and month names, and skips impossible dates', () => {
    expect(findDates('2026-12-20, Dec 21, 2026 and 22 December 2026').map((d) => d.date)).toEqual([
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
    ]);
    expect(findDates('on 02/30/2026')).toEqual([]);
  });
});

describe('findCardDigits (AC7)', () => {
  it.each([
    ['Visa ending in 1234', { last4: '1234', brand: 'visa' }],
    ['card ending 4821', { last4: '4821' }],
    ['Mastercard •••• 9876', { last4: '9876', brand: 'mastercard' }],
    ['card xxxx-xxxx-xxxx-5678', { last4: '5678' }],
    ['VISA-4321 was used', { last4: '4321', brand: 'visa' }],
    ['5412-XXXX-XXXX-5678', { first4: '5412', last4: '5678' }],
    ['card ****1234 charged', { last4: '1234' }],
    ['card ** ** 1234', { last4: '1234' }],
    ['card xxxx xxxx xxxx 1234', { last4: '1234' }],
    ['card •• 1234', { last4: '1234' }],
  ])('%s', (text, expected) => {
    expect(findCardDigits(text)).toEqual(expected);
  });

  it('never reads card digits from a full number', () => {
    expect(findCardDigits('VISA-4111 1111 1111 1111').last4).toBeUndefined();
    expect(findCardDigits('VISA-4111-1111-1111-1111').last4).toBeUndefined();
    expect(findCardDigits('card 4111111111111111').last4).toBeUndefined();
  });

  it('does not read a mask with a single mask character or doubled separators', () => {
    expect(findCardDigits('ref x 1234').last4).toBeUndefined();
    expect(findCardDigits('ref x-x 1234').last4).toBeUndefined();
    expect(findCardDigits('ref xx  -1234').last4).toBeUndefined();
  });

  it('reads the last 4 after a long separator line of asterisks (M1)', () => {
    expect(findCardDigits(`${'*'.repeat(200)}\ncard ending in 4321`).last4).toBe('4321');
    expect(findCardDigits(`${'*'.repeat(200)} 4321`).last4).toBe('4321');
    expect(findCardDigits('*'.repeat(200)).last4).toBeUndefined();
  });
});

describe('cleanMerchant', () => {
  it('collapses spaces, drops trailing punctuation and keeps 60 characters', () => {
    expect(cleanMerchant('  SAMPLE   SHOP.,; ')).toBe('SAMPLE SHOP');
    expect(cleanMerchant(`A${'.'.repeat(5000)}B`)).toBe('A');
    expect(cleanMerchant(`SAMPLE SHOP${' -'.repeat(5000)}`)).toBe('SAMPLE SHOP');
    expect(cleanMerchant('x'.repeat(100))).toHaveLength(60);
  });
});

describe('findMerchantAfter', () => {
  it('never returns a full card number as the merchant (L2)', () => {
    expect(findMerchantAfter('BDO: purchase of PHP 5.00 at 4111 1111 1111 1111 on 12/20/2026')).toBeNull();
    expect(findMerchantAfter('purchase at 4111-1111-1111-1111.')).toBeNull();
    expect(findMerchantAfter('purchase at 411111111111')).toBeNull();
  });

  it('keeps merchants with a few digits', () => {
    expect(findMerchantAfter('purchase at 7-ELEVEN 1234 on 12/20/2026')).toBe('7-ELEVEN 1234');
  });
});

describe('review R1: "card 1234" and a month/day after the merchant', () => {
  it('reads "card 1234" only when the 4 digits stand alone, and only as a last resort', () => {
    expect(findCardDigits('PHP 549.00 was charged to card 1234 at NETFLIX.COM').last4).toBe('1234');
    expect(findCardDigits('charged to card no. 5678 at SAMPLE').last4).toBe('5678');
    expect(findCardDigits('card 4111 1111 1111 1111').last4).toBeUndefined();
    expect(findCardDigits('card 4111-1111-1111-1111').last4).toBeUndefined();
    expect(findCardDigits('card 41111 at SAMPLE').last4).toBeUndefined();
    // A clearer pattern wins.
    expect(findCardDigits('card 2026 promo, card ending 9753').last4).toBe('9753');
  });

  it('ends the merchant at a month/day with no year, but not inside a name', () => {
    expect(findMerchantAfter('was used for PHP 1.00 at SM STORE 12/20 today')).toBe('SM STORE');
    expect(findMerchantAfter('was used for PHP 1.00 at SM STORE 1/5')).toBe('SM STORE');
    expect(findMerchantAfter('was used for PHP 1.00 at SHOP 24/7 on 12/20/2026')).toBe('SHOP 24/7');
    expect(findMerchantAfter('was used for PHP 1.00 at 7/11 MART on 12/20/2026')).toBe('7/11 MART');
  });
});

describe('findMerchantAfter on raw white space (AC20)', () => {
  it('collapses spaces and tabs itself, and keeps a line break as the end', () => {
    expect(findMerchantAfter('was used at SAMPLE \t  COFFEE   CO \t on 12/20/2026')).toBe('SAMPLE COFFEE CO');
    expect(findMerchantAfter('was used at SAMPLE SHOP \n\n  Thank you')).toBe('SAMPLE SHOP');
    expect(findMerchantAfter(`was used at${' \t'.repeat(5000)}SAMPLE on 12/20/2026`)).toBe('SAMPLE');
  });
});

describe('extract edge cases', () => {
  it('accepts label patterns that already have the global flag', () => {
    expect(findAmount('Tax ₱10.00 Total ₱549.00', /total/gi)?.amountMinor).toBe(54900);
  });

  it('falls back to the first amount when no label is followed by one', () => {
    expect(findAmount('₱12.00 then Total: nothing', /total/i)?.amountMinor).toBe(1200);
  });

  it('picks the brand named first', () => {
    expect(findBrand('Paid with Mastercard, not Visa')).toBe('mastercard');
    expect(findBrand('Visa first, then Mastercard')).toBe('visa');
    expect(findBrand('no card named')).toBeUndefined();
  });

  it('reads billing cycles', () => {
    expect(findCycle('Billed weekly')).toBe('weekly');
    expect(findCycle('Plan billed per month')).toBe('monthly');
    expect(findCycle('Annual plan')).toBe('yearly');
    expect(findCycle('One-time purchase')).toBeUndefined();
  });

  it('reads labelled and charge dates with the default month-first order', () => {
    const text = 'Paid 03/04/2026. Next billing date: 04/04/2026';
    expect(findLabelledDate(text, NEXT_DATE_LABELS)?.date).toBe('2026-04-04');
    // The next-charge date is skipped.
    expect(findChargeDate(text)).toBe('2026-03-04');
    expect(findChargeDate('No dates here')).toBeNull();
  });

  it('displayMerchant tidies a descriptor', () => {
    expect(displayMerchant('  NETFLIX.COM  ;')).toBe('NETFLIX.COM');
  });
});
