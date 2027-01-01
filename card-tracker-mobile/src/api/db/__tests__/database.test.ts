import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';

import { DB_KEY_NAME, DatabaseKeyError, DatabaseKeyMissingError, resetDatabaseKeyCacheForTests } from '../dbKey';
import { databaseFile, databaseFileExists } from '../databaseFiles';
import { resetAppData } from '../resetAppData';
import {
  ABANDONED_CLEANUP_WAIT_MS,
  afterAbandonedOpens,
  DATABASE_NAME,
  EncryptionUnavailableError,
  closeDatabase,
  DatabaseClosedError,
  DatabaseNotFoundError,
  getDatabase,
  getExistingDatabase,
  openEncryptedDatabase,
} from '../database';
import { createMockDriver } from '../../../../test/mockDriver';

const KEY = 'ab'.repeat(32);

function setup(cipherVersion: string | null = '4.6.1 community') {
  const db = createMockDriver();
  db.getFirstAsync.mockImplementation(async (sql: string) => {
    db.log.push(sql);
    if (sql.startsWith('PRAGMA cipher_version')) return cipherVersion ? { cipher_version: cipherVersion } : null;
    if (sql.startsWith('PRAGMA user_version')) return { user_version: 0 };
    return { n: 0 };
  });
  const open = jest.fn(async () => db);
  return { db, open };
}

describe('openEncryptedDatabase', () => {
  it('sets the SQLCipher key before any other statement, then migrates', async () => {
    const { db, open } = setup();
    await openEncryptedDatabase({ open, getKey: async () => KEY });
    expect(open).toHaveBeenCalledWith(DATABASE_NAME);
    expect(db.log[0]).toBe(`PRAGMA key = "x'${KEY}'";`);
    expect(db.log[1]).toBe('PRAGMA cipher_version;');
    expect(db.log[2]).toBe('SELECT count(*) AS n FROM sqlite_master;');
    expect(db.log[3]).toBe('PRAGMA foreign_keys = ON;');
    expect(db.log).toContain('PRAGMA user_version = 1;');
  });

  it('fails closed when the build has no SQLCipher, and closes the connection', async () => {
    const { db, open } = setup(null);
    await expect(openEncryptedDatabase({ open, getKey: async () => KEY })).rejects.toBeInstanceOf(
      EncryptionUnavailableError,
    );
    expect(db.log).not.toContain('PRAGMA user_version;');
    expect(db.closeAsync).toHaveBeenCalled();
  });

  it('fails when the key is wrong (the file cannot be read)', async () => {
    const { db, open } = setup();
    db.getFirstAsync.mockImplementation(async (sql: string) => {
      if (sql.startsWith('PRAGMA cipher_version')) return { cipher_version: '4.6.1' };
      throw new Error('file is not a database');
    });
    await expect(openEncryptedDatabase({ open, getKey: async () => KEY })).rejects.toThrow('file is not a database');
    expect(db.closeAsync).toHaveBeenCalled();
  });

  it('rejects a malformed key without opening the database', async () => {
    const { open } = setup();
    await expect(openEncryptedDatabase({ open, getKey: async () => `x'; DROP TABLE cards; --` })).rejects.toBeInstanceOf(
      DatabaseKeyError,
    );
    expect(open).not.toHaveBeenCalled();
  });
});

describe('closeDatabase (Reset app data)', () => {
  const store = (SecureStore as unknown as { __store: Map<string, string> }).__store;

  beforeEach(() => {
    store.clear();
    resetDatabaseKeyCacheForTests();
    jest.mocked(SQLite.openDatabaseAsync).mockReset();
  });

  function openWith(db: ReturnType<typeof setup>['db']) {
    jest.mocked(SQLite.openDatabaseAsync).mockResolvedValue(db as unknown as SQLite.SQLiteDatabase);
  }

  it('closes the open connection, and the next getDatabase opens a new one', async () => {
    const { db } = setup();
    openWith(db);
    await getDatabase();
    await closeDatabase();
    expect(db.closeAsync).toHaveBeenCalledTimes(1);
    await getDatabase();
    expect(SQLite.openDatabaseAsync).toHaveBeenCalledTimes(2);
    await closeDatabase();
  });

  it('passes on a failed close and keeps the connection, so the reset stops before deleting files', async () => {
    const { db } = setup();
    openWith(db);
    const opened = await getDatabase();
    db.closeAsync.mockRejectedValueOnce(new Error('database is locked'));
    await expect(closeDatabase()).rejects.toThrow('database is locked');
    await expect(getDatabase()).resolves.toBe(opened);
    expect(SQLite.openDatabaseAsync).toHaveBeenCalledTimes(1);
    await closeDatabase();
  });

  it('is fine when the open itself failed: there is nothing to close', async () => {
    jest.mocked(SQLite.openDatabaseAsync).mockRejectedValue(new Error('cannot open'));
    await expect(getDatabase()).rejects.toThrow('cannot open');
    await expect(closeDatabase()).resolves.toBeUndefined();
  });

  it('stops an open still under way, before it opens the file (review N1)', async () => {
    jest.mocked(SQLite.openDatabaseAsync).mockRejectedValue(new Error('cannot open'));
    const opening = getDatabase();
    const closing = closeDatabase();
    await expect(opening).rejects.toBeInstanceOf(DatabaseClosedError);
    await expect(closing).resolves.toBeUndefined();
    expect(SQLite.openDatabaseAsync).not.toHaveBeenCalled();
  });

  it('does nothing when no connection was opened', async () => {
    await expect(closeDatabase()).resolves.toBeUndefined();
    expect(SQLite.openDatabaseAsync).not.toHaveBeenCalled();
  });
});

describe('getExistingDatabase (Bank SMS in the background, review B3)', () => {
  const store = (SecureStore as unknown as { __store: Map<string, string> }).__store;
  const files = (FileSystem as unknown as { __files: Set<string> }).__files;

  beforeEach(async () => {
    await closeDatabase();
    store.clear();
    files.clear();
    resetDatabaseKeyCacheForTests();
    jest.mocked(SQLite.openDatabaseAsync).mockReset();
    jest.mocked(Crypto.getRandomBytesAsync).mockClear();
  });
  afterEach(() => closeDatabase());

  it('opens nothing and creates nothing before the app is set up', async () => {
    await expect(getExistingDatabase()).rejects.toBeInstanceOf(DatabaseNotFoundError);
    expect(SQLite.openDatabaseAsync).not.toHaveBeenCalled();
    expect(store.size).toBe(0);
  });

  it('never creates a key when the database file is there but its key is not', async () => {
    files.add(databaseFile('').uri);
    const { db } = setup();
    jest.mocked(SQLite.openDatabaseAsync).mockResolvedValue(db as unknown as SQLite.SQLiteDatabase);
    await expect(getExistingDatabase()).rejects.toBeInstanceOf(DatabaseKeyMissingError);
    expect(Crypto.getRandomBytesAsync).not.toHaveBeenCalled();
    expect(store.size).toBe(0);
    expect(SQLite.openDatabaseAsync).not.toHaveBeenCalled();
  });

  it('opens the existing database with its stored key, and the app shares that connection', async () => {
    files.add(databaseFile('').uri);
    store.set(DB_KEY_NAME, KEY);
    const { db } = setup();
    jest.mocked(SQLite.openDatabaseAsync).mockResolvedValue(db as unknown as SQLite.SQLiteDatabase);
    const opened = await getExistingDatabase();
    expect(db.log[0]).toBe(`PRAGMA key = "x'${KEY}'";`);
    await expect(getDatabase()).resolves.toBe(opened);
    expect(SQLite.openDatabaseAsync).toHaveBeenCalledTimes(1);
  });

  it('a background open that finishes after Reset closed the database closes its connection (review N1)', async () => {
    files.add(databaseFile('').uri);
    store.set(DB_KEY_NAME, KEY);
    const { db } = setup();
    let finishOpen: (value: SQLite.SQLiteDatabase) => void = () => undefined;
    jest.mocked(SQLite.openDatabaseAsync).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOpen = resolve;
        }),
    );
    const background = getExistingDatabase();
    await new Promise((r) => setTimeout(r, 0));
    expect(SQLite.openDatabaseAsync).toHaveBeenCalledTimes(1);
    // Reset: close doesn't wait for the stuck open, then the files and the key go.
    await expect(closeDatabase()).resolves.toBeUndefined();
    files.clear();
    store.clear();
    finishOpen(db as unknown as SQLite.SQLiteDatabase);
    await expect(background).rejects.toBeInstanceOf(DatabaseClosedError);
    expect(db.closeAsync).toHaveBeenCalled();
    // Nothing was installed: the next open is a fresh one.
    const fresh = setup().db;
    jest.mocked(SQLite.openDatabaseAsync).mockResolvedValue(fresh as unknown as SQLite.SQLiteDatabase);
    await expect(getDatabase()).resolves.toBe(fresh);
  });

  it('a background open held up reading the key never opens (or creates) the file after Reset (review N1)', async () => {
    files.add(databaseFile('').uri);
    store.set(DB_KEY_NAME, KEY);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const read = jest.mocked(SecureStore.getItemAsync).getMockImplementation();
    jest.mocked(SecureStore.getItemAsync).mockImplementationOnce(async (...args) => {
      await gate;
      return read ? read(...args) : null;
    });
    const background = getExistingDatabase();
    await closeDatabase();
    // The files are deleted while the key read is still under way; the key stays for this test.
    files.clear();
    release();
    await expect(background).rejects.toBeInstanceOf(DatabaseClosedError);
    expect(SQLite.openDatabaseAsync).not.toHaveBeenCalled();
  });

  it('an open overtaken by Reset before its migrations never writes to the file (security review AC20)', async () => {
    files.add(databaseFile('').uri);
    store.set(DB_KEY_NAME, KEY);
    const { db } = setup();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    // Held up on the last statement before the migrations.
    db.execAsync.mockImplementation(async (sql: string) => {
      db.log.push(sql);
      if (sql.startsWith('PRAGMA foreign_keys')) await gate;
    });
    jest.mocked(SQLite.openDatabaseAsync).mockResolvedValue(db as unknown as SQLite.SQLiteDatabase);
    const background = getExistingDatabase();
    await new Promise((r) => setTimeout(r, 0));
    await closeDatabase();
    release();
    await expect(background).rejects.toBeInstanceOf(DatabaseClosedError);
    expect(db.log.some((sql) => /user_version|CREATE TABLE/i.test(sql))).toBe(false);
    expect(db.closeAsync).toHaveBeenCalled();
  });

  it('Reset deletes a file an abandoned open created after the files were deleted (security review AC20)', async () => {
    files.add(databaseFile('').uri);
    store.set(DB_KEY_NAME, KEY);
    const { db } = setup();
    let finishOpen: () => void = () => undefined;
    // The open is stuck in openDatabaseAsync; when it finishes, SQLite has created the file.
    jest.mocked(SQLite.openDatabaseAsync).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOpen = () => {
            files.add(databaseFile('').uri);
            resolve(db as unknown as SQLite.SQLiteDatabase);
          };
        }),
    );
    const background = getExistingDatabase();
    await new Promise((r) => setTimeout(r, 0));
    expect(SQLite.openDatabaseAsync).toHaveBeenCalledTimes(1);

    await resetAppData();
    expect(databaseFileExists()).toBe(false);
    expect(store.has(DB_KEY_NAME)).toBe(false);

    finishOpen();
    await expect(background).rejects.toBeInstanceOf(DatabaseClosedError);
    await afterAbandonedOpens(() => undefined);
    await new Promise((r) => setTimeout(r, 0));
    // The keyless file is gone, so the next start creates a new key and database, not "key missing".
    expect(databaseFileExists()).toBe(false);
    const fresh = setup().db;
    jest.mocked(SQLite.openDatabaseAsync).mockResolvedValue(fresh as unknown as SQLite.SQLiteDatabase);
    await expect(getDatabase()).resolves.toBe(fresh);
    expect(store.has(DB_KEY_NAME)).toBe(true);
  });

  it("an app open started before the abandoned open settles waits for the cleanup, then creates a new database", async () => {
    files.add(databaseFile('').uri);
    store.set(DB_KEY_NAME, KEY);
    const { db } = setup();
    let finishOpen: () => void = () => undefined;
    jest.mocked(SQLite.openDatabaseAsync).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOpen = () => {
            files.add(databaseFile('').uri);
            resolve(db as unknown as SQLite.SQLiteDatabase);
          };
        }),
    );
    const background = getExistingDatabase();
    await new Promise((r) => setTimeout(r, 0));
    await resetAppData();

    const fresh = setup().db;
    jest.mocked(SQLite.openDatabaseAsync).mockResolvedValue(fresh as unknown as SQLite.SQLiteDatabase);
    const app = getDatabase();
    finishOpen();
    await expect(background).rejects.toBeInstanceOf(DatabaseClosedError);
    await expect(app).resolves.toBe(fresh);
    expect(store.has(DB_KEY_NAME)).toBe(true);
  });

  it('a stuck abandoned open holds up the next open for a few seconds at most, and then never deletes its file', async () => {
    files.add(databaseFile('').uri);
    store.set(DB_KEY_NAME, KEY);
    const { db } = setup();
    let finishOpen: () => void = () => undefined;
    jest.mocked(SQLite.openDatabaseAsync).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOpen = () => resolve(db as unknown as SQLite.SQLiteDatabase);
        }),
    );
    const background = getExistingDatabase().catch((error: unknown) => error);
    await new Promise((r) => setTimeout(r, 0));
    await resetAppData();

    const fresh = setup().db;
    jest.mocked(SQLite.openDatabaseAsync).mockImplementation(async () => {
      files.add(databaseFile('').uri);
      return fresh as unknown as SQLite.SQLiteDatabase;
    });
    jest.useFakeTimers();
    let app: Promise<unknown>;
    try {
      app = getDatabase();
      await jest.advanceTimersByTimeAsync(ABANDONED_CLEANUP_WAIT_MS);
    } finally {
      jest.useRealTimers();
    }
    await expect(app).resolves.toBe(fresh);
    // The stuck open finally settles: the file is now the new database's, so it stays.
    finishOpen();
    await expect(background).resolves.toBeInstanceOf(DatabaseClosedError);
    await afterAbandonedOpens(() => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(databaseFileExists()).toBe(true);
  });

  it("lets the app's own open go ahead when a background open fails", async () => {
    files.add(databaseFile('').uri);
    store.set(DB_KEY_NAME, KEY);
    const { db } = setup();
    jest.mocked(SQLite.openDatabaseAsync).mockRejectedValueOnce(new Error('busy')).mockResolvedValue(db as unknown as SQLite.SQLiteDatabase);
    const background = getExistingDatabase();
    const app = getDatabase();
    await expect(background).rejects.toThrow('busy');
    await expect(app).resolves.toBe(db);
  });
});

describe('database edge cases', () => {
  const store = (SecureStore as unknown as { __store: Map<string, string> }).__store;
  const files = (FileSystem as unknown as { __files: Set<string> }).__files;

  beforeEach(async () => {
    await closeDatabase();
    store.clear();
    files.clear();
    resetDatabaseKeyCacheForTests();
    jest.mocked(SQLite.openDatabaseAsync).mockReset();
  });
  afterEach(() => closeDatabase());

  it('passes on the open error even when closing the half-open connection fails too', async () => {
    const { db, open } = setup(null);
    db.closeAsync.mockRejectedValueOnce(new Error('busy'));
    await expect(openEncryptedDatabase({ open, getKey: async () => KEY })).rejects.toBeInstanceOf(EncryptionUnavailableError);
  });

  it('getExistingDatabase shares the connection the app already opened', async () => {
    const { db } = setup();
    jest.mocked(SQLite.openDatabaseAsync).mockResolvedValue(db as unknown as SQLite.SQLiteDatabase);
    const opened = await getDatabase();
    await expect(getExistingDatabase()).resolves.toBe(opened);
    expect(SQLite.openDatabaseAsync).toHaveBeenCalledTimes(1);
  });
});
