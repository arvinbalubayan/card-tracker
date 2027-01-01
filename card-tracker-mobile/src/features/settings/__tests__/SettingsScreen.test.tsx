import { act, fireEvent, screen } from '@testing-library/react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Notifications from 'expo-notifications';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Linking } from 'react-native';
import { Provider } from 'react-redux';

import { emitAppState } from '../../../../test/appState';
import { renderWithProviders } from '../../../../test/renderWithProviders';
import { DEFAULT_SETTINGS, type AppSettings } from '../../../api/db/settingsRepository';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { createAppStore } from '../../../store';
import { SNACKBAR, STATUS_ROW } from '../../smsAccess/copy';
import { SettingsScreen } from '../screens/SettingsScreen';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => ({ navigate: mockNavigate }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});

const mockSetMany = jest.fn(async () => undefined);
jest.mock('../../../api/db', () => ({
  getRepositories: async () => ({ settings: { setMany: mockSetMany } }),
  getExistingRepositories: async () => null,
  RENEWAL_LEAD_CHOICES: [0, 1, 3, 7, 14],
  EXPIRY_LEAD_CHOICES: [0, 14, 30, 60],
}));

const mockAccess = { supported: true, granted: false, opens: true };
jest.mock('../../../api/sources/notificationIntake', () => ({
  isBankSmsSupported: () => mockAccess.supported,
  isNotificationAccessGranted: () => mockAccess.supported && mockAccess.granted,
  openIntakeSettings: jest.fn(() => mockAccess.opens),
}));

beforeEach(() => {
  mockSetMany.mockClear();
  mockNavigate.mockClear();
  jest.mocked(LocalAuthentication.authenticateAsync).mockReset();
  Object.assign(mockAccess, { supported: true, granted: false, opens: true });
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: false, canAskAgain: true } as never);
  jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({ granted: false, canAskAgain: false } as never);
  jest.mocked(Notifications.getNotificationChannelAsync).mockResolvedValue({ id: 'charge-recorded', importance: 5 } as never);
});

async function setup(appLockEnabled: boolean, extra: Partial<AppSettings> = {}) {
  const store = createAppStore({
    settings: { ...DEFAULT_SETTINGS, onboardingDone: true, appLockEnabled, lockAvailable: true, status: 'ready', ...extra },
  });
  await renderWithProviders(
    <Provider store={store}>
      <SnackbarProvider>
        <SettingsScreen />
      </SnackbarProvider>
    </Provider>,
  );
  return store;
}

const lockRow = () => screen.getByTestId('app-lock-row');

describe('SettingsScreen: App lock toggle (AC10)', () => {
  it.each([
    [true, false, "Confirm it's you to turn off App lock"],
    [false, true, "Confirm it's you to turn on App lock"],
  ])('from %s to %s needs authentication first', async (from, to, promptMessage) => {
    jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: true });
    const store = await setup(from);
    await fireEvent.press(lockRow());
    expect(LocalAuthentication.authenticateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ promptMessage }),
    );
    expect(mockSetMany).toHaveBeenCalledWith({ appLockEnabled: to });
    expect(store.getState().settings.appLockEnabled).toBe(to);
    expect(lockRow().props.accessibilityState).toEqual(expect.objectContaining({ checked: to }));
  });

  it.each([true, false])('stays %s when the prompt is cancelled', async (from) => {
    jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: false, error: 'user_cancel' });
    const store = await setup(from);
    await fireEvent.press(lockRow());
    expect(LocalAuthentication.authenticateAsync).toHaveBeenCalledTimes(1);
    expect(mockSetMany).not.toHaveBeenCalled();
    expect(store.getState().settings.appLockEnabled).toBe(from);
    expect(lockRow().props.accessibilityState).toEqual(expect.objectContaining({ checked: from }));
  });
});

const smsRow = () => screen.getByTestId('bank-sms-row');
const alertRow = () => screen.getByTestId('charge-alert-row');

describe('SettingsScreen: Bank SMS status (AC2, AC15)', () => {
  it('shows On only with access granted and consent given, with Turn off', async () => {
    mockAccess.granted = true;
    await setup(true, { smsConsentAt: '2026-12-24T00:00:00.000Z' });
    expect(screen.getByTestId('bank-sms-row-pill')).toHaveTextContent('On');
    expect(smsRow().props.accessibilityLabel).toBe(`Bank SMS: On. ${STATUS_ROW.on}.`);
    expect(screen.getByTestId('bank-sms-turn-off')).toBeTruthy();
    await fireEvent.press(smsRow());
    expect(mockNavigate).toHaveBeenCalledWith('SmsAccess', { mode: 'info', from: 'settings' });
  });

  it('shows Off when access is off, and opens setup', async () => {
    await setup(true, { smsConsentAt: '2026-12-24T00:00:00.000Z' });
    expect(screen.getByTestId('bank-sms-row-pill')).toHaveTextContent('Off');
    expect(screen.queryByTestId('bank-sms-turn-off')).toBeNull();
    await fireEvent.press(smsRow());
    expect(mockNavigate).toHaveBeenCalledWith('SmsAccess', { mode: 'setup', from: 'settings' });
  });

  it('shows Off with its own note when access is granted but consent is missing (after a reset)', async () => {
    mockAccess.granted = true;
    await setup(true);
    expect(screen.getByTestId('bank-sms-row-pill')).toHaveTextContent('Off');
    expect(screen.getByText(STATUS_ROW.paused)).toBeTruthy();
    await fireEvent.press(smsRow());
    expect(mockNavigate).toHaveBeenCalledWith('SmsAccess', { mode: 'setup', from: 'settings' });
  });

  it('shows Not available, and no alert switch, where there is no notification access', async () => {
    mockAccess.supported = false;
    await setup(true);
    expect(screen.getByTestId('bank-sms-row-pill')).toHaveTextContent('Not available');
    expect(screen.queryByTestId('charge-alert-row')).toBeNull();
    await fireEvent.press(smsRow());
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('updates when the app comes back from Android settings, without a restart', async () => {
    await setup(true, { smsConsentAt: '2026-12-24T00:00:00.000Z' });
    expect(screen.getByTestId('bank-sms-row-pill')).toHaveTextContent('Off');
    mockAccess.granted = true;
    await act(async () => emitAppState('active'));
    expect(screen.getByTestId('bank-sms-row-pill')).toHaveTextContent('On');
  });

  it('Turn off asks first, then opens the notification-access page', async () => {
    mockAccess.granted = true;
    const { openIntakeSettings } = jest.requireMock<{ openIntakeSettings: jest.Mock }>('../../../api/sources/notificationIntake');
    openIntakeSettings.mockClear();
    await setup(true, { smsConsentAt: '2026-12-24T00:00:00.000Z' });
    await fireEvent.press(screen.getByTestId('bank-sms-turn-off'));
    expect(screen.getByText('Turn off Bank SMS?')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('sms-turn-off-confirm'));
    expect(openIntakeSettings).toHaveBeenCalledWith('access');
  });
});

describe('SettingsScreen: charge alert switch (AC11)', () => {
  const on = { smsConsentAt: '2026-12-24T00:00:00.000Z' };

  it('is off by default, and disabled while Bank SMS is off', async () => {
    await setup(true);
    expect(alertRow().props.accessibilityState).toEqual({ checked: false, disabled: true });
    expect(screen.getByText('Available when Bank SMS is on')).toBeTruthy();
  });

  it('asks for the permission when turned on, and stays off if refused', async () => {
    mockAccess.granted = true;
    const store = await setup(true, on);
    expect(alertRow().props.accessibilityState).toEqual({ checked: false, disabled: false });
    await fireEvent.press(alertRow());
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
      'charge-recorded',
      expect.objectContaining({ name: 'Charge alerts', lockscreenVisibility: 2 }),
    );
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalled();
    expect(store.getState().settings.chargeAlertsEnabled).toBe(false);
    expect(screen.getByTestId('charge-alert-refused')).toBeTruthy();
    expect(mockSetMany).not.toHaveBeenCalledWith({ chargeAlertsEnabled: true });
  });

  it("doesn't ask again when Android won't show the prompt", async () => {
    mockAccess.granted = true;
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: false, canAskAgain: false } as never);
    jest.mocked(Notifications.requestPermissionsAsync).mockClear();
    await setup(true, on);
    await fireEvent.press(alertRow());
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(screen.getByTestId('charge-alert-refused')).toBeTruthy();
  });

  it('saves on when the permission is allowed, and off again', async () => {
    mockAccess.granted = true;
    jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({ granted: true, canAskAgain: true } as never);
    const store = await setup(true, on);
    await fireEvent.press(alertRow());
    expect(mockSetMany).toHaveBeenCalledWith({ chargeAlertsEnabled: true });
    expect(store.getState().settings.chargeAlertsEnabled).toBe(true);
    expect(screen.getByText(SNACKBAR.alertsOn)).toBeTruthy();
    await fireEvent.press(alertRow());
    expect(mockSetMany).toHaveBeenCalledWith({ chargeAlertsEnabled: false });
    expect(screen.getByText(SNACKBAR.alertsOff)).toBeTruthy();
  });

  it('turns itself off with a note when notifications were blocked in phone settings', async () => {
    mockAccess.granted = true;
    const store = await setup(true, { ...on, chargeAlertsEnabled: true });
    expect(mockSetMany).toHaveBeenCalledWith({ chargeAlertsEnabled: false });
    expect(store.getState().settings.chargeAlertsEnabled).toBe(false);
    expect(screen.getByTestId('charge-alert-stopped')).toBeTruthy();
  });
});

describe('SettingsScreen: Reminders (Insights AC11)', () => {
  it('shows the defaults: 3 days before, 60 days before, 9:00', async () => {
    await setup(true);
    expect(screen.getByTestId('reminders-renewal-row').props.accessibilityLabel).toMatch(/Before renewals, 3 days before/);
    expect(screen.getByTestId('reminders-expiry-row').props.accessibilityLabel).toMatch(/Card expiry, 60 days before/);
    expect(screen.getByTestId('reminders-time-row').props.accessibilityLabel).toMatch(/Reminder time, 9:00/);
  });

  it('saves a new renewal default from the sheet', async () => {
    const store = await setup(true);
    await fireEvent.press(screen.getByTestId('reminders-renewal-row'));
    await fireEvent.press(screen.getByTestId('reminders-renewal-sheet-option-7'));
    expect(mockSetMany).toHaveBeenCalledWith({ renewalLeadDays: 7 });
    expect(store.getState().settings.renewalLeadDays).toBe(7);
  });

  it('turning a default back on from Off asks for notifications', async () => {
    jest.mocked(Notifications.requestPermissionsAsync).mockClear();
    await setup(true, { expiryLeadDays: 0 });
    await fireEvent.press(screen.getByTestId('reminders-expiry-row'));
    await fireEvent.press(screen.getByTestId('reminders-expiry-sheet-option-30'));
    expect(mockSetMany).toHaveBeenCalledWith({ expiryLeadDays: 30 });
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalled();
  });

  it('picks the reminder time with the system dialog', async () => {
    jest.mocked(DateTimePickerAndroid.open).mockImplementationOnce((params) => {
      params.onChange?.({ type: 'set', nativeEvent: { timestamp: 0, utcOffset: 0 } }, new Date(2027, 0, 1, 20, 15));
    });
    await setup(true);
    await fireEvent.press(screen.getByTestId('reminders-time-row'));
    expect(DateTimePickerAndroid.open).toHaveBeenCalledWith(expect.objectContaining({ mode: 'time' }));
    expect(mockSetMany).toHaveBeenCalledWith({ reminderTime: '20:15' });
  });

  it('offers "Allow notifications" until they are allowed', async () => {
    await setup(true);
    expect(await screen.findByTestId('reminders-allow')).toBeTruthy();
  });
});


describe('SettingsScreen: after Turn off (Bank SMS)', () => {
  const turnOff = async () => {
    await fireEvent.press(screen.getByTestId('bank-sms-turn-off'));
    await fireEvent.press(screen.getByTestId('sms-turn-off-confirm'));
  };

  it('says Bank SMS is off once the user comes back with access turned off', async () => {
    mockAccess.granted = true;
    const store = await setup(true, { smsConsentAt: '2026-12-24T00:00:00.000Z' });
    await turnOff();
    expect(store.getState().settings.smsConsentAt).toBe('');
    mockAccess.granted = false;
    await act(async () => emitAppState('active'));
    expect(await screen.findByText(SNACKBAR.off)).toBeTruthy();
  });

  it('says nothing when access is still on, or when no turn-off is waiting', async () => {
    mockAccess.granted = true;
    await setup(true, { smsConsentAt: '2026-12-24T00:00:00.000Z' });
    await act(async () => emitAppState('active'));
    await turnOff();
    await act(async () => emitAppState('background'));
    await act(async () => emitAppState('active'));
    expect(screen.queryByText(SNACKBAR.off)).toBeNull();
  });

  it('says so when the notification-access page cannot open', async () => {
    mockAccess.granted = true;
    mockAccess.opens = false;
    await setup(true, { smsConsentAt: '2026-12-24T00:00:00.000Z' });
    await turnOff();
    expect(await screen.findByText(SNACKBAR.couldNotOpen)).toBeTruthy();
  });
});

describe('SettingsScreen: failures and links', () => {
  it('says so when App lock cannot be saved', async () => {
    jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: true } as never);
    mockSetMany.mockRejectedValueOnce(new Error('locked'));
    await setup(false);
    await fireEvent.press(lockRow());
    expect(await screen.findByText("Couldn't save the setting. Please try again.")).toBeTruthy();
  });

  it('shows the no-lock note when the phone has no screen lock any more, with a link to set one', async () => {
    jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: false, error: 'not_enrolled' } as never);
    jest.mocked(LocalAuthentication.getEnrolledLevelAsync).mockResolvedValueOnce(LocalAuthentication.SecurityLevel.NONE);
    const sendIntent = jest.spyOn(Linking, 'sendIntent').mockResolvedValue(undefined);
    try {
      await setup(false);
      await fireEvent.press(lockRow());
      expect(await screen.findByTestId('no-lock-note')).toBeTruthy();
      await fireEvent.press(screen.getByText('Open phone settings'));
      expect(sendIntent).toHaveBeenCalledWith('android.settings.SECURITY_SETTINGS');
    } finally {
      sendIntent.mockRestore();
    }
  });

  it('says so when charge alerts cannot be turned off', async () => {
    mockAccess.granted = true;
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: true, canAskAgain: true } as never);
    const store = await setup(true, { smsConsentAt: '2026-12-24T00:00:00.000Z', chargeAlertsEnabled: true });
    expect(alertRow().props.accessibilityState).toEqual({ checked: true, disabled: false });
    mockSetMany.mockRejectedValueOnce(new Error('locked'));
    await fireEvent.press(alertRow());
    expect(await screen.findByText(SNACKBAR.saveFailed)).toBeTruthy();
    expect(store.getState().settings.chargeAlertsEnabled).toBe(true);
  });

  it('opens Privacy and About', async () => {
    await setup(true);
    await fireEvent.press(screen.getByTestId('privacy-row'));
    await fireEvent.press(screen.getByTestId('about-row'));
    expect(mockNavigate.mock.calls).toEqual([['Privacy'], ['About']]);
  });
});
