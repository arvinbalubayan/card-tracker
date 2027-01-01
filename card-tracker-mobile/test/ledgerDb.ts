import * as Crypto from 'expo-crypto';

import { createRepositories, type Repositories } from '../src/api/db';
import { runMigrations } from '../src/api/db/migrations';
import { createSqliteDriver, type TestDatabase } from './sqliteDriver';

/**
 * A migrated in-memory SQLite database with made-up cards, for the receipt and ledger tests.
 * No real card data: nicknames and digits are invented.
 */
export interface LedgerDb {
  db: TestDatabase;
  repos: Repositories;
}

let counter = 0;

export async function createLedgerDb(): Promise<LedgerDb> {
  jest.mocked(Crypto.randomUUID).mockImplementation(() => {
    counter += 1;
    return `id-${counter}` as ReturnType<typeof Crypto.randomUUID>;
  });
  const db = createSqliteDriver();
  await runMigrations(db);
  const repos = createRepositories(db);
  return { db, repos };
}

export async function addCard(
  db: TestDatabase,
  card: { id: string; nickname: string; brand?: string; last4: string; first4?: string | null },
): Promise<void> {
  await db.runAsync(
    `INSERT INTO cards (id, nickname, brand, type, bank, first4, last4, exp_month, exp_year, color_id, created_at, updated_at)
      VALUES (?, ?, ?, 'credit', NULL, ?, ?, 8, 2030, 'ocean', 't', 't');`,
    [card.id, card.nickname, card.brand ?? 'visa', card.first4 ?? null, card.last4],
  );
}
