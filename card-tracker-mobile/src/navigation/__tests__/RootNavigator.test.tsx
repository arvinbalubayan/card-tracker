import { act, fireEvent, screen } from '@testing-library/react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { Provider } from 'react-redux';

import { renderWithProviders } from '../../../test/renderWithProviders';
import { getRepositories, type AppSettings } from '../../api/db';
import { loadSettings, saveSettings } from '../../features/settings/settingsSlice';
import { createAppStore } from '../../store';
import { appReset } from '../../store/appActions';
import { RootNavigator } from '../RootNavigator';

jest.mock('../../api/db', () => ({
  DEFAULT_SETTINGS: { onboardingDone: false, appLockEnabled: true, smsConsentAt: '', smsBannerDismissed: false, chargeAlertsEnabled: false },
  getRepositories: jest.fn(),
}));
// The real stacks need navigation and repositories; these tests only check what the root picks.
jest.mock('../AppStack', () => {
  const { Text: MockText } = jest.requireActual<typeof import('react-native')>('react-native');
  return { AppStack: () => <MockText>app-stack</MockText> };
});
jest.mock('../OnboardingStack', () => {
  const { Text: MockText } = jest.requireActual<typeof import('react-native')>('react-native');
  return { OnboardingStack: () => <MockText>onboarding-stack</MockText> };
});

let settings: AppSettings;

function repos() {
  return {
    settings: {
      getAll: jest.fn(async () => ({ ...settings })),
      setMany: jest.fn(async (values: Partial<AppSettings>) => {
        settings = { ...settings, ...values };
      }),
    },
  } as unknown as Awaited<ReturnType<typeof getRepositories>>;
}

async function renderRoot() {
  const store = createAppStore();
  await renderWithProviders(
    <Provider store={store}>
      <RootNavigator />
    </Provider>,
  );
  return store;
}

beforeEach(() => {
  jest.mocked(getRepositories).mockReset();
  // The prompt is cancelled, so the lock screen stays up and can be asserted.
  jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: false, error: 'user_cancel' });
  settings = { onboardingDone: true, appLockEnabled: true } as AppSettings;
});

describe('RootNavigator: the database cannot be opened (AC2)', () => {
  it('shows "We couldn\'t open your cards" with Try again and Reset app data', async () => {
    jest.mocked(getRepositories).mockRejectedValue(new Error('file is not a database'));
    await renderRoot();
    expect(await screen.findByText("We couldn't open your cards")).toBeTruthy();
    expect(screen.getByTestId('open-retry')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('open-reset'));
    expect(screen.getByText('Reset Card Tracker?')).toBeTruthy();
  });

  it('locks on mount when Try again opens a set-up app', async () => {
    jest.mocked(getRepositories).mockRejectedValueOnce(new Error('busy')).mockResolvedValue(repos());
    await renderRoot();
    await fireEvent.press(await screen.findByTestId('open-retry'));
    expect(await screen.findByTestId('lock-screen')).toBeTruthy();
    expect(screen.queryByText('app-stack')).toBeNull();
  });
});

describe('RootNavigator: after Reset app data (AC5)', () => {
  it('does not lock right after the new onboarding', async () => {
    jest.mocked(getRepositories).mockResolvedValue(repos());
    const store = await renderRoot();
    expect(await screen.findByTestId('lock-screen')).toBeTruthy();

    // What resetApp does once the data is deleted: clear memory, then load settings again.
    settings = { onboardingDone: false, appLockEnabled: true } as AppSettings;
    await act(async () => {
      store.dispatch(appReset());
      await store.dispatch(loadSettings());
    });
    expect(await screen.findByText('onboarding-stack')).toBeTruthy();

    await act(async () => {
      await store.dispatch(saveSettings({ onboardingDone: true }));
    });
    expect(await screen.findByText('app-stack')).toBeTruthy();
    expect(screen.queryByTestId('lock-screen')).toBeNull();
  });
});
