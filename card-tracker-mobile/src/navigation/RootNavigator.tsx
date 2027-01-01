import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AppButton } from '../components/AppButton';
import { EmptyState } from '../components/EmptyState';
import { ScreenContainer } from '../components/ScreenContainer';
import { LockGate } from '../features/lock/LockGate';
import { ShareIntentHandler } from '../features/receipts/ShareIntentHandler';
import { ReminderTapHandler } from '../features/reminders/ReminderTapHandler';
import { startReminderTapCapture } from '../features/reminders/reminderTaps';
import { ResetAppDataDialog } from '../features/reset/ResetAppDataDialog';
import { loadSettings } from '../features/settings/settingsSlice';
import { SmsChargeListener } from '../features/smsAccess/SmsChargeListener';
import { useTheme } from '../hooks/useTheme';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { AppStack } from './AppStack';
import { OnboardingStack } from './OnboardingStack';

/** Picks onboarding or the locked app, once settings are read from the encrypted DB. */
export function RootNavigator() {
  const dispatch = useAppDispatch();
  const { colors } = useTheme();
  const status = useAppSelector((s) => s.settings.status);
  const onboardingDone = useAppSelector((s) => s.settings.onboardingDone);
  // Whether onboarding was already done when the app started (a cold start of a set-up app).
  const [startedOnboarded, setStartedOnboarded] = useState<boolean | null>(null);
  const [resetOpen, setResetOpen] = useState(false);

  useEffect(() => {
    void dispatch(loadSettings());
  }, [dispatch]);

  // A reminder tap is captured from the start (even the tap that opened the app) and waits in
  // memory until the app is unlocked (F9); ReminderTapHandler, inside LockGate, opens it.
  useEffect(() => startReminderTapCapture(), []);

  if (status === 'ready' && startedOnboarded === null) {
    setStartedOnboarded(onboardingDone);
  }
  // Settings are loaded again after Reset app data: decide again once they are ready, so the
  // app doesn't lock right after the new onboarding.
  if ((status === 'idle' || status === 'loading') && startedOnboarded !== null) {
    setStartedOnboarded(null);
  }

  if (status === 'error') {
    return (
      <ScreenContainer>
        <EmptyState
          icon="alert-circle-outline"
          testID="open-error"
          title="We couldn't open your cards"
          body="Something went wrong reading the secure storage on this phone."
          action={
            <View style={styles.actions}>
              <AppButton label="Try again" onPress={() => void dispatch(loadSettings())} testID="open-retry" />
              <AppButton
                label="Reset app data"
                variant="dangerText"
                onPress={() => setResetOpen(true)}
                testID="open-reset"
              />
            </View>
          }
        />
        <ResetAppDataDialog visible={resetOpen} onClose={() => setResetOpen(false)} />
      </ScreenContainer>
    );
  }

  if (status !== 'ready') {
    return (
      <View style={[styles.splash, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} accessibilityLabel="Loading" />
      </View>
    );
  }

  if (!onboardingDone) return <OnboardingStack />;

  return (
    <LockGate lockOnMount={startedOnboarded === true}>
      <AppStack />
      {/* Inside LockGate: unmounted while locked, so a share is read only after an unlock (AC1). */}
      <ShareIntentHandler />
      {/* Bank SMS while unlocked: the snackbar instead of the alert, and the alert tap (F5). */}
      <SmsChargeListener />
      {/* Reminder taps, after unlock (F9). */}
      <ReminderTapHandler />
    </LockGate>
  );
}

const styles = StyleSheet.create({
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  actions: { gap: 8 },
});
