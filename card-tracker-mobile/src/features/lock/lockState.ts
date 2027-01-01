/**
 * Whether LockGate has decided to lock, set synchronously when it does (before React re-renders).
 * Code that opens a screen outside React's render (a reminder tap, N1) checks it, so nothing opens
 * in the moment between the decision and the lock screen showing. In memory only.
 */
let locking = false;

export function setAppLocking(value: boolean): void {
  locking = value;
}

export function isAppLocking(): boolean {
  return locking;
}
