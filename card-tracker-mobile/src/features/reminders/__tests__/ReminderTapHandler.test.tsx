import { act, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { AppState } from 'react-native';
import { Provider } from 'react-redux';

import { emitAppState } from '../../../../test/appState';
import { renderWithProviders } from '../../../../test/renderWithProviders';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { navigationRef } from '../../../navigation/navigationRef';
import { createAppStore } from '../../../store';
import { setAppLocking } from '../../lock/lockState';
import { ReminderTapHandler } from '../ReminderTapHandler';
import { setPendingReminderTapForTests, startReminderTapCapture, takePendingReminderTap } from '../reminderTaps';

// Insights F9, N1: a reminder tap opens only once the app is active and unlocked. Made-up ids.
jest.mock('../../../navigation/navigationRef', () => ({
  navigationRef: {
    isReady: jest.fn(() => true),
    getRootState: jest.fn(() => undefined),
    navigate: jest.fn(),
    dispatch: jest.fn(),
  },
}));
jest.mock('../../../api/db', () => ({
  ...jest.requireActual('../../../api/db'),
  getRepositories: async () => ({ subscriptions: { get: async (id: string) => ({ id }) }, cards: { get: async () => null } }),
  getExistingRepositories: async () => null,
}));

let appState = 'active';
beforeAll(() => {
  Object.defineProperty(AppState, 'currentState', { get: () => appState, configurable: true });
});
beforeEach(() => {
  appState = 'active';
  jest.mocked(navigationRef.navigate).mockClear();
  jest.mocked(navigationRef.isReady).mockReturnValue(true);
  setPendingReminderTapForTests(null);
  setAppLocking(false);
});

const mounted: { unmount: () => unknown }[] = [];
afterEach(async () => {
  // Earlier handlers would otherwise still listen for AppState changes.
  for (const view of mounted.splice(0)) await view.unmount();
});

async function render() {
  const store = createAppStore(undefined, { reminders: false });
  const view = await renderWithProviders(
    <Provider store={store}>
      <SnackbarProvider>
        <ReminderTapHandler />
      </SnackbarProvider>
    </Provider>,
  );
  mounted.push(view);
  return view;
}

const openedSubscription = () =>
  jest
    .mocked(navigationRef.navigate)
    .mock.calls.some((c) => JSON.stringify(c).includes('"subscriptionId":"sub-1"'));

describe('ReminderTapHandler (N1)', () => {
  it('opens a waiting tap once unlocked and active', async () => {
    setPendingReminderTapForTests({ kind: 'renewal', id: 'sub-1' });
    await render();
    await waitFor(() => expect(openedSubscription()).toBe(true));
    expect(takePendingReminderTap()).toBeNull();
  });

  it('leaves the tap waiting while the app is not active, and opens it when it becomes active', async () => {
    appState = 'background';
    setPendingReminderTapForTests({ kind: 'renewal', id: 'sub-1' });
    await render();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(navigationRef.navigate).not.toHaveBeenCalled();
    appState = 'active';
    await act(async () => {
      emitAppState('active');
    });
    await waitFor(() => expect(openedSubscription()).toBe(true));
  });

  it('keeps the tap when LockGate decides to lock as the app comes back (N1)', async () => {
    appState = 'background';
    setPendingReminderTapForTests({ kind: 'renewal', id: 'sub-1' });
    await render();
    appState = 'active';
    await act(async () => {
      emitAppState('active');
      setAppLocking(true); // LockGate's own listener, in the same event.
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(navigationRef.navigate).not.toHaveBeenCalled();
    expect(takePendingReminderTap()).toEqual({ kind: 'renewal', id: 'sub-1' });
  });

  it('opens the tap once navigation becomes ready (R7)', async () => {
    jest.mocked(navigationRef.isReady).mockReturnValue(false);
    setPendingReminderTapForTests({ kind: 'renewal', id: 'sub-1' });
    await render();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 300));
    });
    expect(navigationRef.navigate).not.toHaveBeenCalled();
    jest.mocked(navigationRef.isReady).mockReturnValue(true);
    await waitFor(() => expect(openedSubscription()).toBe(true), { timeout: 2000 });
  });

  it('puts the tap back when navigation is not ready yet', async () => {
    jest.mocked(navigationRef.isReady).mockReturnValue(false);
    setPendingReminderTapForTests({ kind: 'card', id: 'c1' });
    await render();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(takePendingReminderTap()).toEqual({ kind: 'card', id: 'c1' });
  });
});

describe('ReminderTapHandler: taps while open', () => {
  it('opens a tap that arrives while it is mounted, and ignores going to the background', async () => {
    await render();
    await act(async () => {
      emitAppState('background');
    });
    expect(navigationRef.navigate).not.toHaveBeenCalled();
    jest.mocked(Notifications.getLastNotificationResponse).mockReturnValueOnce({
      notification: { request: { identifier: 'renewal:sub-1', content: { data: { id: 'sub-1' } } } },
    } as unknown as Notifications.NotificationResponse);
    const stop = startReminderTapCapture();
    await waitFor(() => expect(openedSubscription()).toBe(true));
    stop();
  });
});
