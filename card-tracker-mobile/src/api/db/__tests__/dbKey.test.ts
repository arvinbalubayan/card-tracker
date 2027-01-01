import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import {
  DatabaseKeyMissingError,
  DatabaseKeyError,
  DB_KEY_NAME,
  getExistingDatabaseKey,
  deleteDatabaseKey,
  getOrCreateDatabaseKey,
  hasDatabaseKey,
  isValidDatabaseKey,
  resetDatabaseKeyCacheForTests,
} from '../dbKey';

const store = (SecureStore as unknown as { __store: Map<string, string> }).__store;

beforeEach(() => {
  store.clear();
  resetDatabaseKeyCacheForTests();
  jest.clearAllMocks();
});

describe('database key', () => {
  it('generates 32 random bytes on first launch and keeps them in secure storage', async () => {
    const key = await getOrCreateDatabaseKey();
    expect(Crypto.getRandomBytesAsync).toHaveBeenCalledWith(32);
    expect(isValidDatabaseKey(key)).toBe(true);
    expect(key).toHaveLength(64);
    expect(store.get(DB_KEY_NAME)).toBe(key);
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      DB_KEY_NAME,
      key,
      expect.objectContaining({ keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }),
    );
  });

  it('reuses the stored key on later launches', async () => {
    const existing = 'cd'.repeat(32);
    store.set(DB_KEY_NAME, existing);
    expect(await getOrCreateDatabaseKey()).toBe(existing);
    expect(Crypto.getRandomBytesAsync).not.toHaveBeenCalled();
  });

  it('only generates once for concurrent callers', async () => {
    const [a, b] = await Promise.all([getOrCreateDatabaseKey(), getOrCreateDatabaseKey()]);
    expect(a).toBe(b);
    expect(Crypto.getRandomBytesAsync).toHaveBeenCalledTimes(1);
  });

  it('refuses a malformed stored key', async () => {
    store.set(DB_KEY_NAME, 'not-a-key');
    await expect(getOrCreateDatabaseKey()).rejects.toThrow('malformed');
  });

  it('never generates a new key over an existing database whose key is missing (AC2)', async () => {
    await expect(getOrCreateDatabaseKey({ databaseExists: () => true })).rejects.toBeInstanceOf(
      DatabaseKeyMissingError,
    );
    expect(Crypto.getRandomBytesAsync).not.toHaveBeenCalled();
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
    expect(store.has(DB_KEY_NAME)).toBe(false);
  });

  it('generates a key on first launch when there is no database yet', async () => {
    const key = await getOrCreateDatabaseKey({ databaseExists: () => false });
    expect(store.get(DB_KEY_NAME)).toBe(key);
  });

  it('replaces a key left without a database (a reset cut short), so the old key is never reused (AC5)', async () => {
    const oldKey = 'ab'.repeat(32);
    store.set(DB_KEY_NAME, oldKey);
    jest.mocked(Crypto.getRandomBytesAsync).mockResolvedValueOnce(new Uint8Array(32).fill(7));
    const key = await getOrCreateDatabaseKey({ databaseExists: () => false });
    expect(key).toBe('07'.repeat(32));
    expect(key).not.toBe(oldKey);
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(DB_KEY_NAME, expect.anything());
    expect(store.get(DB_KEY_NAME)).toBe(key);
  });

  it('keeps using the stored key while its database exists', async () => {
    const stored = 'cd'.repeat(32);
    store.set(DB_KEY_NAME, stored);
    await expect(getOrCreateDatabaseKey({ databaseExists: () => true })).resolves.toBe(stored);
    expect(Crypto.getRandomBytesAsync).not.toHaveBeenCalled();
    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
  });

  it('fails rather than reuse a leftover key it could not delete', async () => {
    store.set(DB_KEY_NAME, 'ab'.repeat(32));
    jest.mocked(SecureStore.deleteItemAsync).mockResolvedValueOnce(undefined);
    await expect(getOrCreateDatabaseKey({ databaseExists: () => false })).rejects.toThrow('Could not delete');
    expect(Crypto.getRandomBytesAsync).not.toHaveBeenCalled();
  });

  it('deleteDatabaseKey removes the key and the cached copy', async () => {
    await getOrCreateDatabaseKey();
    await deleteDatabaseKey();
    expect(store.has(DB_KEY_NAME)).toBe(false);
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(DB_KEY_NAME, expect.anything());
  });

  it('deleteDatabaseKey fails if the key is still there afterwards', async () => {
    store.set(DB_KEY_NAME, 'ab'.repeat(32));
    jest.mocked(SecureStore.deleteItemAsync).mockResolvedValueOnce(undefined);
    await expect(deleteDatabaseKey()).rejects.toThrow('Could not delete');
  });
});

describe('hasDatabaseKey (Bank SMS AC8)', () => {
  it('is false and creates nothing when there is no key', async () => {
    expect(await hasDatabaseKey()).toBe(false);
    expect(store.size).toBe(0);
    expect(Crypto.getRandomBytesAsync).not.toHaveBeenCalled();
  });

  it('is true for a stored key and false for a damaged one', async () => {
    store.set(DB_KEY_NAME, 'ab'.repeat(32));
    expect(await hasDatabaseKey()).toBe(true);
    store.set(DB_KEY_NAME, 'not a key');
    expect(await hasDatabaseKey()).toBe(false);
  });

  it('is false when secure storage cannot be read (locked since boot)', async () => {
    jest.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error('locked'));
    expect(await hasDatabaseKey()).toBe(false);
  });
});

describe('database key: failures', () => {
  it('fails when the random source gives too few bytes, and saves nothing', async () => {
    jest.mocked(Crypto.getRandomBytesAsync).mockResolvedValueOnce(new Uint8Array(8));
    await expect(getOrCreateDatabaseKey()).rejects.toThrow(new DatabaseKeyError('Could not generate a database key.'));
    expect(store.has(DB_KEY_NAME)).toBe(false);
  });

  it('fails when the key does not read back after saving', async () => {
    jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce(null).mockResolvedValueOnce('something else');
    await expect(getOrCreateDatabaseKey()).rejects.toThrow(new DatabaseKeyError('Could not save the database key.'));
  });

  it('getExistingDatabaseKey returns the stored key, and never makes one', async () => {
    await expect(getExistingDatabaseKey()).rejects.toBeInstanceOf(DatabaseKeyMissingError);
    expect(Crypto.getRandomBytesAsync).not.toHaveBeenCalled();
    store.set(DB_KEY_NAME, 'ab'.repeat(32));
    await expect(getExistingDatabaseKey()).resolves.toBe('ab'.repeat(32));
  });

  it('getExistingDatabaseKey refuses a malformed key or unreadable storage', async () => {
    store.set(DB_KEY_NAME, 'not-hex');
    await expect(getExistingDatabaseKey()).rejects.toThrow(new DatabaseKeyError('The stored database key is malformed.'));
    jest.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error('locked'));
    await expect(getExistingDatabaseKey()).rejects.toThrow(new DatabaseKeyError('Secure storage is not readable.'));
  });
});
