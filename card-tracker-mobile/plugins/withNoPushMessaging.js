/**
 * Card Tracker uses expo-notifications for local alerts only (Bank SMS AC18). The library links
 * Firebase Cloud Messaging on Android; this plugin removes every part of it that could start on
 * its own or reach the network, so no push token is ever created and nothing is sent:
 *
 * - All variants (main manifest, tools:node="remove"):
 *   - FirebaseInitProvider, which would initialise Firebase at app start.
 *   - ComponentDiscoveryService, the Firebase component registry.
 *   - The FCM services and the FirebaseInstanceIdReceiver that receive pushes from Google.
 *   - The Google datatransport services that upload Firebase telemetry.
 *   The permissions they need (c2dm RECEIVE, boot completed, launcher badges) are removed with
 *   `android.blockedPermissions` in app.json.
 * - Release only (app/src/release/AndroidManifest.xml): WAKE_LOCK and ACCESS_NETWORK_STATE. Only
 *   Firebase asks for them in release; debug builds keep them because the dev client
 *   (expo-dev-launcher) needs them.
 *
 * Keep this plugin when INTERNET comes back for email sign-in: push stays off until a phase
 * actually needs it.
 */
const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const { mergeReleaseManifest } = require('./releaseManifest');

const REMOVED_COMPONENTS = {
  provider: ['com.google.firebase.provider.FirebaseInitProvider'],
  service: [
    'com.google.firebase.components.ComponentDiscoveryService',
    'com.google.firebase.messaging.FirebaseMessagingService',
    'expo.modules.notifications.service.ExpoFirebaseMessagingService',
    'com.google.android.datatransport.runtime.backends.TransportBackendDiscovery',
    'com.google.android.datatransport.runtime.scheduling.jobscheduling.JobInfoSchedulerService',
  ],
  receiver: [
    'com.google.firebase.iid.FirebaseInstanceIdReceiver',
    'com.google.android.datatransport.runtime.scheduling.jobscheduling.AlarmManagerSchedulerBroadcastReceiver',
  ],
};

const RELEASE_ONLY_REMOVED_PERMISSIONS = ['android.permission.WAKE_LOCK', 'android.permission.ACCESS_NETWORK_STATE'];

/** Marks the push components `tools:node="remove"` in the app manifest (the parsed AndroidManifest). */
function removeComponents(androidManifest) {
  const manifest = androidManifest.manifest;
  manifest.$ = manifest.$ ?? {};
  manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(androidManifest);
  for (const [tag, names] of Object.entries(REMOVED_COMPONENTS)) {
    const list = application[tag] ?? [];
    for (const name of names) {
      const existing = list.find((item) => item.$?.['android:name'] === name);
      if (existing) {
        existing.$['tools:node'] = 'remove';
      } else {
        list.push({ $: { 'android:name': name, 'tools:node': 'remove' } });
      }
    }
    application[tag] = list;
  }
  return androidManifest;
}

function releaseLines() {
  return RELEASE_ONLY_REMOVED_PERMISSIONS.map(
    (name) => `  <uses-permission android:name="${name}" tools:node="remove" />`,
  );
}

/** Adds the release-only removals to the release manifest, keeping what is already there. */
function withReleaseManifest(xml) {
  return mergeReleaseManifest(xml, releaseLines(), 'Card Tracker: no push messaging (withNoPushMessaging).');
}

function withNoPushMessaging(config) {
  config = withAndroidManifest(config, (c) => {
    c.modResults = removeComponents(c.modResults);
    return c;
  });
  return withDangerousMod(config, [
    'android',
    (c) => {
      const dir = path.join(c.modRequest.platformProjectRoot, 'app', 'src', 'release');
      const file = path.join(dir, 'AndroidManifest.xml');
      fs.mkdirSync(dir, { recursive: true });
      const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
      fs.writeFileSync(file, withReleaseManifest(current));
      return c;
    },
  ]);
}

module.exports = withNoPushMessaging;
module.exports.REMOVED_COMPONENTS = REMOVED_COMPONENTS;
module.exports.RELEASE_ONLY_REMOVED_PERMISSIONS = RELEASE_ONLY_REMOVED_PERMISSIONS;
module.exports.removeComponents = removeComponents;
module.exports.withReleaseManifest = withReleaseManifest;
