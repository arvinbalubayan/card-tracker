import { addCard, createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';
import { createSqliteDriver, type TestDatabase } from '../../../../test/sqliteDriver';
import { serviceKeyFor, merchantKey } from '../../parsing/knownServices';
import { createRepositories } from '../index';
import { MIGRATIONS, runMigrations } from '../migrations';
import { createSettingsRepository, DEFAULT_SETTINGS } from '../settingsRepository';
import { queuedTransaction } from '../transactionQueue';

let t: LedgerDb | undefined;
afterEach(() => {
  t?.db.close();
  t = undefined;
});

describe('transaction queue (N6)', () => {
  it('runs overlapping transactions one after the other, and goes on after a failure', async () => {
    t = await createLedgerDb();
    const { db: tdb, repos } = t;
    const order: string[] = [];
    const slow = repos.transaction(async () => {
      order.push('a-start');
      await new Promise((r) => setTimeout(r, 20));
      order.push('a-end');
    });
    const failing = repos.transaction(async () => {
      order.push('b');
      throw new Error('rolled back');
    });
    const last = queuedTransaction(tdb, async () => {
      order.push('c');
    });
    await expect(Promise.all([slow, failing, last])).rejects.toThrow('rolled back');
    await last;
    expect(order).toEqual(['a-start', 'a-end', 'b', 'c']);
  });
});

describe('v1 rows get service keys in the v2 migration (N4)', () => {
  let db: TestDatabase;
  afterEach(() => db.close());

  it('fills service_key so lookups by key find v1 rows', async () => {
    db = createSqliteDriver();
    await runMigrations(db, MIGRATIONS.filter((m) => m.version === 1));
    await db.runAsync(
      `INSERT INTO cards (id, nickname, brand, type, bank, first4, last4, exp_month, exp_year, color_id, created_at, updated_at)
        VALUES ('card-1', 'Everyday Visa', 'visa', 'credit', NULL, NULL, '1234', 8, 2030, 'ocean', 't', 't');`,
      [],
    );
    await db.runAsync(
      `INSERT INTO subscriptions (id, card_id, service_name, amount_minor, currency, cycle, status, review_state, created_at, updated_at)
        VALUES ('sub-1', 'card-1', 'Netflix', 54900, 'PHP', 'monthly', 'active', 'confirmed', 't', 't');`,
      [],
    );
    await db.runAsync(
      `INSERT INTO charges (id, card_id, subscription_id, merchant, amount_minor, currency, charged_at, sources, created_at)
        VALUES ('ch-1', 'card-1', 'sub-1', 'NETFLIX.COM', 54900, 'PHP', '2026-12-20', '["shared-text"]', 't');`,
      [],
    );
    await runMigrations(db);
    expect(await db.getAllAsync('SELECT service_key FROM subscriptions;', [])).toEqual([{ service_key: 'netflix' }]);
    expect(await db.getAllAsync('SELECT service_key FROM charges;', [])).toEqual([{ service_key: 'netflix' }]);
    const repos = createRepositories(db);
    expect(await repos.subscriptions.findActive('netflix', 'card-1')).toMatchObject({ id: 'sub-1' });
    expect(await repos.charges.findSameCharge({ cardId: 'card-1', serviceKey: 'netflix', amountMinor: 54900, currency: 'PHP', chargedAt: '2026-12-21' })).toMatchObject({ id: 'ch-1' });
  });
});

describe('merchant keys (N10)', () => {
  it('keeps letters of any script, so non-Latin names stay apart', () => {
    expect(merchantKey('Café Niño')).toBe('m:cafe-nino');
    expect(merchantKey('セブン')).not.toBe(merchantKey('ローソン'));
    expect(merchantKey('세븐일레븐')).not.toBe('m:unknown');
    expect(merchantKey('!!!')).toBe('m:unknown');
    expect(serviceKeyFor('NETFLIX.COM')).toBe('netflix');
  });
});

describe('fingerprint key (decision 2)', () => {
  it('creates a 32-byte key once, keeps it, and replaces a damaged one', async () => {
    t = await createLedgerDb();
    const { db: tdb } = t;
    let n = 0;
    const settings = createSettingsRepository(tdb, async (size) => {
      n += 1;
      return new Uint8Array(size).fill(n);
    });
    const first = await settings.fingerprintKey();
    expect(first).toHaveLength(32);
    expect(await settings.fingerprintKey()).toEqual(first);
    expect(n).toBe(1);
    // Not part of the app settings.
    expect(Object.keys(await settings.getAll())).toEqual(Object.keys(DEFAULT_SETTINGS));
    await tdb.runAsync("UPDATE settings SET value = 'zz' WHERE key = 'fingerprintKey';", []);
    const replaced = await settings.fingerprintKey();
    expect(replaced).toHaveLength(32);
    expect(replaced).not.toEqual(first);
  });

  it('replaces a damaged key that is 64 characters long (R1)', async () => {
    t = await createLedgerDb();
    const { db: tdb } = t;
    let n = 0;
    const settings = createSettingsRepository(tdb, async (size) => {
      n += 1;
      return new Uint8Array(size).fill(n);
    });
    const first = await settings.fingerprintKey();
    await tdb.runAsync('UPDATE settings SET value = ? WHERE key = ?;', ['z'.repeat(64), 'fingerprintKey']);
    const replaced = await settings.fingerprintKey();
    expect(replaced).toHaveLength(32);
    expect(replaced).not.toEqual(first);
    expect(await tdb.getAllAsync('SELECT value FROM settings WHERE key = ?;', ['fingerprintKey'])).toEqual([
      { value: '02'.repeat(32) },
    ]);
  });

  it('creates one key when two first uses overlap (R2)', async () => {
    t = await createLedgerDb();
    const { db: tdb } = t;
    let n = 0;
    const settings = createSettingsRepository(tdb, async (size) => {
      n += 1;
      await new Promise((r) => setTimeout(r, 5));
      return new Uint8Array(size).fill(n);
    });
    const [a, b] = await Promise.all([settings.fingerprintKey(), settings.fingerprintKey()]);
    expect(a).toEqual(b);
    expect(n).toBe(1);
  });
});

describe('card numbers are never stored as names (L2)', () => {
  it('refuses a charge whose merchant is a card number', async () => {
    t = await createLedgerDb();
    const { db: tdb, repos } = t;
    await addCard(tdb, { id: 'visa', nickname: 'Everyday Visa', last4: '1234' });
    const charge = {
      cardId: 'visa',
      subscriptionId: null,
      merchant: '4111 1111 1111 1111',
      serviceKey: 'm:sample',
      amountMinor: 50000,
      currency: 'PHP',
      chargedAt: '2026-12-20',
      cardBrand: null,
      cardFirst4: null,
      cardLast4: '1234',
      sources: ['shared-text' as const],
    };
    await expect(repos.charges.insert(charge)).rejects.toThrow('merchant');
    await expect(repos.charges.insert({ ...charge, merchant: '4111-1111-1111' })).rejects.toThrow('merchant');
    await expect(repos.charges.insert({ ...charge, merchant: '7-ELEVEN 1234' })).resolves.toMatchObject({
      merchant: '7-ELEVEN 1234',
    });
  });

  it('refuses a subscription whose name is a card number', async () => {
    t = await createLedgerDb();
    const { db: tdb, repos } = t;
    await addCard(tdb, { id: 'visa', nickname: 'Everyday Visa', last4: '1234' });
    const input = { cardId: 'visa', serviceName: '4111 1111 1111 1111', amountMinor: 54900, currency: 'PHP', cycle: 'monthly' as const, nextChargeDate: null, manageUrl: null, status: 'active' as const };
    await expect(repos.subscriptions.create(input, { origin: 'manual' })).rejects.toThrow('serviceName');
    const sub = await repos.subscriptions.create({ ...input, serviceName: 'Netflix' }, { origin: 'manual' });
    await expect(repos.subscriptions.update(sub.id, { ...input, serviceName: '4111-1111-1111-1111' })).rejects.toThrow('serviceName');
  });
});

describe('applyCharge validation (N9)', () => {
  it('rejects the same bad values as the form', async () => {
    t = await createLedgerDb();
    const { db: tdb, repos } = t;
    await addCard(tdb, { id: 'visa', nickname: 'Everyday Visa', last4: '1234' });
    const sub = await repos.subscriptions.create(
      { cardId: 'visa', serviceName: 'Netflix', amountMinor: 54900, currency: 'PHP', cycle: 'monthly', nextChargeDate: null, manageUrl: null, status: 'active' },
      { origin: 'receipt' },
    );
    const good = { amountMinor: 61900, currency: 'PHP', cycle: 'monthly' as const, nextChargeDate: '2027-01-20' };
    await expect(repos.subscriptions.applyCharge(sub.id, { ...good, amountMinor: 0 })).rejects.toThrow('amountMinor');
    await expect(repos.subscriptions.applyCharge(sub.id, { ...good, currency: 'php' })).rejects.toThrow('currency');
    await expect(repos.subscriptions.applyCharge(sub.id, { ...good, nextChargeDate: '2027-02-30' })).rejects.toThrow('nextChargeDate');
    await repos.subscriptions.applyCharge(sub.id, good);
    expect(await repos.subscriptions.get(sub.id)).toMatchObject({ amountMinor: 61900, nextChargeDate: '2027-01-20' });
  });
});
