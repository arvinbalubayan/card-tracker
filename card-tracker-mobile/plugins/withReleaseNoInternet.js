/**
 * Removes android.permission.INTERNET from RELEASE builds only (hardening AC6).
 *
 * UNTIL EMAIL PROVIDERS: Phase 1 and the Phase 2 core (share and paste, no Gmail) make no network
 * calls. Remove this plugin from app.json when a phase adds sign-in to an email provider.
 *
 * Debug builds keep INTERNET so the dev client can load JavaScript from Metro. The plugin
 * writes a release-only manifest (`app/src/release/AndroidManifest.xml`); the manifest merger
 * applies it to the release variant (assembleRelease, and the EAS preview and production
 * profiles), and `tools:node="remove"` drops the permission whichever library declares it.
 */
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const { mergeReleaseManifest } = require('./releaseManifest');

const INTERNET_LINE = '  <uses-permission android:name="android.permission.INTERNET" tools:node="remove" />';
const COMMENT = 'Card Tracker, until email providers: release builds cannot use the network.';

/** The release manifest with INTERNET removed, keeping what other plugins put there. */
function releaseManifestXml(existing = null) {
  return mergeReleaseManifest(existing, [INTERNET_LINE], COMMENT);
}

function withReleaseNoInternet(config) {
  return withDangerousMod(config, [
    'android',
    (c) => {
      const dir = path.join(c.modRequest.platformProjectRoot, 'app', 'src', 'release');
      const file = path.join(dir, 'AndroidManifest.xml');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, releaseManifestXml(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null));
      return c;
    },
  ]);
}

module.exports = withReleaseNoInternet;
module.exports.releaseManifestXml = releaseManifestXml;
