import type { SqlDriver, SqlValue } from '../src/api/db/driver';

/**
 * A real SQLite database in memory (Node's built-in `node:sqlite`), behind the same SqlDriver
 * interface as expo-sqlite. Used to test the migrations and the SQL in the repositories. It is
 * plain SQLite, not SQLCipher: encryption is covered by the database tests with a mock.
 */
interface Statement {
  run(...params: SqlValue[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  get(...params: SqlValue[]): Record<string, unknown> | undefined;
  all(...params: SqlValue[]): Record<string, unknown>[];
}

interface NodeDatabase {
  exec(sql: string): void;
  prepare(sql: string): Statement;
  close(): void;
}

export interface TestDatabase extends SqlDriver {
  close(): void;
}

export function createSqliteDriver(): TestDatabase {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (path: string) => NodeDatabase };
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  const plain = <T>(row: Record<string, unknown>): T => ({ ...row }) as T;

  return {
    async execAsync(source) {
      db.exec(source);
    },
    async runAsync(source, params) {
      const result = db.prepare(source).run(...params);
      return { changes: Number(result.changes), lastInsertRowId: Number(result.lastInsertRowid) };
    },
    async getFirstAsync<T>(source: string, params: SqlValue[]) {
      const row = db.prepare(source).get(...params);
      return row ? plain<T>(row) : null;
    },
    async getAllAsync<T>(source: string, params: SqlValue[]) {
      return db.prepare(source).all(...params).map((row) => plain<T>(row));
    },
    async withTransactionAsync(task) {
      db.exec('BEGIN;');
      try {
        await task();
        db.exec('COMMIT;');
      } catch (error) {
        db.exec('ROLLBACK;');
        throw error;
      }
    },
    close() {
      db.close();
    },
  };
}
