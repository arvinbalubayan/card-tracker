const allowlist = require('../release-permissions.allowlist.json');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  checkExportedComponents,
  checkPermissions,
  exportedComponents,
  forbiddenComponents,
  freshnessInputs,
  requestedPermissions,
} = require('../check-permissions');

const manifest = (perms) =>
  [
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.cardtracker.mobile">',
    ...perms.map((p) => `  <uses-permission android:name="${p}" />`),
    '</manifest>',
  ].join('\n');

const OK = [
  'android.permission.USE_BIOMETRIC',
  'android.permission.USE_FINGERPRINT',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'com.cardtracker.mobile.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION',
];

describe('check-permissions (AC20)', () => {
  it('passes the allow-listed permissions', () => {
    expect(checkPermissions(manifest(OK), allowlist, 'com.cardtracker.mobile')).toEqual([]);
  });

  it('fails on INTERNET and the install referrer', () => {
    const problems = checkPermissions(
      manifest([...OK, 'android.permission.INTERNET', 'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE']),
      allowlist,
      'com.cardtracker.mobile',
    );
    expect(problems).toEqual([
      'forbidden permission in release manifest: android.permission.INTERNET',
      'forbidden permission in release manifest: com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE',
    ]);
  });

  it('fails on anything not on the list, including sdk-23 entries', () => {
    const xml = `${manifest(OK)}\n<uses-permission-sdk-23 android:name="android.permission.CAMERA" />`;
    expect(checkPermissions(xml, allowlist, 'com.cardtracker.mobile')).toEqual([
      'permission not on the allow-list: android.permission.CAMERA',
    ]);
  });

  it('ignores entries removed with tools:node="remove"', () => {
    const xml = '<uses-permission android:name="android.permission.INTERNET" tools:node="remove" />';
    expect(requestedPermissions(xml)).toEqual([]);
  });
});

describe('check-permissions: Bank SMS (AC13, AC18)', () => {
  const LISTENER = 'expo.modules.notificationintake.BankNotificationListenerService';
  const BIND = 'android.permission.BIND_NOTIFICATION_LISTENER_SERVICE';
  const services = (tags) => `<manifest><application>\n${tags.join('\n')}\n</application></manifest>`;

  it.each([
    'android.permission.BIND_NOTIFICATION_LISTENER_SERVICE',
    'android.permission.READ_SMS',
    'android.permission.RECEIVE_SMS',
    'android.permission.SCHEDULE_EXACT_ALARM',
    'android.permission.USE_EXACT_ALARM',
    'android.permission.WAKE_LOCK',
    'android.permission.ACCESS_NETWORK_STATE',
    'com.google.android.c2dm.permission.RECEIVE',
  ])('fails on %s', (permission) => {
    expect(checkPermissions(manifest([...OK, permission]), allowlist, 'com.cardtracker.mobile')).toEqual([
      `forbidden permission in release manifest: ${permission}`,
    ]);
  });

  const MAIN = '<activity android:name="com.cardtracker.mobile.MainActivity" android:exported="true">';
  const PROFILE =
    '<receiver android:name="androidx.profileinstaller.ProfileInstallReceiver" android:exported="true" android:permission="android.permission.DUMP">';
  const LISTENER_TAG = `<service android:name="${LISTENER}" android:exported="true" android:permission="${BIND}">`;

  it('passes the exported components the release build has today (security review AC20)', () => {
    const xml = services([MAIN, PROFILE, LISTENER_TAG, '<service android:name="some.Internal" android:exported="false">']);
    expect(exportedComponents(xml)).toEqual([
      { type: 'activity', name: 'com.cardtracker.mobile.MainActivity', permission: null },
      { type: 'receiver', name: 'androidx.profileinstaller.ProfileInstallReceiver', permission: 'android.permission.DUMP' },
      { type: 'service', name: LISTENER, permission: BIND },
    ]);
    expect(checkExportedComponents(xml, allowlist)).toEqual([]);
  });

  it('reads a component tag that spans lines', () => {
    const xml = services([`<service\n  android:name="${LISTENER}"\n  android:exported="true"\n  android:permission="${BIND}">`, MAIN, PROFILE]);
    expect(checkExportedComponents(xml, allowlist)).toEqual([]);
  });

  it('fails when the listener loses its permission or goes missing', () => {
    expect(
      checkExportedComponents(services([MAIN, PROFILE, `<service android:name="${LISTENER}" android:exported="true">`]), allowlist),
    ).toEqual([`exported service ${LISTENER} must be protected by ${BIND} (found none)`]);
    expect(checkExportedComponents(services([MAIN, PROFILE]), allowlist)).toEqual([
      `expected exported service missing: ${LISTENER} (${BIND})`,
    ]);
  });

  it('fails when the profile receiver loses DUMP, or the launcher gains or changes a permission', () => {
    const receiver = '<receiver android:name="androidx.profileinstaller.ProfileInstallReceiver" android:exported="true">';
    expect(checkExportedComponents(services([MAIN, receiver, LISTENER_TAG]), allowlist)).toEqual([
      'exported receiver androidx.profileinstaller.ProfileInstallReceiver must be protected by android.permission.DUMP (found none)',
    ]);
    const main = '<activity android:name="com.cardtracker.mobile.MainActivity" android:exported="true" android:permission="x.Y">';
    expect(checkExportedComponents(services([main, PROFILE, LISTENER_TAG]), allowlist)).toEqual([
      'exported activity com.cardtracker.mobile.MainActivity must be protected by no permission (found x.Y)',
    ]);
    const asReceiver = `<receiver android:name="${LISTENER}" android:exported="true" android:permission="${BIND}">`;
    expect(checkExportedComponents(services([MAIN, PROFILE, asReceiver]), allowlist)).toEqual([
      `exported ${LISTENER} must be a service (found receiver)`,
    ]);
  });

  it.each([
    ['service', '<service android:name="com.google.firebase.messaging.FirebaseMessagingService" android:exported="true">'],
    ['activity', '<activity android:name="some.lib.ShareActivity" android:exported="true">'],
    ['activity-alias', '<activity-alias android:name="some.lib.Alias" android:exported="true">'],
    ['receiver', '<receiver android:name="some.lib.BootReceiver" android:exported="true">'],
    ['provider', '<provider android:name="some.lib.Provider" android:exported="true" android:permission="some.lib.READ">'],
  ])('fails on any other exported %s, and ignores components that are not exported', (type, tag) => {
    const xml = services([MAIN, PROFILE, LISTENER_TAG, tag, '<receiver android:name="some.Internal" android:exported="false">']);
    const [problem, ...rest] = checkExportedComponents(xml, allowlist);
    expect(rest).toEqual([]);
    expect(problem).toMatch(new RegExp(`^exported ${type} not on the allow-list: some\\.|^exported ${type} not on the allow-list: com\\.google`));
  });
});

describe('check-permissions: no push, telemetry or background jobs (review S7)', () => {
  const app = (body) => `<manifest><application>\n${body}\n</application></manifest>`;

  it('passes the components the release build has today', () => {
    const xml = app(
      [
        '<activity android:name="com.cardtracker.mobile.MainActivity" android:exported="true">',
        '<service android:name="expo.modules.notifications.service.NotificationsService" android:exported="false" />',
        '<provider android:name="androidx.startup.InitializationProvider" android:exported="false">',
        '<meta-data android:name="androidx.lifecycle.ProcessLifecycleInitializer" android:value="androidx.startup" />',
        '</provider>',
        // Inert strings from expo-notifications: not components.
        '<meta-data android:name="com.google.firebase.messaging.default_notification_icon" android:resource="@drawable/x" />',
      ].join('\n'),
    );
    expect(forbiddenComponents(xml)).toEqual([]);
  });

  it.each([
    ['provider', 'com.google.firebase.provider.FirebaseInitProvider'],
    ['service', 'com.google.firebase.messaging.FirebaseMessagingService'],
    ['receiver', 'com.google.firebase.iid.FirebaseInstanceIdReceiver'],
    ['service', 'com.google.android.datatransport.runtime.scheduling.jobscheduling.JobInfoSchedulerService'],
    ['service', 'androidx.work.impl.background.systemjob.SystemJobService'],
  ])('fails on a %s %s', (tag, name) => {
    expect(forbiddenComponents(app(`<${tag}\n    android:name="${name}"\n    android:exported="false" />`))).toEqual([
      `forbidden ${tag} in release manifest: ${name}`,
    ]);
  });

  it('fails on the WorkManager startup initializer', () => {
    const xml = app('<meta-data android:name="androidx.work.WorkManagerInitializer" android:value="androidx.startup" />');
    expect(forbiddenComponents(xml)).toEqual(['forbidden startup initializer in release manifest: androidx.work.WorkManagerInitializer']);
  });
});

describe('check-permissions: --no-build freshness inputs (security review AC20)', () => {
  let root;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'check-permissions-'));
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  const touch = (...parts) => {
    const file = path.join(root, ...parts);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '');
    return file;
  };

  it('includes the local modules\' Android manifests and the config plugins', () => {
    const moduleManifest = touch('modules', 'notification-intake', 'android', 'src', 'main', 'AndroidManifest.xml');
    touch('modules', 'js-only', 'index.ts');
    const plugin = touch('plugins', 'withNoPushMessaging.js');
    touch('plugins', 'README.md');
    const inputs = freshnessInputs(root);
    expect(inputs).toEqual([
      path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'),
      path.join(root, 'app.json'),
      path.join(root, 'package-lock.json'),
      moduleManifest,
      plugin,
    ]);
  });

  it('works without modules or plugins folders', () => {
    expect(freshnessInputs(root)).toHaveLength(3);
  });

  it('covers the real project\'s module manifest and plugins', () => {
    const inputs = freshnessInputs(path.join(__dirname, '..', '..')).map((f) => f.split(path.sep).join('/'));
    expect(inputs).toContainEqual(expect.stringMatching(/modules\/notification-intake\/android\/src\/main\/AndroidManifest\.xml$/));
    expect(inputs.some((f) => /\/plugins\/[^/]+\.js$/.test(f))).toBe(true);
  });
});
