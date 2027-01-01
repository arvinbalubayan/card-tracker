import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

/**
 * The SQLCipher key: 32 random bytes from the platform CSPRNG, hex encoded, kept only in
 * secure storage (Android Keystore / iOS Keychain). It is never logged, never written to
 * AsyncStorage or files, and never put in Redux.
 */
export const DB_KEY_NAME = 'cardtracker.dbkey.v1';
const KEY_BYTES = 32;
const KEY_PATTERN = /^[0-9a-f]{64}$/;

const storeOptions: SecureStore.SecureStoreOptions = {
  // This device only, readable after first unlock (needed for background scans later).
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export class DatabaseKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DatabaseKeyError';
  }
}

export function isValidDatabaseKey(key: string): boolean {
  return KEY_PATTERN.test(key);
}

function toHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

/** The database file exists but its key is gone. A new key would never open it. */
export class DatabaseKeyMissingError extends DatabaseKeyError {
  constructor() {
    super('The database exists but its key is missing.');
    this.name = 'DatabaseKeyMissingError';
  }
}

export interface DatabaseKeyOptions {
  /** Whether the encrypted database file is already on the phone. */
  databaseExists?: () => boolean | Promise<boolean>;
}

let pending: Promise<string> | null = null;

async function loadOrCreate(options: DatabaseKeyOptions): Promise<string> {
  const existing = await SecureStore.getItemAsync(DB_KEY_NAME, storeOptions);
  const databaseExists = options.databaseExists ? await options.databaseExists() : undefined;
  if (existing !== null) {
    if (databaseExists === false) {
      // A key without a database: a reset was cut short after the files were deleted. Never
      // reuse that key for a new database; replace it.
      await deleteStoredKey();
    } else {
      if (!isValidDatabaseKey(existing)) throw new DatabaseKeyError('The stored database key is malformed.');
      return existing;
    }
  } else if (databaseExists) {
    // Never generate a new key over existing data: the old data could not be read with it, and
    // the user would be stuck. The app shows the error screen with "Reset app data" instead.
    throw new DatabaseKeyMissingError();
  }
  const bytes = await Crypto.getRandomBytesAsync(KEY_BYTES);
  if (bytes.length !== KEY_BYTES) throw new DatabaseKeyError('Could not generate a database key.');
  const key = toHex(bytes);
  await SecureStore.setItemAsync(DB_KEY_NAME, key, storeOptions);
  const stored = await SecureStore.getItemAsync(DB_KEY_NAME, storeOptions);
  if (stored !== key) throw new DatabaseKeyError('Could not save the database key.');
  return key;
}

/**
 * Returns the database key, generating and storing it on first launch. Fails with
 * DatabaseKeyMissingError if the key is gone but the database file is still there.
 */
export function getOrCreateDatabaseKey(options: DatabaseKeyOptions = {}): Promise<string> {
  if (!pending) {
    pending = loadOrCreate(options).catch((error: unknown) => {
      pending = null;
      throw error;
    });
  }
  return pending;
}

/**
 * The stored key, for opening a database that is already there (Bank SMS in the background,
 * review B3). Never generates or replaces a key: throws DatabaseKeyMissingError when there is
 * none, and DatabaseKeyError when it is malformed or secure storage can't be read.
 */
export async function getExistingDatabaseKey(): Promise<string> {
  let existing: string | null;
  try {
    existing = await SecureStore.getItemAsync(DB_KEY_NAME, storeOptions);
  } catch {
    throw new DatabaseKeyError('Secure storage is not readable.');
  }
  if (existing === null) throw new DatabaseKeyMissingError();
  if (!isValidDatabaseKey(existing)) throw new DatabaseKeyError('The stored database key is malformed.');
  return existing;
}

/**
 * Whether a valid key is stored, without ever creating one (Bank SMS in the background). False
 * when secure storage can't be read, for example before the phone's first unlock.
 */
export async function hasDatabaseKey(): Promise<boolean> {
  try {
    const existing = await SecureStore.getItemAsync(DB_KEY_NAME, storeOptions);
    return existing !== null && isValidDatabaseKey(existing);
  } catch {
    return false;
  }
}

/** Deletes the key from secure storage (Reset app data) and checks it is gone. */
export async function deleteDatabaseKey(): Promise<void> {
  pending = null;
  await deleteStoredKey();
}

async function deleteStoredKey(): Promise<void> {
  await SecureStore.deleteItemAsync(DB_KEY_NAME, storeOptions);
  const left = await SecureStore.getItemAsync(DB_KEY_NAME, storeOptions);
  if (left !== null) throw new DatabaseKeyError('Could not delete the database key.');
}

/** Test helper. */
export function resetDatabaseKeyCacheForTests(): void {
  pending = null;
}
