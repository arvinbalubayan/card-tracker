import { fireEvent, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { addCard, createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';
import { renderWithProviders } from '../../../../test/renderWithProviders';
import type { Repositories } from '../../../api/db';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { createAppStore } from '../../../store';
import type { Card } from '../../cards/types';
import type { NewCharge, SubscriptionInput } from '../../subscriptions/types';
import { dismissCopy, UNASSIGNED_FAILED, UnassignedScreen } from '../screens/UnassignedScreen';

// The Unassigned inbox (5.9, AC8, AC16) on a real in-memory ledger. Made-up data only.
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
}));
let mockRepos: () => Promise<Repositories>;
jest.mock('../../../api/db', () => ({
  ...jest.requireActual('../../../api/db'),
  getRepositories: () => mockRepos(),
  getExistingRepositories: async () => null,
}));

const visa: Card = {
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
  createdAt: 't',
  updatedAt: 't',
};

const charge = (over: Partial<NewCharge> = {}): NewCharge => ({
  cardId: null,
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
  cardId: null,
  serviceName: 'Streamly',
  amountMinor: 29900,
  currency: 'PHP',
  cycle: 'monthly',
  nextChargeDate: null,
  manageUrl: null,
  status: 'active',
};

let t: LedgerDb;

beforeEach(async () => {
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  t = await createLedgerDb();
  mockRepos = async () => t.repos;
  await addCard(t.db, { id: 'visa', nickname: 'Everyday Visa', last4: '1234' });
});
afterEach(() => t.db.close());

async function render(cards: Card[] = [visa]) {
  const store = createAppStore({ cards: { items: cards, status: 'ready' } }, { reminders: false });
  await renderWithProviders(
    <Provider store={store}>
      <SnackbarProvider>
        <UnassignedScreen />
      </SnackbarProvider>
    </Provider>,
  );
}

describe('UnassignedScreen', () => {
  it('says "All sorted" with nothing to sort, and goes back', async () => {
    await render();
    expect(await screen.findByTestId('unassigned-empty')).toBeTruthy();
    await fireEvent.press(screen.getByText('Back to subscriptions'));
    expect(mockGoBack).toHaveBeenCalled();
  });

  it('shows an error with Try again', async () => {
    let fail = true;
    mockRepos = async () => {
      if (fail) throw new Error('locked');
      return t.repos;
    };
    await render();
    expect(await screen.findByTestId('unassigned-error')).toBeTruthy();
    fail = false;
    await fireEvent.press(screen.getByText('Try again'));
    expect(await screen.findByTestId('unassigned-empty')).toBeTruthy();
  });

  it('asks for a card first when there are none', async () => {
    await t.repos.charges.insert(charge());
    await render([]);
    expect(await screen.findByTestId('unassigned-no-cards')).toBeTruthy();
  });

  it('assigns a charge to a card, suggesting the card its digits match', async () => {
    const one = await t.repos.charges.insert(charge({ cardLast4: '1234' }));
    await render();
    const key = `charge:${one.id}`;
    expect((await screen.findByTestId(`unassigned-reason-${key}`)).props.children).toBe('The receipt says the card ends in 1234.');
    expect(screen.getByText(/One-time/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`unassigned-assign-${key}`));
    await fireEvent.press(screen.getByTestId('card-picker-card-visa'));
    expect(
      await screen.findByText('Moved to Everyday Visa. Corner Bakery receipts without card digits will go there too.'),
    ).toBeTruthy();
    expect(await t.repos.charges.get(one.id)).toMatchObject({ cardId: 'visa' });
    expect(await screen.findByTestId('unassigned-empty')).toBeTruthy();
  });

  it('says so when assigning fails, and Add a card opens the card form', async () => {
    const one = await t.repos.charges.insert(charge());
    await render();
    const key = `charge:${one.id}`;
    await fireEvent.press(await screen.findByTestId(`unassigned-assign-${key}`));
    mockRepos = async () => {
      throw new Error('locked');
    };
    await fireEvent.press(screen.getByTestId('card-picker-card-visa'));
    expect(await screen.findByText(UNASSIGNED_FAILED)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`unassigned-assign-${key}`));
    await fireEvent.press(screen.getByTestId('card-picker-add'));
    expect(mockNavigate).toHaveBeenCalledWith('CardForm', { mode: 'add' });
  });

  it("dismisses a subscription's charges as one item, after asking", async () => {
    const sub = await t.repos.subscriptions.create(streamly, { origin: 'receipt', serviceKey: 'm:streamly' });
    await t.repos.charges.insert(charge({ merchant: 'Streamly', serviceKey: 'm:streamly', subscriptionId: sub.id, chargedAt: '2026-11-20' }));
    await t.repos.charges.insert(charge({ merchant: 'Streamly', serviceKey: 'm:streamly', subscriptionId: sub.id }));
    await render();
    const key = `group:${sub.id}`;
    expect(await screen.findByText('Streamly · 2 charges')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`unassigned-dismiss-${key}`));
    expect(screen.getByText('Dismiss 2 Streamly charges?')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('dismiss-cancel'));
    await fireEvent.press(screen.getByTestId(`unassigned-dismiss-${key}`));
    await fireEvent.press(screen.getByTestId('dismiss-confirm'));
    expect(await screen.findByText('2 charges dismissed.')).toBeTruthy();
    expect(await t.repos.subscriptions.get(sub.id)).not.toBeNull();
  });

  it('dismisses one charge, and says so when that fails', async () => {
    const one = await t.repos.charges.insert(charge());
    const two = await t.repos.charges.insert(charge({ merchant: 'Cafe', serviceKey: 'm:cafe' }));
    await render();
    await fireEvent.press(await screen.findByTestId(`unassigned-dismiss-charge:${one.id}`));
    await fireEvent.press(screen.getByTestId('dismiss-confirm'));
    expect(await screen.findByText('Charge dismissed.')).toBeTruthy();
    mockRepos = async () => {
      throw new Error('locked');
    };
    await fireEvent.press(screen.getByTestId(`unassigned-dismiss-charge:${two.id}`));
    await fireEvent.press(screen.getByTestId('dismiss-confirm'));
    expect(await screen.findByText(UNASSIGNED_FAILED)).toBeTruthy();
  });

  it('reads a group with its amount, cycle, sources and digits spelled out', async () => {
    const sub = await t.repos.subscriptions.create(streamly, { origin: 'receipt', serviceKey: 'm:streamly' });
    await t.repos.charges.insert(
      charge({ merchant: 'Streamly', serviceKey: 'm:streamly', subscriptionId: sub.id, cardLast4: '4821', sources: ['shared-text', 'pasted-text'] }),
    );
    await render();
    const summary = await screen.findByLabelText(/^Streamly, 1 charge/);
    expect(summary.props.accessibilityLabel).toMatch(/299.00 Philippine pesos monthly/);
    expect(summary.props.accessibilityLabel).toMatch(/No card ending in 4 8 2 1\./);
    expect(summary.props.accessibilityLabel).toMatch(/From shared text and pasted text\.$/);
  });

  it('reads a group with no amount or cycle', async () => {
    const sub = await t.repos.subscriptions.create(streamly, { origin: 'receipt', serviceKey: 'm:streamly' });
    await t.db.runAsync('UPDATE subscriptions SET amount_minor = NULL, cycle = NULL WHERE id = ?;', [sub.id]);
    await t.repos.charges.insert(charge({ merchant: 'Streamly', serviceKey: 'm:streamly', subscriptionId: sub.id }));
    await render();
    expect(await screen.findByText('Streamly · 1 charge')).toBeTruthy();
    expect(screen.getByLabelText(/^Streamly, 1 charge, latest/)).toBeTruthy();
  });
});

describe('dismissCopy', () => {
  it('words one charge of a subscription', () => {
    const item = {
      kind: 'group',
      key: 'group:s',
      subscription: { serviceName: 'Streamly' },
      charges: [{}],
      latest: '2026-12-20',
    } as never;
    expect(dismissCopy(item)).toEqual({
      title: 'Dismiss 1 Streamly charge?',
      body: "It'll be deleted from this phone. The Streamly subscription stays in your list.",
    });
  });
});
