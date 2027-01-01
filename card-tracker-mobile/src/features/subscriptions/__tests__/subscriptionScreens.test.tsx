import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { Provider } from 'react-redux';

import { addCard, createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';
import { renderWithProviders } from '../../../../test/renderWithProviders';
import type { Repositories } from '../../../api/db';
import { DEFAULT_SETTINGS } from '../../../api/db/settingsRepository';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { createAppStore } from '../../../store';
import type { Card } from '../../cards/types';
import { EMPTY_BODY_SMS_ON } from '../../smsAccess/copy';
import { ledgerChanged } from '../ledgerSlice';
import { SubscriptionDetailScreen } from '../screens/SubscriptionDetailScreen';
import { EMPTY_BODY, SubscriptionsListScreen } from '../screens/SubscriptionsListScreen';
import type { NewCharge, SubscriptionInput } from '../types';

// The Subscriptions tab (5.1) and a subscription's detail (5.7) on a real in-memory ledger.
// Made-up services and cards only.
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockSetOptions = jest.fn();
let mockParams: object = {};
jest.mock('@react-navigation/native', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, setOptions: mockSetOptions }),
    useRoute: () => ({ key: 'r', name: 'SubscriptionDetail', params: mockParams }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});
let mockRepos: () => Promise<Repositories>;
jest.mock('../../../api/db', () => ({
  ...jest.requireActual('../../../api/db'),
  getRepositories: () => mockRepos(),
  getExistingRepositories: async () => null,
}));
const mockAccess = { granted: false };
jest.mock('../../../api/sources/notificationIntake', () => ({
  isBankSmsSupported: () => true,
  isNotificationAccessGranted: () => mockAccess.granted,
  openIntakeSettings: jest.fn(() => true),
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
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
});
const CARDS = [card('visa', 'Everyday Visa', '1234'), card('travel', 'Travel Card', '9876')];

const streamly: SubscriptionInput = {
  cardId: 'visa',
  serviceName: 'Streamly',
  amountMinor: 29900,
  currency: 'PHP',
  cycle: 'monthly',
  nextChargeDate: '2099-01-20',
  manageUrl: 'https://streamly.example.com/account',
  status: 'active',
};

const charge = (over: Partial<NewCharge> = {}): NewCharge => ({
  cardId: 'visa',
  subscriptionId: null,
  merchant: 'Streamly',
  serviceKey: 'm:streamly',
  amountMinor: 29900,
  currency: 'PHP',
  chargedAt: '2026-12-20',
  cardBrand: null,
  cardFirst4: null,
  cardLast4: null,
  sources: ['shared-text'],
  ...over,
});

let t: LedgerDb;
let store: ReturnType<typeof createAppStore>;

beforeEach(async () => {
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  mockSetOptions.mockClear();
  mockAccess.granted = false;
  t = await createLedgerDb();
  mockRepos = async () => t.repos;
  await addCard(t.db, { id: 'visa', nickname: 'Everyday Visa', last4: '1234' });
  await addCard(t.db, { id: 'travel', nickname: 'Travel Card', last4: '9876' });
});
afterEach(() => t.db.close());

async function render(ui: React.ReactElement, settings: Partial<typeof DEFAULT_SETTINGS> = {}) {
  store = createAppStore(
    {
      cards: { items: CARDS, status: 'ready' },
      settings: { ...DEFAULT_SETTINGS, onboardingDone: true, smsBannerDismissed: true, status: 'ready', ...settings } as never,
    },
    { reminders: false },
  );
  await renderWithProviders(
    <Provider store={store}>
      <SnackbarProvider>{ui}</SnackbarProvider>
    </Provider>,
  );
}

const create = (over: Partial<SubscriptionInput> = {}) =>
  t.repos.subscriptions.create({ ...streamly, ...over }, { origin: 'manual', serviceKey: 'm:streamly' });

describe('SubscriptionsListScreen (5.1)', () => {
  it('shows the empty state, with its paste and add-by-hand buttons', async () => {
    await render(<SubscriptionsListScreen />);
    expect(await screen.findByTestId('subscriptions-empty')).toBeTruthy();
    expect(screen.getByText(EMPTY_BODY)).toBeTruthy();
    expect(screen.queryByTestId('add-subscription-fab')).toBeNull();
    await fireEvent.press(screen.getByTestId('empty-paste'));
    expect(mockNavigate).toHaveBeenCalledWith('PasteReceipt');
    await fireEvent.press(screen.getByTestId('empty-manual'));
    expect(mockNavigate).toHaveBeenCalledWith('SubscriptionForm', { mode: 'add' });
  });

  it('says Bank SMS will fill it when Bank SMS is on', async () => {
    mockAccess.granted = true;
    await render(<SubscriptionsListScreen />, { smsConsentAt: '2026-12-01T00:00:00.000Z' });
    expect(await screen.findByText(EMPTY_BODY_SMS_ON)).toBeTruthy();
  });

  it('shows an error with Try again, which reads again', async () => {
    let fail = true;
    mockRepos = async () => {
      if (fail) throw new Error('locked');
      return t.repos;
    };
    await render(<SubscriptionsListScreen />);
    expect(await screen.findByTestId('subscriptions-error')).toBeTruthy();
    fail = false;
    await fireEvent.press(screen.getByTestId('subscriptions-retry'));
    expect(await screen.findByTestId('subscriptions-empty')).toBeTruthy();
  });

  it('lists active subscriptions with totals, hides cancelled ones behind a toggle, and opens the detail', async () => {
    const active = await create();
    const other = await t.repos.subscriptions.create(
      { ...streamly, serviceName: 'Cloud Box', cardId: null, amountMinor: 9900, cycle: 'yearly', nextChargeDate: null },
      { origin: 'manual', serviceKey: 'm:cloud-box' },
    );
    const gone = await t.repos.subscriptions.create(
      { ...streamly, serviceName: 'Old Music', status: 'cancelled' },
      { origin: 'manual', serviceKey: 'm:old-music' },
    );
    await render(<SubscriptionsListScreen />);
    expect(await screen.findByText('2 active')).toBeTruthy();
    expect(screen.getByTestId('monthly-totals')).toBeTruthy();
    expect(screen.getByTestId(`subscription-row-${other.id}`)).toBeTruthy();
    expect(screen.queryByTestId(`subscription-row-${gone.id}`)).toBeNull();

    await fireEvent.press(screen.getByTestId('toggle-cancelled'));
    expect(screen.getByTestId(`subscription-row-${gone.id}`)).toBeTruthy();
    expect(screen.getByText('Hide cancelled')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`subscription-row-${gone.id}`));
    expect(mockNavigate).toHaveBeenCalledWith('SubscriptionDetail', { subscriptionId: gone.id });

    await fireEvent.press(screen.getByTestId(`subscription-row-${active.id}`));
    expect(mockNavigate).toHaveBeenCalledWith('SubscriptionDetail', { subscriptionId: active.id });
  });

  it('says so when every subscription is cancelled', async () => {
    await create({ status: 'cancelled' });
    await render(<SubscriptionsListScreen />);
    expect(await screen.findByTestId('no-active')).toBeTruthy();
    expect(screen.getByTestId('add-subscription-fab')).toBeTruthy();
  });

  it('shows the Unassigned row with its count, and opens the inbox', async () => {
    await create();
    await t.repos.charges.insert(charge({ cardId: null, merchant: 'Bakery', serviceKey: 'm:bakery' }));
    await render(<SubscriptionsListScreen />);
    expect(await screen.findByTestId('unassigned-row')).toBeTruthy();
    expect(screen.getByTestId('unassigned-count', { includeHiddenElements: true })).toBeTruthy();
    await fireEvent.press(screen.getByTestId('unassigned-row'));
    expect(mockNavigate).toHaveBeenCalledWith('Unassigned');
  });

  it('opens paste, add by hand and add a charge from the Add sheet', async () => {
    await create();
    await render(<SubscriptionsListScreen />);
    for (const [item, route] of [
      ['add-paste', ['PasteReceipt']],
      ['add-manual', ['SubscriptionForm', { mode: 'add' }]],
      ['add-charge', ['ChargeForm', { mode: 'add' }]],
    ] as const) {
      await fireEvent.press(await screen.findByTestId('add-subscription-fab'));
      await fireEvent.press(screen.getByTestId(item));
      expect(mockNavigate).toHaveBeenLastCalledWith(...route);
    }
  });
});

describe('SubscriptionDetailScreen (5.7)', () => {
  it('shows the fields and charges, and puts Edit in the header', async () => {
    const sub = await create();
    const c = await t.repos.charges.insert(charge({ subscriptionId: sub.id }));
    mockParams = { subscriptionId: sub.id };
    await render(<SubscriptionDetailScreen />);
    expect(await screen.findByTestId('detail-amount')).toBeTruthy();
    expect(screen.getByTestId('status-pill')).toBeTruthy();
    expect(screen.getByTestId(`charge-row-${c.id}`)).toBeTruthy();
    expect(screen.getByText('Added by hand')).toBeTruthy();

    const options = mockSetOptions.mock.calls.at(-1)?.[0] as { title: string; headerRight: () => React.ReactElement };
    expect(options.title).toBe('Streamly');
    const Header = options.headerRight;
    await renderWithProviders(<Header />);
    await fireEvent.press(screen.getByTestId('edit-subscription'));
    expect(mockNavigate).toHaveBeenCalledWith('SubscriptionForm', { mode: 'edit', subscriptionId: sub.id });
  });

  it('opens a charge’s actions from its row', async () => {
    const sub = await create();
    const c = await t.repos.charges.insert(charge({ subscriptionId: sub.id }));
    mockParams = { subscriptionId: sub.id };
    await render(<SubscriptionDetailScreen />);
    await fireEvent.press(await screen.findByTestId(`charge-row-${c.id}`));
    expect(screen.getByTestId('charge-actions')).toBeTruthy();
  });

  it('asks before opening the manage link, and says when no browser can open it', async () => {
    const sub = await create();
    mockParams = { subscriptionId: sub.id };
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('none'));
    await render(<SubscriptionDetailScreen />);
    await fireEvent.press(await screen.findByTestId('manage-subscription'));
    await fireEvent.press(screen.getByTestId('manage-cancel'));
    expect(open).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('manage-subscription'));
    await fireEvent.press(screen.getByTestId('manage-open'));
    expect(open).toHaveBeenCalledWith('https://streamly.example.com/account');
    await fireEvent.press(screen.getByTestId('manage-subscription'));
    await fireEvent.press(screen.getByTestId('manage-open'));
    expect(await screen.findByText('No browser found to open this link.')).toBeTruthy();
    open.mockRestore();
  });

  it('a cancelled subscription with no link, cycle or charges', async () => {
    const sub = await t.repos.subscriptions.create(
      { ...streamly, status: 'cancelled', manageUrl: null },
      { origin: 'receipt', serviceKey: 'm:streamly' },
    );
    await t.db.runAsync('UPDATE subscriptions SET cycle = NULL, amount_minor = NULL WHERE id = ?;', [sub.id]);
    mockParams = { subscriptionId: sub.id };
    await render(<SubscriptionDetailScreen />);
    expect(await screen.findByTestId('no-charges')).toBeTruthy();
    expect(screen.getByText('Receipts')).toBeTruthy();
    expect(screen.getByText('Not counted in your monthly total')).toBeTruthy();
    expect(screen.getByText('Add one with Edit')).toBeTruthy();
    expect(screen.queryByTestId('detail-amount')).toBeNull();
    expect(screen.queryByTestId('manage-subscription')).toBeNull();
  });

  it('an unassigned subscription with no next date: Choose card saves it and says where', async () => {
    const sub = await create({ cardId: null, nextChargeDate: null });
    mockParams = { subscriptionId: sub.id };
    await render(<SubscriptionDetailScreen />);
    expect(await screen.findByText('Not set')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('choose-card'));
    await fireEvent.press(screen.getByTestId('card-picker-card-travel'));
    expect(
      await screen.findByText('Moved to Travel Card. Streamly receipts without card digits will go there too.'),
    ).toBeTruthy();
    expect(await t.repos.subscriptions.get(sub.id)).toMatchObject({ cardId: 'travel' });
  });

  it('Choose card: says when saving fails, and Add a card opens the card form', async () => {
    const sub = await create({ cardId: null });
    mockParams = { subscriptionId: sub.id };
    await render(<SubscriptionDetailScreen />);
    await fireEvent.press(await screen.findByTestId('choose-card'));
    mockRepos = async () => {
      throw new Error('locked');
    };
    await fireEvent.press(screen.getByTestId('card-picker-card-visa'));
    expect(await screen.findByText("That didn't work. Please try again.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId('choose-card'));
    await fireEvent.press(screen.getByTestId('card-picker-add'));
    expect(mockNavigate).toHaveBeenCalledWith('CardForm', { mode: 'add' });
  });

  it('goes back once the subscription is deleted', async () => {
    const sub = await create();
    mockParams = { subscriptionId: sub.id };
    await render(<SubscriptionDetailScreen />);
    await screen.findByTestId('detail-amount');
    await t.repos.subscriptions.remove(sub.id);
    await act(async () => {
      store.dispatch(ledgerChanged());
    });
    await waitFor(() => expect(mockGoBack).toHaveBeenCalledTimes(1));
    await act(async () => {
      store.dispatch(ledgerChanged());
    });
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('shows an error with Try again when it cannot be read', async () => {
    let fail = true;
    const sub = await create();
    mockRepos = async () => {
      if (fail) throw new Error('locked');
      return t.repos;
    };
    mockParams = { subscriptionId: sub.id };
    await render(<SubscriptionDetailScreen />);
    expect(await screen.findByText("We couldn't load this subscription.")).toBeTruthy();
    fail = false;
    await fireEvent.press(screen.getByText('Try again'));
    expect(await screen.findByTestId('detail-amount')).toBeTruthy();
  });
});
