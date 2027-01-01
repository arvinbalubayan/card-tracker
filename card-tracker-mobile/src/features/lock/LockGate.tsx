import { useCallback, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState, StyleSheet, View, type AppStateStatus } from 'react-native';

import { isAuthInProgress, onAuthSettled } from '../../api/security/biometrics';
import { LOCK_TIMEOUT_MS } from '../../constants/limits';
import { isAppModalOpen, PrivacyCoverContext } from '../../context/PrivacyCoverContext';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { elapsedSince, now, type Instant } from '../../utils/clock';
import { setAppLocking } from './lockState';
import { supportsWindowBlurEvents } from '../../utils/platform';
import { refreshLockAvailability } from '../settings/settingsSlice';
import { LockScreen } from './screens/LockScreen';

interface LockGateProps {
  /** True on a cold start. False right after onboarding, so the user isn't asked twice. */
  lockOnMount: boolean;
}

/**
 * - Locked: only the LockScreen is mounted. The app content is unmounted, so nothing can be
 *   seen or reached by a screen reader.
 * - Backgrounded: a privacy cover goes over the content at once, so the recents thumbnail
 *   shows no cards. Back within 60 s: the cover is removed. After more than 60 s: locked.
 * - No biometric or PIN on the device: the lock is skipped (Settings explains why).
 */
export function LockGate({ children, lockOnMount }: PropsWithChildren<LockGateProps>) {
  const dispatch = useAppDispatch();
  const enabled = useAppSelector((s) => s.settings.appLockEnabled);
  const available = useAppSelector((s) => s.settings.lockAvailable);
  const required = enabled && available === true;

  const [locked, setLocked] = useState(lockOnMount && required);
  const [covered, setCovered] = useState(false);
  const backgroundAt = useRef<Instant | null>(null);
  const requiredRef = useRef(required);
  useEffect(() => {
    requiredRef.current = required;
  }, [required]);

  useEffect(() => {
    // A return after more than 60 s that happened while a prompt was still open. The lock is
    // applied as soon as that prompt closes.
    let lockWhenPromptCloses = false;

    const onChange = (next: AppStateStatus) => {
      // The device-PIN fallback opens a system screen, which backgrounds the app. The time is
      // always recorded, but the cover and the lock wait until the prompt has closed.
      const prompting = isAuthInProgress();
      if (next === 'background') {
        if (backgroundAt.current === null) backgroundAt.current = now();
        if (!prompting) setCovered(true);
      } else if (next === 'inactive') {
        if (!prompting) setCovered(true);
      } else if (next === 'active') {
        const at = backgroundAt.current;
        backgroundAt.current = null;
        const timedOut = at !== null && elapsedSince(at) > LOCK_TIMEOUT_MS;
        if (prompting) {
          if (timedOut) lockWhenPromptCloses = true;
          return;
        }
        if (timedOut && requiredRef.current) {
          setAppLocking(true);
          setLocked(true);
        }
        setCovered(false);
        void dispatch(refreshLockAvailability());
      }
    };

    const onPromptClosed = () => {
      if (lockWhenPromptCloses) {
        lockWhenPromptCloses = false;
        if (requiredRef.current) {
          setAppLocking(true);
          setLocked(true);
        }
      }
      // The prompt can close while the app is still in the background (Android cancels it).
      if (AppState.currentState === 'background') setCovered(true);
    };

    const subs = [AppState.addEventListener('change', onChange)];
    if (supportsWindowBlurEvents) {
      // Android: 'background' arrives after the recents snapshot is taken, so the cover goes up
      // on 'blur' instead. Opening one of the app's own Modals also blurs the window; that
      // blur is ignored, or the cover would hide the Modal and loop (the Modal hides itself
      // while covered, which refocuses the window, which lowers the cover, and so on).
      subs.push(
        AppState.addEventListener('blur', () => {
          if (!isAuthInProgress() && !isAppModalOpen()) setCovered(true);
        }),
        AppState.addEventListener('focus', () => {
          if (backgroundAt.current === null) setCovered(false);
        }),
      );
    }
    const unsubscribe = onAuthSettled(onPromptClosed);
    return () => {
      subs.forEach((sub) => sub.remove());
      unsubscribe();
    };
  }, [dispatch]);

  const onUnlocked = useCallback(() => {
    setAppLocking(false);
    setLocked(false);
  }, []);
  const isLocked = locked && required;
  useEffect(() => {
    setAppLocking(isLocked);
  }, [isLocked]);

  if (isLocked) {
    return <LockScreen mode="locked" onUnlocked={onUnlocked} />;
  }

  return (
    <PrivacyCoverContext.Provider value={covered}>
      <View
        style={styles.fill}
        importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={covered}
      >
        {children}
      </View>
      {covered ? (
        <View style={StyleSheet.absoluteFill}>
          <LockScreen mode="cover" />
        </View>
      ) : null}
    </PrivacyCoverContext.Provider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
