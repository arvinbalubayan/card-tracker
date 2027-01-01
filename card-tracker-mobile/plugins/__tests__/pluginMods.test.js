const fs = require('fs');
const os = require('os');
const path = require('path');

// The config-plugin entry points, run the way prebuild runs them: each mod applied at once,
// on a throwaway Android project folder.
jest.mock('expo/config-plugins', () => {
  const actual = jest.requireActual('expo/config-plugins');
  return {
    ...actual,
    withAndroidManifest: (config, mod) => mod(config),
    withMainActivity: (config, mod) => mod(config),
    withDangerousMod: (config, [, mod]) => mod(config),
  };
});

const backup = require('../withAndroidBackupRules');
const noInternet = require('../withReleaseNoInternet');
const push = require('../withNoPushMessaging');
const recents = require('../withRecentsScreenshotDisabled');

let root;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'plugins-'));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const manifest = () => ({
  manifest: {
    $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' },
    application: [{ $: { 'android:name': '.MainApplication' } }],
  },
});
const config = (extra = {}) => ({ modRequest: { platformProjectRoot: root }, modResults: manifest(), ...extra });
const releaseFile = () => path.join(root, 'app', 'src', 'release', 'AndroidManifest.xml');

describe('plugin entry points', () => {
  it('withAndroidBackupRules sets the attributes and writes both rule files', () => {
    const out = backup(config());
    expect(out.modResults.manifest.application[0].$['android:allowBackup']).toBe('false');
    const xml = path.join(root, 'app', 'src', 'main', 'res', 'xml');
    expect(fs.readFileSync(path.join(xml, 'data_extraction_rules.xml'), 'utf8')).toContain('<cloud-backup>');
    expect(fs.readFileSync(path.join(xml, 'full_backup_content.xml'), 'utf8')).toContain('<full-backup-content>');
  });

  it('withReleaseNoInternet writes the release manifest, and keeps it on a second run', () => {
    noInternet(config());
    const first = fs.readFileSync(releaseFile(), 'utf8');
    expect(first).toContain('android.permission.INTERNET');
    noInternet(config());
    expect(fs.readFileSync(releaseFile(), 'utf8')).toBe(first);
  });

  it('withNoPushMessaging marks the components removed and merges into an existing release manifest', () => {
    noInternet(config());
    const out = push(config());
    expect(out.modResults.manifest.$['xmlns:tools']).toBe('http://schemas.android.com/tools');
    const xml = fs.readFileSync(releaseFile(), 'utf8');
    expect(xml).toContain('android.permission.INTERNET');
    expect(xml).toContain('android.permission.WAKE_LOCK');
  });

  it('withNoPushMessaging writes a new release manifest when there is none', () => {
    const bare = config();
    delete bare.modResults.manifest.$;
    push(bare);
    expect(fs.readFileSync(releaseFile(), 'utf8')).toContain('android.permission.ACCESS_NETWORK_STATE');
  });

  it('withRecentsScreenshotDisabled edits a Kotlin MainActivity and refuses Java', () => {
    const kt = 'package com.example\n\nclass MainActivity {\n  override fun onCreate(s: Bundle?) {\n    super.onCreate(null)\n  }\n}\n';
    const out = recents({ modResults: { language: 'kt', contents: kt } });
    expect(out.modResults.contents).toContain('setRecentsScreenshotEnabled(false)');
    expect(() => recents({ modResults: { language: 'java', contents: kt } })).toThrow(/only a Kotlin MainActivity/);
  });
});
