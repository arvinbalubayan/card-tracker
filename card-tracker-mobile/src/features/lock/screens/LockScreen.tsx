import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { authenticate, isLockAvailable, type AuthOutcome } from '../../../api/security/biometrics';
import { addShareListener, hasPendingShare } from '../../../api/sources/shareIntent';
import { AppButton } from '../../../components/AppButton';
import { AppMark } from '../../../components/AppMark';
import { AppText } from '../../../components/AppText';
import { ScreenContainer } from '../../../components/ScreenContainer';
import { ResetAppDataDialog } from '../../reset/ResetAppDataDialog';

interface LockScreenProps {
  /** `cover`: the privacy cover, no prompt, no button. */
  mode: 'locked' | 'cover';
  onUnlocked?: () => void;
}

const ERRORS = {
  failed: "We couldn't confirm it's you. Try again.",
  lockout: 'Too many attempts. Wait a moment, then try again.',
} as const;

export function LockScreen({ mode, onUnlocked }: LockScreenProps) {
  // Starts true in locked mode: the prompt opens as soon as the screen appears.
  const [prompting, setPrompting] = useState(mode === 'locked');
  const [error, setError] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  // Whether a shared text is waiting. Only checked, never read: reading waits for the unlock.
  const [shareWaiting, setShareWaiting] = useState(() => mode === 'locked' && hasPendingShare());

  useEffect(() => {
    if (mode !== 'locked') return;
    const sub = addShareListener(() => setShareWaiting(hasPendingShare()));
    return () => sub?.remove();
  }, [mode]);
  const mounted = useRef(true);

  /** Opens the system prompt. All state updates happen after it resolves. */
  const prompt = () =>
    authenticate('Unlock Card Tracker')
      .then(async (outcome): Promise<AuthOutcome> => {
        if (outcome !== 'unavailable') return outcome;
        // The lock is skipped only when the device confirms no biometric or PIN is set up
        // (AC9). Any other 'unavailable' is treated as a failed attempt.
        return (await isLockAvailable()) ? 'failed' : 'unavailable';
      })
      .then((outcome) => {
        if (mounted.current) applyOutcome(outcome);
      });

  function applyOutcome(outcome: AuthOutcome) {
    setPrompting(false);
    if (outcome === 'success' || outcome === 'unavailable') {
      onUnlocked?.();
    } else if (outcome === 'failed') {
      setError(ERRORS.failed);
    } else if (outcome === 'lockout') {
      setError(ERRORS.lockout);
    }
    // 'cancelled': no error text, the Unlock button is enabled again.
  }

  const unlock = () => {
    setPrompting(true);
    setError(null);
    void prompt();
  };

  useEffect(() => {
    mounted.current = true;
    if (mode === 'locked') void prompt();
    return () => {
      mounted.current = false;
    };
    // Prompt once when the lock screen appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  return (
    <ScreenContainer testID={mode === 'cover' ? 'privacy-cover' : 'lock-screen'}>
      <View style={styles.center}>
        <AppMark />
        <AppText variant="title" align="center" style={styles.title} accessibilityRole="header">
          Card Tracker is locked
        </AppText>
        {mode === 'locked' ? (
          <>
            <AppText variant="small" color="textSecondary" align="center">
              {shareWaiting ? 'Unlock to read the text you shared' : 'Unlock to see your cards'}
            </AppText>
            <AppText variant="small" color="danger" align="center" accessibilityLiveRegion="polite" style={styles.error}>
              {error ?? ''}
            </AppText>
          </>
        ) : null}
      </View>
      {mode === 'locked' ? (
        <View style={styles.footer}>
          <AppButton
            label="Unlock"
            icon="fingerprint"
            onPress={unlock}
            loading={prompting}
            testID="unlock-button"
          />
          {/* A way out when the lock can never be satisfied. It never unlocks the app. */}
          <AppButton
            label="Reset app data"
            variant="text"
            onPress={() => setResetOpen(true)}
            disabled={prompting}
            style={styles.reset}
            testID="lock-reset"
          />
          <ResetAppDataDialog visible={resetOpen} onClose={() => setResetOpen(false)} />
        </View>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  title: { marginTop: 24 },
  error: { minHeight: 20, marginTop: 8 },
  footer: { paddingBottom: 16 },
  reset: { marginTop: 8 },
});
