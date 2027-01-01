import { addCard, createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';
import { formatSourcesSpoken, sourceLabel } from '../../../constants/sources';
import { normaliseSearch, SEARCH_MAX, searchPattern } from '../../../utils/search';
import type { NewCharge } from '../../subscriptions/types';
import {
  activeFilterCount,
  compareCurrency,
  loadHistoryMeta,
  loadHistoryPage,
  loadMonthSummary,
  sharePercent,
  TOP_MERCHANTS,
} from '../insightsService';
import { isMonthKey, monthOf, nextMonth, previousMonth } from '../types';

// Made-up merchants and cards only.
describe('insights helpers', () => {
  it('sharePercent rounds half up in integers, with "<1%" for a tiny share', () => {
    expect(sharePercent(1, 2)).toEqual({ text: '50%', value: 50 });
    expect(sharePercent(1, 3)).toEqual({ text: '33%', value: 33 });
    expect(sharePercent(2, 3)).toEqual({ text: '67%', value: 67 });
    expect(sharePercent(1, 200)).toEqual({ text: '1%', value: 1 }); // 0.5 rounds up
    expect(sharePercent(1, 201)).toEqual({ text: '<1%', value: 0 });
    expect(sharePercent(0, 100)).toEqual({ text: '0%', value: 0 });
    expect(sharePercent(5, 0)).toEqual({ text: '0%', value: 0 });
    expect(sharePercent(999_999_999, 999_999_999)).toEqual({ text: '100%', value: 100 });
  });

  it('PHP first, then currencies A to Z', () => {
    expect(['USD', 'EUR', 'PHP', 'JPY'].sort(compareCurrency)).toEqual(['PHP', 'EUR', 'JPY', 'USD']);
  });

  it('counts active filters, search as one', () => {
    expect(activeFilterCount({})).toBe(0);
    expect(activeFilterCount({ search: '  ' })).toBe(0);
    expect(activeFilterCount({ cardId: 'unassigned', month: '2026-12', source: 'manual', status: 'confirmed', search: 'x' })).toBe(5);
  });

  it('month keys', () => {
    expect(nextMonth('2026-12')).toBe('2027-01');
    expect(previousMonth('2027-01')).toBe('2026-12');
    expect(isMonthKey('2026-13')).toBe(false);
    expect(monthOf('2026-12-31')).toBe('2026-12');
    expect(monthOf(new Date(2027, 0, 1))).toBe('2027-01');
  });

  it('search normalisation ignores case and accents and escapes LIKE characters', () => {
    expect(normaliseSearch('  Nestlé   CAFÉ ')).toBe('nestle cafe');
    expect(searchPattern('PIÑA')).toBe('%pina%');
    expect(searchPattern('50%_off\\')).toBe('%50\\%\\_off\\\\%');
    expect(searchPattern('   ')).toBeNull();
    expect(searchPattern('a'.repeat(SEARCH_MAX + 10))).toBe(`%${'a'.repeat(SEARCH_MAX)}%`);
  });

  it('"Added by hand" is last in the source order, with its own spoken phrase', () => {
    expect(sourceLabel('manual')).toBe('Added by hand');
    expect(formatSourcesSpoken(['manual'])).toBe('added by hand');
    expect(formatSourcesSpoken(['manual', 'pasted-text'])).toBe('from pasted text, added by hand');
    expect(formatSourcesSpoken(['shared-text', 'sms-notification'])).toBe('from SMS and shared text');
    expect(formatSourcesSpoken([])).toBe('');
  });
});

describe('loadMonthSummary and history pages', () => {
  let t: LedgerDb;
  const charge = (over: Partial<NewCharge>): NewCharge => ({
    cardId: 'visa',
    subscriptionId: null,
    merchant: 'Shop',
    serviceKey: 'm:shop',
    amountMinor: 100,
    currency: 'PHP',
    chargedAt: '2026-12-10',
    cardBrand: null,
    cardFirst4: null,
    cardLast4: null,
    sources: ['manual'],
    ...over,
  });

  beforeEach(async () => {
    t = await createLedgerDb();
    await addCard(t.db, { id: 'visa', nickname: 'Everyday Visa', last4: '1234' });
    await addCard(t.db, { id: 'travel', nickname: 'Travel Card', last4: '9876' });
  });
  afterEach(() => t.db.close());

  it('sorts totals and cards (Unassigned last) and keeps the top 5 merchants per currency', async () => {
    await t.repos.charges.insert(charge({ currency: 'USD', amountMinor: 500 }));
    await t.repos.charges.insert(charge({ cardId: null, amountMinor: 99999 }));
    await t.repos.charges.insert(charge({ cardId: 'travel', amountMinor: 300 }));
    await t.repos.charges.insert(charge({ amountMinor: 200 }));
    for (let i = 0; i < 7; i += 1) {
      await t.repos.charges.insert(charge({ merchant: `Store ${i}`, serviceKey: `m:store-${i}`, amountMinor: 10 + i }));
    }
    const s = await loadMonthSummary('2026-12', t.repos);
    expect(s.totals.map((x) => x.currency)).toEqual(['PHP', 'USD']);
    expect(s.byCard.map((x) => [x.currency, x.cardId])).toEqual([
      ['PHP', 'travel'],
      ['PHP', 'visa'],
      ['PHP', null],
      ['USD', 'visa'],
    ]);
    const php = s.topMerchants.filter((m) => m.currency === 'PHP');
    expect(php).toHaveLength(TOP_MERCHANTS);
    expect(php[0]?.merchant).toBe('Shop');
    expect(s.bounds).toEqual({ earliest: '2026-12', latest: '2026-12' });
  });

  it('gives a cursor only when the page is full', async () => {
    for (let i = 1; i <= 3; i += 1) await t.repos.charges.insert(charge({ chargedAt: `2026-12-0${i}` }));
    const first = await loadHistoryPage({}, null, t.repos, 2);
    expect(first.charges).toHaveLength(2);
    expect(first.next).not.toBeNull();
    const second = await loadHistoryPage({}, first.next, t.repos, 2);
    expect(second.charges.map((c) => c.chargedAt)).toEqual(['2026-12-01']);
    expect(second.next).toBeNull();
    expect(await loadHistoryMeta({ search: 'nothing' }, t.repos)).toMatchObject({ count: 0, anyCharges: true, months: ['2026-12'] });
  });
});
