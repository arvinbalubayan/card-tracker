import { addCard, createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';
import type { NewCharge } from '../../../features/subscriptions/types';
import { createChargesRepository } from '../chargesRepository';
import { MIGRATIONS, normaliseSearchV4, runMigrations } from '../migrations';
import { normaliseSearch } from '../../../utils/search';
import { createSqliteDriver } from '../../../../test/sqliteDriver';

// Made-up merchants and cards only.
let t: LedgerDb;

function charge(overrides: Partial<NewCharge> = {}): NewCharge {
  return {
    cardId: 'visa',
    subscriptionId: null,
    merchant: 'Streamly',
    serviceKey: 'streamly',
    amountMinor: 29900,
    currency: 'PHP',
    chargedAt: '2026-12-20',
    cardBrand: null,
    cardFirst4: null,
    cardLast4: null,
    sources: ['shared-text'],
    ...overrides,
  };
}

beforeEach(async () => {
  t = await createLedgerDb();
  await addCard(t.db, { id: 'visa', nickname: 'Everyday Visa', last4: '1234' });
  await addCard(t.db, { id: 'travel', nickname: 'Travel Card', brand: 'mastercard', last4: '9876' });
});
afterEach(() => t.db.close());

describe('payment history queries (AC3)', () => {
  it('pages newest first with a keyset cursor, never repeating or skipping a row', async () => {
    for (let i = 1; i <= 7; i += 1) {
      await t.repos.charges.insert(charge({ chargedAt: `2026-12-0${i}` }));
      await t.repos.charges.insert(charge({ chargedAt: `2026-12-0${i}`, merchant: 'Other Shop', serviceKey: 'm:other shop' }));
    }
    const seen: string[] = [];
    let cursor = null;
    for (let page = 0; page < 10; page += 1) {
      const rows = await t.repos.charges.listHistory({}, cursor, 3);
      if (rows.length === 0) break;
      seen.push(...rows.map((r) => r.id));
      const last = rows[rows.length - 1]!;
      cursor = { chargedAt: last.chargedAt, createdAt: last.createdAt, id: last.id };
    }
    expect(seen).toHaveLength(14);
    expect(new Set(seen).size).toBe(14);
    const all = await t.repos.charges.listHistory({}, null, 50);
    expect(all.map((r) => r.id)).toEqual(seen);
    expect(all.map((r) => r.chargedAt)).toEqual([...all.map((r) => r.chargedAt)].sort().reverse());
  });

  it('breaks ties on the same date and created_at by id, newest id first (N7)', async () => {
    let n = 0;
    const fixed = createChargesRepository(t.db, { newId: () => `tie-${String((n += 1)).padStart(2, '0')}`, now: () => '2026-12-20T00:00:00.000Z' });
    for (let i = 0; i < 7; i += 1) await fixed.insert(charge({}));
    const seen: string[] = [];
    let cursor = null;
    for (let page = 0; page < 5; page += 1) {
      const rows = await fixed.listHistory({}, cursor, 3);
      if (rows.length === 0) break;
      seen.push(...rows.map((r) => r.id));
      const last = rows[rows.length - 1]!;
      cursor = { chargedAt: last.chargedAt, createdAt: last.createdAt, id: last.id };
    }
    expect(seen).toEqual(['tie-07', 'tie-06', 'tie-05', 'tie-04', 'tie-03', 'tie-02', 'tie-01']);
    expect((await fixed.listForSubscription('none')).length).toBe(0);
  });

  it('5,000 charges: the history page reads the index, quickly (N7)', async () => {
    await t.db.withTransactionAsync(async () => {
      for (let i = 0; i < 5000; i += 1) {
        const date = `2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`;
        await t.db.runAsync(
          `INSERT INTO charges (id, card_id, merchant, merchant_search, service_key, amount_minor, currency, charged_at, sources, created_at)
            VALUES (?, 'visa', ?, ?, ?, 100, 'PHP', ?, '["manual"]', ?);`,
          [`bulk-${i}`, `Shop ${i % 300}`, `shop ${i % 300}`, `m:shop-${i % 300}`, date, `2026-12-01T00:00:${String(i % 60).padStart(2, '0')}.000Z`],
        );
      }
    });
    const plan = await t.db.getAllAsync<{ detail: string }>(
      'EXPLAIN QUERY PLAN SELECT id FROM charges WHERE 1 = 1 ORDER BY charged_at DESC, created_at DESC, id DESC LIMIT 50;',
      [],
    );
    expect(plan.map((p) => p.detail).join(' ')).toMatch(/idx_charges_history/);
    expect(plan.map((p) => p.detail).join(' ')).not.toMatch(/TEMP B-TREE/);

    const started = Date.now();
    let cursor = null;
    let total = 0;
    for (let page = 0; page < 10; page += 1) {
      const rows = await t.repos.charges.listHistory({}, cursor, 50);
      total += rows.length;
      const last = rows[rows.length - 1]!;
      cursor = { chargedAt: last.chargedAt, createdAt: last.createdAt, id: last.id };
    }
    await t.repos.charges.listHistory({ search: 'shop 12' }, null, 50);
    await t.repos.charges.historyMonthTotals({});
    expect(total).toBe(500);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('filters by card, Unassigned, month, source and status', async () => {
    await t.repos.charges.insert(charge({ chargedAt: '2026-11-30' }));
    await t.repos.charges.insert(charge({ cardId: 'travel', chargedAt: '2026-12-01', sources: ['pasted-text', 'manual'] }));
    await t.repos.charges.insert(charge({ cardId: null, chargedAt: '2026-12-31', sources: ['manual'] }));
    await t.repos.charges.insert(
      charge({ chargedAt: '2027-01-01', sources: ['sms-notification'], smsOrigins: ['messaging'], reviewState: 'unconfirmed' }),
    );
    const dates = async (filters: Parameters<typeof t.repos.charges.listHistory>[0]) =>
      (await t.repos.charges.listHistory(filters, null)).map((c) => c.chargedAt);

    expect(await dates({ cardId: 'travel' })).toEqual(['2026-12-01']);
    expect(await dates({ cardId: 'unassigned' })).toEqual(['2026-12-31']);
    expect(await dates({ month: '2026-12' })).toEqual(['2026-12-31', '2026-12-01']);
    expect(await dates({ source: 'manual' })).toEqual(['2026-12-31', '2026-12-01']);
    expect(await dates({ source: 'sms-notification' })).toEqual(['2027-01-01']);
    expect(await dates({ status: 'unconfirmed' })).toEqual(['2027-01-01']);
    expect(await dates({ status: 'confirmed', month: '2026-12', cardId: 'unassigned' })).toEqual(['2026-12-31']);
    expect(await t.repos.charges.countHistory({ month: '2026-12' })).toBe(2);
    await expect(t.repos.charges.listHistory({ month: '2026-13' }, null)).rejects.toThrow();
    await expect(t.repos.charges.listHistory({ source: 'email' as never }, null)).rejects.toThrow();
  });

  it('searches the stored normalised merchant: accents and case ignored, LIKE characters literal', async () => {
    await t.repos.charges.insert(charge({ merchant: 'Café Lumière', serviceKey: 'm:cafe lumiere' }));
    await t.repos.charges.insert(charge({ merchant: 'PIÑA MART', serviceKey: 'm:pina mart' }));
    await t.repos.charges.insert(charge({ merchant: '100% Deals_Shop', serviceKey: 'm:100 deals shop' }));
    const names = async (search: string) =>
      (await t.repos.charges.listHistory({ search }, null)).map((c) => c.merchant).sort();

    expect(await names('cafe')).toEqual(['Café Lumière']);
    expect(await names('LUMIÈRE')).toEqual(['Café Lumière']);
    expect(await names('pina')).toEqual(['PIÑA MART']);
    expect(await names('%')).toEqual(['100% Deals_Shop']);
    expect(await names('a_s')).toEqual([]);
    expect(await names('_')).toEqual(['100% Deals_Shop']);
    expect(await names('   ')).toHaveLength(3);
  });

  it('month totals for the group headers count confirmed charges only, per currency', async () => {
    await t.repos.charges.insert(charge({ amountMinor: 29900 }));
    await t.repos.charges.insert(charge({ amountMinor: 10001, chargedAt: '2026-12-02' }));
    await t.repos.charges.insert(charge({ amountMinor: 999, currency: 'USD' }));
    await t.repos.charges.insert(charge({ amountMinor: 50000, reviewState: 'unconfirmed', sources: ['sms-notification'] }));
    expect(await t.repos.charges.historyMonthTotals({})).toEqual([
      { month: '2026-12', currency: 'PHP', totalMinor: 39901, count: 2 },
      { month: '2026-12', currency: 'USD', totalMinor: 999, count: 1 },
    ]);
  });

  it('lists months and date bounds', async () => {
    expect(await t.repos.charges.dateBounds()).toBeNull();
    await t.repos.charges.insert(charge({ chargedAt: '2026-10-05' }));
    await t.repos.charges.insert(charge({ chargedAt: '2026-12-20' }));
    expect(await t.repos.charges.listMonths()).toEqual(['2026-12', '2026-10']);
    expect(await t.repos.charges.dateBounds()).toEqual({ earliest: '2026-10-05', latest: '2026-12-20' });
  });
});

describe('monthSummary (AC1, AC2)', () => {
  it('sums confirmed charges in minor units, split by subscription, card and merchant', async () => {
    const sub = await t.repos.subscriptions.create(
      {
        cardId: 'visa',
        serviceName: 'Streamly',
        amountMinor: 29900,
        currency: 'PHP',
        cycle: 'monthly',
        nextChargeDate: '2027-01-20',
        manageUrl: null,
        status: 'active',
      },
      { origin: 'manual', serviceKey: 'streamly' },
    );
    await t.repos.charges.insert(charge({ subscriptionId: sub.id, merchant: 'STREAMLY', chargedAt: '2026-12-01' }));
    await t.repos.charges.insert(charge({ subscriptionId: sub.id, merchant: 'Streamly', chargedAt: '2026-12-20' }));
    await t.repos.charges.insert(charge({ cardId: 'travel', merchant: 'Shop', serviceKey: 'm:shop', amountMinor: 12345 }));
    await t.repos.charges.insert(charge({ cardId: null, merchant: 'Shop', serviceKey: 'm:shop', amountMinor: 1 }));
    await t.repos.charges.insert(charge({ currency: 'USD', merchant: 'Cloud', serviceKey: 'cloud', amountMinor: 999 }));
    // Not counted: another month, and an unconfirmed one.
    await t.repos.charges.insert(charge({ chargedAt: '2026-11-30' }));
    await t.repos.charges.insert(charge({ reviewState: 'unconfirmed', sources: ['sms-notification'], amountMinor: 70000 }));

    const s = await t.repos.charges.monthSummary('2026-12');
    expect(s.unconfirmedCount).toBe(1);
    expect([...s.totals].sort((a, b) => a.currency.localeCompare(b.currency))).toEqual([
      { currency: 'PHP', totalMinor: 29900 * 2 + 12345 + 1, subscriptionMinor: 59800, oneTimeMinor: 12346, count: 4 },
      { currency: 'USD', totalMinor: 999, subscriptionMinor: 0, oneTimeMinor: 999, count: 1 },
    ]);
    expect(s.byCard).toEqual(
      expect.arrayContaining([
        { currency: 'PHP', cardId: 'visa', totalMinor: 59800, count: 2 },
        { currency: 'PHP', cardId: 'travel', totalMinor: 12345, count: 1 },
        { currency: 'PHP', cardId: null, totalMinor: 1, count: 1 },
        { currency: 'USD', cardId: 'visa', totalMinor: 999, count: 1 },
      ]),
    );
    expect(s.byCard).toHaveLength(4);
    expect(s.merchants).toEqual(
      expect.arrayContaining([
        { currency: 'PHP', serviceKey: 'streamly', merchant: 'Streamly', totalMinor: 59800, count: 2 },
        { currency: 'PHP', serviceKey: 'm:shop', merchant: 'Shop', totalMinor: 12346, count: 2 },
        { currency: 'USD', serviceKey: 'cloud', merchant: 'Cloud', totalMinor: 999, count: 1 },
      ]),
    );
    await expect(t.repos.charges.monthSummary('December')).rejects.toThrow();
  });
});

describe('charges.update (AC5)', () => {
  it('changes the fields and the search column, never the review state', async () => {
    const c = await t.repos.charges.insert(
      charge({ reviewState: 'unconfirmed', sources: ['sms-notification'], smsOrigins: ['messaging'] }),
    );
    await t.repos.charges.update(c.id, {
      merchant: '  Crème Shop ',
      serviceKey: 'm:creme shop',
      amountMinor: 100,
      currency: 'USD',
      chargedAt: '2026-12-21',
    });
    expect(await t.repos.charges.get(c.id)).toMatchObject({
      merchant: 'Crème Shop',
      serviceKey: 'm:creme shop',
      amountMinor: 100,
      currency: 'USD',
      chargedAt: '2026-12-21',
      reviewState: 'unconfirmed',
    });
    expect((await t.repos.charges.listHistory({ search: 'creme' }, null)).map((x) => x.id)).toEqual([c.id]);
    await expect(
      t.repos.charges.update(c.id, { merchant: 'X', serviceKey: 'x', amountMinor: -1, currency: 'USD', chargedAt: '2026-12-21' }),
    ).rejects.toThrow();
    await expect(
      t.repos.charges.update('missing', { merchant: 'X', serviceKey: 'x', amountMinor: 1, currency: 'USD', chargedAt: '2026-12-21' }),
    ).rejects.toThrow();
  });

  it('a hand-added charge is stored with the manual source', async () => {
    const c = await t.repos.charges.insert(charge({ sources: ['manual'] }));
    expect((await t.repos.charges.get(c.id))?.sources).toEqual(['manual']);
  });
});

describe('migration v4', () => {
  it('backfills merchant_search for charges saved before it, and adds the reminder column', async () => {
    const db = createSqliteDriver();
    await runMigrations(db, MIGRATIONS.filter((m) => m.version <= 3));
    await addCard(db, { id: 'visa', nickname: 'Everyday Visa', last4: '1234' });
    await db.runAsync(
      `INSERT INTO charges (id, card_id, merchant, service_key, amount_minor, currency, charged_at, sources, created_at)
        VALUES ('old', 'visa', 'Crème Brûlée Co', 'm:creme brulee co', 100, 'PHP', '2026-12-01', '["shared-text"]', 't');`,
      [],
    );
    expect(await runMigrations(db)).toBe(4);
    const row = await db.getFirstAsync<{ merchant_search: string }>("SELECT merchant_search FROM charges WHERE id = 'old';", []);
    expect(row?.merchant_search).toBe('creme brulee co');
    // The frozen copy matches today's normalisation (N5).
    for (const text of ['Crème Brûlée Co', '  PIÑA   Mart ', 'Nestlé']) expect(normaliseSearchV4(text)).toBe(normaliseSearch(text));
    const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(subscriptions);', []);
    expect(columns.map((c) => c.name)).toContain('reminder_lead_days');
    db.close();
  });
});
