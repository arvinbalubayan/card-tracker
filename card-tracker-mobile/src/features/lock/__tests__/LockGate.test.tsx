import { act, fireEvent, screen } from '@testing-library/react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { AppState, Text, type AppStateStatus } from 'react-native';
import { Provider } from 'react-redux';

import { renderWithProviders } from '../../../../test/renderWithProviders';
import { authenticate, isLockAvailable } from '../../../api/security/biometrics';
import { AppDialog } from '../../../components/AppDialog';
import { createAppStore } from '../../../store';
import { LockGate } from '../LockGate';
import { isAppLocking } from '../lockState';
import { DEFAULT_SETTINGS } from '../../../api/db/settingsRepository';

type Handler = (state?: AppStateStatus) => void;
let handlers: Record<string, Handler>;
let now: number;
let mono: number;

beforeEach(() => {
  handlers = {};
  now = 1_000_000;
  mono = 5_000;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  jest.spyOn(performance, 'now').mockImplementation(() => mono);
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((type: string, handler: Handler) => {
    handlers[type] = handler;
    return { remove: jest.fn() };
  }) as unknown as typeof AppState.addEventListener);
  jest.mocked(LocalAuthentication.authenticateAsync).mockReset();
  jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: true });
  jest.mocked(LocalAuthentication.getEnrolledLevelAsync).mockReset();
  jest.mocked(LocalAuthentication.getEnrolledLevelAsync).mockResolvedValue(3);
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function setup({ lockOnMount = true, appLockEnabled = true, lockAvailable = true } = {}) {
  const store = createAppStore({
    settings: { ...DEFAULT_SETTINGS, onboardingDone: true, appLockEnabled, lockAvailable, status: 'ready' },
  });
  await renderWithProviders(
    <Provider store={store}>
      <LockGate lockOnMount={lockOnMount}>
        <Text>Secret cards</Text>
      </LockGate>
    </Provider>,
  );
}

async function appState(state: AppStateStatus) {
  await act(async () => {
    handlers.change?.(state);
  });
}

describe('LockGate (AC9)', () => {
  it('locks on a cold start and prompts; content shows only after success', async () => {
    let resolve: (v: LocalAuthentication.LocalAuthenticationResult) => void = () => undefined;
    jest.mocked(LocalAuthentication.authenticateAsync).mockImplementation(
      () => new Promise((r) => (resolve = r)),
    );
    await setup();
    expect(screen.getByTestId('lock-screen')).toBeTruthy();
    expect(screen.queryByText('Secret cards')).toBeNull();
    expect(LocalAuthentication.authenticateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ promptMessage: 'Unlock Card Tracker', disableDeviceFallback: false }),
    );
    await act(async () => resolve({ success: true }));
    expect(screen.getByText('Secret cards')).toBeTruthy();
  });

  it('keeps content unmounted when the prompt is cancelled or fails', async () => {
    jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: false, error: 'user_cancel' });
    await setup();
    expect(screen.queryByText('Secret cards')).toBeNull();
    jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({
      success: false,
      error: 'authentication_failed',
    });
    await fireEvent.press(screen.getByTestId('unlock-button'));
    expect(screen.getByText("We couldn't confirm it's you. Try again.")).toBeTruthy();
    expect(screen.queryByText('Secret cards')).toBeNull();
  });

  it('does not lock right after onboarding', async () => {
    await setup({ lockOnMount: false });
    expect(screen.getByText('Secret cards')).toBeTruthy();
    expect(LocalAuthentication.authenticateAsync).not.toHaveBeenCalled();
  });

  it('shows the privacy cover in the background and removes it within 60 s without a prompt', async () => {
    await setup({ lockOnMount: false });
    await appState('background');
    expect(screen.getByTestId('privacy-cover')).toBeTruthy();
    now += 60_000;
    await appState('active');
    expect(screen.queryByTestId('privacy-cover')).toBeNull();
    expect(screen.getByText('Secret cards')).toBeTruthy();
    expect(LocalAuthentication.authenticateAsync).not.toHaveBeenCalled();
  });

  it('locks and prompts after more than 60 s in the background', async () => {
    jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: false, error: 'user_cancel' });
    await setup({ lockOnMount: false });
    await appState('background');
    now += 60_001;
    await appState('active');
    expect(screen.getByTestId('lock-screen')).toBeTruthy();
    expect(screen.queryByText('Secret cards')).toBeNull();
    expect(LocalAuthentication.authenticateAsync).toHaveBeenCalledTimes(1);
    // Set as the lock is decided, for code outside React (reminder taps, N1).
    expect(isAppLocking()).toBe(true);
  });

  describe('monotonic clock (AC8)', () => {
    it('still locks after more than 60 s when the phone clock is moved backwards', async () => {
      jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: false, error: 'user_cancel' });
      await setup({ lockOnMount: false });
      await appState('background');
      mono += 61_000;
      now -= 3_600_000; // the wall clock set back an hour
      await appState('active');
      expect(screen.getByTestId('lock-screen')).toBeTruthy();
      expect(screen.queryByText('Secret cards')).toBeNull();
    });

    it('still locks when the monotonic clock paused while the phone slept', async () => {
      jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: false, error: 'user_cancel' });
      await setup({ lockOnMount: false });
      await appState('background');
      mono += 1_000;
      now += 120_000;
      await appState('active');
      expect(screen.getByTestId('lock-screen')).toBeTruthy();
    });

    it('does not lock within 60 s on both clocks', async () => {
      await setup({ lockOnMount: false });
      await appState('background');
      mono += 59_000;
      now -= 10_000;
      await appState('active');
      expect(screen.getByText('Secret cards')).toBeTruthy();
    });
  });

  it('offers Reset app data as a text action on the lock screen, which never unlocks (AC3)', async () => {
    jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: false, error: 'user_cancel' });
    await setup();
    const reset = screen.getByTestId('lock-reset');
    expect(reset).toBeTruthy();
    await fireEvent.press(reset);
    expect(screen.getByText('Reset Card Tracker?')).toBeTruthy();
    expect(screen.queryByText('Secret cards')).toBeNull();
    await fireEvent.press(screen.getByTestId('reset-cancel'));
    expect(screen.getByTestId('lock-screen')).toBeTruthy();
    expect(screen.queryByText('Secret cards')).toBeNull();
  });

  it('skips the lock when the device has no biometric or PIN', async () => {
    await setup({ lockAvailable: false });
    expect(screen.getByText('Secret cards')).toBeTruthy();
    expect(LocalAuthentication.authenticateAsync).not.toHaveBeenCalled();
  });

  it('does not lock when App lock is off', async () => {
    await setup({ appLockEnabled: false });
    await appState('background');
    now += 120_000;
    await appState('active');
    expect(screen.getByText('Secret cards')).toBeTruthy();
  });

  describe('backgrounded while a prompt is open (for example the Settings App lock prompt)', () => {
    type Result = LocalAuthentication.LocalAuthenticationResult;
    let resolvePrompt: (v: Result) => void;
    let pending: Promise<unknown>;

    async function openPrompt() {
      jest.mocked(LocalAuthentication.authenticateAsync).mockImplementationOnce(
        () => new Promise<Result>((r) => (resolvePrompt = r)),
      );
      await act(async () => {
        pending = authenticate('Confirm it is you');
      });
    }

    async function closePrompt(result: Result) {
      await act(async () => {
        resolvePrompt(result);
        await pending;
      });
    }

    it('locks after more than 60 s when the prompt closed while in the background', async () => {
      await setup({ lockOnMount: false });
      await openPrompt();
      await appState('background');
      await closePrompt({ success: false, error: 'system_cancel' });
      now += 61_000;
      jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: false, error: 'user_cancel' });
      await appState('active');
      expect(screen.getByTestId('lock-screen')).toBeTruthy();
      expect(screen.queryByText('Secret cards')).toBeNull();
    });

    it('locks as soon as the prompt closes when the app came back after more than 60 s with it open', async () => {
      await setup({ lockOnMount: false });
      await openPrompt();
      await appState('background');
      now += 61_000;
      await appState('active');
      expect(screen.getByText('Secret cards')).toBeTruthy();
      jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: false, error: 'user_cancel' });
      await closePrompt({ success: true });
      expect(screen.getByTestId('lock-screen')).toBeTruthy();
      expect(screen.queryByText('Secret cards')).toBeNull();
    });

    it('does not lock or cover when the PIN screen takes less than 60 s', async () => {
      await setup({ lockOnMount: false });
      await openPrompt();
      await appState('background');
      expect(screen.queryByTestId('privacy-cover')).toBeNull();
      now += 20_000;
      await appState('active');
      await closePrompt({ success: true });
      expect(screen.getByText('Secret cards')).toBeTruthy();
      expect(screen.queryByTestId('lock-screen')).toBeNull();
    });
  });

  it('raises the cover on a window blur (recents) and lowers it on focus', async () => {
    await setup({ lockOnMount: false });
    await act(async () => handlers.blur?.());
    expect(screen.getByTestId('privacy-cover')).toBeTruthy();
    await act(async () => handlers.focus?.());
    expect(screen.queryByTestId('privacy-cover')).toBeNull();
  });

  it("ignores the blur caused by opening one of the app's own Modals, so the Modal stays open", async () => {
    function OpenDialog() {
      return (
        <AppDialog
          visible
          title="Delete this card?"
          body="Body"
          cancel={{ label: 'Cancel', onPress: () => undefined }}
          confirm={{ label: 'Delete', onPress: () => undefined }}
          testID="test-dialog"
        />
      );
    }
    const store = createAppStore({
      settings: { ...DEFAULT_SETTINGS, onboardingDone: true, appLockEnabled: true, lockAvailable: true, status: 'ready' },
    });
    await renderWithProviders(
      <Provider store={store}>
        <LockGate lockOnMount={false}>
          <OpenDialog />
        </LockGate>
      </Provider>,
    );
    expect(screen.getByText('Delete this card?')).toBeTruthy();
    await act(async () => handlers.blur?.());
    expect(screen.queryByTestId('privacy-cover')).toBeNull();
    expect(screen.getByText('Delete this card?')).toBeTruthy();
  });

  it("unlocks on 'not enrolled' only when the device confirms there is no lock", async () => {
    jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: false, error: 'not_enrolled' });
    jest.mocked(LocalAuthentication.getEnrolledLevelAsync).mockResolvedValue(3);
    await setup();
    expect(screen.queryByText('Secret cards')).toBeNull();
    expect(screen.getByText("We couldn't confirm it's you. Try again.")).toBeTruthy();

    jest.mocked(LocalAuthentication.getEnrolledLevelAsync).mockResolvedValue(0);
    await fireEvent.press(screen.getByTestId('unlock-button'));
    expect(screen.getByText('Secret cards')).toBeTruthy();
  });

  it('treats an error while checking the device lock as available (fails closed)', async () => {
    jest.mocked(LocalAuthentication.getEnrolledLevelAsync).mockRejectedValue(new Error('boom'));
    await expect(isLockAvailable()).resolves.toBe(true);
  });
});

describe('LockGate: inactive and prompt edge cases', () => {
  type Result = LocalAuthentication.LocalAuthenticationResult;
  let resolvePrompt: (v: Result) => void;
  let pending: Promise<unknown>;

  async function openPrompt() {
    jest.mocked(LocalAuthentication.authenticateAsync).mockImplementationOnce(() => new Promise<Result>((r) => (resolvePrompt = r)));
    await act(async () => {
      pending = authenticate('Confirm it is you');
    });
  }

  it("covers on 'inactive', but not while a prompt is open", async () => {
    await setup({ lockOnMount: false });
    await openPrompt();
    await appState('inactive');
    expect(screen.queryByTestId('privacy-cover')).toBeNull();
    await act(async () => {
      resolvePrompt({ success: true });
      await pending;
    });
    await appState('inactive');
    expect(screen.getByTestId('privacy-cover')).toBeTruthy();
  });

  it('raises the cover when the prompt closes while the app is still in the background', async () => {
    await setup({ lockOnMount: false });
    await openPrompt();
    await appState('background');
    expect(screen.queryByTestId('privacy-cover')).toBeNull();
    const current = Object.getOwnPropertyDescriptor(AppState, 'currentState');
    Object.defineProperty(AppState, 'currentState', { get: () => 'background', configurable: true });
    try {
      await act(async () => {
        resolvePrompt({ success: false, error: 'system_cancel' });
        await pending;
      });
      expect(screen.getByTestId('privacy-cover')).toBeTruthy();
    } finally {
      if (current) Object.defineProperty(AppState, 'currentState', current);
    }
  });
});
