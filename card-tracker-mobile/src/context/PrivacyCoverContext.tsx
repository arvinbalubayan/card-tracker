import { createContext, useContext, useLayoutEffect } from 'react';

/**
 * True while the privacy cover is up (app backgrounded or losing focus). Modals render in
 * their own window on Android, above the cover, so dialogs hide themselves while it is true.
 */
export const PrivacyCoverContext = createContext(false);

export function usePrivacyCovered(): boolean {
  return useContext(PrivacyCoverContext);
}

let openAppModals = 0;

/**
 * True while one of the app's own Modals (AppDialog, AppSelect) is open. On Android an open
 * Modal takes window focus from the app, which also sends a 'blur'; LockGate ignores that blur
 * so the cover does not hide the Modal that caused it.
 */
export function isAppModalOpen(): boolean {
  return openAppModals > 0;
}

/**
 * Registers an app Modal while `open` is true. Pass the requested open state, not the shown
 * state, so a Modal hidden by the cover stays registered and the blur is not re-raised.
 * A layout effect, so the count is set before the native window can send its blur.
 */
export function useRegisterAppModal(open: boolean): void {
  useLayoutEffect(() => {
    if (!open) return;
    openAppModals += 1;
    return () => {
      openAppModals -= 1;
    };
  }, [open]);
}
