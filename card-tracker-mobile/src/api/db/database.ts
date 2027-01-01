import * as SQLite from 'expo-sqlite';

import { DATABASE_NAME, databaseFileExists } from './databaseFiles';
import { getExistingDatabaseKey, getOrCreateDatabaseKey, isValidDatabaseKey, DatabaseKeyError } from './dbKey';
import type { SqlDriver } from './driver';
import { runMigrations } from './migrations';

export { DATABASE_NAME };

export interface EncryptedDatabase extends SqlDriver {
  closeAsync(): Promise<void>;
}

export class EncryptionUnavailableError extends Error {
  constructor() {
    super('SQLCipher is not available in this build, so the database cannot be encrypted.');
    this.name = 'EncryptionUnavailableError';
  }
}

export interface OpenDatabaseDeps {
  open: (name: string) => Promise<EncryptedDatabase>;
  getKey: () => Promise<string>;
  /** Called once the key is read, just before the file is opened; throws to stop (review N1). */
  beforeOpen?: () => void;
  /**
   * Called just before the migrations write to the file; throws to stop (security review AC20),
   * so an open overtaken by Reset app data never writes a schema into a file it created after
   * the files were deleted.
   */
  beforeMigrate?: () => void;
}

const defaultDeps: OpenDatabaseDeps = {
  open: (name) => SQLite.openDatabaseAsync(name),
  getKey: () => getOrCreateDatabaseKey({ databaseExists: databaseFileExists }),
};

/**
 * Opens the SQLCipher-encrypted database (AES-256).
 *
 * 1. `PRAGMA key` is the first statement on the connection.
 * 2. Fails closed if the build has no SQLCipher (`cipher_version` is empty), so data is
 *    never written to a plain-text database.
 * 3. Reads `sqlite_master` to prove the key is correct.
 * 4. Enables foreign keys and runs migrations.
 *
 * Note: `withExclusiveTransactionAsync()` opens a separate connection without the key, so the
 * app only uses `withTransactionAsync()`.
 */
export async function openEncryptedDatabase(deps: OpenDatabaseDeps = defaultDeps): Promise<EncryptedDatabase> {
  const key = await deps.getKey();
  // The key is only ever 64 hex chars, so interpolating it into the PRAGMA is safe.
  if (!isValidDatabaseKey(key)) throw new DatabaseKeyError('The database key is malformed.');
  deps.beforeOpen?.();

  const db = await deps.open(DATABASE_NAME);
  try {
    await db.execAsync(`PRAGMA key = "x'${key}'";`);
    const cipher = await db.getFirstAsync<{ cipher_version?: string }>('PRAGMA cipher_version;', []);
    if (!cipher?.cipher_version) throw new EncryptionUnavailableError();
    await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM sqlite_master;', []);
    await db.execAsync('PRAGMA foreign_keys = ON;');
    deps.beforeMigrate?.();
    await runMigrations(db);
    return db;
  } catch (error) {
    await db.closeAsync().catch(() => undefined);
    throw error;
  }
}

/** Opens only what is already there: the stored key, never a new one (review B3). */
const existingDeps: OpenDatabaseDeps = {
  open: defaultDeps.open,
  getKey: getExistingDatabaseKey,
};

export class DatabaseNotFoundError extends Error {
  constructor() {
    super('There is no database on this phone yet.');
    this.name = 'DatabaseNotFoundError';
  }
}

/** An open that was overtaken by closeDatabase (Reset app data): its connection was closed. */
export class DatabaseClosedError extends Error {
  constructor() {
    super('The database was closed while it was being opened.');
    this.name = 'DatabaseClosedError';
  }
}

let databasePromise: Promise<EncryptedDatabase> | null = null;
/** How the connection in `databasePromise` is being opened. */
let openMode: 'create' | 'existing' = 'create';
/** `databasePromise` once it has opened (so closeDatabase knows a connection is there). */
let openedPromise: Promise<EncryptedDatabase> | null = null;
/**
 * Bumped by closeDatabase (review N1). An open started in an older generation never installs
 * its connection: it stops before opening the file, or closes the connection it got and
 * rejects. So a background open still going when Reset app data ran can't leave a connection
 * to the deleted file, or create a new file without a key.
 */
let generation = 0;
/** Counts opens that got as far as opening the file (security review AC20). */
let filesOpened = 0;
/**
 * Background opens closeDatabase didn't wait for. Each settles once it has closed whatever it
 * opened.
 */
const abandonedOpens = new Set<Promise<void>>();
/** The cleanup Reset app data asked for once those opens settle (afterAbandonedOpens). */
let abandonedCleanup: Promise<void> | null = null;
/** How long a new open waits for that cleanup; a stuck open must not block the app for good. */
export const ABANDONED_CLEANUP_WAIT_MS = 5000;

function waitForAbandonedCleanup(): Promise<void> {
  const cleanup = abandonedCleanup;
  if (!cleanup) return Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ABANDONED_CLEANUP_WAIT_MS);
  });
  return Promise.race([cleanup, timeout]).finally(() => clearTimeout(timer));
}

function open(mode: 'create' | 'existing'): Promise<EncryptedDatabase> {
  const started = generation;
  const base = mode === 'existing' ? existingDeps : defaultDeps;
  const deps: OpenDatabaseDeps = {
    ...base,
    beforeOpen: () => {
      if (generation !== started) throw new DatabaseClosedError();
      // Opening a missing file would create it: a background open never does.
      if (mode === 'existing' && !databaseFileExists()) throw new DatabaseNotFoundError();
      filesOpened += 1;
    },
    beforeMigrate: () => {
      if (generation !== started) throw new DatabaseClosedError();
    },
  };
  // After a reset, a file left by an abandoned open is deleted before this open looks for one
  // (a file without its key would otherwise stop the app with "key missing").
  const promise: Promise<EncryptedDatabase> = waitForAbandonedCleanup()
    .then(() => openEncryptedDatabase(deps))
    .then(async (db) => {
      if (generation !== started) {
        await db.closeAsync().catch(() => undefined);
        throw new DatabaseClosedError();
      }
      if (databasePromise === promise) openedPromise = promise;
      return db;
    })
    .catch((error: unknown) => {
      if (databasePromise === promise) databasePromise = null;
      throw error;
    });
  databasePromise = promise;
  openedPromise = null;
  openMode = mode;
  return promise;
}

/** The app-wide database connection, opened once (creating the key on first launch). A failed open can be retried. */
export function getDatabase(): Promise<EncryptedDatabase> {
  if (!databasePromise) return open('create');
  if (openMode === 'existing') {
    // A background open of the existing database is under way. If it fails (no key yet), the
    // app's own open still runs, with its usual first-launch and missing-key handling.
    return databasePromise.catch(() => getDatabase());
  }
  return databasePromise;
}

/**
 * The connection, only if the database file and its key are already there (Bank SMS in the
 * background). Never creates a key or a database file; rejects instead.
 */
export function getExistingDatabase(): Promise<EncryptedDatabase> {
  if (databasePromise) return databasePromise;
  if (!databaseFileExists()) return Promise.reject(new DatabaseNotFoundError());
  return open('existing');
}

/**
 * Closes the app-wide connection, if one is open (Reset app data). If the open itself failed
 * there is nothing to close. A failed close is passed on, so a reset never deletes the files
 * under a connection that may still be open.
 */
export async function closeDatabase(): Promise<void> {
  const current = databasePromise;
  generation += 1;
  if (!current) return;
  if (openMode === 'existing' && openedPromise !== current) {
    // A background open still under way (it may be stuck, review N1): don't wait for it. It can
    // no longer install its connection, and closes whatever it opened.
    const settled = current.then(
      () => undefined,
      () => undefined,
    );
    abandonedOpens.add(settled);
    void settled.then(() => abandonedOpens.delete(settled));
    databasePromise = null;
    return;
  }
  let db: EncryptedDatabase;
  try {
    db = await current;
  } catch {
    // The open failed (getDatabase already cleared it): no connection to close.
    if (databasePromise === current) databasePromise = null;
    return;
  }
  await db.closeAsync();
  if (databasePromise === current) {
    databasePromise = null;
    openedPromise = null;
  }
}

/**
 * Runs `cleanUp` once every background open closeDatabase abandoned has settled, unless a newer
 * open has opened the file since (security review AC20). Reset app data passes the file delete:
 * an abandoned open may have opened, and so created, the file after the reset deleted it. Such a
 * file has no key, and would stop the next start with "key missing". Resolves at once when
 * nothing was abandoned; `cleanUp` errors are swallowed (the next reset deletes the files too).
 */
export function afterAbandonedOpens(cleanUp: () => void): Promise<void> {
  const pending = [...abandonedOpens];
  if (pending.length === 0) return Promise.resolve();
  const opened = filesOpened;
  const previous = abandonedCleanup ?? Promise.resolve();
  const cleanup: Promise<void> = Promise.all([previous, ...pending]).then(() => {
    // Every open waits for this cleanup before it opens the file (up to a few seconds), so
    // the count only moves when a stuck open ran past that wait: then the file is the new one.
    if (filesOpened === opened) {
      try {
        cleanUp();
      } catch {
        // Nothing more to do here.
      }
    }
    if (abandonedCleanup === cleanup) abandonedCleanup = null;
  });
  abandonedCleanup = cleanup;
  return cleanup;
}
