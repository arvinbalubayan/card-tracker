import { fireEvent, screen } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { Provider } from 'react-redux';

import { renderWithProviders } from '../../../../test/renderWithProviders';
import { resetAppData } from '../../../api/db/resetAppData';
import { createAppStore } from '../../../store';
import type { Card } from '../../cards/types';
import { RESET_COPY, ResetAppDataDialog } from '../ResetAppDataDialog';
import { DEFAULT_SETTINGS } from '../../../api/db/settingsRepository';
import { deleteChargeChannel, dismissChargeAlert } from '../../../api/notifications/chargeAlerts';
import { openIntakeSettings } from '../../../api/sources/notificationIntake';
import { pauseSmsIntake, resumeSmsIntake } from '../../smsAccess/smsIntake';

jest.mock('../../../api/db/resetAppData', () => ({ resetAppData: jest.fn(async () => undefined) }));
jest.mock('../../../api/db', () => ({
  DEFAULT_SETTINGS: { onboardingDone: false, appLockEnabled: true, smsConsentAt: '', smsBannerDismissed: false, chargeAlertsEnabled: false },
  getRepositories: async () => ({
    settings: { getAll: async () => ({ onboardingDone: false, appLockEnabled: true }) },
  }),
}));

const mockAccess = { granted: false };
jest.mock('../../../api/sources/notificationIntake', () => ({
  isBankSmsSupported: () => true,
  isNotificationAccessGranted: () => mockAccess.granted,
  openIntakeSettings: jest.fn(() => true),
}));
jest.mock('../../smsAccess/smsIntake', () => ({
  pauseSmsIntake: jest.fn(async () => undefined),
  resumeSmsIntake: jest.fn(),
}));
jest.mock('../../../api/notifications/chargeAlerts', () => ({
  dismissChargeAlert: jest.fn(async () => undefined),
  deleteChargeChannel: jest.fn(async () => undefined),
}));

const card: Card = {
  id: 'c1',
  nickname: 'Everyday',
  brand: 'visa',
  type: 'credit',
  bank: null,
  first4: null,
  last4: '1234',
  expMonth: 8,
  expYear: 2030,
  colorId: 'midnight',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

beforeEach(() => {
  mockAccess.granted = false;
  jest.mocked(pauseSmsIntake).mockClear();
  jest.mocked(resumeSmsIntake).mockClear();
  jest.mocked(resetAppData).mockReset();
  jest.mocked(resetAppData).mockResolvedValue(undefined);
});

async function setup() {
  const store = createAppStore({
    cards: { items: [card], status: 'ready' },
    settings: { ...DEFAULT_SETTINGS, onboardingDone: true, appLockEnabled: true, lockAvailable: true, status: 'ready' },
  });
  const onClose = jest.fn();
  await renderWithProviders(
    <Provider store={store}>
      <ResetAppDataDialog visible onClose={onClose} />
    </Provider>,
  );
  return { store, onClose };
}

const confirmDisabled = () => screen.getByTestId('reset-confirm').props.accessibilityState.disabled as boolean;

describe('Reset app data dialog (AC4, AC5)', () => {
  it('shows the fixed copy', async () => {
    await setup();
    expect(screen.getByText('Reset Card Tracker?')).toBeTruthy();
    expect(
      screen.getByText(
        "This deletes all cards, subscriptions, charges and settings stored in Card Tracker on this phone, and cancels all its reminders. This can't be undone.",
      ),
    ).toBeTruthy();
    expect(screen.getByText('Delete everything')).toBeTruthy();
    expect(RESET_COPY.confirm).toBe('Delete everything');
  });

  it('enables "Delete everything" only when RESET is typed exactly (case-sensitive)', async () => {
    await setup();
    expect(confirmDisabled()).toBe(true);
    for (const text of ['reset', 'Reset', 'RESE', 'RESET ', ' RESET']) {
      await fireEvent.changeText(screen.getByTestId('reset-confirm-input'), text);
      expect(confirmDisabled()).toBe(true);
    }
    await fireEvent.press(screen.getByTestId('reset-confirm'));
    expect(resetAppData).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('reset-confirm-input'), 'RESET');
    expect(confirmDisabled()).toBe(false);
  });

  it('Cancel leaves everything untouched', async () => {
    const { store, onClose } = await setup();
    await fireEvent.changeText(screen.getByTestId('reset-confirm-input'), 'RESET');
    await fireEvent.press(screen.getByTestId('reset-cancel'));
    expect(onClose).toHaveBeenCalled();
    expect(resetAppData).not.toHaveBeenCalled();
    expect(store.getState().cards.items).toHaveLength(1);
    expect(store.getState().settings.onboardingDone).toBe(true);
  });

  it('confirming deletes the data, clears in-memory state and starts again at onboarding', async () => {
    const { store } = await setup();
    await fireEvent.changeText(screen.getByTestId('reset-confirm-input'), 'RESET');
    await fireEvent.press(screen.getByTestId('reset-confirm'));
    expect(resetAppData).toHaveBeenCalledTimes(1);
    expect(store.getState().cards).toEqual({ items: [], status: 'idle' });
    expect(store.getState().settings.onboardingDone).toBe(false);
    expect(store.getState().settings.status).toBe('ready');
  });

  it('keeps the data and says so when the reset fails', async () => {
    jest.mocked(resetAppData).mockRejectedValueOnce(new Error('busy'));
    const { store } = await setup();
    await fireEvent.changeText(screen.getByTestId('reset-confirm-input'), 'RESET');
    await fireEvent.press(screen.getByTestId('reset-confirm'));
    expect(screen.getByText(RESET_COPY.failed)).toBeTruthy();
    expect(store.getState().cards.items).toHaveLength(1);
  });
});

describe('Reset app data and Bank SMS (AC12, AC15)', () => {
  it('says notification access stays on, with a way to remove it', async () => {
    mockAccess.granted = true;
    await setup();
    expect(screen.getByTestId('reset-sms-note')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('reset-open-access-settings'));
    expect(openIntakeSettings).toHaveBeenCalledWith('access');
  });

  it('has no note while access is off', async () => {
    await setup();
    expect(screen.queryByTestId('reset-sms-note')).toBeNull();
  });

  it('pauses recording before deleting, clears the alert, and resumes after', async () => {
    const order: string[] = [];
    jest.mocked(pauseSmsIntake).mockImplementationOnce(async () => {
      order.push('pause');
    });
    jest.mocked(resetAppData).mockImplementationOnce(async () => {
      order.push('reset');
    });
    jest.mocked(resumeSmsIntake).mockImplementationOnce(() => {
      order.push('resume');
    });
    await setup();
    await fireEvent.changeText(screen.getByTestId('reset-confirm-input'), 'RESET');
    await fireEvent.press(screen.getByTestId('reset-confirm'));
    expect(order).toEqual(['pause', 'reset', 'resume']);
    expect(dismissChargeAlert).toHaveBeenCalled();
  });

  it('deletes the "Charge alerts" notification channel (security review AC20)', async () => {
    jest.mocked(deleteChargeChannel).mockClear();
    await setup();
    await fireEvent.changeText(screen.getByTestId('reset-confirm-input'), 'RESET');
    await fireEvent.press(screen.getByTestId('reset-confirm'));
    expect(deleteChargeChannel).toHaveBeenCalledTimes(1);
  });

  it('still finishes the reset when the channel cannot be deleted', async () => {
    jest.mocked(deleteChargeChannel).mockRejectedValueOnce(new Error('busy'));
    await setup();
    await fireEvent.changeText(screen.getByTestId('reset-confirm-input'), 'RESET');
    await fireEvent.press(screen.getByTestId('reset-confirm'));
    expect(resumeSmsIntake).toHaveBeenCalled();
    expect(screen.queryByText(RESET_COPY.failed)).toBeNull();
  });

  it('resumes recording even when the reset fails', async () => {
    jest.mocked(resetAppData).mockRejectedValueOnce(new Error('busy'));
    await setup();
    await fireEvent.changeText(screen.getByTestId('reset-confirm-input'), 'RESET');
    await fireEvent.press(screen.getByTestId('reset-confirm'));
    expect(resumeSmsIntake).toHaveBeenCalledTimes(1);
  });

  it('cancels every reminder and deletes the "Reminders" channel before deleting the data (Insights AC13)', async () => {
    const order: string[] = [];
    jest.mocked(Notifications.cancelAllScheduledNotificationsAsync).mockImplementationOnce(async () => {
      order.push('cancel');
    });
    jest.mocked(Notifications.deleteNotificationChannelAsync).mockImplementation(async (id: string) => {
      order.push(`delete ${id}`);
    });
    jest.mocked(resetAppData).mockImplementationOnce(async () => {
      order.push('reset');
    });
    await setup();
    await fireEvent.changeText(screen.getByTestId('reset-confirm-input'), 'RESET');
    await fireEvent.press(screen.getByTestId('reset-confirm'));
    expect(order.indexOf('cancel')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('delete reminders')).toBeGreaterThan(order.indexOf('cancel'));
    expect(order.indexOf('reset')).toBeGreaterThan(order.indexOf('delete reminders'));
  });
});

