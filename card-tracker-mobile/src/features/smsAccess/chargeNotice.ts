import { AppState } from 'react-native';

/**
 * Who tells the user a bank text was recorded (F5, Decision 6). While the app is open and
 * unlocked, SmsChargeListener (mounted inside LockGate) registers here and shows a snackbar;
 * then no system alert is posted. Otherwise the optional alert is used. In memory only.
 */
type Presenter = () => void;

let presenter: Presenter | null = null;

export function setChargePresenter(next: Presenter | null): void {
  presenter = next;
}

/** True when the snackbar was shown (the app is in the foreground and unlocked). */
export function presentChargeInApp(): boolean {
  if (!presenter || AppState.currentState !== 'active') return false;
  presenter();
  return true;
}
