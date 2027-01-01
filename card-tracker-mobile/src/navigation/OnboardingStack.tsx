import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { LockSetupScreen } from '../features/onboarding/screens/LockSetupScreen';
import { PrivacyNoticeScreen } from '../features/onboarding/screens/PrivacyNoticeScreen';
import { WelcomeScreen } from '../features/onboarding/screens/WelcomeScreen';
import { useDiscardSharesWhileOnboarding } from '../features/receipts/onboardingShare';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { useTheme } from '../hooks/useTheme';
import { stackScreenOptions } from './stackOptions';
import type { OnboardingStackParamList } from './types';

const Stack = createNativeStackNavigator<OnboardingStackParamList>();

export function OnboardingStack() {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();
  useDiscardSharesWhileOnboarding();
  return (
    <Stack.Navigator screenOptions={{ ...stackScreenOptions(theme, reduceMotion), title: '' }}>
      <Stack.Screen name="Welcome" component={WelcomeScreen} options={{ headerShown: false }} />
      <Stack.Screen name="PrivacyNotice" component={PrivacyNoticeScreen} />
      <Stack.Screen name="LockSetup" component={LockSetupScreen} />
    </Stack.Navigator>
  );
}
