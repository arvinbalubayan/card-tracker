/**
 * Checks the merged RELEASE manifest's permissions against the allow-list in
 * scripts/release-permissions.allowlist.json (AC20). Fails on any permission not on the list,
 * on any forbidden one (INTERNET, the install referrer, the push and SMS permissions), and on an
 * exported component (activity, service, receiver, provider) that isn't listed with the
 * permission guarding it (Bank SMS AC13).
 *
 *   npm run check:permissions                 runs gradle :app:processReleaseMainManifest, then checks
 *   npm run check:permissions -- --no-build   checks the manifest from the last build, if it is
 *                                             newer than the prebuild, app.json,
 *                                             package-lock.json, the modules' android manifests and plugins
 *   npm run check:permissions -- --manifest <path>   reads that file (for a build in a short path)
 *
 * The merged manifest is written by the Android build, not by prebuild, so by default the
 * script builds it. Run `npx expo prebuild -p android` first.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const MERGED = path.join(
  ROOT, 'android', 'app', 'build', 'intermediates', 'merged_manifest', 'release', 'processReleaseMainManifest',
  'AndroidManifest.xml',
);
const ALLOWLIST = path.join(__dirname, 'release-permissions.allowlist.json');

/** Every permission the manifest asks for (`uses-permission` and `uses-permission-sdk-23`). */
function requestedPermissions(xml) {
  const names = new Set();
  const re = /<uses-permission(?:-sdk-23)?\b[^>]*?android:name="([^"]+)"[^>]*>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    // A `tools:node="remove"` entry is not in a merged manifest, but skip it in a source one.
    if (!/tools:node="remove"/.test(m[0])) names.add(m[1]);
  }
  return [...names].sort();
}

function packageName(xml) {
  return /<manifest\b[^>]*\bpackage="([^"]+)"/.exec(xml)?.[1] ?? null;
}

/** Returns the list of problems (empty when the manifest passes). */
function checkPermissions(xml, allowlist, applicationId) {
  const id = applicationId ?? packageName(xml);
  const expand = (name) => (id ? name.replace('${applicationId}', id) : name);
  const allowed = new Set(allowlist.allowed.map((p) => expand(p.name)));
  const forbidden = new Set(allowlist.forbidden.map((p) => expand(p.name)));
  const problems = [];
  for (const name of requestedPermissions(xml)) {
    if (forbidden.has(name)) problems.push(`forbidden permission in release manifest: ${name}`);
    else if (!allowed.has(name)) problems.push(`permission not on the allow-list: ${name}`);
  }
  return problems;
}

// activity-alias first: `activity\b` also matches the start of `<activity-alias`.
const COMPONENT_TAGS = /<(activity-alias|activity|service|receiver|provider)(?=[\s/>])[^>]*>/g;

/**
 * Every component the manifest exports (activity, activity-alias, service, receiver, provider),
 * with the permission that guards it (null when none).
 */
function exportedComponents(xml) {
  const out = [];
  const re = new RegExp(COMPONENT_TAGS.source, 'g');
  let m;
  while ((m = re.exec(xml)) !== null) {
    const tag = m[0];
    if (!/android:exported="true"/.test(tag)) continue;
    const name = /android:name="([^"]+)"/.exec(tag)?.[1] ?? '?';
    const permission = /android:permission="([^"]+)"/.exec(tag)?.[1] ?? null;
    out.push({ type: m[1], name, permission });
  }
  return out;
}

/**
 * Bank SMS AC13, security review AC20: every exported component must be on the list with the
 * permission that guards it (null for the launcher activity), and every listed component must be
 * there with that permission (so the notification listener can't lose its bind permission
 * unnoticed, and no library can add an exported receiver or provider unseen).
 */
function checkExportedComponents(xml, allowlist) {
  const listed = allowlist.exportedComponents ?? [];
  const expected = new Map(listed.map((c) => [c.name, c]));
  const found = exportedComponents(xml);
  const problems = [];
  for (const { type, name, permission } of found) {
    const entry = expected.get(name);
    if (!entry) problems.push(`exported ${type} not on the allow-list: ${name} [${permission ?? 'no permission'}]`);
    else if (entry.type !== type) problems.push(`exported ${name} must be a ${entry.type} (found ${type})`);
    else if ((entry.permission ?? null) !== permission) {
      problems.push(
        `exported ${type} ${name} must be protected by ${entry.permission ?? 'no permission'} (found ${permission ?? 'none'})`,
      );
    }
  }
  for (const entry of listed) {
    if (!found.some((c) => c.name === entry.name)) {
      problems.push(`expected exported ${entry.type} missing: ${entry.name} (${entry.permission ?? 'no permission'})`);
    }
  }
  return problems;
}

/**
 * Review S7: what must never be in the merged release manifest, whatever a library brings:
 * Firebase (push, init, component discovery), Google's datatransport telemetry, and WorkManager
 * (background jobs that could start network work). plugins/withNoPushMessaging removes the
 * Firebase and datatransport parts; this proves the merge really dropped them.
 */
const FORBIDDEN_COMPONENT_PREFIXES = ['com.google.firebase.', 'com.google.android.datatransport.', 'androidx.work.'];

function forbiddenComponents(xml) {
  const out = [];
  const forbidden = (name) => FORBIDDEN_COMPONENT_PREFIXES.some((prefix) => name.startsWith(prefix));
  const components = new RegExp(COMPONENT_TAGS.source, 'g');
  let m;
  while ((m = components.exec(xml)) !== null) {
    const name = /android:name="([^"]+)"/.exec(m[0])?.[1] ?? '';
    if (forbidden(name)) out.push(`forbidden ${m[1]} in release manifest: ${name}`);
  }
  // androidx.startup initializers (WorkManagerInitializer starts WorkManager at launch).
  const metas = /<meta-data\b[^>]*>/g;
  while ((m = metas.exec(xml)) !== null) {
    if (!/android:value="androidx\.startup"/.test(m[0])) continue;
    const name = /android:name="([^"]+)"/.exec(m[0])?.[1] ?? '';
    if (forbidden(name)) out.push(`forbidden startup initializer in release manifest: ${name}`);
  }
  return out;
}

/** Files in `dir` matching `test`, or none when `dir` doesn't exist. */
function filesIn(dir, test) {
  try {
    return fs.readdirSync(dir).filter(test).map((name) => path.join(dir, name));
  } catch {
    return [];
  }
}

/**
 * What the merged manifest is built from: the prebuild output, the app config, the installed
 * packages, the local modules' own manifests and the config plugins. A manifest older than any
 * of them may not show a permission or component a change adds.
 */
function freshnessInputs(root) {
  const modules = path.join(root, 'modules');
  const moduleManifests = filesIn(modules, () => true)
    .map((dir) => path.join(dir, 'android', 'src', 'main', 'AndroidManifest.xml'))
    .filter((file) => fs.existsSync(file));
  return [
    path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'),
    path.join(root, 'app.json'),
    path.join(root, 'package-lock.json'),
    ...moduleManifests,
    ...filesIn(path.join(root, 'plugins'), (name) => name.endsWith('.js')),
  ];
}

function applicationIdFromConfig() {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8')).expo.android.package;
  } catch {
    return null;
  }
}

function build() {
  const android = path.join(ROOT, 'android');
  // An absolute path: Windows may not look for programs in the current folder.
  const gradlew = path.join(android, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
  const command = process.platform === 'win32' ? `"${gradlew}"` : gradlew;
  execFileSync(command, [':app:processReleaseMainManifest', '--console=plain'], {
    cwd: android,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
}

function main(argv) {
  const manifestArg = argv.indexOf('--manifest');
  const manifest = manifestArg >= 0 ? path.resolve(argv[manifestArg + 1] ?? '') : MERGED;
  if (manifestArg < 0 && !argv.includes('--no-build')) {
    try {
      build();
    } catch {
      console.error('The Android build failed, so the release manifest could not be checked (see the gradle output above).');
      return 1;
    }
  }
  if (!fs.existsSync(manifest)) {
    console.error(
      `No merged release manifest at ${manifest}.\nRun: npx expo prebuild -p android, then npm run check:permissions`,
    );
    return 1;
  }
  // A manifest older than its inputs (prebuild output, app config, installed packages) may not
  // show a permission a new library adds.
  const inputs = freshnessInputs(ROOT);
  const builtAt = fs.statSync(manifest).mtimeMs;
  const newer = inputs.filter((file) => fs.existsSync(file) && fs.statSync(file).mtimeMs > builtAt);
  if (manifestArg < 0 && newer.length > 0) {
    console.error(
      `The merged release manifest is older than ${newer.map((f) => path.relative(ROOT, f)).join(', ')}. Run: npm run check:permissions`,
    );
    return 1;
  }
  const xml = fs.readFileSync(manifest, 'utf8');
  const allowlist = JSON.parse(fs.readFileSync(ALLOWLIST, 'utf8'));
  const problems = [
    ...checkPermissions(xml, allowlist, applicationIdFromConfig()),
    ...checkExportedComponents(xml, allowlist),
    ...forbiddenComponents(xml),
  ];
  if (problems.length > 0) {
    console.error(`Permission check failed (AC20, Bank SMS AC13, AC18):\n- ${problems.join('\n- ')}`);
    return 1;
  }
  console.log(`Permission check passed (AC20): ${requestedPermissions(xml).join(', ') || 'no permissions'}.`);
  console.log(
    `Exported components (Bank SMS AC13): ${
      exportedComponents(xml).map((c) => `${c.type} ${c.name} [${c.permission ?? 'no permission'}]`).join(', ') || 'none'
    }.`,
  );
  console.log('No Firebase, datatransport or WorkManager components (Bank SMS AC18).');
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = {
  checkExportedComponents,
  checkPermissions,
  exportedComponents,
  forbiddenComponents,
  freshnessInputs,
  requestedPermissions,
};
