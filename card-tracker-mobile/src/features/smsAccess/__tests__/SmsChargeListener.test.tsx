import { act, screen } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { AppState } from 'react-native';

import { emitAppState } from '../../../../test/appState';
import { renderWithProviders } from '../../../../test/renderWithProviders';
import { CHARGE_ALERT_ID } from '../../../api/notifications/chargeAlerts';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { navigationRef } from '../../../navigation/navigationRef';
import { markPendingAccessCheck } from '../accessCheck';
import { presentChargeInApp } from '../chargeNotice';
import { SNACKBAR } from '../copy';
import { SmsChargeListener } from '../SmsChargeListener';

// Bank SMS while the app is open and unlocked (F1 step 5, F5).
jest.mock('../../../navigation/navigationRef', () => ({
  navigationRef: { isReady: jest.fn(() => true), navigate: jest.fn() },
}));
const mockAccess = { granted: false };
jest.mock('../../../api/sources/notificationIntake', () => ({
  isNotificationAccessGranted: () => mockAccess.granted,
}));

let appState = 'active';
const original = Object.getOwnPropertyDescriptor(AppState, 'currentState');
beforeAll(() => {
  Object.defineProperty(AppState, 'currentState', { get: () => appState, configurable: true });
});
afterAll(() => {
  if (original) Object.defineProperty(AppState, 'currentState', original);
});

const mounted: { unmount: () => unknown }[] = [];
beforeEach(() => {
  jest.clearAllMocks();
  mockAccess.granted = false;
  appState = 'active';
});
afterEach(async () => {
  for (const view of mounted.splice(0)) await view.unmount();
});

async function render() {
  const view = await renderWithProviders(
    <SnackbarProvider>
      <SmsChargeListener />
    </SnackbarProvider>,
  );
  mounted.push(view);
}

it('shows the snackbar for a charge recorded while open, and stops after unmount', async () => {
  await render();
  await act(async () => {
    expect(presentChargeInApp()).toBe(true);
  });
  expect(screen.getByText(SNACKBAR.chargeRecorded)).toBeTruthy();
  for (const view of mounted.splice(0)) await view.unmount();
  expect(presentChargeInApp()).toBe(false);
});

it('clears the alert on mount and each time the app comes back', async () => {
  await render();
  expect(Notifications.dismissNotificationAsync).toHaveBeenCalledTimes(1);
  await act(async () => emitAppState('background'));
  expect(Notifications.dismissNotificationAsync).toHaveBeenCalledTimes(1);
  await act(async () => emitAppState('active'));
  expect(Notifications.dismissNotificationAsync).toHaveBeenCalledTimes(2);
});

it('survives a failed dismiss', async () => {
  jest.mocked(Notifications.dismissNotificationAsync).mockRejectedValueOnce(new Error('gone'));
  await render();
  expect(Notifications.dismissNotificationAsync).toHaveBeenCalled();
});

it.each([
  [true, SNACKBAR.on],
  [false, SNACKBAR.stillOff],
])('after unlock, says whether access was turned on in settings (granted %s)', async (granted, message) => {
  mockAccess.granted = granted;
  markPendingAccessCheck();
  await render();
  expect(screen.getByText(message)).toBeTruthy();
});

it('opens Subscriptions on a tap on the alert, once navigation is ready', async () => {
  let listener: (r: Notifications.NotificationResponse) => void = () => undefined;
  jest.mocked(Notifications.addNotificationResponseReceivedListener).mockImplementationOnce((l) => {
    listener = l;
    return { remove: jest.fn() } as never;
  });
  await render();
  const tap = { notification: { request: { identifier: CHARGE_ALERT_ID } } } as unknown as Notifications.NotificationResponse;
  jest.mocked(navigationRef.isReady).mockReturnValueOnce(false);
  listener(tap);
  expect(navigationRef.navigate).not.toHaveBeenCalled();
  listener(tap);
  expect(navigationRef.navigate).toHaveBeenCalledWith('Tabs', { screen: 'SubscriptionsTab', params: { screen: 'SubscriptionsList' } });
});
