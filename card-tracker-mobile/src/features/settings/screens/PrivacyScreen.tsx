import { ScreenContainer } from '../../../components/ScreenContainer';
import { PrivacyNoticeContent } from '../../onboarding/components/PrivacyNoticeContent';

/** Settings > Privacy: the same notice as onboarding, read-only. */
export function PrivacyScreen() {
  return (
    <ScreenContainer scroll edges={['bottom', 'left', 'right']} testID="privacy-screen">
      <PrivacyNoticeContent />
    </ScreenContainer>
  );
}
