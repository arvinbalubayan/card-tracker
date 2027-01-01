import * as LocalAuthentication from 'expo-local-authentication';

export type AuthOutcome = 'success' | 'cancelled' | 'failed' | 'lockout' | 'unavailable';

let authInProgress = false;
const settledListeners = new Set<() => void>();

/**
 * True while a system prompt is open. The device-PIN fallback opens a separate screen, which
 * sends the app to the background; LockGate does not cover or lock while this is true.
 */
export function isAuthInProgress(): boolean {
  return authInProgress;
}

/** Called each time a prompt closes, whatever the outcome. Returns an unsubscribe function. */
export function onAuthSettled(listener: () => void): () => void {
  settledListeners.add(listener);
  return () => {
    settledListeners.delete(listener);
  };
}

/**
 * Whether the device has a biometric or a PIN, pattern or password set up.
 * Fails closed: if the check itself errors, the lock is treated as available.
 */
export async function isLockAvailable(): Promise<boolean> {
  try {
    const level = await LocalAuthentication.getEnrolledLevelAsync();
    return level !== LocalAuthentication.SecurityLevel.NONE;
  } catch {
    return true;
  }
}

function mapError(error: LocalAuthentication.LocalAuthenticationError): AuthOutcome {
  switch (error) {
    case 'user_cancel':
    case 'system_cancel':
    case 'app_cancel':
      return 'cancelled';
    case 'lockout':
      return 'lockout';
    case 'not_enrolled':
    case 'not_available':
    case 'passcode_not_set':
      return 'unavailable';
    default:
      return 'failed';
  }
}

/** Biometric prompt with the device PIN as a fallback. */
export async function authenticate(promptMessage: string): Promise<AuthOutcome> {
  if (authInProgress) return 'cancelled';
  authInProgress = true;
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      disableDeviceFallback: false,
      cancelLabel: 'Cancel',
    });
    return result.success ? 'success' : mapError(result.error);
  } catch {
    return 'failed';
  } finally {
    authInProgress = false;
    settledListeners.forEach((listener) => listener());
  }
}
