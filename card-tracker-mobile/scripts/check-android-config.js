/**
 * Checks the native Android project written by `npx expo prebuild -p android` against the
 * Phase 1 hardening ACs (AC1, AC6, AC7), the Phase 2 core share target and blocked
 * permissions (P2 AC1, AC20), and the Bank SMS listener and alert set-up (AC4, AC8, AC13,
 * AC18). Run: npm run check:android
 */
const fs = require('fs');
const path = require('path');

const android = path.join(__dirname, '..', 'android', 'app', 'src');
const read = (...parts) => fs.readFileSync(path.join(android, ...parts), 'utf8');
const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

const manifest = read('main', 'AndroidManifest.xml');
const application = /<application\b[^>]*>/.exec(manifest)?.[0] ?? '';
check(application.includes('android:allowBackup="false"'), 'AC1: allowBackup="false" missing');
check(
  application.includes('android:dataExtractionRules="@xml/data_extraction_rules"'),
  'AC1: dataExtractionRules missing',
);
check(application.includes('android:fullBackupContent="@xml/full_backup_content"'), 'AC1: fullBackupContent missing');

const domains = ['root', 'file', 'database', 'sharedpref', 'external'];
const rules = read('main', 'res', 'xml', 'data_extraction_rules.xml');
for (const tag of ['cloud-backup', 'device-transfer']) {
  const body = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(rules)?.[1] ?? '';
  for (const d of domains) check(body.includes(`domain="${d}"`), `AC1: ${tag} does not exclude ${d}`);
}
const full = read('main', 'res', 'xml', 'full_backup_content.xml');
for (const d of domains) check(full.includes(`domain="${d}"`), `AC1: full_backup_content does not exclude ${d}`);

const release = read('release', 'AndroidManifest.xml');
check(
  /android:name="android\.permission\.INTERNET"\s+tools:node="remove"/.test(release),
  'AC6: release manifest does not remove INTERNET',
);

const activity = read('main', 'java', 'com', 'cardtracker', 'mobile', 'MainActivity.kt');
check(
  /SDK_INT >= Build\.VERSION_CODES\.TIRAMISU\)\s*\{\s*setRecentsScreenshotEnabled\(false\)/.test(activity),
  'AC7: MainActivity does not disable the recents screenshot on API 33+',
);

// Phase 2 core, AC1: MainActivity takes plain text from the share sheet, and nothing else.
const mainActivity = /<activity\b[^>]*android:name="\.MainActivity"[^>]*>([\s\S]*?)<\/activity>/.exec(manifest)?.[1] ?? '';
const filters = mainActivity.match(/<intent-filter\b[\s\S]*?<\/intent-filter>/g) ?? [];
const sendFilters = filters.filter((f) => f.includes('android:name="android.intent.action.SEND"'));
check(sendFilters.length === 1, 'P2 AC1: MainActivity needs exactly one SEND intent filter');
const send = sendFilters[0] ?? '';
check(send.includes('android:name="android.intent.category.DEFAULT"'), 'P2 AC1: SEND filter lacks category DEFAULT');
const mimeTypes = [...send.matchAll(/android:mimeType="([^"]+)"/g)].map((m) => m[1]);
check(mimeTypes.length === 1 && mimeTypes[0] === 'text/plain', 'P2 AC1: SEND filter must accept text/plain only');
check(!/android\.intent\.action\.SEND_MULTIPLE/.test(manifest), 'P2 AC1: SEND_MULTIPLE must not be declared');
check(
  /android:name="android\.intent\.action\.SEND"/.test(manifest) && /android:launchMode="singleTask"/.test(manifest),
  'P2 AC1: MainActivity must be singleTask, so a share reaches the running app',
);

// Phase 2 core, AC20: the install referrer is removed (blockedPermissions).
check(
  /android:name="com\.google\.android\.finsky\.permission\.BIND_GET_INSTALL_REFERRER_SERVICE"\s+tools:node="remove"/.test(manifest),
  'P2 AC20: BIND_GET_INSTALL_REFERRER_SERVICE is not blocked',
);

// Bank SMS, AC13 and AC18: the listener is guarded by the bind permission, never requests it,
// and expo-notifications brings no push messaging, no exact alarms and no badge permissions.
const removed = (name) =>
  new RegExp(`<uses-permission android:name="${name.replace(/\./g, '\\.')}"\\s+tools:node="remove"`).test(manifest);
for (const name of [
  'android.permission.BIND_NOTIFICATION_LISTENER_SERVICE',
  'android.permission.READ_SMS',
  'android.permission.RECEIVE_SMS',
  'com.google.android.c2dm.permission.RECEIVE',
  // Insights AC14: reminders use inexact alarms only.
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.USE_EXACT_ALARM',
  'android.permission.READ_APP_BADGE',
]) {
  check(removed(name), `SMS AC13: ${name} is not blocked`);
}
for (const name of [
  'com.google.firebase.provider.FirebaseInitProvider',
  'com.google.firebase.components.ComponentDiscoveryService',
  'com.google.firebase.messaging.FirebaseMessagingService',
  'expo.modules.notifications.service.ExpoFirebaseMessagingService',
  'com.google.firebase.iid.FirebaseInstanceIdReceiver',
  'com.google.android.datatransport.runtime.backends.TransportBackendDiscovery',
]) {
  check(
    new RegExp(`android:name="${name.replace(/\./g, '\\.')}"\\s+tools:node="remove"`).test(manifest),
    `SMS AC18: ${name} is not removed (withNoPushMessaging)`,
  );
}
for (const name of ['android.permission.WAKE_LOCK', 'android.permission.ACCESS_NETWORK_STATE']) {
  check(
    new RegExp(`android:name="${name.replace(/\./g, '\\.')}"\\s+tools:node="remove"`).test(release),
    `SMS AC18: release manifest does not remove ${name}`,
  );
}

const moduleDir = path.join(__dirname, '..', 'modules', 'notification-intake');
const listenerManifest = fs.readFileSync(path.join(moduleDir, 'android', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
const listener = /<service\b[^>]*BankNotificationListenerService[^>]*>/.exec(listenerManifest)?.[0] ?? '';
check(listener !== '', 'SMS AC13: the notification listener service is not declared');
check(
  listener.includes('android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE"'),
  'SMS AC13: the listener service must be protected by BIND_NOTIFICATION_LISTENER_SERVICE',
);
check(listener.includes('android:exported="true"'), 'SMS AC13: the listener service must be exported (Android binds it)');
check(!/directBootAware="true"/.test(listener), 'SMS AC8: the listener must not run before the first unlock');
check(!/<uses-permission\b/.test(listenerManifest), 'SMS AC13: the listener module must request no permission');
// Insights R2: the boot receiver is not exported, handles BOOT_COMPLETED only, and runs only after
// the first unlock.
const bootReceiverTag = /<receiver\b[^>]*AlarmsRestoredReceiver[^>]*>[\s\S]*?<\/receiver>/.exec(listenerManifest)?.[0] ?? '';
check(bootReceiverTag !== '', 'Insights R2: AlarmsRestoredReceiver is not declared');
check(/android:exported="false"/.test(bootReceiverTag), 'Insights R2: AlarmsRestoredReceiver must not be exported');
const bootActions = [...bootReceiverTag.matchAll(/<action android:name="([^"]+)"/g)].map((m) => m[1]);
check(
  bootActions.length === 1 && bootActions[0] === 'android.intent.action.BOOT_COMPLETED',
  'Insights R2: AlarmsRestoredReceiver must handle BOOT_COMPLETED only (no LOCKED_BOOT_COMPLETED)',
);
check(!/directBootAware="true"/.test(bootReceiverTag), 'Insights R2: AlarmsRestoredReceiver must not be direct-boot aware');
try {
  const sources = JSON.parse(
    fs.readFileSync(path.join(moduleDir, 'config', 'notification_intake', 'bank-sources.json'), 'utf8'),
  );
  check(Array.isArray(sources.banks) && sources.banks.length === 5, 'SMS AC4: bank-sources.json must list the 5 banks');
} catch {
  check(false, 'SMS AC4: bank-sources.json is missing or not valid JSON');
}

// Insights AC14: the receiver that re-registers reminders after a restart is not exported.
try {
  const notificationsManifest = fs.readFileSync(
    require.resolve('expo-notifications/android/src/main/AndroidManifest.xml', { paths: [path.join(__dirname, '..')] }),
    'utf8',
  );
  const bootReceiver = /<receiver\b[^>]*\.service\.NotificationsService"[^>]*>/.exec(notificationsManifest)?.[0] ?? '';
  check(bootReceiver !== '', 'Insights AC14: the expo-notifications NotificationsService receiver is not declared');
  check(
    bootReceiver.includes('android:exported="false"'),
    'Insights AC14: the expo-notifications NotificationsService receiver must not be exported',
  );
} catch {
  check(false, 'Insights AC14: the expo-notifications Android manifest is missing');
}

if (failures.length > 0) {
  console.error(`Android config check failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(
  'Android config check passed (AC1, AC6, AC7; Phase 2 core AC1 share target, AC20 blocked referrer; Bank SMS AC4, AC8, AC13, AC18; Insights AC14, R2).',
);
