import { latestVersion, MIGRATIONS, runMigrations, SchemaTooNewError } from '../migrations';
import { SCHEMA_V1, SCHEMA_V2, SCHEMA_V3, SCHEMA_V4 } from '../schema';
import { createMockDriver } from '../../../../test/mockDriver';

describe('migrations', () => {
  it('v1 creates every table', () => {
    for (const table of ['cards', 'email_accounts', 'subscriptions', 'charges', 'settings']) {
      expect(SCHEMA_V1).toContain(`CREATE TABLE ${table} (`);
    }
    expect(latestVersion()).toBe(4);
  });

  it('v1 has no column for a CVV or a full card number', () => {
    expect(SCHEMA_V1.toLowerCase()).not.toMatch(/cvv|cvc|pan\b|card_number|full_number/);
  });

  it('migrates a new database to v1, v2, v3, then v4, each in its own transaction', async () => {
    const db = createMockDriver();
    db.getFirstAsync.mockResolvedValueOnce({ user_version: 0 });
    await runMigrations(db);
    expect(db.getFirstAsync).toHaveBeenCalledWith('PRAGMA user_version;', []);
    expect(db.log).toEqual([
      'BEGIN',
      SCHEMA_V1,
      'PRAGMA user_version = 1;',
      'COMMIT',
      'BEGIN',
      SCHEMA_V2,
      // v2's data step (service keys for v1 rows) runs inside the same transaction.
      'SELECT id, service_name FROM subscriptions WHERE service_key IS NULL;',
      'SELECT id, merchant FROM charges WHERE service_key IS NULL;',
      'PRAGMA user_version = 2;',
      'COMMIT',
      'BEGIN',
      SCHEMA_V3,
      'PRAGMA user_version = 3;',
      'COMMIT',
      'BEGIN',
      SCHEMA_V4,
      // v4's data step (the search column for v3 rows) runs inside the same transaction.
      "SELECT id, merchant FROM charges WHERE merchant_search = '';",
      'PRAGMA user_version = 4;',
      'COMMIT',
    ]);
  });

  it('does nothing when already up to date', async () => {
    const db = createMockDriver();
    db.getFirstAsync.mockResolvedValueOnce({ user_version: 4 });
    await runMigrations(db);
    expect(db.execAsync).not.toHaveBeenCalled();
  });

  it('runs only pending migrations, in order', async () => {
    const db = createMockDriver();
    db.getFirstAsync.mockResolvedValueOnce({ user_version: 4 });
    await runMigrations(db, [...MIGRATIONS, { version: 6, up: 'F;' }, { version: 5, up: 'E;' }]);
    expect(db.execAsync.mock.calls.map((c) => c[0])).toEqual([
      'E;',
      'PRAGMA user_version = 5;',
      'F;',
      'PRAGMA user_version = 6;',
    ]);
  });

  it('v3 adds only the kind of app that reported an SMS charge, defaulting to none', () => {
    expect(SCHEMA_V3).toContain("ALTER TABLE charges ADD COLUMN sms_origins TEXT NOT NULL DEFAULT '[]';");
    expect(SCHEMA_V3.toLowerCase()).not.toMatch(/body|message_text|raw_text|sender/);
  });

  it('v4 adds the reminder override and the search column, with nothing from the receipt text', () => {
    expect(SCHEMA_V4).toContain('ALTER TABLE subscriptions ADD COLUMN reminder_lead_days INTEGER');
    expect(SCHEMA_V4).toContain("ALTER TABLE charges ADD COLUMN merchant_search TEXT NOT NULL DEFAULT '';");
    expect(SCHEMA_V4.toLowerCase()).not.toMatch(/body|message_text|raw_text|sender|amount|last4/);
  });

  it('refuses a database newer than the app', async () => {
    const db = createMockDriver();
    db.getFirstAsync.mockResolvedValueOnce({ user_version: 9 });
    await expect(runMigrations(db)).rejects.toBeInstanceOf(SchemaTooNewError);
  });
});
