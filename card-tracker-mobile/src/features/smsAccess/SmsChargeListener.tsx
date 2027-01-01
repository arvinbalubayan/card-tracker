import { useEffect } from 'react';
import { AppState } from 'react-native';

import { addChargeAlertTapListener, dismissChargeAlert } from '../../api/notifications/chargeAlerts';
import { isNotificationAccessGranted } from '../../api/sources/notificationIntake';
import { useSnackbar } from '../../context/SnackbarContext';
import { navigationRef } from '../../navigation/navigationRef';
import { takePendingAccessCheck } from './accessCheck';
import { setChargePresenter } from './chargeNotice';
import { SNACKBAR } from './copy';

/**
 * Bank SMS while the app is open and unlocked (F1 step 5, F5). Mounted inside LockGate next to
 * AppStack, so it exists only while unlocked:
 * - a charge recorded in the background shows the snackbar instead of a system alert;
 * - coming to the foreground clears the alert and its count;
 * - tapping the alert opens the Subscriptions tab (after unlock, as LockGate applies);
 * - if the app locked while the user was in Android settings, the result shows after unlock.
 */
export function SmsChargeListener() {
  const snackbar = useSnackbar();

  useEffect(() => {
    setChargePresenter(() => snackbar.show(SNACKBAR.chargeRecorded));
    return () => setChargePresenter(null);
  }, [snackbar]);

  useEffect(() => {
    const clear = () => void dismissChargeAlert().catch(() => undefined);
    clear();
    if (takePendingAccessCheck()) {
      snackbar.show(isNotificationAccessGranted() ? SNACKBAR.on : SNACKBAR.stillOff);
    }
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') clear();
    });
    return () => sub.remove();
  }, [snackbar]);

  useEffect(
    () =>
      addChargeAlertTapListener(() => {
        if (!navigationRef.isReady()) return;
        navigationRef.navigate('Tabs', { screen: 'SubscriptionsTab', params: { screen: 'SubscriptionsList' } });
      }),
    [],
  );

  return null;
}
