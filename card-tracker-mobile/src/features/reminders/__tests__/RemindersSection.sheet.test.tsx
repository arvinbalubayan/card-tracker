import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { renderWithProviders } from '../../../../test/renderWithProviders';
import { DEFAULT_SETTINGS } from '../../../api/db/settingsRepository';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { createAppStore } from '../../../store';
import { RemindersSection } from '../components/RemindersSection';

// The iOS presentation of the reminder time: a spinner in a sheet (the Android preset never picks it).
jest.mock('../../../utils/platform', () => ({
  ...jest.requireActual<object>('../../../utils/platform'),
  timePickerPresentation: 'sheet',
}));
jest.mock('@react-native-community/datetimepicker', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const Picker = (props: object) => createElement(View, { ...props, testID: 'time-picker' });
  return { __esModule: true, default: Picker, DateTimePickerAndroid: { open: jest.fn(), dismiss: jest.fn() } };
});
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

describe('RemindersSection time in a sheet (iOS)', () => {
  it('opens the spinner on the saved time and saves each new time', async () => {
    const store = createAppStore(
      { settings: { ...DEFAULT_SETTINGS, onboardingDone: true, status: 'ready', reminderTime: '08:15' } as never },
      { reminders: false },
    );
    await renderWithProviders(
      <Provider store={store}>
        <SnackbarProvider>
          <RemindersSection permission="allowed" onPermissionChanged={jest.fn()} />
        </SnackbarProvider>
      </Provider>,
    );
    await fireEvent.press(screen.getByTestId('reminders-time-row'));
    const picker = screen.getByTestId('time-picker');
    const shown = picker.props.value as Date;
    expect([shown.getHours(), shown.getMinutes()]).toEqual([8, 15]);
    await act(async () => picker.props.onChange({}, undefined));
    expect(mockSetMany).not.toHaveBeenCalled();
    await act(async () => picker.props.onChange({}, new Date(2026, 0, 1, 6, 5)));
    await waitFor(() => expect(mockSetMany).toHaveBeenCalledWith(expect.objectContaining({ reminderTime: '06:05' })));
    await fireEvent.press(screen.getByText('Done'));
    expect(screen.queryByTestId('time-picker')).toBeNull();
  });
});
