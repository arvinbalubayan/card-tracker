import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { authenticate } from '../../../api/security/biometrics';
import { AppButton } from '../../../components/AppButton';
import { AppText } from '../../../components/AppText';
import { Icon } from '../../../components/Icon';
import { ScreenContainer } from '../../../components/ScreenContainer';
import { StepDots } from '../../../components/StepDots';
import { useSnackbar } from '../../../context/SnackbarContext';
import { useTheme } from '../../../hooks/useTheme';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { openSecuritySettings } from '../../../utils/platform';
import { refreshLockAvailability, saveSettings } from '../../settings/settingsSlice';

export function LockSetupScreen() {
  const dispatch = useAppDispatch();
  const snackbar = useSnackbar();
  const { colors, radius } = useTheme();
  const available = useAppSelector((s) => s.settings.lockAvailable);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const unavailable = available === false;

  async function finish(appLockEnabled: boolean, snack?: string) {
    try {
      await dispatch(saveSettings({ appLockEnabled, onboardingDone: true })).unwrap();
      if (snack) snackbar.show(snack);
    } catch {
      setMessage("We couldn't save this. Please try again.");
    }
  }

  async function turnOn() {
    setBusy(true);
    setMessage(null);
    const outcome = await authenticate("Confirm it's you to turn on App lock");
    setBusy(false);
    if (outcome === 'success') {
      await finish(true, 'App lock is on.');
    } else if (outcome === 'unavailable') {
      void dispatch(refreshLockAvailability());
    } else {
      setMessage("App lock wasn't turned on. Try again, or choose Not now.");
    }
  }

  return (
    <ScreenContainer
      scroll
      edges={['bottom', 'left', 'right']}
      testID="lock-setup-screen"
      footer={
        <>
          <StepDots step={3} total={3} />
          {unavailable ? (
            <>
              <AppButton label="Continue" onPress={() => void finish(false)} testID="lock-continue" />
              <AppButton
                label="Open phone settings"
                variant="text"
                onPress={() => void openSecuritySettings()}
                testID="open-phone-settings"
              />
            </>
          ) : (
            <>
              <AppButton label="Turn on App lock" onPress={() => void turnOn()} loading={busy} testID="lock-turn-on" />
              <AppButton
                label="Not now"
                variant="text"
                disabled={busy}
                onPress={() => void finish(false, 'You can turn on App lock anytime in Settings.')}
                testID="lock-not-now"
              />
            </>
          )}
        </>
      }
    >
      <View style={styles.content}>
        <View style={[styles.circle, { backgroundColor: colors.primarySoft, borderRadius: radius.pill }]}>
          <Icon name={unavailable ? 'lock-off-outline' : 'fingerprint'} size={72} color={colors.primary} />
        </View>
        <AppText variant="display" accessibilityRole="header">
          {unavailable ? 'Set up a screen lock first' : 'Lock Card Tracker'}
        </AppText>
        <AppText color="textSecondary">
          {unavailable
            ? "Your phone doesn't have a fingerprint, face unlock or PIN set up, so Card Tracker can't be locked yet. You can turn on App lock later in Settings."
            : 'Use your fingerprint, face or phone PIN to open the app, so nobody who picks up your phone can see your cards.'}
        </AppText>
        {message ? (
          <View style={styles.message} accessibilityLiveRegion="polite">
            <Icon name="alert-circle-outline" size={18} color={colors.warning} />
            <AppText variant="small" color="warning" style={styles.flex} testID="lock-setup-message">
              {message}
            </AppText>
          </View>
        ) : null}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, justifyContent: 'center', gap: 16, paddingTop: 16 },
  circle: { width: 120, height: 120, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 16 },
  message: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  flex: { flex: 1 },
});
