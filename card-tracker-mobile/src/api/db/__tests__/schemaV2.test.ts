import { createSqliteDriver, type TestDatabase } from '../../../../test/sqliteDriver';
import { createRepositories } from '../index';
import { MIGRATIONS, runMigrations } from '../migrations';
import { SCHEMA_V2 } from '../schema';

let db: TestDatabase;

afterEach(() => db?.close());

async function v1Database(): Promise<TestDatabase> {
  db = createSqliteDriver();
  await runMigrations(db, MIGRATIONS.filter((m) => m.version === 1));
  await db.runAsync(
    `INSERT INTO cards (id, nickname, brand, type, bank, first4, last4, exp_month, exp_year, color_id, created_at, updated_at)
      VALUES ('card-1', 'Everyday Visa', 'visa', 'credit', 'BDO', NULL, '1234', 8, 2030, 'ocean', 't', 't');`,
    [],
  );
  await db.runAsync("INSERT INTO settings (key, value) VALUES ('onboardingDone', 'true');", []);
  await db.runAsync(
    `INSERT INTO subscriptions (id, card_id, service_name, amount_minor, currency, cycle, status, review_state, created_at, updated_at)
      VALUES ('sub-1', 'card-1', 'Netflix', 54900, 'PHP', 'monthly', 'active', 'confirmed', 't', 't');`,
    [],
  );
  await db.runAsync(
    `INSERT INTO charges (id, card_id, subscription_id, merchant, amount_minor, currency, charged_at, sources, created_at)
      VALUES ('ch-1', 'card-1', 'sub-1', 'Netflix', 54900, 'PHP', '2026-12-20', '["shared-text"]', 't');`,
    [],
  );
  return db;
}

describe('schema v2 (AC17)', () => {
  it('has no column for a CVV, a full card number or message text', () => {
    expect(SCHEMA_V2.toLowerCase()).not.toMatch(/cvv|cvc|pan\b|card_number|full_number|body|message_text|raw_text/);
  });

  it('migrates a v1 database to v2 without losing data', async () => {
    await v1Database();
    expect(await runMigrations(db)).toBe(4);
    expect(await db.getFirstAsync('PRAGMA user_version;', [])).toEqual({ user_version: 4 });

    const repos = createRepositories(db);
    expect((await repos.cards.list()).map((c) => c.nickname)).toEqual(['Everyday Visa']);
    expect(await repos.settings.getAll()).toMatchObject({ onboardingDone: true });
    const [subscription] = await repos.subscriptions.list();
    // v1 rows get a service key from their name, and count as receipts.
    expect(subscription).toMatchObject({ id: 'sub-1', serviceKey: 'netflix', origin: 'receipt', cardId: 'card-1' });
    const charge = await repos.charges.get('ch-1');
    expect(charge).toMatchObject({ serviceKey: 'netflix', sources: ['shared-text'], smsOrigins: [], cardRemoved: false });

    for (const table of ['service_assignments', 'message_fingerprints']) {
      expect(await db.getFirstAsync("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?;", [table])).toEqual(
        { name: table },
      );
    }
  });

  it('runs again as a no-op', async () => {
    await v1Database();
    await runMigrations(db);
    await expect(runMigrations(db)).resolves.toBe(4);
  });
});

describe('card removal with v2 (AC8, AC18)', () => {
  it('moves charges and subscriptions to Unassigned, flags the charges and forgets the remembered card', async () => {
    await v1Database();
    await runMigrations(db);
    const repos = createRepositories(db);
    await repos.assignments.set('netflix', 'card-1');
    expect(await repos.assignments.get('netflix')).toBe('card-1');

    await repos.cards.remove('card-1');

    expect(await repos.assignments.get('netflix')).toBeNull();
    expect(await repos.subscriptions.get('sub-1')).toMatchObject({ cardId: null });
    const unassigned = await repos.charges.listUnassigned();
    expect(unassigned).toHaveLength(1);
    expect(unassigned[0]).toMatchObject({ id: 'ch-1', cardId: null, cardRemoved: true });
  });
});
