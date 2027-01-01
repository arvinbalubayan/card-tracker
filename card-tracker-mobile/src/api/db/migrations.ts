import { serviceKeyFor } from '../parsing/knownServices';
import type { SqlDriver } from './driver';
import { SCHEMA_V1, SCHEMA_V2, SCHEMA_V3, SCHEMA_V4 } from './schema';

export interface Migration {
  version: number;
  /** Static, trusted SQL. Never built from user input. */
  up: string;
  /** A data step after `up`, in the same transaction (values bound as parameters). */
  after?: (db: SqlDriver) => Promise<void>;
}

/**
 * v2: gives v1 rows a service key, with the same function new rows use, so lookups by
 * service_key find them (a NULL key never matches).
 */
export async function backfillServiceKeys(db: SqlDriver): Promise<void> {
  const subs = await db.getAllAsync<{ id: string; service_name: string }>(
    'SELECT id, service_name FROM subscriptions WHERE service_key IS NULL;',
    [],
  );
  for (const row of subs) {
    await db.runAsync('UPDATE subscriptions SET service_key = ? WHERE id = ?;', [serviceKeyFor(row.service_name), row.id]);
  }
  const charges = await db.getAllAsync<{ id: string; merchant: string }>(
    'SELECT id, merchant FROM charges WHERE service_key IS NULL;',
    [],
  );
  for (const row of charges) {
    await db.runAsync('UPDATE charges SET service_key = ? WHERE id = ?;', [serviceKeyFor(row.merchant), row.id]);
  }
}

/**
 * The v4 search normalisation, frozen (N5): a later change to `normaliseSearch` must not change
 * what this migration writes. NFD, combining marks removed, lower case, spaces collapsed.
 */
export function normaliseSearchV4(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** v4: the normalised merchant for search, for charges saved before it existed. */
export async function backfillMerchantSearch(db: SqlDriver): Promise<void> {
  const charges = await db.getAllAsync<{ id: string; merchant: string }>(
    "SELECT id, merchant FROM charges WHERE merchant_search = '';",
    [],
  );
  for (const row of charges) {
    await db.runAsync('UPDATE charges SET merchant_search = ? WHERE id = ?;', [normaliseSearchV4(row.merchant), row.id]);
  }
}

/** Append new migrations here. Never edit one that has shipped. */
export const MIGRATIONS: readonly Migration[] = [
  { version: 1, up: SCHEMA_V1 },
  { version: 2, up: SCHEMA_V2, after: backfillServiceKeys },
  { version: 3, up: SCHEMA_V3 },
  { version: 4, up: SCHEMA_V4, after: backfillMerchantSearch },
];

export class SchemaTooNewError extends Error {
  constructor() {
    super('The database schema is newer than this app supports.');
    this.name = 'SchemaTooNewError';
  }
}

export function latestVersion(migrations: readonly Migration[] = MIGRATIONS): number {
  return migrations.reduce((max, m) => Math.max(max, m.version), 0);
}

/**
 * Brings the database up to the latest schema. Each migration and its `user_version`
 * bump run in one transaction, so a failure rolls both back.
 */
export async function runMigrations(
  db: SqlDriver,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;', []);
  const current = row?.user_version ?? 0;
  const latest = latestVersion(migrations);
  if (current > latest) throw new SchemaTooNewError();

  const pending = [...migrations].filter((m) => m.version > current).sort((a, b) => a.version - b.version);
  for (const migration of pending) {
    if (!Number.isInteger(migration.version) || migration.version < 1) {
      throw new Error('Invalid migration version.');
    }
    await db.withTransactionAsync(async () => {
      await db.execAsync(migration.up);
      if (migration.after) await migration.after(db);
      await db.execAsync(`PRAGMA user_version = ${migration.version};`);
    });
  }
  return latest;
}
