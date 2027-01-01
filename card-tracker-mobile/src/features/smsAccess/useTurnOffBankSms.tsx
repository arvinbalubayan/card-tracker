import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { AppDialog } from '../../components/AppDialog';
import { useSnackbar } from '../../context/SnackbarContext';
import { useAppDispatch } from '../../store/hooks';
import { openNotificationAccessSettings } from '../../utils/platform';
import { saveSettings } from '../settings/settingsSlice';
import { SNACKBAR, TURN_OFF_DIALOG } from './copy';

/**
 * F2, Turn off (AC2): a dialog, then Android's notification-access page. On return the status is
 * read again; if access is now off, "Bank SMS is off..." shows and `onTurnedOff` runs. If it is
 * still on, nothing is said (the user changed their mind).
 *
 * Confirming also withdraws the in-app consent (security review AC20): Android keeps
 * notification access until the user turns it off on that page, so without this a user who
 * confirmed and then left the page would still have charges recorded. Turning Bank SMS on again
 * asks for consent again.
 */
export function useTurnOffBankSms(readGranted: () => boolean | null, onTurnedOff?: () => void) {
  const snackbar = useSnackbar();
  const dispatch = useAppDispatch();
  const [open, setOpen] = useState(false);
  const awaiting = useRef(false);
  const latest = useRef({ readGranted, onTurnedOff });
  useEffect(() => {
    latest.current = { readGranted, onTurnedOff };
  });

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active' || !awaiting.current) return;
      awaiting.current = false;
      if (latest.current.readGranted() === false) {
        snackbar.show(SNACKBAR.off);
        latest.current.onTurnedOff?.();
      }
    });
    return () => sub.remove();
  }, [snackbar]);

  const confirm = () => {
    setOpen(false);
    // Recording stops now, whatever happens on Android's page. A failed save is not shown: the
    // user is about to turn access off there, which stops recording too.
    dispatch(saveSettings({ smsConsentAt: '' }))
      .unwrap()
      .catch(() => undefined);
    if (openNotificationAccessSettings()) {
      awaiting.current = true;
    } else {
      snackbar.show(SNACKBAR.couldNotOpen);
    }
  };

  const dialog = (
    <AppDialog
      visible={open}
      testID="sms-turn-off-dialog"
      title={TURN_OFF_DIALOG.title}
      body={TURN_OFF_DIALOG.body}
      cancel={{ label: TURN_OFF_DIALOG.cancel, onPress: () => setOpen(false), testID: 'sms-turn-off-cancel' }}
      confirm={{ label: TURN_OFF_DIALOG.confirm, onPress: confirm, testID: 'sms-turn-off-confirm' }}
    />
  );

  return { start: () => setOpen(true), dialog };
}
