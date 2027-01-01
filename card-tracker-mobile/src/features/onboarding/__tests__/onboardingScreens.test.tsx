import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { Linking } from 'react-native';
import { Provider } from 'react-redux';

import { renderWithProviders } from '../../../../test/renderWithProviders';
import { DEFAULT_SETTINGS } from '../../../api/db/settingsRepository';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { createAppStore } from '../../../store';
import { LockSetupScreen } from '../screens/LockSetupScreen';
import { WelcomeScreen } from '../screens/WelcomeScreen';

// Onboarding: the Welcome step and App lock setup (step 3).
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));
const mockSetMany = jest.fn(async (): Promise<void> => undefined);
jest.mock('../../../api/db', () => ({
  ...jest.requireActual('../../../api/db'),
  getRepositories: async () => ({ settings: { setMany: mockSetMany } }),
  getExistingRepositories: async () => null,
}));
let mockDiscarded = false;
jest.mock('../../receipts/onboardingShare', () => ({ useShareDiscarded: () => mockDiscarded }));

const auth = jest.mocked(LocalAuthentication);

beforeEach(() => {
  mockNavigate.mockClear();
  mockSetMany.mockReset().mockResolvedValue(undefined);
  auth.authenticateAsync.mockReset();
  auth.getEnrolledLevelAsync.mockReset().mockResolvedValue(3);
  mockDiscarded = false;
});

async function render(ui: React.ReactElement, lockAvailable: boolean | null = true) {
  const store = createAppStore(
    { settings: { ...DEFAULT_SETTINGS, lockAvailable, status: 'ready' } as never },
    { reminders: false },
  );
  await renderWithProviders(
    <Provider store={store}>
      <SnackbarProvider>{ui}</SnackbarProvider>
    </Provider>,
  );
  return store;
}

describe('WelcomeScreen', () => {
  it('goes on to the privacy notice', async () => {
    await render(<WelcomeScreen />);
    expect(screen.queryByTestId('welcome-share-banner')).toBeNull();
    await fireEvent.press(screen.getByTestId('get-started'));
    expect(mockNavigate).toHaveBeenCalledWith('PrivacyNotice');
  });

  it('asks to share again when a share was dropped during setup', async () => {
    mockDiscarded = true;
    await render(<WelcomeScreen />);
    expect(screen.getByTestId('welcome-share-banner')).toBeTruthy();
  });
});

describe('LockSetupScreen', () => {
  it('turns App lock on after the prompt succeeds, and finishes onboarding', async () => {
    auth.authenticateAsync.mockResolvedValueOnce({ success: true });
    const store = await render(<LockSetupScreen />);
    await fireEvent.press(screen.getByTestId('lock-turn-on'));
    expect(mockSetMany).toHaveBeenCalledWith({ appLockEnabled: true, onboardingDone: true });
    expect(await screen.findByText('App lock is on.')).toBeTruthy();
    expect(store.getState().settings).toMatchObject({ appLockEnabled: true, onboardingDone: true });
  });

  it('says it was not turned on when the prompt is cancelled', async () => {
    auth.authenticateAsync.mockResolvedValueOnce({ success: false, error: 'user_cancel' });
    await render(<LockSetupScreen />);
    await fireEvent.press(screen.getByTestId('lock-turn-on'));
    expect(screen.getByText("App lock wasn't turned on. Try again, or choose Not now.")).toBeTruthy();
    expect(mockSetMany).not.toHaveBeenCalled();
  });

  it('switches to "Set up a screen lock first" when the phone has no lock', async () => {
    auth.authenticateAsync.mockResolvedValueOnce({ success: false, error: 'not_enrolled' });
    auth.getEnrolledLevelAsync.mockResolvedValueOnce(0);
    await render(<LockSetupScreen />);
    await fireEvent.press(screen.getByTestId('lock-turn-on'));
    expect(await screen.findByText('Set up a screen lock first')).toBeTruthy();
  });

  it('Not now finishes without App lock', async () => {
    await render(<LockSetupScreen />);
    await fireEvent.press(screen.getByTestId('lock-not-now'));
    expect(mockSetMany).toHaveBeenCalledWith({ appLockEnabled: false, onboardingDone: true });
    expect(await screen.findByText('You can turn on App lock anytime in Settings.')).toBeTruthy();
  });

  it('says so when the choice cannot be saved', async () => {
    mockSetMany.mockRejectedValueOnce(new Error('locked'));
    await render(<LockSetupScreen />);
    await fireEvent.press(screen.getByTestId('lock-not-now'));
    expect(await screen.findByText("We couldn't save this. Please try again.")).toBeTruthy();
  });

  it('without a phone lock: Continue finishes, and the settings button opens Security settings', async () => {
    const sendIntent = jest.spyOn(Linking, 'sendIntent').mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('none'));
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    await render(<LockSetupScreen />, false);
    await fireEvent.press(screen.getByTestId('open-phone-settings'));
    expect(sendIntent).toHaveBeenCalledWith('android.settings.SECURITY_SETTINGS');
    expect(openSettings).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('open-phone-settings'));
    await waitFor(() => expect(openSettings).toHaveBeenCalled());
    await fireEvent.press(screen.getByTestId('lock-continue'));
    expect(mockSetMany).toHaveBeenCalledWith({ appLockEnabled: false, onboardingDone: true });
    sendIntent.mockRestore();
    openSettings.mockRestore();
  });
});
