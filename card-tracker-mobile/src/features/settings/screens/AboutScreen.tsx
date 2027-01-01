import { useNavigation } from '@react-navigation/native';
import { StyleSheet, View } from 'react-native';

import { AppMark } from '../../../components/AppMark';
import { AppText } from '../../../components/AppText';
import { ScreenContainer } from '../../../components/ScreenContainer';
import { SettingsRow, SettingsSection } from '../../../components/SettingsRow';
import type { SettingsNavigation } from '../../../navigation/types';
import { getAppVersion } from '../../../api/app/version';

export function AboutScreen() {
  const navigation = useNavigation<SettingsNavigation>();
  return (
    <ScreenContainer scroll edges={['bottom', 'left', 'right']} testID="about-screen">
      <View style={styles.header}>
        <AppMark />
        <AppText variant="heading" accessibilityRole="header">
          Card Tracker
        </AppText>
        <AppText variant="small" color="textSecondary" testID="app-version">
          {`Version ${getAppVersion()}`}
        </AppText>
        <AppText align="center" style={styles.body}>
          Your cards and email stay on this phone. No account, no servers, no tracking.
        </AppText>
      </View>
      <SettingsSection title="Legal">
        <SettingsRow variant="navigate" label="Privacy" onPress={() => navigation.navigate('Privacy')} />
      </SettingsSection>
      <AppText variant="caption" color="textMuted" align="center">
        © 2026 Card Tracker
      </AppText>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', gap: 8, paddingVertical: 32 },
  body: { marginTop: 16, maxWidth: 360 },
});
