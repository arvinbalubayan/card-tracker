/**
 * The release-only manifest (app/src/release/AndroidManifest.xml) is shared by more than one
 * plugin (withReleaseNoInternet, withNoPushMessaging). Each adds its own lines and keeps the
 * others', so the order the mods run in doesn't matter, and running prebuild twice adds nothing.
 */
function mergeReleaseManifest(xml, lines, comment) {
  const missing = lines.filter((line) => !(xml ?? '').includes(line.trim()));
  if (xml && missing.length === 0) return xml;
  const block = [`  <!-- ${comment} -->`, ...missing].join('\n');
  if (!xml) {
    return [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<manifest xmlns:android="http://schemas.android.com/apk/res/android"',
      '    xmlns:tools="http://schemas.android.com/tools">',
      block,
      '</manifest>',
      '',
    ].join('\n');
  }
  return xml.replace('</manifest>', `${block}\n</manifest>`);
}

module.exports = { mergeReleaseManifest };
