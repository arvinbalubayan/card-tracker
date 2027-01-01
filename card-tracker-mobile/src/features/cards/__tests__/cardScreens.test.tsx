import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { addCard, createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';
import { renderWithProviders } from '../../../../test/renderWithProviders';
import type { Repositories } from '../../../api/db';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { createAppStore } from '../../../store';
import type { NewCharge, SubscriptionInput } from '../../subscriptions/types';
import { deleteCard } from '../cardsSlice';
import { CardDetailScreen } from '../screens/CardDetailScreen';
import { CardFormScreen } from '../screens/CardFormScreen';
import { CardsListScreen } from '../screens/CardsListScreen';
import { CardSubscriptionsScreen } from '../screens/CardSubscriptionsScreen';
import type { Card } from '../types';

// The Cards tab, a card's detail and its subscriptions, and the card form screen, on a real
// in-memory database. Made-up cards and services only.
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockSetOptions = jest.fn();
const mockDispatch = jest.fn();
let mockParams: object = {};
const mockPrevent: { enabled: boolean; onRemove?: (e: { data: { action: object } }) => void } = { enabled: false };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, setOptions: mockSetOptions, dispatch: mockDispatch, push: jest.fn() }),
  useRoute: () => ({ key: 'r', name: 'Card', params: mockParams }),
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

// Only Date is faked: the expiry lines depend on today; promises and timers run as usual.
const ONLY_DATE = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
] as const;

const card = (over: Partial<Card> = {}): Card => ({
  id: 'visa',
  nickname: 'Everyday Visa',
  brand: 'visa',
  type: 'credit',
  bank: null,
  first4: null,
  last4: '1234',
  expMonth: 8,
  expYear: 2030,
  colorId: 'ocean',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...over,
});

const charge = (over: Partial<NewCharge> = {}): NewCharge => ({
  cardId: 'visa',
  subscriptionId: null,
  merchant: 'Corner Bakery',
  serviceKey: 'm:corner-bakery',
  amountMinor: 45000,
  currency: 'PHP',
  chargedAt: '2026-12-20',
  cardBrand: null,
  cardFirst4: null,
  cardLast4: null,
  sources: ['shared-text'],
  ...over,
});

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
let store: ReturnType<typeof createAppStore>;

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0), doNotFake: [...ONLY_DATE] });
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  mockSetOptions.mockClear();
  mockDispatch.mockClear();
  t = await createLedgerDb();
  mockRepos = async () => t.repos;
  await addCard(t.db, { id: 'visa', nickname: 'Everyday Visa', last4: '1234' });
});
afterEach(() => {
  t.db.close();
  jest.useRealTimers();
});

async function render(ui: React.ReactElement, cards?: Card[]) {
  store = createAppStore(cards ? { cards: { items: cards, status: 'ready' } } : undefined, { reminders: false });
  await renderWithProviders(
    <Provider store={store}>
      <SnackbarProvider>{ui}</SnackbarProvider>
    </Provider>,
  );
}

const headerRight = async () => {
  const options = mockSetOptions.mock.calls.at(-1)?.[0] as { headerRight?: () => React.ReactElement };
  const Header = options.headerRight;
  if (!Header) throw new Error('no header button');
  await renderWithProviders(<Header />);
};

describe('CardsListScreen', () => {
  it('loads the cards, then shows the empty state with Add a card', async () => {
    await t.db.runAsync('DELETE FROM cards;', []);
    await render(<CardsListScreen />);
    expect(await screen.findByTestId('cards-empty')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('add-first-card'));
    expect(mockNavigate).toHaveBeenCalledWith('CardForm', { mode: 'add' });
  });

  it('shows an error with Try again and Reset app data', async () => {
    mockRepos = async () => {
      throw new Error('locked');
    };
    await render(<CardsListScreen />);
    expect(await screen.findByTestId('cards-error')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('cards-reset'));
    expect(screen.getByTestId('reset-dialog')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('reset-cancel'));
    mockRepos = async () => t.repos;
    await fireEvent.press(screen.getByText('Try again'));
    expect(await screen.findByTestId('cards-list')).toBeTruthy();
  });

  it('lists the cards with a count and an attention banner, and opens a card', async () => {
    const cards = [card(), card({ id: 'old', nickname: 'Old Card', last4: '0000', expMonth: 1, expYear: 2026 })];
    await render(<CardsListScreen />, cards);
    expect(screen.getByText('2 cards')).toBeTruthy();
    expect(screen.getByTestId('attention-banner')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('card-tile-old'));
    expect(mockNavigate).toHaveBeenCalledWith('CardDetail', { cardId: 'old' });
    await fireEvent.press(screen.getByTestId('add-card-fab'));
    expect(mockNavigate).toHaveBeenCalledWith('CardForm', { mode: 'add' });
  });

  it('says "1 card" for one card', async () => {
    await render(<CardsListScreen />, [card()]);
    expect(screen.getByText('1 card')).toBeTruthy();
    expect(screen.queryByTestId('attention-banner')).toBeNull();
  });
});

describe('CardDetailScreen (5.10)', () => {
  it.each([
    [{ expMonth: 11, expYear: 2026 }, 'Expired in November 2026'],
    [{ expMonth: 12, expYear: 2026 }, 'Expires this month'],
    [{ expMonth: 1, expYear: 2027 }, 'Expires in 39 days'],
    [{ expMonth: 8, expYear: 2030 }, 'Valid until August 2030'],
  ])('shows the expiry line for %j', async (expiry, text) => {
    mockParams = { cardId: 'visa' };
    await render(<CardDetailScreen />, [card(expiry)]);
    expect(screen.getByTestId('expiry-status-line').props.children).toBe(text);
  });

  it('shows the fields, puts Edit in the header and opens Recent subscriptions', async () => {
    mockParams = { cardId: 'visa' };
    await render(<CardDetailScreen />, [card({ bank: 'Sample Bank' })]);
    expect(screen.getByLabelText('Bank or issuer, Sample Bank')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('recent-subscriptions'));
    expect(mockNavigate).toHaveBeenCalledWith('CardSubscriptions', { cardId: 'visa' });
    await headerRight();
    await fireEvent.press(screen.getByTestId('edit-card'));
    expect(mockNavigate).toHaveBeenCalledWith('CardForm', { mode: 'edit', cardId: 'visa' });
  });

  it('deletes after naming what moves to Unassigned, then goes back', async () => {
    await t.repos.subscriptions.create(streamly, { origin: 'manual', serviceKey: 'm:streamly' });
    await t.repos.charges.insert(charge());
    mockParams = { cardId: 'visa' };
    await render(<CardDetailScreen />, [card()]);
    await fireEvent.press(screen.getByTestId('delete-card'));
    expect(await screen.findByText(/Its 1 subscription and 1 charge will move to Unassigned/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('delete-cancel'));
    await fireEvent.press(screen.getByTestId('delete-card'));
    await fireEvent.press(await screen.findByTestId('delete-confirm'));
    expect(await screen.findByText('Card deleted.')).toBeTruthy();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(await t.repos.cards.list()).toEqual([]);
  });

  it('still asks when the counts cannot be read, and says when deleting fails', async () => {
    mockRepos = async () => {
      throw new Error('locked');
    };
    mockParams = { cardId: 'visa' };
    await render(<CardDetailScreen />, [card()]);
    await fireEvent.press(screen.getByTestId('delete-card'));
    expect(await screen.findByText(/Any subscriptions and charges on it will move to Unassigned/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('delete-confirm'));
    expect(await screen.findByText("We couldn't delete this card. Please try again.")).toBeTruthy();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('goes back once, when the card is gone', async () => {
    mockParams = { cardId: 'missing' };
    await render(<CardDetailScreen />, [card()]);
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('card-detail-screen')).toBeNull();
  });
});

describe('CardSubscriptionsScreen (5.6)', () => {
  it('shows the empty state with paste and add by hand', async () => {
    mockParams = { cardId: 'visa' };
    await render(<CardSubscriptionsScreen />, [card()]);
    expect(await screen.findByTestId('card-subscriptions-empty')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('card-empty-paste'));
    expect(mockNavigate).toHaveBeenCalledWith('PasteReceipt');
    await fireEvent.press(screen.getByTestId('card-empty-manual'));
    expect(mockNavigate).toHaveBeenCalledWith('SubscriptionForm', { mode: 'add', cardId: 'visa' });
  });

  it('lists subscriptions, the total and charges; opens them and Payment history', async () => {
    const sub = await t.repos.subscriptions.create(streamly, { origin: 'manual', serviceKey: 'm:streamly' });
    const c = await t.repos.charges.insert(charge());
    mockParams = { cardId: 'visa' };
    await render(<CardSubscriptionsScreen />, [card()]);
    expect(await screen.findByTestId('card-subscription-list')).toBeTruthy();
    expect(screen.getByTestId('total-PHP')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`card-subscription-${sub.id}`));
    expect(mockNavigate).toHaveBeenCalledWith('SubscriptionDetail', { subscriptionId: sub.id });
    await fireEvent.press(screen.getByTestId(`card-charge-${c.id}`));
    expect(screen.getByTestId('charge-actions')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('card-see-all-charges'));
    expect(mockNavigate).toHaveBeenCalledWith('InsightsTab', {
      screen: 'PaymentHistory',
      params: { filters: { cardId: 'visa' } },
      initial: false,
    });
    await headerRight();
    await fireEvent.press(screen.getByTestId('card-add-subscription'));
    expect(mockNavigate).toHaveBeenCalledWith('SubscriptionForm', { mode: 'add', cardId: 'visa' });
  });

  it('says when there are only charges, or only subscriptions', async () => {
    await t.repos.charges.insert(charge());
    mockParams = { cardId: 'visa' };
    await render(<CardSubscriptionsScreen />, [card()]);
    expect(await screen.findByTestId('card-no-subscriptions')).toBeTruthy();
    await t.repos.charges.remove((await t.repos.charges.listRecentForCard('visa', 5)).map((x) => x.id));
    await t.repos.subscriptions.create({ ...streamly, status: 'cancelled' }, { origin: 'manual', serviceKey: 'm:streamly' });
    await render(<CardSubscriptionsScreen />, [card()]);
    expect(await screen.findByTestId('card-no-charges')).toBeTruthy();
  });

  it('notes when only the 20 most recent charges are shown', async () => {
    for (let d = 1; d <= 20; d += 1) await t.repos.charges.insert(charge({ chargedAt: `2026-11-${String(d).padStart(2, '0')}` }));
    mockParams = { cardId: 'visa' };
    await render(<CardSubscriptionsScreen />, [card()]);
    expect(await screen.findByTestId('card-charges-limit')).toBeTruthy();
  });

  it('shows an error with Try again', async () => {
    let fail = true;
    mockRepos = async () => {
      if (fail) throw new Error('locked');
      return t.repos;
    };
    mockParams = { cardId: 'visa' };
    await render(<CardSubscriptionsScreen />, [card()]);
    expect(await screen.findByTestId('card-subscriptions-error')).toBeTruthy();
    fail = false;
    await fireEvent.press(screen.getByText('Try again'));
    expect(await screen.findByTestId('card-subscriptions-empty')).toBeTruthy();
  });

  it('goes back when the card is deleted', async () => {
    mockParams = { cardId: 'visa' };
    await render(<CardSubscriptionsScreen />, [card()]);
    await screen.findByTestId('card-subscriptions-empty');
    await act(async () => {
      await store.dispatch(deleteCard('visa'));
    });
    await waitFor(() => expect(mockGoBack).toHaveBeenCalledTimes(1));
  });
});

describe('CardFormScreen', () => {
  async function fillValid() {
    await fireEvent.changeText(screen.getByTestId('input-nickname'), 'Travel card');
    await fireEvent.press(screen.getByTestId('select-brand'));
    await fireEvent.press(screen.getByTestId('select-brand-option-mastercard'));
    await fireEvent.press(screen.getByTestId('segment-type-credit'));
    await fireEvent.changeText(screen.getByTestId('input-last4'), '5678');
    await fireEvent.changeText(screen.getByTestId('input-expiry'), '0');
    await fireEvent.changeText(screen.getByTestId('input-expiry'), '08');
    await fireEvent.changeText(screen.getByTestId('input-expiry'), '08/3');
    await fireEvent.changeText(screen.getByTestId('input-expiry'), '08/30');
  }

  it('adds a card and closes', async () => {
    mockParams = { mode: 'add' };
    await render(<CardFormScreen />, []);
    await fillValid();
    expect(mockPrevent.enabled).toBe(true);
    await fireEvent.press(screen.getByTestId('form-save'));
    expect(await screen.findByText('Card added.')).toBeTruthy();
    expect(mockGoBack).toHaveBeenCalled();
    expect(store.getState().cards.items.map((c) => c.nickname)).toEqual(['Travel card']);
  });

  it('saves changes to a card', async () => {
    mockParams = { mode: 'edit', cardId: 'visa' };
    await render(<CardFormScreen />, [card()]);
    await fireEvent.changeText(screen.getByTestId('input-nickname'), 'Daily Visa');
    await fireEvent.press(screen.getByTestId('form-save'));
    expect(await screen.findByText('Changes saved.')).toBeTruthy();
    expect((await t.repos.cards.list())[0]?.nickname).toBe('Daily Visa');
  });

  it('asks before discarding, for an add and an edit', async () => {
    mockParams = { mode: 'add' };
    await render(<CardFormScreen />, []);
    const action = { type: 'GO_BACK' };
    await act(async () => mockPrevent.onRemove?.({ data: { action } }));
    expect(screen.getByText("This card won't be saved.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId('discard-keep'));
    await act(async () => mockPrevent.onRemove?.({ data: { action } }));
    await fireEvent.press(screen.getByTestId('discard-confirm'));
    expect(mockDispatch).toHaveBeenCalledWith(action);

    mockParams = { mode: 'edit', cardId: 'visa' };
    await render(<CardFormScreen />, [card()]);
    await act(async () => mockPrevent.onRemove?.({ data: { action } }));
    expect(screen.getByText("Your changes to this card won't be saved.")).toBeTruthy();
    await fireEvent.press(screen.getAllByTestId('form-cancel').at(-1)!);
    expect(mockGoBack).toHaveBeenCalled();
  });

  it('closes when the card being edited is gone', async () => {
    mockParams = { mode: 'edit', cardId: 'missing' };
    await render(<CardFormScreen />, [card()]);
    expect(mockGoBack).toHaveBeenCalled();
    expect(screen.queryByTestId('form-save')).toBeNull();
  });
});
