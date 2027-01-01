/**
 * The one-shot "did the user turn on access?" check (design spec 2, F1 step 5). Set when
 * Continue opens Android settings; if the app locked while the user was there, the disclosure
 * screen is gone, so SmsChargeListener shows the result after unlock. In memory only.
 */
let pending = false;

export function markPendingAccessCheck(): void {
  pending = true;
}

/** Returns whether a check was waiting, and clears it. */
export function takePendingAccessCheck(): boolean {
  const was = pending;
  pending = false;
  return was;
}
