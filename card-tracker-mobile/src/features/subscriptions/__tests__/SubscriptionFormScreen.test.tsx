import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { Provider } from 'react-redux';

import { addCard, createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';
import { renderWithProviders } from '../../../../test/renderWithProviders';
import type { Repositories } from '../../../api/db';
import { DEFAULT_SETTINGS } from '../../../api/db/settingsRepository';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { createAppStore } from '../../../store';
import type { Card } from '../../cards/types';
import { SubscriptionFormScreen } from '../screens/SubscriptionFormScreen';
import type { SubscriptionInput } from '../types';

// Add by hand and edit a subscription (5.8) through the real ledger. Made-up services and cards only.
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockDispatch = jest.fn();
let mockParams: object = { mode: 'add' };
const mockPrevent: { enabled: boolean; onRemove?: (e: { data: { action: object } }) => void } = { enabled: false };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, dispatch: mockDispatch }),
  useRoute: () => ({ key: 'r', name: 'SubscriptionForm', params: mockParams }),
  usePreventRemove: (enabled: boolean, onRemove: (e: { data: { action: object } }) => void) => {
    mockPrevent.enabled = enabled;
    mockPrevent.onRemove = onRemove;
  },
}));
let mockRepos: () => Promise<Repositories>;
jest.mock('../../../api/db', () => ({
  ...jest.requireActual('../../../api/db'),
  getRepositories: () => mockRepos(),
  getExistingRepositories: async () => null,
}));

const card = (id: string, nickname: string, last4: string): Card => ({
  id,
  nickname,
  brand: 'visa',
  type: 'credit',
  bank: null,
  first4: null,
  last4,
  expMonth: 8,
  expYear: 2030,
  colorId: 'ocean',
  createdAt: 't',
  updatedAt: 't',
});
const CARDS = [card('visa', 'Everyday Visa', '1234'), card('travel', 'Travel Card', '9876')];

const streamly: SubscriptionInput = {
  cardId: 'visa',
  serviceName: 'Streamly',
  amountMinor: 29900,
  currency: 'PHP',
  cycle: 'monthly',
  nextChargeDate: '2099-01-20',
  manageUrl: null,
  status: 'active',
};

let t: LedgerDb;

beforeEach(async () => {
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  mockDispatch.mockClear();
  mockPrevent.enabled = false;
  t = await createLedgerDb();
  mockRepos = async () => t.repos;
  await addCard(t.db, { id: 'visa', nickname: 'Everyday Visa', last4: '1234' });
  await addCard(t.db, { id: 'travel', nickname: 'Travel Card', last4: '9876' });
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: true, canAskAgain: true } as never);
  jest.mocked(Notifications.getNotificationChannelAsync).mockResolvedValue({ id: 'reminders', importance: 3 } as never);
});
afterEach(() => t.db.close());

async function render(params: object, settings: Partial<typeof DEFAULT_SETTINGS> = {}) {
  mockParams = params;
  const store = createAppStore(
    {
      cards: { items: CARDS, status: 'ready' },
      settings: {
        ...DEFAULT_SETTINGS,
        onboardingDone: true,
        reminderPermissionAskedAt: '2026-01-01T00:00:00.000Z',
        status: 'ready',
        ...settings,
      } as never,
    },
    { reminders: false },
  );
  await renderWithProviders(
    <Provider store={store}>
      <SnackbarProvider>
        <SubscriptionFormScreen />
      </SnackbarProvider>
    </Provider>,
  );
  return store;
}

describe('SubscriptionFormScreen: add (AC14)', () => {
  it('saves a new subscription on the card it was opened for, and closes', async () => {
    const store = await render({ mode: 'add', cardId: 'travel' });
    await fireEvent.changeText(await screen.findByTestId('input-service-name'), 'Cloud Box');
    await fireEvent.changeText(screen.getByTestId('input-amount'), '99');
    await fireEvent.press(screen.getByTestId('subscription-form-save'));
    await waitFor(() => expect(mockGoBack).toHaveBeenCalled());
    const saved = await t.repos.subscriptions.list();
    expect(saved).toEqual([expect.objectContaining({ serviceName: 'Cloud Box', amountMinor: 9900, cardId: 'travel', origin: 'manual' })]);
    expect(store.getState().ledger.version).toBeGreaterThan(0);
    expect(await screen.findByText('Cloud Box added.')).toBeTruthy();
  });

  it('starts from a receipt prefill with its banner', async () => {
    await render({ mode: 'add', prefill: { serviceName: 'Streamly', amountMinor: 29900, currency: 'PHP' } });
    expect(await screen.findByTestId('prefill-banner')).toBeTruthy();
    expect(screen.getByTestId('input-service-name').props.value).toBe('Streamly');
  });

  it('shows the save error and stays open when saving fails', async () => {
    await render({ mode: 'add' });
    await fireEvent.changeText(await screen.findByTestId('input-service-name'), 'Cloud Box');
    await fireEvent.changeText(screen.getByTestId('input-amount'), '99');
    mockRepos = async () => {
      throw new Error('locked');
    };
    await fireEvent.press(screen.getByTestId('subscription-form-save-header'));
    expect(await screen.findByTestId('subscription-save-error')).toBeTruthy();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('asks before discarding typed changes, and keeps editing or discards', async () => {
    await render({ mode: 'add' });
    expect(mockPrevent.enabled).toBe(false);
    await fireEvent.changeText(await screen.findByTestId('input-service-name'), 'Cloud Box');
    expect(mockPrevent.enabled).toBe(true);
    const action = { type: 'GO_BACK' };
    await act(async () => mockPrevent.onRemove?.({ data: { action } }));
    expect(screen.getByText("This subscription won't be saved.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId('subscription-discard-keep'));
    expect(mockDispatch).not.toHaveBeenCalled();
    await act(async () => mockPrevent.onRemove?.({ data: { action } }));
    await fireEvent.press(screen.getByTestId('subscription-discard-confirm'));
    expect(mockDispatch).toHaveBeenCalledWith(action);
  });

  it('Cancel goes back, and Add a card opens the card form', async () => {
    await render({ mode: 'add' });
    await fireEvent.press(await screen.findByTestId('subscription-form-cancel'));
    expect(mockGoBack).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('select-card'));
    await fireEvent.press(screen.getByTestId('select-card-picker-add'));
    expect(mockNavigate).toHaveBeenCalledWith('CardForm', { mode: 'add' });
  });

  it('closes when the form data cannot be read', async () => {
    mockRepos = async () => {
      throw new Error('locked');
    };
    await render({ mode: 'add' });
    await waitFor(() => expect(mockGoBack).toHaveBeenCalled());
  });
});

describe('SubscriptionFormScreen: edit (AC13, AC24)', () => {
  it('saves changes, a new card, a status and a reminder, and asks for notifications for the raised reminder', async () => {
    const sub = await t.repos.subscriptions.create(streamly, { origin: 'manual', serviceKey: 'm:streamly' });
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: false, canAskAgain: true } as never);
    jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({ granted: true, canAskAgain: true } as never);
    await render({ mode: 'edit', subscriptionId: sub.id });
    await fireEvent.press(await screen.findByTestId('segment-cycle-yearly'));
    await fireEvent.press(screen.getByTestId('select-card'));
    await fireEvent.press(screen.getByTestId('select-card-picker-card-travel'));
    await fireEvent.press(screen.getByTestId('select-reminder'));
    await fireEvent.press(screen.getByTestId('select-reminder-option-7'));
    await fireEvent.press(screen.getByTestId('subscription-form-save'));
    await waitFor(() => expect(mockGoBack).toHaveBeenCalled());
    expect(await t.repos.subscriptions.get(sub.id)).toMatchObject({ cycle: 'yearly', cardId: 'travel', reminderLeadDays: 7 });
    expect(await t.repos.assignments.get('m:streamly')).toBe('travel');
    expect(await screen.findByText('Changes saved.')).toBeTruthy();
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalled();
  });

  it('sets and clears the next charge date with the system picker', async () => {
    const sub = await t.repos.subscriptions.create(streamly, { origin: 'manual', serviceKey: 'm:streamly' });
    jest.mocked(DateTimePickerAndroid.open).mockImplementationOnce(({ onChange }) =>
      onChange?.({ type: 'set', nativeEvent: { timestamp: 0, utcOffset: 0 } }, new Date(2099, 1, 3)),
    );
    await render({ mode: 'edit', subscriptionId: sub.id });
    await fireEvent.press(await screen.findByTestId('input-next-charge'));
    await waitFor(() => expect(screen.getByTestId('input-next-charge').props.accessibilityLabel).toMatch(/2099/));
    jest.mocked(DateTimePickerAndroid.open).mockImplementationOnce(({ onChange }) =>
      onChange?.({ type: 'dismissed', nativeEvent: { timestamp: 0, utcOffset: 0 } }, undefined),
    );
    await fireEvent.press(screen.getByTestId('input-next-charge'));
    await fireEvent.press(screen.getByTestId('input-next-charge-clear'));
    expect(screen.getByTestId('reminder-helper')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('subscription-form-save'));
    await waitFor(() => expect(mockGoBack).toHaveBeenCalled());
    expect((await t.repos.subscriptions.get(sub.id))?.nextChargeDate).toBeNull();
  });

  it('warns about a date that has passed, and explains a cancelled status', async () => {
    const sub = await t.repos.subscriptions.create({ ...streamly, nextChargeDate: '2020-01-20' }, { origin: 'manual', serviceKey: 'm:streamly' });
    await render({ mode: 'edit', subscriptionId: sub.id });
    expect(await screen.findByText('This date has passed.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('segment-status-cancelled'));
    expect(screen.getByText("Cancelled subscriptions aren't counted in your monthly total.")).toBeTruthy();
  });

  it('moves focus to the first invalid field on Save', async () => {
    const sub = await t.repos.subscriptions.create(streamly, { origin: 'manual', serviceKey: 'm:streamly' });
    await render({ mode: 'edit', subscriptionId: sub.id });
    await fireEvent.changeText(await screen.findByTestId('input-amount'), 'abc');
    await fireEvent.changeText(screen.getByTestId('input-manage-url'), 'https://streamly.example.com');
    expect(screen.getByText('Opens streamly.example.com')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('subscription-form-save'));
    expect(screen.getByText('Use numbers only, for example 1,299.00.')).toBeTruthy();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('deletes after confirming, naming how many charges stay', async () => {
    const sub = await t.repos.subscriptions.create(streamly, { origin: 'manual', serviceKey: 'm:streamly' });
    await t.repos.charges.insert({
      cardId: 'visa',
      subscriptionId: sub.id,
      merchant: 'Streamly',
      serviceKey: 'm:streamly',
      amountMinor: 29900,
      currency: 'PHP',
      chargedAt: '2026-12-20',
      cardBrand: null,
      cardFirst4: null,
      cardLast4: null,
      sources: ['shared-text'],
    });
    await render({ mode: 'edit', subscriptionId: sub.id });
    await fireEvent.press(await screen.findByTestId('subscription-delete'));
    expect(screen.getByText(/Its 1 charge stays on Everyday Visa as one-time charges/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('subscription-delete-cancel'));
    await fireEvent.press(screen.getByTestId('subscription-delete'));
    await fireEvent.press(screen.getByTestId('subscription-delete-confirm'));
    await waitFor(() => expect(mockGoBack).toHaveBeenCalled());
    expect(await t.repos.subscriptions.get(sub.id)).toBeNull();
    expect(await screen.findByText('Subscription deleted.')).toBeTruthy();
  });

  it('shows the save error when deleting fails', async () => {
    const sub = await t.repos.subscriptions.create({ ...streamly, cardId: null }, { origin: 'manual', serviceKey: 'm:streamly' });
    await render({ mode: 'edit', subscriptionId: sub.id });
    await fireEvent.press(await screen.findByTestId('subscription-delete'));
    expect(screen.getByText(/will be removed from this phone/)).toBeTruthy();
    mockRepos = async () => {
      throw new Error('locked');
    };
    await fireEvent.press(screen.getByTestId('subscription-delete-confirm'));
    expect(await screen.findByTestId('subscription-save-error')).toBeTruthy();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('closes when the subscription no longer exists', async () => {
    await render({ mode: 'edit', subscriptionId: 'missing' });
    await waitFor(() => expect(mockGoBack).toHaveBeenCalled());
  });

  it('asks before discarding an edit', async () => {
    const sub = await t.repos.subscriptions.create(streamly, { origin: 'manual', serviceKey: 'm:streamly' });
    await render({ mode: 'edit', subscriptionId: sub.id });
    await fireEvent.changeText(await screen.findByTestId('input-service-name'), 'Streamly Plus');
    await act(async () => mockPrevent.onRemove?.({ data: { action: { type: 'GO_BACK' } } }));
    expect(screen.getByText("Your changes to this subscription won't be saved.")).toBeTruthy();
  });
});
