const backup = require('../withAndroidBackupRules');
const noInternet = require('../withReleaseNoInternet');
const recents = require('../withRecentsScreenshotDisabled');

const DOMAINS = ['root', 'file', 'database', 'sharedpref', 'external'];

function section(xml, tag) {
  const match = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(xml);
  return match ? match[1] : '';
}

describe('withAndroidBackupRules (AC1)', () => {
  it('excludes every domain from cloud backup and from device transfer', () => {
    const xml = backup.dataExtractionRulesXml();
    for (const tag of ['cloud-backup', 'device-transfer']) {
      const body = section(xml, tag);
      for (const domain of DOMAINS) expect(body).toContain(`<exclude domain="${domain}" path="." />`);
    }
  });

  it('excludes every domain from full backup (Android 11 and below)', () => {
    const xml = backup.fullBackupContentXml();
    expect(xml).toContain('<full-backup-content>');
    for (const domain of DOMAINS) expect(xml).toContain(`<exclude domain="${domain}" path="." />`);
  });

  it('sets allowBackup=false, both rule files and tools:replace on <application>', () => {
    const manifest = {
      manifest: {
        $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' },
        application: [{ $: { 'android:name': '.MainApplication', 'android:allowBackup': 'true' } }],
      },
    };
    const app = backup.applyBackupAttributes(manifest).manifest.application[0].$;
    expect(app['android:allowBackup']).toBe('false');
    expect(app['android:dataExtractionRules']).toBe('@xml/data_extraction_rules');
    expect(app['android:fullBackupContent']).toBe('@xml/full_backup_content');
    expect(app['tools:replace'].split(',')).toEqual(
      expect.arrayContaining(['android:allowBackup', 'android:dataExtractionRules', 'android:fullBackupContent']),
    );
    expect(manifest.manifest.$['xmlns:tools']).toBe('http://schemas.android.com/tools');
  });
});

describe('withReleaseNoInternet (AC6)', () => {
  it('removes INTERNET in a release-only manifest', () => {
    const xml = noInternet.releaseManifestXml();
    expect(xml).toContain('<uses-permission android:name="android.permission.INTERNET" tools:node="remove" />');
    expect(xml).toContain('until email providers');
  });
});

describe('withRecentsScreenshotDisabled (AC7)', () => {
  const mainActivity = [
    'package com.cardtracker.mobile',
    '',
    'import android.os.Build',
    'import android.os.Bundle',
    '',
    'class MainActivity : ReactActivity() {',
    '  override fun onCreate(savedInstanceState: Bundle?) {',
    '    setTheme(R.style.AppTheme);',
    '    super.onCreate(null)',
    '  }',
    '}',
  ].join('\n');

  it('disables the recents screenshot on API 33+ right after super.onCreate', () => {
    const out = recents.addRecentsScreenshotDisabled(mainActivity);
    expect(out).toMatch(
      /super\.onCreate\(null\)\n.*\n {4}if \(Build\.VERSION\.SDK_INT >= Build\.VERSION_CODES\.TIRAMISU\) \{\n {6}setRecentsScreenshotEnabled\(false\)\n {4}\}/,
    );
  });

  it('is idempotent', () => {
    const once = recents.addRecentsScreenshotDisabled(mainActivity);
    expect(recents.addRecentsScreenshotDisabled(once)).toBe(once);
  });

  it('adds the Build import when missing', () => {
    const out = recents.addRecentsScreenshotDisabled(mainActivity.replace('import android.os.Build\n', ''));
    expect(out).toContain('import android.os.Build');
  });

  it('fails loudly if MainActivity has no super.onCreate', () => {
    expect(() => recents.addRecentsScreenshotDisabled('class MainActivity')).toThrow('super.onCreate');
  });
});

describe('withNoPushMessaging (Bank SMS AC18)', () => {
  const push = require('../withNoPushMessaging');
  const { mergeReleaseManifest } = require('../releaseManifest');

  const appManifest = () => ({
    manifest: {
      $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' },
      application: [
        {
          $: { 'android:name': '.MainApplication' },
          service: [{ $: { 'android:name': 'com.google.firebase.messaging.FirebaseMessagingService' } }],
        },
      ],
    },
  });

  it('marks every Firebase component removed, without duplicating existing entries', () => {
    const app = push.removeComponents(appManifest()).manifest.application[0];
    for (const [tag, names] of Object.entries(push.REMOVED_COMPONENTS)) {
      for (const name of names) {
        const entries = app[tag].filter((item) => item.$['android:name'] === name);
        expect(entries).toHaveLength(1);
        expect(entries[0].$['tools:node']).toBe('remove');
      }
    }
    expect(app.$['android:name']).toBe('.MainApplication');
  });

  it('adds the tools namespace', () => {
    expect(push.removeComponents(appManifest()).manifest.$['xmlns:tools']).toBe('http://schemas.android.com/tools');
  });

  it('removes WAKE_LOCK and ACCESS_NETWORK_STATE in release only', () => {
    const xml = push.withReleaseManifest(null);
    for (const name of push.RELEASE_ONLY_REMOVED_PERMISSIONS) {
      expect(xml).toContain(`<uses-permission android:name="${name}" tools:node="remove" />`);
    }
  });

  it('keeps the other plugin\'s lines in either order, and adds nothing on a second run', () => {
    const a = push.withReleaseManifest(noInternet.releaseManifestXml(null));
    const b = noInternet.releaseManifestXml(push.withReleaseManifest(null));
    for (const xml of [a, b]) {
      expect(xml).toContain('android.permission.INTERNET');
      expect(xml).toContain('android.permission.WAKE_LOCK');
      expect(xml.match(/<\/manifest>/g)).toHaveLength(1);
      expect(push.withReleaseManifest(noInternet.releaseManifestXml(xml))).toBe(xml);
    }
    expect(mergeReleaseManifest(a, ['  <x />'], 'c')).toContain('<x />');
  });
});
