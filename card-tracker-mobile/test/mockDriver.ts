/* eslint-disable @typescript-eslint/no-explicit-any */
import type { SqlValue } from '../src/api/db/driver';

type Params = [sql: string, params: SqlValue[]];

export interface MockDriver {
  execAsync: jest.Mock<Promise<void>, [sql: string]>;
  runAsync: jest.Mock<Promise<{ changes: number; lastInsertRowId: number }>, Params>;
  // `any` so tests can return any row shape for the generic getFirstAsync<T> / getAllAsync<T>.
  getFirstAsync: jest.Mock<Promise<any>, Params>;
  getAllAsync: jest.Mock<Promise<any[]>, Params>;
  withTransactionAsync: jest.Mock<Promise<void>, [task: () => Promise<void>]>;
  closeAsync: jest.Mock<Promise<void>, []>;
  /** Every statement in order, for asserting ordering. */
  log: string[];
}

/** A mock of the expo-sqlite connection. No real database is involved. */
export function createMockDriver(): MockDriver {
  const log: string[] = [];
  return {
    log,
    execAsync: jest.fn(async (sql: string) => {
      log.push(sql);
    }),
    runAsync: jest.fn(async (sql: string, _params: SqlValue[]) => {
      log.push(sql);
      return { changes: 1, lastInsertRowId: 1 };
    }),
    getFirstAsync: jest.fn(async (sql: string, _params: SqlValue[]): Promise<any> => {
      log.push(sql);
      return null;
    }),
    getAllAsync: jest.fn(async (sql: string, _params: SqlValue[]): Promise<any[]> => {
      log.push(sql);
      return [];
    }),
    withTransactionAsync: jest.fn(async (task: () => Promise<void>) => {
      log.push('BEGIN');
      await task();
      log.push('COMMIT');
    }),
    closeAsync: jest.fn(async () => undefined),
  };
}
