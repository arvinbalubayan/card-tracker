import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { addCard, createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';
import { renderWithProviders } from '../../../../test/renderWithProviders';
import type { Repositories } from '../../../api/db';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { createAppStore } from '../../../store';
import type { Card } from '../../cards/types';
import type { NewCharge } from '../../subscriptions/types';
import { HISTORY, INSIGHTS, monthLabel } from '../copy';
import * as insightsService from '../insightsService';
import { InsightsScreen } from '../screens/InsightsScreen';
import { PaymentHistoryScreen } from '../screens/PaymentHistoryScreen';
import { monthOf } from '../types';

// Insights AC1 to AC3 on a real (in-memory) ledger. Made-up cards and merchants only.
const mockNavigate = jest.fn();
let mockParams: object | undefined;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, push: jest.fn(), getParent: () => undefined }),
  useRoute: () => ({ key: 'r', name: 'PaymentHistory', params: mockParams }),
}));
let mockRepos: Repositories;
jest.mock('../../../api/db', () => ({
  ...jest.requireActual('../../../api/db'),
  getRepositories: async () => mockRepos,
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
  colorId: 'midnight',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
});
const CARDS = [card('visa', 'Everyday Visa', '1234'), card('travel', 'Travel Card', '9876')];

const THIS_MONTH = monthOf(new Date());
const day = (d: number) => `${THIS_MONTH}-${String(d).padStart(2, '0')}`;

let t: LedgerDb;
const charge = (over: Partial<NewCharge>): NewCharge => ({
  cardId: 'visa',
  subscriptionId: null,
  merchant: 'Corner Bakery',
  serviceKey: 'm:corner-bakery',
  amountMinor: 10000,
  currency: 'PHP',
  chargedAt: day(1),
  cardBrand: null,
  cardFirst4: null,
  cardLast4: null,
  sources: ['manual'],
  ...over,
});

beforeEach(async () => {
  mockNavigate.mockClear();
  mockParams = undefined;
  t = await createLedgerDb();
  mockRepos = t.repos;
  await addCard(t.db, { id: 'visa', nickname: 'Everyday Visa', last4: '1234' });
  await addCard(t.db, { id: 'travel', nickname: 'Travel Card', last4: '9876' });
});
afterEach(() => t.db.close());

async function render(ui: React.ReactElement, cards: Card[] = CARDS) {
  const store = createAppStore({ cards: { items: cards, status: 'ready' } }, { reminders: false });
  await renderWithProviders(
    <Provider store={store}>
      <SnackbarProvider>{ui}</SnackbarProvider>
    </Provider>,
  );
}

describe('InsightsScreen (AC1, AC2)', () => {
  it('shows "Nothing to show yet" with no charges at all', async () => {
    await render(<InsightsScreen />);
    expect(await screen.findByText(INSIGHTS.emptyTitle)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('insights-empty-add'));
    expect(mockNavigate).toHaveBeenCalledWith('ChargeForm', { mode: 'add' });
  });

  it('totals confirmed charges per currency, and lists the unconfirmed ones apart', async () => {
    await t.repos.charges.insert(charge({ amountMinor: 45000 }));
    await t.repos.charges.insert(charge({ cardId: 'travel', merchant: 'Fuel Stop', serviceKey: 'm:fuel-stop', amountMinor: 5050 }));
    await t.repos.charges.insert(charge({ currency: 'USD', amountMinor: 999, merchant: 'Cloud Box', serviceKey: 'm:cloud-box' }));
    await t.repos.charges.insert(charge({ amountMinor: 70000, reviewState: 'unconfirmed', sources: ['sms-notification'] }));
    await render(<InsightsScreen />);
    const php = await screen.findByTestId('currency-total-PHP');
    expect(php.props.accessibilityLabel).toMatch(/500\.50/);
    expect(screen.getByTestId('currency-total-USD')).toBeTruthy();
    expect(screen.getByTestId('unconfirmed-line')).toBeTruthy();
    expect(screen.getByTestId('by-card-PHP-visa')).toBeTruthy();
    expect(screen.getByTestId('by-card-PHP-travel')).toBeTruthy();
    expect(screen.getByTestId('merchant-PHP-1')).toBeTruthy();
    expect(screen.getByTestId('month-label')).toBeTruthy();
    expect(screen.getByText(monthLabel(THIS_MONTH))).toBeTruthy();
  });

  it('a card row opens payment history filtered to that card and month', async () => {
    await t.repos.charges.insert(charge({ cardId: 'travel' }));
    await render(<InsightsScreen />);
    await fireEvent.press(await screen.findByTestId('by-card-PHP-travel'));
    expect(mockNavigate).toHaveBeenCalledWith('PaymentHistory', {
      filters: expect.objectContaining({ cardId: 'travel', month: THIS_MONTH }),
    });
  });

  it('says so when the month has only unconfirmed charges', async () => {
    await t.repos.charges.insert(charge({ reviewState: 'unconfirmed', sources: ['sms-notification'] }));
    await render(<InsightsScreen />);
    expect(await screen.findByTestId('insights-only-unconfirmed')).toBeTruthy();
  });
});

describe('PaymentHistoryScreen (AC3)', () => {
  it('lists every charge newest first, under its month', async () => {
    const a = await t.repos.charges.insert(charge({ chargedAt: day(1) }));
    const b = await t.repos.charges.insert(charge({ chargedAt: day(2), merchant: 'Fuel Stop', serviceKey: 'm:fuel-stop' }));
    await render(<PaymentHistoryScreen />);
    expect(await screen.findByTestId(`history-charge-${b.id}`)).toBeTruthy();
    expect(screen.getByTestId(`history-charge-${a.id}`)).toBeTruthy();
    expect(screen.getByTestId(`history-month-${THIS_MONTH}`)).toBeTruthy();
  });

  it('searches accent-insensitively after typing stops, and Clear all resets', async () => {
    await t.repos.charges.insert(charge({ merchant: 'Café Lumière', serviceKey: 'm:cafe-lumiere' }));
    const other = await t.repos.charges.insert(charge({ merchant: 'Fuel Stop', serviceKey: 'm:fuel-stop' }));
    await render(<PaymentHistoryScreen />);
    await screen.findByTestId(`history-charge-${other.id}`);
    await fireEvent.changeText(screen.getByTestId('history-search'), 'cafe');
    await waitFor(() => expect(screen.queryByTestId(`history-charge-${other.id}`)).toBeNull());
    expect(screen.getByText('Café Lumière')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('history-clear-all'));
    expect(await screen.findByTestId(`history-charge-${other.id}`)).toBeTruthy();
  });

  it('opens with the filters it was given, and says when nothing matches', async () => {
    await t.repos.charges.insert(charge({ cardId: 'visa' }));
    mockParams = { filters: { cardId: 'travel' } };
    await render(<PaymentHistoryScreen />);
    expect(await screen.findByTestId('history-no-match')).toBeTruthy();
    expect(screen.getByTestId('history-chip-card')).toBeTruthy();
  });

  it('filters by status from the chip sheet', async () => {
    const confirmed = await t.repos.charges.insert(charge({}));
    const unconfirmed = await t.repos.charges.insert(charge({ reviewState: 'unconfirmed', sources: ['sms-notification'] }));
    await render(<PaymentHistoryScreen />);
    await screen.findByTestId(`history-charge-${confirmed.id}`);
    await fireEvent.press(screen.getByTestId('history-chip-status'));
    await fireEvent.press(screen.getByTestId('history-status-sheet-option-unconfirmed'));
    await waitFor(() => expect(screen.queryByTestId(`history-charge-${confirmed.id}`)).toBeNull());
    expect(screen.getByTestId(`history-charge-${unconfirmed.id}`)).toBeTruthy();
  });

  it('drops a "load more" page that arrives after the filters changed (B4)', async () => {
    for (let i = 0; i < 55; i += 1) await t.repos.charges.insert(charge({ chargedAt: day(1 + (i % 20)) }));
    const travel = await t.repos.charges.insert(charge({ cardId: 'travel', merchant: 'Fuel Stop', serviceKey: 'm:fuel-stop' }));
    const real = insightsService.loadHistoryPage;
    let release: (() => void) | undefined;
    const spy = jest.spyOn(insightsService, 'loadHistoryPage').mockImplementation(async (filters, cursor, repos, limit) => {
      if (!cursor) return real(filters, cursor, repos, limit);
      // The second page waits until the test lets it go, then answers with a row from the old list.
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      const stale = (await real({}, null, repos, 1)).charges[0]!;
      return { charges: [{ ...stale, id: 'stale-row' }], next: null };
    });
    try {
      await render(<PaymentHistoryScreen />);
      await screen.findByTestId(`history-month-${THIS_MONTH}`);
      await act(async () => {
        screen.getByTestId('history-list').props.onEndReached?.({ distanceFromEnd: 0 });
      });
      expect(release).toBeDefined();
      // Filter to the travel card while that page is still loading.
      await fireEvent.press(screen.getByTestId('history-chip-card'));
      await fireEvent.press(screen.getByTestId('history-card-sheet-option-travel'));
      expect(await screen.findByTestId(`history-charge-${travel.id}`)).toBeTruthy();
      await act(async () => {
        release?.();
      });
      await waitFor(() => expect(screen.queryByTestId('history-charge-stale-row')).toBeNull());
      expect(screen.getByTestId(`history-charge-${travel.id}`)).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });

  it('never loads more with the old cursor while the new filter\'s first page is loading (R4)', async () => {
    for (let i = 0; i < 55; i += 1) await t.repos.charges.insert(charge({ chargedAt: day(1 + (i % 20)) }));
    await t.repos.charges.insert(charge({ cardId: 'travel', merchant: 'Fuel Stop', serviceKey: 'm:fuel-stop' }));
    const real = insightsService.loadHistoryPage;
    let release: (() => void) | undefined;
    const spy = jest.spyOn(insightsService, 'loadHistoryPage').mockImplementation(async (filters, cursor, repos, limit) => {
      if (!cursor && filters.cardId === 'travel') {
        // The filtered first page waits.
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      return real(filters, cursor, repos, limit);
    });
    try {
      await render(<PaymentHistoryScreen />);
      await screen.findByTestId(`history-month-${THIS_MONTH}`);
      await fireEvent.press(screen.getByTestId('history-chip-card'));
      await fireEvent.press(screen.getByTestId('history-card-sheet-option-travel'));
      await waitFor(() => expect(release).toBeDefined());
      // The list still shows the old rows and cursor; scrolling to the end must not use them.
      await act(async () => {
        screen.getByTestId('history-list').props.onEndReached?.({ distanceFromEnd: 0 });
      });
      expect(spy.mock.calls.some(([, cursor]) => cursor !== null)).toBe(false);
      await act(async () => {
        release?.();
      });
    } finally {
      spy.mockRestore();
    }
  });

  it('shows "No charges yet" on an empty ledger', async () => {
    await render(<PaymentHistoryScreen />);
    expect(await screen.findByTestId('history-empty')).toBeTruthy();
    expect(HISTORY).toBeTruthy();
  });
});

const LAST_MONTH = (() => {
  const [y, m] = THIS_MONTH.split('-').map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
})();

describe('InsightsScreen edge cases', () => {
  it('shows an error with a retry when the summary fails to load', async () => {
    const spy = jest.spyOn(insightsService, 'loadMonthSummary').mockRejectedValueOnce(new Error('db'));
    try {
      await render(<InsightsScreen />);
      await fireEvent.press(await screen.findByTestId('insights-retry'));
      expect(await screen.findByTestId('insights-empty')).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });

  it('an empty month offers Add charge, and the history row opens unfiltered history', async () => {
    await t.repos.charges.insert(charge({ chargedAt: `${LAST_MONTH}-10` }));
    await render(<InsightsScreen />);
    await fireEvent.press(await screen.findByTestId('insights-month-add'));
    expect(mockNavigate).toHaveBeenCalledWith('ChargeForm', { mode: 'add' });
    await fireEvent.press(screen.getByTestId('payment-history-row'));
    expect(mockNavigate).toHaveBeenCalledWith('PaymentHistory', undefined);
  });

  it('goes to an earlier month and back to this month', async () => {
    await t.repos.charges.insert(charge({ chargedAt: `${LAST_MONTH}-10`, merchant: 'Old Shop', serviceKey: 'm:old-shop' }));
    await t.repos.charges.insert(charge({}));
    await render(<InsightsScreen />);
    await screen.findByTestId('by-card-PHP-visa');
    expect(screen.queryByTestId('back-to-this-month')).toBeNull();
    await fireEvent.press(screen.getByTestId('month-previous'));
    expect(await screen.findByText('Old Shop')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('back-to-this-month'));
    await waitFor(() => expect(screen.queryByTestId('back-to-this-month')).toBeNull());
    expect(await screen.findByText('Corner Bakery')).toBeTruthy();
  });

  it('opens unconfirmed history from the "only unconfirmed" month', async () => {
    await t.repos.charges.insert(charge({ reviewState: 'unconfirmed', sources: ['sms-notification'] }));
    await render(<InsightsScreen />);
    await fireEvent.press(await screen.findByTestId('unconfirmed-line'));
    expect(mockNavigate).toHaveBeenCalledWith('PaymentHistory', { filters: { status: 'unconfirmed', month: THIS_MONTH } });
  });

  it('opens history for unconfirmed charges, unassigned and unknown-card rows, and a merchant', async () => {
    await t.repos.charges.insert(charge({ amountMinor: 1000000 }));
    await t.repos.charges.insert(charge({ cardId: null, amountMinor: 1, merchant: 'Tiny Shop', serviceKey: 'm:tiny' }));
    await t.repos.charges.insert(charge({ reviewState: 'unconfirmed', sources: ['sms-notification'] }));
    // The travel card is in the ledger but not in the store, so its row shows as unassigned.
    await t.repos.charges.insert(charge({ cardId: 'travel', amountMinor: 500 }));
    await render(<InsightsScreen />, [CARDS[0]!]);
    const unassigned = await screen.findByTestId('by-card-PHP-unassigned');
    expect(unassigned.props.accessibilityLabel).toMatch(/less than 1 percent/);
    await fireEvent.press(unassigned);
    expect(mockNavigate).toHaveBeenLastCalledWith('PaymentHistory', { filters: { cardId: 'unassigned', month: THIS_MONTH } });
    await fireEvent.press(screen.getByTestId('by-card-PHP-travel'));
    expect(mockNavigate).toHaveBeenLastCalledWith('PaymentHistory', { filters: { cardId: 'unassigned', month: THIS_MONTH } });
    await fireEvent.press(screen.getByTestId('unconfirmed-line'));
    expect(mockNavigate).toHaveBeenLastCalledWith('PaymentHistory', { filters: { status: 'unconfirmed', month: THIS_MONTH } });
    await fireEvent.press(screen.getByTestId('merchant-PHP-1'));
    expect(mockNavigate).toHaveBeenLastCalledWith('PaymentHistory', { filters: { month: THIS_MONTH, search: 'Corner Bakery' } });
  });
});

describe('PaymentHistoryScreen edge cases', () => {
  it('the clear button empties the search box', async () => {
    const row = await t.repos.charges.insert(charge({}));
    await render(<PaymentHistoryScreen />);
    await screen.findByTestId(`history-charge-${row.id}`);
    expect(screen.queryByTestId('history-search-clear')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('history-search'), 'zzz');
    await fireEvent.press(screen.getByTestId('history-search-clear'));
    expect(screen.getByTestId('history-search').props.value).toBe('');
    expect(screen.queryByTestId('history-search-clear')).toBeNull();
  });

  it('shows an error with a retry when the first page fails', async () => {
    const row = await t.repos.charges.insert(charge({}));
    const spy = jest.spyOn(insightsService, 'loadHistoryMeta').mockRejectedValueOnce(new Error('db'));
    try {
      await render(<PaymentHistoryScreen />);
      await fireEvent.press(await screen.findByTestId('history-retry'));
      expect(await screen.findByTestId(`history-charge-${row.id}`)).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });

  it('a failed "load more" shows Try again, which loads the next page', async () => {
    for (let i = 0; i < 55; i += 1) await t.repos.charges.insert(charge({ chargedAt: day(1 + (i % 20)) }));
    const real = insightsService.loadHistoryPage;
    let failNext = true;
    const spy = jest.spyOn(insightsService, 'loadHistoryPage').mockImplementation(async (filters, cursor, repos, limit) => {
      if (cursor && failNext) {
        failNext = false;
        throw new Error('db');
      }
      return real(filters, cursor, repos, limit);
    });
    try {
      await render(<PaymentHistoryScreen />);
      await screen.findByTestId(`history-month-${THIS_MONTH}`);
      await act(async () => {
        screen.getByTestId('history-list').props.onEndReached?.({ distanceFromEnd: 0 });
      });
      await fireEvent.press(await screen.findByTestId('history-more-retry'));
      await waitFor(() => expect(screen.queryByTestId('history-more-retry')).toBeNull());
      const pages = spy.mock.calls.filter(([, cursor]) => cursor !== null);
      expect(pages).toHaveLength(2);
      // The last page had no cursor after it, so scrolling again loads nothing more.
      await act(async () => {
        screen.getByTestId('history-list').props.onEndReached?.({ distanceFromEnd: 0 });
      });
      expect(spy.mock.calls.filter(([, cursor]) => cursor !== null)).toHaveLength(2);
    } finally {
      spy.mockRestore();
    }
  });

  it('applies and clears the month, source and card filters, and shows the summary', async () => {
    const visa = await t.repos.charges.insert(charge({}));
    const old = await t.repos.charges.insert(
      charge({ chargedAt: `${LAST_MONTH}-05`, cardId: null, merchant: 'Old Shop', serviceKey: 'm:old', sources: ['sms-notification'] }),
    );
    await render(<PaymentHistoryScreen />);
    await screen.findByTestId(`history-charge-${visa.id}`);

    await fireEvent.press(screen.getByTestId('history-chip-month'));
    await fireEvent.press(screen.getByTestId(`history-month-sheet-option-${LAST_MONTH}`));
    await waitFor(() => expect(screen.queryByTestId(`history-charge-${visa.id}`)).toBeNull());
    expect(await screen.findByTestId('history-summary')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('history-chip-month'));
    await fireEvent.press(screen.getByTestId('history-month-sheet-option-'));
    expect(await screen.findByTestId(`history-charge-${visa.id}`)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('history-chip-source'));
    await fireEvent.press(screen.getByTestId('history-source-sheet-option-manual'));
    await waitFor(() => expect(screen.queryByTestId(`history-charge-${old.id}`)).toBeNull());
    await fireEvent.press(screen.getByTestId('history-chip-source'));
    await fireEvent.press(screen.getByTestId('history-source-sheet-option-'));
    expect(await screen.findByTestId(`history-charge-${old.id}`)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('history-chip-card'));
    await fireEvent.press(screen.getByTestId('history-card-sheet-option-unassigned'));
    await waitFor(() => expect(screen.queryByTestId(`history-charge-${visa.id}`)).toBeNull());
    expect(screen.getByText(`${HISTORY.card}: ${HISTORY.unassigned}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('history-chip-card'));
    await fireEvent.press(screen.getByTestId('history-card-sheet-option-'));
    expect(await screen.findByTestId(`history-charge-${visa.id}`)).toBeTruthy();
    expect(screen.queryByTestId('history-summary')).toBeNull();

    await fireEvent.press(screen.getByTestId('history-chip-status'));
    await fireEvent.press(screen.getByTestId('history-status-sheet-option-confirmed'));
    expect(await screen.findByText(`${HISTORY.status}: ${HISTORY.confirmed}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('history-chip-status'));
    await fireEvent.press(screen.getByTestId('history-status-sheet-option-'));
    await waitFor(() => expect(screen.queryByTestId('history-summary')).toBeNull());
  });

  it('labels an expired card in the card sheet', async () => {
    await t.repos.charges.insert(charge({}));
    await render(<PaymentHistoryScreen />, [...CARDS, { ...card('old', 'Old Card', '0000'), expMonth: 1, expYear: 2020 }]);
    await screen.findByTestId('history-add-charge');
    await fireEvent.press(screen.getByTestId('history-chip-card'));
    expect(screen.getByText('Old Card (Expired)')).toBeTruthy();
  });

  it('Add charge prefills the filtered card', async () => {
    await t.repos.charges.insert(charge({}));
    mockParams = { filters: { cardId: 'visa' } };
    await render(<PaymentHistoryScreen />);
    await fireEvent.press(await screen.findByTestId('history-add-charge'));
    expect(mockNavigate).toHaveBeenCalledWith('ChargeForm', { mode: 'add', cardId: 'visa' });
  });

  it('Add charge on an empty ledger opens the form without a card', async () => {
    await render(<PaymentHistoryScreen />);
    await fireEvent.press(await screen.findByTestId('history-empty-add'));
    expect(mockNavigate).toHaveBeenCalledWith('ChargeForm', { mode: 'add' });
  });

  it('a charge row opens its actions, naming the linked subscription', async () => {
    const sub = await t.repos.subscriptions.create(
      {
        cardId: 'visa',
        serviceName: 'Streamly',
        amountMinor: 29900,
        currency: 'PHP',
        cycle: 'monthly',
        nextChargeDate: day(20),
        manageUrl: null,
        status: 'active',
      },
      { origin: 'manual', serviceKey: 'streamly' },
    );
    const row = await t.repos.charges.insert(charge({ subscriptionId: sub.id, merchant: 'STREAMLY', serviceKey: 'streamly' }));
    await render(<PaymentHistoryScreen />);
    await fireEvent.press(await screen.findByTestId(`history-charge-${row.id}`));
    expect(await screen.findByText('Streamly')).toBeTruthy();
    expect(screen.getByTestId('charge-view-subscription')).toBeTruthy();
  });

  it('the "no match" state clears every filter', async () => {
    const row = await t.repos.charges.insert(charge({ cardId: 'visa' }));
    mockParams = { filters: { cardId: 'travel', search: 'bakery' } };
    await render(<PaymentHistoryScreen />);
    expect(screen.getByTestId('history-search').props.value).toBe('bakery');
    await fireEvent.press(await screen.findByTestId('history-no-match-clear'));
    expect(await screen.findByTestId(`history-charge-${row.id}`)).toBeTruthy();
    expect(screen.getByTestId('history-search').props.value).toBe('');
  });
});
