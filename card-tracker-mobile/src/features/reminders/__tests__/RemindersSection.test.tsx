import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { Linking } from 'react-native';
import { Provider } from 'react-redux';

import { renderWithProviders } from '../../../../test/renderWithProviders';
import { DEFAULT_SETTINGS, type AppSettings } from '../../../api/db/settingsRepository';
import { openIntakeSettings } from '../../../api/sources/notificationIntake';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { createAppStore } from '../../../store';
import { RemindersSection } from '../components/RemindersSection';
import { SETTINGS } from '../copy';
import type { ReminderPermissionState } from '../permission';

// Settings → Reminders (Insights 5.6, AC10, AC11): each change saves; turning one on asks (F7).
const mockSetMany = jest.fn(async (): Promise<void> => undefined);
jest.mock('../../../api/db', () => ({
  ...jest.requireActual('../../../api/db'),
  getRepositories: async () => ({ settings: { setMany: mockSetMany } }),
  getExistingRepositories: async () => null,
}));
jest.mock('../../../api/sources/notificationIntake', () => ({
  isBankSmsSupported: () => true,
  isNotificationAccessGranted: () => false,
  openIntakeSettings: jest.fn(() => true),
}));
jest.mock('expo-application', () => ({ applicationId: 'com.cardtracker.mobile' }));

const onPermissionChanged = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  mockSetMany.mockReset().mockResolvedValue(undefined);
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: false, canAskAgain: true } as never);
  jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({ granted: true, canAskAgain: true } as never);
});

async function render(permission: ReminderPermissionState, settings: Partial<AppSettings> = {}) {
  const store = createAppStore(
    { settings: { ...DEFAULT_SETTINGS, onboardingDone: true, status: 'ready', ...settings } as never },
    { reminders: false },
  );
  await renderWithProviders(
    <Provider store={store}>
      <SnackbarProvider>
        <RemindersSection permission={permission} onPermissionChanged={onPermissionChanged} />
      </SnackbarProvider>
    </Provider>,
  );
  return store;
}

describe('RemindersSection', () => {
  it('says it is still checking', async () => {
    await render('checking');
    expect(screen.getByTestId('reminders-permission-row').props.accessibilityLabel).toBe(`${SETTINGS.notificationsLabel}, checking`);
  });

  it('turning renewals on from Off asks for notifications, then reports back', async () => {
    const store = await render('notAsked', { renewalLeadDays: 0 });
    await fireEvent.press(screen.getByTestId('reminders-renewal-row'));
    await fireEvent.press(screen.getByTestId('reminders-renewal-sheet-option-7'));
    await waitFor(() => expect(onPermissionChanged).toHaveBeenCalled());
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalled();
    expect(store.getState().settings.renewalLeadDays).toBe(7);
  });

  it('does not ask when notifications are already allowed, or for the same value', async () => {
    await render('allowed', { renewalLeadDays: 0, expiryLeadDays: 0 });
    expect(screen.getByText(SETTINGS.expirySubOff)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('reminders-expiry-row'));
    await fireEvent.press(screen.getByTestId('reminders-expiry-sheet-option-0'));
    expect(mockSetMany).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('reminders-expiry-row'));
    await fireEvent.press(screen.getByTestId('reminders-expiry-sheet-option-30'));
    await waitFor(() => expect(mockSetMany).toHaveBeenCalledWith({ expiryLeadDays: 30 }));
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('reminders-renewal-row'));
    await fireEvent.press(screen.getByTestId('reminders-renewal-sheet-option-0'));
    expect(mockSetMany).toHaveBeenCalledTimes(1);
  });

  it('says when a change cannot be saved, and does not ask', async () => {
    mockSetMany.mockRejectedValueOnce(new Error('locked'));
    await render('notAsked', { renewalLeadDays: 0 });
    await fireEvent.press(screen.getByTestId('reminders-renewal-row'));
    await fireEvent.press(screen.getByTestId('reminders-renewal-sheet-option-3'));
    expect(await screen.findByText(SETTINGS.saveFailed)).toBeTruthy();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('keeps the time when the dialog is dismissed or the same time is picked', async () => {
    await render('allowed', { reminderTime: '09:00' });
    jest.mocked(DateTimePickerAndroid.open).mockImplementationOnce(({ onChange }) =>
      onChange?.({ type: 'dismissed', nativeEvent: { timestamp: 0, utcOffset: 0 } }, undefined),
    );
    await fireEvent.press(screen.getByTestId('reminders-time-row'));
    jest.mocked(DateTimePickerAndroid.open).mockImplementationOnce(({ onChange }) =>
      onChange?.({ type: 'set', nativeEvent: { timestamp: 0, utcOffset: 0 } }, new Date(2026, 0, 1, 9, 0)),
    );
    await fireEvent.press(screen.getByTestId('reminders-time-row'));
    expect(mockSetMany).not.toHaveBeenCalled();
  });

  it('"Allow notifications" asks, and reports back even when the ask fails', async () => {
    await render('notAsked');
    await fireEvent.press(screen.getByTestId('reminders-allow'));
    await waitFor(() => expect(onPermissionChanged).toHaveBeenCalledTimes(1));
    jest.mocked(Notifications.getPermissionsAsync).mockRejectedValueOnce(new Error('unavailable'));
    await fireEvent.press(screen.getByTestId('reminders-allow'));
    await waitFor(() => expect(onPermissionChanged).toHaveBeenCalledTimes(2));
  });

  it('blocked: explains and opens the app’s notification settings', async () => {
    await render('blocked');
    expect(screen.getByTestId('reminders-blocked')).toBeTruthy();
    expect(screen.getByTestId('reminders-permission-row').props.accessibilityLabel).toContain(SETTINGS.blockedBanner);
    await fireEvent.press(screen.getByTestId('reminders-open-settings'));
    expect(openIntakeSettings).toHaveBeenCalledWith('appNotifications');
  });

  it('channel off: opens the Reminders channel page, or the app’s settings when that fails', async () => {
    const sendIntent = jest.spyOn(Linking, 'sendIntent').mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('none'));
    await render('channelOff');
    expect(screen.getByTestId('reminders-channelOff')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('reminders-open-settings'));
    await waitFor(() =>
      expect(sendIntent).toHaveBeenCalledWith('android.settings.CHANNEL_NOTIFICATION_SETTINGS', [
        { key: 'android.provider.extra.APP_PACKAGE', value: 'com.cardtracker.mobile' },
        { key: 'android.provider.extra.CHANNEL_ID', value: 'reminders' },
      ]),
    );
    expect(openIntakeSettings).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('reminders-open-settings'));
    await waitFor(() => expect(openIntakeSettings).toHaveBeenCalledWith('appNotifications'));
    sendIntent.mockRestore();
  });
});

describe('RemindersSection reminder time', () => {
  it('saves a new time picked in the dialog', async () => {
    await render('allowed', { reminderTime: '09:00' });
    jest.mocked(DateTimePickerAndroid.open).mockImplementationOnce(({ onChange }) =>
      onChange?.({ type: 'set', nativeEvent: { timestamp: 0, utcOffset: 0 } }, new Date(2026, 0, 1, 7, 30)),
    );
    await fireEvent.press(screen.getByTestId('reminders-time-row'));
    await waitFor(() => expect(mockSetMany).toHaveBeenCalledWith(expect.objectContaining({ reminderTime: '07:30' })));
  });
});
