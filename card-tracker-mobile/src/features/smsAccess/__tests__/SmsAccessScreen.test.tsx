import { act, fireEvent, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { emitAppState } from '../../../../test/appState';
import { renderWithProviders } from '../../../../test/renderWithProviders';
import { DEFAULT_SETTINGS, type AppSettings } from '../../../api/db/settingsRepository';
import { openIntakeSettings } from '../../../api/sources/notificationIntake';
import { BANK_SOURCES, MESSAGING_APPS } from '../../../constants/bankSenders';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { createAppStore } from '../../../store';
import { takePendingAccessCheck } from '../accessCheck';
import { DISCLOSURE, SNACKBAR } from '../copy';
import { SmsAccessScreen } from '../screens/SmsAccessScreen';
import { SmsAccessBanner } from '../components/SmsAccessBanner';

const mockGoBack = jest.fn();
const mockRoute: { params: { mode: 'setup' | 'info'; from: 'settings' | 'banner' } } = { params: { mode: 'setup', from: 'settings' } };
jest.mock('@react-navigation/native', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => ({ goBack: mockGoBack, navigate: jest.fn() }),
    useRoute: () => mockRoute,
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});

const mockSetMany = jest.fn(async (_values: Partial<AppSettings>) => undefined);
jest.mock('../../../api/db', () => ({
  getRepositories: async () => ({ settings: { setMany: mockSetMany } }),
}));

const mockAccess = { supported: true, granted: false, opens: true };
jest.mock('../../../api/sources/notificationIntake', () => ({
  isBankSmsSupported: () => mockAccess.supported,
  isNotificationAccessGranted: () => mockAccess.supported && mockAccess.granted,
  openIntakeSettings: jest.fn(() => mockAccess.opens),
}));

beforeEach(() => {
  mockGoBack.mockClear();
  mockSetMany.mockClear();
  jest.mocked(openIntakeSettings).mockClear();
  takePendingAccessCheck();
  Object.assign(mockAccess, { supported: true, granted: false, opens: true });
  mockRoute.params = { mode: 'setup', from: 'settings' };
});

async function setup(extra: Partial<AppSettings> = {}, ui: 'screen' | 'banner' = 'screen', onTurnOn = jest.fn()) {
  const store = createAppStore({
    settings: { ...DEFAULT_SETTINGS, onboardingDone: true, lockAvailable: true, status: 'ready', ...extra },
  });
  await renderWithProviders(
    <Provider store={store}>
      <SnackbarProvider>{ui === 'screen' ? <SmsAccessScreen /> : <SmsAccessBanner onTurnOn={onTurnOn} />}</SnackbarProvider>
    </Provider>,
  );
  return store;
}

describe('Bank SMS disclosure (AC1, AC2, AC15)', () => {
  it('names every bank and Messages app from the constants file', async () => {
    await setup();
    expect(screen.getByText(DISCLOSURE.title)).toBeTruthy();
    const points = screen.getByText(/^New texts in/).props.children as string;
    for (const bank of BANK_SOURCES) expect(points).toContain(bank.displayName);
    for (const app of MESSAGING_APPS) expect(points).toContain(app.displayName);
    expect(screen.getByText(/Nothing is sent to us/)).toBeTruthy();
    expect(screen.getByTestId('sms-access-next')).toBeTruthy();
  });

  it('Not now changes nothing', async () => {
    await setup();
    await fireEvent.press(screen.getByTestId('sms-access-not-now'));
    expect(mockSetMany).not.toHaveBeenCalled();
    expect(openIntakeSettings).not.toHaveBeenCalled();
    expect(mockGoBack).toHaveBeenCalled();
  });

  it('Continue saves the consent flag, then opens Notification access', async () => {
    const store = await setup();
    await fireEvent.press(screen.getByTestId('sms-access-continue'));
    expect(mockSetMany).toHaveBeenCalledWith({ smsConsentAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/) });
    expect(store.getState().settings.smsConsentAt).not.toBe('');
    expect(openIntakeSettings).toHaveBeenCalledWith('access');
  });

  it('comes back On when access was allowed', async () => {
    const store = await setup();
    await fireEvent.press(screen.getByTestId('sms-access-continue'));
    mockAccess.granted = true;
    await act(async () => emitAppState('active'));
    expect(mockGoBack).toHaveBeenCalled();
    expect(screen.getByText(SNACKBAR.on)).toBeTruthy();
    expect(store.getState().settings.smsBannerDismissed).toBe(true);
  });

  it('shows state B with the restricted-settings help when access is still off', async () => {
    await setup();
    await fireEvent.press(screen.getByTestId('sms-access-continue'));
    await act(async () => emitAppState('active'));
    expect(screen.getByTestId('sms-access-still-off')).toBeTruthy();
    expect(screen.getByText(DISCLOSURE.tryAgain)).toBeTruthy();
    expect(screen.queryByTestId('sms-access-help')).toBeNull();
    await fireEvent.press(screen.getByTestId('sms-access-help-toggle'));
    expect(screen.getByTestId('sms-access-help-toggle').props.accessibilityState).toEqual(expect.objectContaining({ expanded: true }));
    await fireEvent.press(screen.getByTestId('sms-access-open-app-info'));
    expect(openIntakeSettings).toHaveBeenLastCalledWith('appInfo');
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('shows state D when Android settings could not open', async () => {
    mockAccess.opens = false;
    await setup();
    await fireEvent.press(screen.getByTestId('sms-access-continue'));
    expect(screen.getByTestId('sms-access-open-failed')).toBeTruthy();
  });

  it('after a reset with access still allowed, Turn on only sets the flag (state E)', async () => {
    mockAccess.granted = true;
    await setup();
    expect(screen.getByTestId('sms-access-paused')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('sms-access-continue'));
    expect(mockSetMany).toHaveBeenCalledWith({ smsConsentAt: expect.any(String) });
    expect(openIntakeSettings).not.toHaveBeenCalled();
    expect(mockGoBack).toHaveBeenCalled();
  });

  it('shows the info view with Done and Turn off when on (state F)', async () => {
    mockAccess.granted = true;
    mockRoute.params = { mode: 'info', from: 'settings' };
    await setup({ smsConsentAt: '2026-12-24T00:00:00.000Z' });
    expect(screen.getByTestId('sms-access-title').props.children).toBe(DISCLOSURE.infoTitle);
    expect(screen.queryByTestId('sms-access-intro')).toBeNull();
    expect(screen.getByTestId('sms-access-done')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('sms-access-turn-off'));
    await fireEvent.press(screen.getByTestId('sms-turn-off-confirm'));
    expect(openIntakeSettings).toHaveBeenCalledWith('access');
  });

  it('withdraws the consent when Turn off is confirmed, so recording stops even if access stays on (security review AC20)', async () => {
    mockAccess.granted = true;
    mockRoute.params = { mode: 'info', from: 'settings' };
    const store = await setup({ smsConsentAt: '2026-12-24T00:00:00.000Z' });
    await fireEvent.press(screen.getByTestId('sms-access-turn-off'));
    expect(mockSetMany).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('sms-turn-off-confirm'));
    expect(mockSetMany).toHaveBeenCalledWith({ smsConsentAt: '' });
    expect(store.getState().settings.smsConsentAt).toBe('');
  });

  it('keeps the consent when Turn off is cancelled', async () => {
    mockAccess.granted = true;
    mockRoute.params = { mode: 'info', from: 'settings' };
    const store = await setup({ smsConsentAt: '2026-12-24T00:00:00.000Z' });
    await fireEvent.press(screen.getByTestId('sms-access-turn-off'));
    await fireEvent.press(screen.getByTestId('sms-turn-off-cancel'));
    expect(mockSetMany).not.toHaveBeenCalled();
    expect(store.getState().settings.smsConsentAt).toBe('2026-12-24T00:00:00.000Z');
  });
});

describe('Bank SMS banner (AC3)', () => {
  it('offers Bank SMS while it is off', async () => {
    const onTurnOn = jest.fn();
    await setup({}, 'banner', onTurnOn);
    await fireEvent.press(screen.getByTestId('sms-banner-turn-on'));
    expect(onTurnOn).toHaveBeenCalled();
  });

  it('No thanks hides it for good', async () => {
    const store = await setup({}, 'banner');
    await fireEvent.press(screen.getByTestId('sms-banner-no-thanks'));
    expect(mockSetMany).toHaveBeenCalledWith({ smsBannerDismissed: true });
    expect(store.getState().settings.smsBannerDismissed).toBe(true);
    expect(screen.queryByTestId('sms-banner')).toBeNull();
    expect(screen.getByText(SNACKBAR.bannerHidden)).toBeTruthy();
  });

  it('is not shown once dismissed, when on, or where Bank SMS is not available', async () => {
    await setup({ smsBannerDismissed: true }, 'banner');
    expect(screen.queryByTestId('sms-banner')).toBeNull();
  });

  it('is not shown on iPhone', async () => {
    mockAccess.supported = false;
    await setup({}, 'banner');
    expect(screen.queryByTestId('sms-banner')).toBeNull();
  });

  it('hides itself for good when Bank SMS was turned on another way', async () => {
    mockAccess.granted = true;
    const store = await setup({ smsConsentAt: '2026-12-24T00:00:00.000Z' }, 'banner');
    expect(screen.queryByTestId('sms-banner')).toBeNull();
    expect(store.getState().settings.smsBannerDismissed).toBe(true);
  });

  it('shows again as paused after a reset with access still allowed', async () => {
    mockAccess.granted = true;
    await setup({}, 'banner');
    expect(screen.getByTestId('sms-banner')).toBeTruthy();
  });
});

describe('Bank SMS disclosure: failures', () => {
  it('says so and opens nothing when the consent cannot be saved', async () => {
    mockSetMany.mockRejectedValueOnce(new Error('locked'));
    await setup();
    await fireEvent.press(screen.getByTestId('sms-access-continue'));
    expect(await screen.findByText(SNACKBAR.saveFailed)).toBeTruthy();
    expect(openIntakeSettings).not.toHaveBeenCalled();
  });

  it('says so when App info cannot open from the help', async () => {
    await setup();
    await fireEvent.press(screen.getByTestId('sms-access-continue'));
    await act(async () => emitAppState('active'));
    await fireEvent.press(screen.getByTestId('sms-access-help-toggle'));
    mockAccess.opens = false;
    await fireEvent.press(screen.getByTestId('sms-access-open-app-info'));
    expect(await screen.findByText(SNACKBAR.couldNotOpen)).toBeTruthy();
  });

  it('ignores a second Continue while the first is saving', async () => {
    let finish: (() => void) | undefined;
    mockSetMany.mockImplementationOnce(
      () =>
        new Promise<undefined>((resolve) => {
          finish = () => resolve(undefined);
        }),
    );
    await setup();
    await fireEvent.press(screen.getByTestId('sms-access-continue'));
    await fireEvent.press(screen.getByTestId('sms-access-continue'));
    expect(mockSetMany).toHaveBeenCalledTimes(1);
    await act(async () => finish?.());
  });
});
