/**
 * Blanks the recent-apps preview on Android 13+ (hardening AC7), even while a dialog or
 * dropdown is open. Unlike FLAG_SECURE, the user can still take screenshots.
 * Android 8 to 12 rely on the JS privacy cover in LockGate.
 */
const { withMainActivity } = require('expo/config-plugins');

const MARKER = 'setRecentsScreenshotEnabled(false)';
const SNIPPET = [
  '    // Card Tracker: no recent-apps preview on Android 13+. Screenshots still work.',
  '    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {',
  `      ${MARKER}`,
  '    }',
].join('\n');

/** Adds the call right after super.onCreate(...) in MainActivity.kt. Safe to run twice. */
function addRecentsScreenshotDisabled(contents) {
  if (contents.includes(MARKER)) return contents;
  const superCall = /^(\s*)super\.onCreate\([^)]*\);?[ \t]*$/m;
  const match = superCall.exec(contents);
  if (!match) throw new Error('withRecentsScreenshotDisabled: super.onCreate not found in MainActivity.kt');
  const end = match.index + match[0].length;
  let next = `${contents.slice(0, end)}\n${SNIPPET}${contents.slice(end)}`;
  if (!/^import android\.os\.Build$/m.test(next)) {
    next = next.replace(/^(package .+)$/m, '$1\n\nimport android.os.Build');
  }
  return next;
}

function withRecentsScreenshotDisabled(config) {
  return withMainActivity(config, (c) => {
    if (c.modResults.language !== 'kt') {
      throw new Error('withRecentsScreenshotDisabled: only a Kotlin MainActivity is supported');
    }
    c.modResults.contents = addRecentsScreenshotDisabled(c.modResults.contents);
    return c;
  });
}

module.exports = withRecentsScreenshotDisabled;
module.exports.addRecentsScreenshotDisabled = addRecentsScreenshotDisabled;
