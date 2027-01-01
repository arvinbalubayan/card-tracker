import { Linking } from 'react-native';

/** Opens Android's Security settings so the user can set up a screen lock. */
export async function openSecuritySettings(): Promise<void> {
  try {
    await Linking.sendIntent('android.settings.SECURITY_SETTINGS');
  } catch {
    await Linking.openSettings();
  }
}
