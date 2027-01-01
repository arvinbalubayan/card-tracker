import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { addCard, createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';
import { renderWithProviders } from '../../../../test/renderWithProviders';
import type { Repositories } from '../../../api/db';
import { DEFAULT_SETTINGS } from '../../../api/db/settingsRepository';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { createAppStore } from '../../../store';
import { toDateOnly } from '../../../utils/dates';
import type { Card } from '../../cards/types';
import { CHARGE_FORM, CHARGE_SAVED } from '../chargeCopy';
import { ChargeFormScreen } from '../screens/ChargeFormScreen';
import type { NewCharge, SubscriptionInput } from '../types';

// Add a charge by hand and edit a charge (Insights 5.3, AC4, AC5) through the real ledger.
// Made-up merchants, services and cards only.
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockDispatch = jest.fn();
let mockParams: object = { mode: 'add' };
const mockPrevent: { enabled: boolean; onRemove?: (e: { data: { action: object } }) => void } = { enabled: false };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, dispatch: mockDispatch }),
  useRoute: () => ({ key: 'r', name: 'ChargeForm', params: mockParams }),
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
const CARDS = [card('visa', 'Everyday Visa', '1234'), card('travel', 'Travel Card', '9876'), card('spare', 'Spare Card', '5555')];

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

let t: LedgerDb;

beforeEach(async () => {
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  mockDispatch.mockClear();
  t = await createLedgerDb();
  mockRepos = async () => t.repos;
  for (const c of CARDS) await addCard(t.db, { id: c.id, nickname: c.nickname, last4: c.last4 });
});
afterEach(() => t.db.close());

async function render(params: object) {
  mockParams = params;
  const store = createAppStore(
    {
      cards: { items: CARDS, status: 'ready' },
      settings: { ...DEFAULT_SETTINGS, onboardingDone: true, reminderPermissionAskedAt: 'x', status: 'ready' } as never,
    },
    { reminders: false },
  );
  await renderWithProviders(
    <Provider store={store}>
      <SnackbarProvider>
        <ChargeFormScreen />
      </SnackbarProvider>
    </Provider>,
  );
}

async function fill(merchant: string, amount: string) {
  await fireEvent.changeText(await screen.findByTestId('input-merchant'), merchant);
  await fireEvent.changeText(screen.getByTestId('input-charge-amount'), amount);
}

describe('ChargeFormScreen: add (AC4)', () => {
  it('saves a one-time charge to the card it was opened for', async () => {
    await render({ mode: 'add', cardId: 'travel' });
    await fill('Corner Bakery', '450');
    await fireEvent.press(screen.getByTestId('charge-form-save'));
    expect(await screen.findByText(CHARGE_SAVED.toCard('Travel Card'))).toBeTruthy();
    expect(mockGoBack).toHaveBeenCalled();
    expect(await t.repos.charges.listRecentForCard('travel', 5)).toEqual([
      expect.objectContaining({ merchant: 'Corner Bakery', amountMinor: 45000, sources: ['manual'] }),
    ]);
  });

  it('saves to Unassigned without a card', async () => {
    await render({ mode: 'add' });
    expect(await screen.findByText(CHARGE_FORM.noCardHelper)).toBeTruthy();
    await fill('Corner Bakery', '450');
    await fireEvent.press(screen.getByTestId('charge-form-save-header'));
    expect(await screen.findByText(CHARGE_SAVED.unassigned)).toBeTruthy();
  });

  it('says it joined the subscription on that card', async () => {
    await t.repos.subscriptions.create(streamly, { origin: 'manual', serviceKey: 'm:streamly' });
    await render({ mode: 'add', cardId: 'visa' });
    await fill('Streamly', '299');
    await fireEvent.press(screen.getByTestId('charge-form-save'));
    expect(await screen.findByText(CHARGE_SAVED.joined('Streamly'))).toBeTruthy();
  });

  it('says a subscription was made when it repeats a charge a month before', async () => {
    const today = new Date();
    const monthAgo = toDateOnly(new Date(today.getFullYear(), today.getMonth() - 1, today.getDate()));
    await t.repos.charges.insert(charge({ merchant: 'Cloud Box', serviceKey: 'm:cloud-box', chargedAt: monthAgo, amountMinor: 9900 }));
    await render({ mode: 'add', cardId: 'visa' });
    await fill('Cloud Box', '99');
    await fireEvent.press(screen.getByTestId('charge-form-save'));
    expect(await screen.findByText(CHARGE_SAVED.created('Cloud Box', 'monthly'))).toBeTruthy();
  });

  it('asks about a possible duplicate, naming an unconfirmed one, and adds only when told to', async () => {
    const today = toDateOnly(new Date());
    await t.repos.charges.insert(
      charge({ cardId: null, chargedAt: today, reviewState: 'unconfirmed', sources: ['sms-notification'], smsOrigins: ['messaging'] }),
    );
    await render({ mode: 'add' });
    await fill('Corner Bakery', '450');
    await fireEvent.press(screen.getByTestId('charge-form-save'));
    expect(await screen.findByTestId('charge-duplicate-dialog')).toBeTruthy();
    expect(screen.getByText(new RegExp(CHARGE_FORM.duplicateUnconfirmed))).toBeTruthy();
    expect(screen.getByText(/on Unassigned\./)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('charge-duplicate-back'));
    expect(mockGoBack).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('charge-form-save'));
    await fireEvent.press(await screen.findByTestId('charge-duplicate-add'));
    expect(await screen.findByText(CHARGE_SAVED.unassigned)).toBeTruthy();
  });

  it('shows the save error when saving fails', async () => {
    await render({ mode: 'add' });
    await fill('Corner Bakery', '450');
    mockRepos = async () => {
      throw new Error('locked');
    };
    await fireEvent.press(screen.getByTestId('charge-form-save'));
    expect(await screen.findByTestId('charge-save-error')).toBeTruthy();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('asks before discarding, and Cancel and Add a card navigate', async () => {
    await render({ mode: 'add' });
    await fill('Corner Bakery', '');
    expect(mockPrevent.enabled).toBe(true);
    const action = { type: 'GO_BACK' };
    await act(async () => mockPrevent.onRemove?.({ data: { action } }));
    expect(screen.getByText(CHARGE_FORM.discardAdd)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('charge-discard-keep'));
    await act(async () => mockPrevent.onRemove?.({ data: { action } }));
    await fireEvent.press(screen.getByTestId('charge-discard-confirm'));
    expect(mockDispatch).toHaveBeenCalledWith(action);
    await fireEvent.press(screen.getByTestId('charge-form-cancel'));
    expect(mockGoBack).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('select-charge-card'));
    await fireEvent.press(screen.getByTestId('select-charge-card-picker-add'));
    expect(mockNavigate).toHaveBeenCalledWith('CardForm', { mode: 'add' });
  });

  it('focuses the amount when only the amount is wrong', async () => {
    await render({ mode: 'add' });
    await fill('Corner Bakery', '0');
    await fireEvent.press(screen.getByTestId('charge-form-save'));
    expect(screen.getByText('The amount must be more than 0.')).toBeTruthy();
  });
});

describe('ChargeFormScreen: edit (AC5)', () => {
  it('closes when the charge is gone, or cannot be read', async () => {
    await render({ mode: 'edit', chargeId: 'missing' });
    await waitFor(() => expect(mockGoBack).toHaveBeenCalledTimes(1));
    mockRepos = async () => {
      throw new Error('locked');
    };
    await render({ mode: 'edit', chargeId: 'x' });
    await waitFor(() => expect(mockGoBack).toHaveBeenCalledTimes(2));
  });

  it('saves a change in place', async () => {
    const one = await t.repos.charges.insert(charge());
    await render({ mode: 'edit', chargeId: one.id });
    await fireEvent.changeText(await screen.findByTestId('input-charge-amount'), '500');
    await fireEvent.press(screen.getByTestId('charge-form-save'));
    expect(await screen.findByText(CHARGE_SAVED.edited)).toBeTruthy();
    expect((await t.repos.charges.get(one.id))?.amountMinor).toBe(50000);
  });

  it('moving a one-time charge says later receipts follow', async () => {
    const one = await t.repos.charges.insert(charge());
    await render({ mode: 'edit', chargeId: one.id });
    await fireEvent.press(await screen.findByTestId('select-charge-card'));
    await fireEvent.press(screen.getByTestId('select-charge-card-picker-card-travel'));
    expect(screen.getByText(CHARGE_FORM.moveOneTime('Corner Bakery'))).toBeTruthy();
    await fireEvent.press(screen.getByTestId('charge-form-save'));
    expect(await screen.findByText(CHARGE_SAVED.moved('Travel Card'))).toBeTruthy();
  });

  it('an edited newest subscription charge updates the subscription', async () => {
    const sub = await t.repos.subscriptions.create(streamly, { origin: 'manual', serviceKey: 'm:streamly' });
    const one = await t.repos.charges.insert(charge({ merchant: 'Streamly', serviceKey: 'm:streamly', subscriptionId: sub.id, amountMinor: 29900 }));
    await render({ mode: 'edit', chargeId: one.id });
    expect(await screen.findByText(CHARGE_FORM.bannerNewest('Streamly'))).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('input-merchant'), 'Streamly HD');
    expect(screen.getByText(CHARGE_FORM.staysPart('Streamly'))).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('input-charge-amount'), '349');
    await fireEvent.press(screen.getByTestId('charge-form-save'));
    expect(await screen.findByText(CHARGE_SAVED.editedSubscription('Streamly'))).toBeTruthy();
  });

  it('says whether a moved subscription charge joins or leaves, for the card now chosen', async () => {
    const sub = await t.repos.subscriptions.create(streamly, { origin: 'manual', serviceKey: 'm:streamly' });
    await t.repos.subscriptions.create({ ...streamly, cardId: 'travel' }, { origin: 'manual', serviceKey: 'm:streamly' });
    const one = await t.repos.charges.insert(charge({ merchant: 'Streamly', serviceKey: 'm:streamly', subscriptionId: sub.id }));
    await render({ mode: 'edit', chargeId: one.id });
    await fireEvent.press(await screen.findByTestId('select-charge-card'));
    await fireEvent.press(screen.getByTestId('select-charge-card-picker-card-travel'));
    expect(await screen.findByText(CHARGE_FORM.moveJoins('Streamly', 'Travel Card'))).toBeTruthy();
    await fireEvent.press(screen.getByTestId('select-charge-card'));
    await fireEvent.press(screen.getByTestId('select-charge-card-picker-card-spare'));
    expect(await screen.findByText(CHARGE_FORM.moveLeaves('Streamly', 'Everyday Visa'))).toBeTruthy();
  });

  it('editing an unconfirmed charge says it is still not confirmed', async () => {
    const one = await t.repos.charges.insert(
      charge({ reviewState: 'unconfirmed', sources: ['sms-notification'], smsOrigins: ['messaging'] }),
    );
    await render({ mode: 'edit', chargeId: one.id });
    expect(await screen.findByText(CHARGE_FORM.bannerUnconfirmed)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('input-charge-amount'), '500');
    await fireEvent.press(screen.getByTestId('charge-form-save'));
    expect(await screen.findByText(CHARGE_SAVED.editedUnconfirmed)).toBeTruthy();
    await act(async () => mockPrevent.onRemove?.({ data: { action: {} } }));
  });

  it('deletes after confirming, and shows the save error when that fails', async () => {
    const one = await t.repos.charges.insert(charge());
    await render({ mode: 'edit', chargeId: one.id });
    await fireEvent.press(await screen.findByTestId('charge-form-delete'));
    await fireEvent.press(screen.getByTestId('charge-form-delete-cancel'));
    const repos = mockRepos;
    mockRepos = async () => {
      throw new Error('locked');
    };
    await fireEvent.press(screen.getByTestId('charge-form-delete'));
    await fireEvent.press(screen.getByTestId('charge-form-delete-confirm'));
    expect(await screen.findByTestId('charge-save-error')).toBeTruthy();
    mockRepos = repos;
    await fireEvent.press(screen.getByTestId('charge-form-delete'));
    await fireEvent.press(screen.getByTestId('charge-form-delete-confirm'));
    expect(await screen.findByText(CHARGE_SAVED.deleted)).toBeTruthy();
    expect(await t.repos.charges.get(one.id)).toBeNull();
  });

  it('asks before discarding an edit', async () => {
    const one = await t.repos.charges.insert(charge());
    await render({ mode: 'edit', chargeId: one.id });
    await fireEvent.changeText(await screen.findByTestId('input-merchant'), 'Cafe');
    await act(async () => mockPrevent.onRemove?.({ data: { action: {} } }));
    expect(screen.getByText(CHARGE_FORM.discardEdit)).toBeTruthy();
  });
});
