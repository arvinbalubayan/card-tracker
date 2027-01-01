import { useNavigation } from '@react-navigation/native';

import { AppButton } from '../../../components/AppButton';
import { ScreenContainer } from '../../../components/ScreenContainer';
import { StepDots } from '../../../components/StepDots';
import type { OnboardingNavigation } from '../../../navigation/types';
import { PrivacyNoticeContent } from '../components/PrivacyNoticeContent';

export function PrivacyNoticeScreen() {
  const navigation = useNavigation<OnboardingNavigation>();
  return (
    <ScreenContainer
      scroll
      edges={['bottom', 'left', 'right']}
      testID="privacy-notice-screen"
      footer={
        <>
          <StepDots step={2} total={3} />
          <AppButton
            label="I understand, continue"
            onPress={() => navigation.navigate('LockSetup')}
            testID="privacy-continue"
          />
        </>
      }
    >
      <PrivacyNoticeContent />
    </ScreenContainer>
  );
}
