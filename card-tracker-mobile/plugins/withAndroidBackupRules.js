/**
 * Blocks Android cloud backup and phone-to-phone transfer of all app data (hardening AC1).
 *
 * `allowBackup="false"` alone doesn't stop the Android 12+ device-to-device transfer, so the
 * app also declares `dataExtractionRules` (Android 12+) and `fullBackupContent` (Android 11
 * and below), both excluding every domain. Written by this plugin so it survives
 * `expo prebuild --clean`.
 */
const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const DOMAINS = ['root', 'file', 'database', 'sharedpref', 'external'];
const DATA_EXTRACTION_RULES = 'data_extraction_rules';
const FULL_BACKUP_CONTENT = 'full_backup_content';
const BACKUP_ATTRIBUTES = ['android:allowBackup', 'android:dataExtractionRules', 'android:fullBackupContent'];

function excludes(indent) {
  return DOMAINS.map((domain) => `${indent}<exclude domain="${domain}" path="." />`).join('\n');
}

function dataExtractionRulesXml() {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<!-- Card Tracker: nothing is backed up to the cloud or copied to another phone. -->',
    '<data-extraction-rules>',
    '  <cloud-backup>',
    excludes('    '),
    '  </cloud-backup>',
    '  <device-transfer>',
    excludes('    '),
    '  </device-transfer>',
    '</data-extraction-rules>',
    '',
  ].join('\n');
}

function fullBackupContentXml() {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<!-- Card Tracker: nothing is backed up (Android 11 and below). -->',
    '<full-backup-content>',
    excludes('  '),
    '</full-backup-content>',
    '',
  ].join('\n');
}

/** Sets the backup attributes on <application>, and makes them win over any library manifest. */
function applyBackupAttributes(androidManifest) {
  const manifest = androidManifest.manifest;
  manifest.$ = manifest.$ || {};
  manifest.$['xmlns:tools'] = manifest.$['xmlns:tools'] || 'http://schemas.android.com/tools';
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(androidManifest);
  app.$['android:allowBackup'] = 'false';
  app.$['android:dataExtractionRules'] = `@xml/${DATA_EXTRACTION_RULES}`;
  app.$['android:fullBackupContent'] = `@xml/${FULL_BACKUP_CONTENT}`;
  const replace = new Set(
    (app.$['tools:replace'] || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  BACKUP_ATTRIBUTES.forEach((attr) => replace.add(attr));
  app.$['tools:replace'] = [...replace].join(',');
  return androidManifest;
}

function writeRules(projectRoot) {
  const dir = path.join(projectRoot, 'app', 'src', 'main', 'res', 'xml');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${DATA_EXTRACTION_RULES}.xml`), dataExtractionRulesXml());
  fs.writeFileSync(path.join(dir, `${FULL_BACKUP_CONTENT}.xml`), fullBackupContentXml());
}

function withAndroidBackupRules(config) {
  config = withAndroidManifest(config, (c) => {
    c.modResults = applyBackupAttributes(c.modResults);
    return c;
  });
  return withDangerousMod(config, [
    'android',
    (c) => {
      writeRules(c.modRequest.platformProjectRoot);
      return c;
    },
  ]);
}

module.exports = withAndroidBackupRules;
module.exports.DOMAINS = DOMAINS;
module.exports.dataExtractionRulesXml = dataExtractionRulesXml;
module.exports.fullBackupContentXml = fullBackupContentXml;
module.exports.applyBackupAttributes = applyBackupAttributes;
