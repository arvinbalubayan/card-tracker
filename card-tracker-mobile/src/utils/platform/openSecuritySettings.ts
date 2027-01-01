// Fallback used by TypeScript and by platforms without a specific file.
// Metro resolves openSecuritySettings.android.ts / .ios.ts first on those platforms.
import { Linking } from 'react-native';

export async function openSecuritySettings(): Promise<void> {
  await Linking.openSettings();
}
