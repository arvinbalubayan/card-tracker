import { StyleSheet, View } from 'react-native';

import { AppText } from '../../../components/AppText';
import { Banner } from '../../../components/Banner';
import type { IconName } from '../../../components/Icon';
import { PrivacyPoint } from './PrivacyPoint';

/** The single source of the privacy notice text, used by onboarding and Settings > Privacy. */
export const PRIVACY_TITLE = 'Your data stays on your phone';

export const PRIVACY_POINTS: readonly { icon: IconName; heading: string; text: string }[] = [
  {
    icon: 'cellphone-lock',
    heading: 'Stored only on this phone',
    text: 'Your card details, and later your email receipts, are kept in an encrypted database on this phone and processed only here.',
  },
  {
    // Bank SMS AC16: this phase reads with rules only, so no mention of AI until Phase 3 ships it.
    icon: 'cellphone-text',
    heading: 'Read only on this phone',
    text: 'When you link an email account or allow notification access, your receipts and bank texts are read on this phone to find subscriptions and payments. Nothing is uploaded for analysis.',
  },
  {
    icon: 'cloud-off-outline',
    heading: 'Nothing sent to us or any AI company',
    text: 'Nothing is sent to our servers or to any third-party AI service. The app only connects to your email provider to fetch your own messages. Bank texts are read on this phone.',
  },
  {
    icon: 'shield-check-outline',
    heading: 'We never ask for your CVV or full card number',
    text: "Only the first and last 4 digits and the expiry date. That's enough to match receipts to a card, and not enough to make a payment.",
  },
];

export const NO_BACKUP_NOTE =
  "There's no cloud backup. If you uninstall the app or change phones, you'll need to add your cards again and rescan your inboxes.";

export function PrivacyNoticeContent({ showTitle = true }: { showTitle?: boolean }) {
  return (
    <View style={styles.root}>
      {showTitle ? (
        <AppText variant="display" accessibilityRole="header">
          {PRIVACY_TITLE}
        </AppText>
      ) : null}
      {PRIVACY_POINTS.map((point) => (
        <PrivacyPoint key={point.heading} icon={point.icon} heading={point.heading} text={point.text} />
      ))}
      <Banner tone="neutral" icon="information-outline" message={NO_BACKUP_NOTE} testID="no-backup-note" />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 24, paddingTop: 8 },
});
