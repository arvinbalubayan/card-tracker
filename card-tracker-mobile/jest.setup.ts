// Native modules used by the app, mocked for unit tests. Tests that need specific behaviour
// override these with jest.mocked(...).mockResolvedValue(...).
jest.mock('expo-local-authentication', () => ({
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
  getEnrolledLevelAsync: jest.fn(async () => 3),
  authenticateAsync: jest.fn(async () => ({ success: true })),
}));

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      store.delete(key);
    }),
    __store: store,
  };
});

jest.mock('expo-crypto', () => ({
  getRandomBytesAsync: jest.fn(async (n: number) => {
    const bytes = new Uint8Array(n);
    for (let i = 0; i < n; i += 1) bytes[i] = (i * 37 + 11) % 256;
    return bytes;
  }),
  randomUUID: jest.fn(() => 'uuid-test'),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { HEX: 'hex' },
  // Real SHA-256 from Node, so fingerprints in tests are the true values.
  digestStringAsync: jest.fn(async (_algorithm: string, data: string) => {
    type MockHash = { update: (d: string, e: string) => MockHash; digest: (e: string) => string };
    const nodeCrypto = jest.requireActual<{ createHash: (algorithm: string) => MockHash }>('crypto');
    return nodeCrypto.createHash('sha256').update(data, 'utf8').digest('hex');
  }),
  // Real SHA-256 over bytes, so the hand-written HMAC is checked against real values.
  digest: jest.fn(async (_algorithm: string, data: ArrayBuffer | ArrayBufferView) => {
    type MockBytesHash = { update: (d: Uint8Array) => MockBytesHash; digest: () => Uint8Array };
    const nodeCrypto = jest.requireActual<{ createHash: (algorithm: string) => MockBytesHash }>('crypto');
    const bytes =
      data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const out = nodeCrypto.createHash('sha256').update(bytes).digest();
    return Uint8Array.from(out).buffer;
  }),
}));

jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: jest.fn(),
  defaultDatabaseDirectory: '/data/user/0/com.cardtracker.mobile/files/SQLite',
}));

// A tiny in-memory file system: `__files` holds the URIs that exist.
jest.mock('expo-file-system', () => {
  const files = new Set<string>();
  class File {
    uri: string;
    constructor(...parts: string[]) {
      this.uri = parts.join('/');
    }
    get exists() {
      return files.has(this.uri);
    }
    delete() {
      if (!files.delete(this.uri)) throw new Error('File does not exist');
    }
  }
  return { File, __files: files };
});

// The native date picker. Tests set what the dialog returns with
// jest.mocked(DateTimePickerAndroid.open).mockImplementation(...).
jest.mock('@react-native-community/datetimepicker', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const Picker = () => createElement(View, { testID: 'date-picker' });
  return { __esModule: true, default: Picker, DateTimePickerAndroid: { open: jest.fn(), dismiss: jest.fn() } };
});

jest.mock('expo-clipboard', () => ({
  getStringAsync: jest.fn(async () => ''),
  hasStringAsync: jest.fn(async () => false),
}));

// Local notifications (the Bank SMS charge alert). Tests override with jest.mocked(...).
jest.mock('expo-notifications', () => ({
  AndroidImportance: { UNKNOWN: 0, UNSPECIFIED: 1, NONE: 2, MIN: 3, LOW: 4, DEFAULT: 5, HIGH: 6, MAX: 7 },
  AndroidNotificationVisibility: { UNKNOWN: 0, PUBLIC: 1, PRIVATE: 2, SECRET: 3 },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  deleteNotificationChannelAsync: jest.fn(async () => undefined),
  getNotificationChannelAsync: jest.fn(async () => ({ id: 'charge-recorded', importance: 5 })),
  getPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: true, status: 'undetermined' })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: false, status: 'denied' })),
  getPresentedNotificationsAsync: jest.fn(async () => []),
  scheduleNotificationAsync: jest.fn(async (request: { identifier?: string }) => request.identifier ?? 'charge-recorded'),
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  SchedulableTriggerInputTypes: { DATE: 'date', TIME_INTERVAL: 'timeInterval', DAILY: 'daily' },
  dismissNotificationAsync: jest.fn(async () => undefined),
  getLastNotificationResponse: jest.fn(() => null),
  clearLastNotificationResponse: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  // Never called: no push token is ever requested (Bank SMS AC18). Mocked so tests can check that.
  getDevicePushTokenAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
}));
