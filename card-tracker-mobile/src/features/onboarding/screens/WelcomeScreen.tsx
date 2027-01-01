import { useNavigation } from '@react-navigation/native';
import { StyleSheet, View } from 'react-native';

import { AppButton } from '../../../components/AppButton';
import { AppMark } from '../../../components/AppMark';
import { AppText } from '../../../components/AppText';
import { Banner } from '../../../components/Banner';
import { Icon, type IconName } from '../../../components/Icon';
import { ScreenContainer } from '../../../components/ScreenContainer';
import { StepDots } from '../../../components/StepDots';
import { useTheme } from '../../../hooks/useTheme';
import type { OnboardingNavigation } from '../../../navigation/types';
import { useShareDiscarded } from '../../receipts/onboardingShare';

const BULLETS: readonly { icon: IconName; text: string }[] = [
  { icon: 'numeric-4-box-outline', text: 'Only the first and last 4 digits' },
  { icon: 'account-off-outline', text: 'Encrypted on your phone. No account, no servers' },
  { icon: 'fingerprint', text: 'Locked with your fingerprint or PIN' },
];

export function WelcomeScreen() {
  const navigation = useNavigation<OnboardingNavigation>();
  const { colors } = useTheme();
  const shareDiscarded = useShareDiscarded();
  return (
    <ScreenContainer
      scroll
      testID="welcome-screen"
      footer={
        <>
          <StepDots step={1} total={3} />
          <AppButton label="Get started" onPress={() => navigation.navigate('PrivacyNotice')} testID="get-started" />
        </>
      }
    >
      <View style={styles.content}>
        {shareDiscarded ? (
          <Banner
            tone="neutral"
            icon="information-outline"
            message="Finish setting up Card Tracker, then share the text again."
            live
            testID="welcome-share-banner"
          />
        ) : null}
        <View style={styles.mark}>
          <AppMark />
        </View>
        <AppText variant="display" accessibilityRole="header">
          Know what every card is paying for.
        </AppText>
        <AppText color="textSecondary">
          Keep track of your cards and find the subscriptions charged to them, privately on your phone.
        </AppText>
        <View style={styles.bullets}>
          {BULLETS.map((b) => (
            <View key={b.text} style={styles.bullet}>
              <Icon name={b.icon} size={22} color={colors.primary} />
              <AppText variant="small" style={styles.flex}>
                {b.text}
              </AppText>
            </View>
          ))}
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, justifyContent: 'center', gap: 16, paddingTop: 32 },
  mark: { alignItems: 'center', marginBottom: 16 },
  bullets: { gap: 12, marginTop: 8 },
  bullet: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1 },
});
