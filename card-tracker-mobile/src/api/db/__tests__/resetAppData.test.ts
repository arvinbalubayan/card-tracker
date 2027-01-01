import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';

import { databaseFileExists, deleteDatabaseFiles } from '../databaseFiles';
import { DB_KEY_NAME, deleteDatabaseKey, getOrCreateDatabaseKey, resetDatabaseKeyCacheForTests } from '../dbKey';
import { resetAppData, type ResetAppDataDeps } from '../resetAppData';

const keys = (SecureStore as unknown as { __store: Map<string, string> }).__store;
const files = (FileSystem as unknown as { __files: Set<string> }).__files;
const DIR = 'file:///data/user/0/com.cardtracker.mobile/files/SQLite';
const DB_FILES = ['cardtracker.db', 'cardtracker.db-wal', 'cardtracker.db-shm', 'cardtracker.db-journal'].map(
  (name) => `${DIR}/${name}`,
);

beforeEach(() => {
  keys.clear();
  files.clear();
  resetDatabaseKeyCacheForTests();
  jest.clearAllMocks();
});

describe('database files', () => {
  it('finds the database file in the SQLite directory', () => {
    expect(databaseFileExists()).toBe(false);
    files.add(`${DIR}/cardtracker.db`);
    expect(databaseFileExists()).toBe(true);
  });

  it('deletes the database and its -wal, -shm and -journal files', () => {
    DB_FILES.forEach((f) => files.add(f));
    files.add(`${DIR}/other.db`);
    deleteDatabaseFiles();
    expect([...files]).toEqual([`${DIR}/other.db`]);
  });

  it('deletes the -wal, -shm and -journal files before the main file', () => {
    DB_FILES.forEach((f) => files.add(f));
    const order: string[] = [];
    const remove = jest.spyOn(FileSystem.File.prototype, 'delete').mockImplementation(function (this: { uri: string }) {
      order.push(this.uri.slice(DIR.length + 1));
      files.delete(this.uri);
    });
    deleteDatabaseFiles();
    expect(order).toEqual(['cardtracker.db-wal', 'cardtracker.db-shm', 'cardtracker.db-journal', 'cardtracker.db']);
    remove.mockRestore();
  });

  it('fails when a -wal file is still there afterwards', () => {
    DB_FILES.forEach((f) => files.add(f));
    const remove = jest.spyOn(FileSystem.File.prototype, 'delete').mockImplementation(function (this: { uri: string }) {
      if (!this.uri.endsWith('-wal')) files.delete(this.uri);
    });
    expect(() => deleteDatabaseFiles()).toThrow('could not be deleted');
    remove.mockRestore();
  });

  it('is fine when only some of the files exist', () => {
    files.add(DB_FILES[0]!);
    deleteDatabaseFiles();
    expect(files.size).toBe(0);
  });
});

describe('resetAppData (AC5)', () => {
  function deps(overrides: Partial<ResetAppDataDeps> = {}) {
    const calls: string[] = [];
    const d: ResetAppDataDeps = {
      resetRepositories: jest.fn(() => void calls.push('repositories')),
      closeDatabase: jest.fn(async () => void calls.push('close')),
      deleteDatabaseFiles: jest.fn(() => {
        calls.push('files');
        deleteDatabaseFiles();
      }),
      deleteDatabaseKey: jest.fn(async () => {
        calls.push('key');
        await deleteDatabaseKey();
      }),
      afterAbandonedOpens: jest.fn(async () => void calls.push('after abandoned opens')),
      ...overrides,
    };
    return { d, calls };
  }

  it('closes the connection, then deletes the files, then the key', async () => {
    DB_FILES.forEach((f) => files.add(f));
    keys.set(DB_KEY_NAME, 'ab'.repeat(32));
    const { d, calls } = deps();
    await resetAppData(d);
    expect(calls).toEqual(['repositories', 'close', 'files', 'key', 'after abandoned opens']);
    expect(d.afterAbandonedOpens).toHaveBeenCalledWith(d.deleteDatabaseFiles);
    expect(files.size).toBe(0);
    expect(keys.has(DB_KEY_NAME)).toBe(false);
  });

  it('keeps the key when the files could not be deleted, so the old data is never left keyless', async () => {
    keys.set(DB_KEY_NAME, 'ab'.repeat(32));
    const { d } = deps({
      deleteDatabaseFiles: jest.fn(() => {
        throw new Error('busy');
      }),
    });
    await expect(resetAppData(d)).rejects.toThrow('busy');
    expect(keys.has(DB_KEY_NAME)).toBe(true);
    expect(d.afterAbandonedOpens).not.toHaveBeenCalled();
  });

  it('never reuses the old key: the next start generates a new one', async () => {
    jest
      .mocked(Crypto.getRandomBytesAsync)
      .mockResolvedValueOnce(new Uint8Array(32).fill(1))
      .mockResolvedValueOnce(new Uint8Array(32).fill(2));
    const oldKey = await getOrCreateDatabaseKey({ databaseExists: databaseFileExists });
    files.add(DB_FILES[0]!);

    await resetAppData(deps().d);

    const newKey = await getOrCreateDatabaseKey({ databaseExists: databaseFileExists });
    expect(newKey).not.toBe(oldKey);
    expect(keys.get(DB_KEY_NAME)).toBe(newKey);
    expect(Crypto.getRandomBytesAsync).toHaveBeenCalledTimes(2);
  });
});
