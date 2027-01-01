import * as Application from 'expo-application';
import Constants from 'expo-constants';

/** "1.0.0 (1)" from the native build, falling back to app.json in development. */
export function getAppVersion(): string {
  const version = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '1.0.0';
  const build = Application.nativeBuildVersion;
  return build ? `${version} (${build})` : version;
}
