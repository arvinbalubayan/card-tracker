import { Linking } from 'react-native';

/** iOS has no public deep link to Face ID & Passcode, so open the app's settings page. */
export async function openSecuritySettings(): Promise<void> {
  await Linking.openSettings();
}
