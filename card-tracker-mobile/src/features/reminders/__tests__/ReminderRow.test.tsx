import { fireEvent, screen } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { Provider } from 'react-redux';

import { renderWithProviders } from '../../../../test/renderWithProviders';
import { DEFAULT_SETTINGS } from '../../../api/db/settingsRepository';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { createAppStore } from '../../../store';
import { setSubscriptionReminder } from '../../subscriptions/ledgerService';
import type { Subscription } from '../../subscriptions/types';
import { OVERRIDE } from '../copy';
import { ReminderRow } from '../components/ReminderRow';
import type { ReminderStatus } from '../useReminderPlan';

// Insights AC12: the subscription's own reminder on its detail screen. Made-up service only.
jest.mock('../../subscriptions/ledgerService', () => ({ setSubscriptionReminder: jest.fn(async () => undefined) }));
jest.mock('../../../api/db', () => ({
  ...jest.requireActual('../../../api/db'),
  getRepositories: async () => ({ settings: { setMany: jest.fn(async () => undefined) } }),
  getExistingRepositories: async () => null,
}));
let mockStatus: ReminderStatus = { kind: 'none' };
jest.mock('../useReminderPlan', () => ({ useReminderStatus: () => mockStatus }));

const subscription: Subscription = {
  id: 'sub-1',
  cardId: 'visa',
  serviceName: 'Streamly',
  serviceKey: 'm:streamly',
  amountMinor: 29900,
  currency: 'PHP',
  cycle: 'monthly',
  nextChargeDate: '2099-01-20',
  manageUrl: null,
  status: 'active',
  origin: 'manual',
  reminderLeadDays: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
} as Subscription;

async function render(sub: Subscription = subscription) {
  const store = createAppStore(
    { settings: { ...DEFAULT_SETTINGS, onboardingDone: true, status: 'ready' } as never },
    { reminders: false },
  );
  await renderWithProviders(
    <Provider store={store}>
      <SnackbarProvider>
        <ReminderRow subscription={sub} />
      </SnackbarProvider>
    </Provider>,
  );
}

beforeEach(() => {
  jest.mocked(Notifications.requestPermissionsAsync).mockClear();
  mockStatus = { kind: 'none' };
  jest.mocked(setSubscriptionReminder).mockClear();
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: true, canAskAgain: true } as never);
  jest.mocked(Notifications.getNotificationChannelAsync).mockResolvedValue({ id: 'reminders', importance: 3 } as never);
});

describe('ReminderRow (AC12)', () => {
  it('shows "Use default (3 days)" and when the next reminder is', async () => {
    mockStatus = {
      kind: 'scheduled',
      reminder: {
        id: 'renewal:sub-1',
        kind: 'renewal',
        targetId: 'sub-1',
        occurrence: 'renewal:sub-1:2099-01-20',
        fireAt: new Date(2099, 0, 17, 9).getTime(),
        title: 'Streamly renews in 3 days',
        body: 'Tap to see the details.',
        data: { id: 'sub-1' },
      },
    };
    await render();
    expect(screen.getByText('Use default (3 days)')).toBeTruthy();
    expect(await screen.findByText(/^Next: /)).toBeTruthy();
  });

  it('saves the picked value and says so', async () => {
    await render();
    await fireEvent.press(screen.getByTestId('reminder-change'));
    await fireEvent.press(screen.getByTestId('reminder-sheet-option-7'));
    expect(setSubscriptionReminder).toHaveBeenCalledWith('sub-1', 7);
    expect(await screen.findByText(OVERRIDE.saved('Streamly', '7 days before'))).toBeTruthy();
  });

  it('says why there is no reminder for a cancelled subscription or one without a date', async () => {
    await render({ ...subscription, status: 'cancelled' });
    expect(screen.getByText(OVERRIDE.detailCancelled)).toBeTruthy();
  });

  it('says a reminder that is due but not yet delivered is due now (R6)', async () => {
    mockStatus = { kind: 'dueNow' };
    await render();
    expect(await screen.findByText(OVERRIDE.detailDueNow)).toBeTruthy();
  });

  it('says when a reminder waits past the limit', async () => {
    mockStatus = { kind: 'deferred' };
    await render();
    expect(await screen.findByText(OVERRIDE.detailDeferred)).toBeTruthy();
  });
});

describe('ReminderRow edge cases', () => {
  it('says there is no reminder without a next charge date', async () => {
    await render({ ...subscription, nextChargeDate: null });
    expect(screen.getByText(OVERRIDE.detailNoDate)).toBeTruthy();
  });

  it('says nothing more when the reminder is off', async () => {
    await render({ ...subscription, reminderLeadDays: 0 });
    expect(screen.getByTestId('reminder-row').props.accessibilityLabel).toMatch(/^Reminder, [^.]+\.$/);
  });

  it('says reminders cannot show when notifications are blocked', async () => {
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: false, canAskAgain: false } as never);
    await render({ ...subscription, reminderLeadDays: 3 });
    expect(await screen.findByText(OVERRIDE.detailBlocked)).toBeTruthy();
  });

  it('picking the current value saves nothing', async () => {
    await render({ ...subscription, reminderLeadDays: 7 });
    await fireEvent.press(screen.getByTestId('reminder-change'));
    await fireEvent.press(screen.getByTestId('reminder-sheet-option-7'));
    expect(setSubscriptionReminder).not.toHaveBeenCalled();
  });

  it('going back to the default says so', async () => {
    await render({ ...subscription, reminderLeadDays: 7 });
    await fireEvent.press(screen.getByTestId('reminder-change'));
    await fireEvent.press(screen.getByTestId('reminder-sheet-option-default'));
    expect(setSubscriptionReminder).toHaveBeenCalledWith('sub-1', null);
    expect(await screen.findByText(OVERRIDE.saved('Streamly', 'Use default (3 days)'))).toBeTruthy();
  });

  it('a failed save says so and asks for nothing', async () => {
    jest.mocked(setSubscriptionReminder).mockRejectedValueOnce(new Error('db'));
    await render();
    await fireEvent.press(screen.getByTestId('reminder-change'));
    await fireEvent.press(screen.getByTestId('reminder-sheet-option-7'));
    expect(await screen.findByText(OVERRIDE.failed)).toBeTruthy();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('picking days asks for notifications when they are not allowed yet', async () => {
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: false, canAskAgain: true } as never);
    jest.mocked(Notifications.requestPermissionsAsync).mockClear();
    await render();
    await fireEvent.press(screen.getByTestId('reminder-change'));
    await fireEvent.press(screen.getByTestId('reminder-sheet-option-7'));
    await screen.findByText(OVERRIDE.saved('Streamly', '7 days before'));
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalled();
  });
});
