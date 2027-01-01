import { StackActions, StackRouter } from '@react-navigation/native';
import { fireEvent, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { SafeAreaProvider } from 'react-native-safe-area-context';

import { renderWithProviders } from '../../../../test/renderWithProviders';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { createAppStore } from '../../../store';
import { ThemeProvider } from '../../../theme/ThemeProvider';
import type { Card } from '../../cards/types';
import { clearAllSessions, createSession, getOpenPreview, getSession, updateSession, type SessionState } from '../receiptSession';
import { outlookForCard, saveReceipt, type ReadReceipt } from '../receiptService';
import {
  matchLabel,
  mergeMessage,
  noCardReason,
  PREVIEW_MESSAGES,
  ReceiptPreviewScreen,
  saveMessage,
} from '../screens/ReceiptPreviewScreen';

const mockNavigation = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), popTo: jest.fn() };
let mockParams: { sessionId: string; fromPaste?: boolean } = { sessionId: '' };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
  useRoute: () => ({ params: mockParams }),
}));
jest.mock('../receiptService', () => ({
  ...jest.requireActual<object>('../receiptService'),
  outlookForCard: jest.fn(),
  saveReceipt: jest.fn(),
}));

const CARDS: Card[] = [
  {
    id: 'visa', nickname: 'Everyday Visa', brand: 'visa', type: 'credit', bank: null, first4: null, last4: '1234',
    expMonth: 8, expYear: 2030, colorId: 'ocean', createdAt: 't', updatedAt: 't',
  },
  {
    id: 'travel', nickname: 'Travel Card', brand: 'mastercard', type: 'credit', bank: null, first4: null, last4: '9876',
    expMonth: 8, expYear: 2030, colorId: 'ocean', createdAt: 't', updatedAt: 't',
  },
] as Card[];

const RECEIPT: ReadReceipt = {
  merchant: 'Netflix',
  serviceKey: 'netflix',
  amountMinor: 54900,
  currency: 'PHP',
  chargedAt: '2026-12-20',
  nextChargeDate: '2027-01-20',
  cardLast4: '1234',
  cardBrand: 'visa',
  isSubscription: true,
  cycle: 'monthly',
  manageUrl: 'https://www.netflix.com/youraccount',
  source: 'rules',
  confidence: 1,
  messageId: 'm',
};

const NO_PLAN = { existing: null, earlier: [] };
const NO_OUTLOOK = { mergeWith: null, repeat: null, hasSubscription: false, plan: NO_PLAN };

function session(state: SessionState, source: 'shared-text' | 'pasted-text' = 'shared-text'): string {
  const id = createSession(source);
  updateSession(id, state);
  return id;
}

function ready(overrides: Partial<ReadReceipt> = {}, match = { cardId: 'visa', reason: 'last4-brand' as const, matchCount: 1 }) {
  return session({
    status: 'ready',
    fingerprint: 'f'.repeat(64),
    receipt: { ...RECEIPT, ...overrides },
    analysis: { duplicate: null, match },
  });
}

async function setup(sessionId: string, fromPaste = false, cards: Card[] = CARDS) {
  mockParams = { sessionId, fromPaste };
  const store = createAppStore({ cards: { items: cards, status: 'ready' } });
  await renderWithProviders(
    <Provider store={store}>
      <SnackbarProvider>
        <ReceiptPreviewScreen />
      </SnackbarProvider>
    </Provider>,
  );
  return store;
}

beforeEach(() => {
  Object.values(mockNavigation).forEach((fn) => fn.mockClear());
  jest.mocked(outlookForCard).mockResolvedValue(NO_OUTLOOK);
  jest.mocked(saveReceipt).mockReset();
});
afterEach(() => clearAllSessions());

describe('ReceiptPreviewScreen (5.4)', () => {
  it('State A: shows the parsed fields and the matched card', async () => {
    const id = ready();
    await setup(id);
    expect(screen.getByTestId('preview-merchant')).toHaveTextContent('Netflix');
    expect(screen.getByTestId('preview-amount')).toHaveTextContent('₱549.00');
    expect(screen.getByTestId('preview-card-label')).toHaveTextContent('Everyday Visa •••• 1234');
    expect(screen.getByTestId('preview-card-reason')).toHaveTextContent('Matched by the last 4 digits and brand');
    expect(screen.getByTestId('preview-source')).toBeTruthy();
    expect(screen.getByText('www.netflix.com')).toBeTruthy();
    expect(getOpenPreview()).toBe(id);
  });

  it('saves, shows the snackbar and closes the flow (AC6)', async () => {
    jest.mocked(saveReceipt).mockResolvedValue({ kind: 'subscriptionCreated', subscriptionId: 's1', cardId: 'visa' });
    const store = await setup(ready());
    await fireEvent.press(screen.getByTestId('preview-save'));
    expect(saveReceipt).toHaveBeenCalledWith(expect.objectContaining({ merchant: 'Netflix' }), 'f'.repeat(64), 'shared-text', {
      cardId: 'visa',
      cardChosen: false,
      isSubscription: true,
      cycle: 'monthly',
      nextChargeDate: '2027-01-20',
    });
    expect(screen.getByText('Netflix added to Everyday Visa.')).toBeTruthy();
    expect(mockNavigation.dispatch).toHaveBeenCalled();
    expect(store.getState().ledger.version).toBe(1);
  });

  it('State B: explains why no card matched', async () => {
    await setup(ready({ cardLast4: '4821' }, { cardId: null, reason: 'no-card', matchCount: 0 } as never));
    expect(screen.getByTestId('preview-card-label')).toHaveTextContent('No matching card');
    expect(screen.getByTestId('preview-card-reason')).toHaveTextContent(
      "No card ending in 4821. It'll go to Unassigned, or choose a card now.",
    );
  });

  it('Change card: says the choice is remembered and saves it as chosen (AC8)', async () => {
    jest.mocked(saveReceipt).mockResolvedValue({ kind: 'oneTime', chargeId: 'c1', cardId: 'travel' });
    await setup(ready({ cardLast4: undefined, isSubscription: false, cycle: undefined }, { cardId: null, reason: 'no-digits', matchCount: 0 } as never));
    expect(screen.getByTestId('preview-card-reason')).toHaveTextContent("The receipt doesn't say which card. It'll go to Unassigned, or choose a card now.");
    await fireEvent.press(screen.getByTestId('preview-change-card'));
    await fireEvent.press(screen.getByTestId('card-picker-card-travel'));
    expect(screen.getByTestId('preview-card-reason')).toHaveTextContent('You chose this card');
    expect(screen.getByTestId('preview-remember')).toHaveTextContent('Netflix receipts without card digits will go to this card.');
    await fireEvent.press(screen.getByTestId('preview-save'));
    expect(jest.mocked(saveReceipt).mock.calls[0]![3]).toMatchObject({ cardId: 'travel', cardChosen: true, isSubscription: false });
    expect(screen.getByText('Charge saved to Travel Card.')).toBeTruthy();
  });

  it('switching to Subscription with no cycle picks Monthly and updates the next charge', async () => {
    await setup(ready({ isSubscription: false, cycle: undefined, nextChargeDate: undefined }));
    expect(screen.queryByTestId('preview-next-charge')).toBeNull();
    await fireEvent.press(screen.getByTestId('preview-type-subscription'));
    expect(screen.getByTestId('preview-cycle-monthly').props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(screen.getByTestId('preview-cycle-yearly'));
    expect(screen.getByTestId('preview-next-charge')).toHaveTextContent(/2027/);
  });

  it('shows the merge notice and hides Type, which has no effect on a merge (AC9)', async () => {
    jest.mocked(outlookForCard).mockResolvedValue({
      mergeWith: { id: 'c0', chargedAt: '2026-12-20', sources: ['shared-text'] } as never,
      repeat: null,
      hasSubscription: false,
      plan: NO_PLAN,
    });
    await setup(ready({}, { cardId: 'visa', reason: 'last4', matchCount: 1 } as never), true);
    expect(screen.getByTestId('preview-merge')).toBeTruthy();
    expect(screen.getByText(/recorded from shared text\. Saving adds shared text as a second source\./)).toBeTruthy();
    expect(screen.queryByTestId('preview-type-subscription')).toBeNull();
    expect(screen.queryByTestId('preview-cycle-monthly')).toBeNull();
    expect(screen.queryByTestId('preview-next-charge')).toBeNull();
  });

  it('shows the repeat helper (AC10)', async () => {
    jest.mocked(outlookForCard).mockResolvedValue({
      mergeWith: null,
      repeat: { cycle: 'monthly', previous: { amountMinor: 54900, currency: 'PHP', chargedAt: '2026-11-20' } as never },
      hasSubscription: false,
      plan: NO_PLAN,
    });
    await setup(ready({ isSubscription: false }, { cardId: 'visa', reason: 'last4', matchCount: 1 } as never));
    expect(screen.getByTestId('preview-type-subscription').props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByText(/Looks like a monthly charge: you were charged ₱549\.00 on/)).toBeTruthy();
  });

  it('shows the next charge the save will store when an earlier charge is newer (R7)', async () => {
    // An older receipt (November) pasted after the December one-off: the new subscription takes
    // its next date from the newest charge, so the preview shows January, not December.
    const december = { id: 'c0', amountMinor: 54900, currency: 'PHP', chargedAt: '2026-12-20', subscriptionId: null } as never;
    jest.mocked(outlookForCard).mockResolvedValue({
      mergeWith: null,
      repeat: { cycle: 'monthly', previous: december },
      hasSubscription: false,
      plan: { existing: null, earlier: [december] },
    });
    await setup(ready({ chargedAt: '2026-11-20', nextChargeDate: undefined }));
    expect(screen.getByTestId('preview-next-charge')).toHaveTextContent(/Jan 20, 2027/);
  });

  it('shows the subscription\'s own next charge when this receipt is older than its charges (R7)', async () => {
    jest.mocked(outlookForCard).mockResolvedValue({
      mergeWith: null,
      repeat: null,
      hasSubscription: true,
      plan: {
        existing: {
          subscription: { id: 's1' } as never,
          snapshot: { amountMinor: 54900, currency: 'PHP', cycle: 'monthly', nextChargeDate: '2027-02-20', latestChargeAt: '2027-01-20' },
        },
        earlier: [],
      },
    });
    await setup(ready());
    expect(screen.getByTestId('preview-next-charge')).toHaveTextContent(/Feb 20, 2027/);
  });

  it('shows a save error and keeps the session', async () => {
    jest.mocked(saveReceipt).mockRejectedValue(new Error('disk'));
    const id = ready();
    await setup(id);
    await fireEvent.press(screen.getByTestId('preview-save'));
    expect(screen.getByText(PREVIEW_MESSAGES.saveError)).toBeTruthy();
    expect(getSession(id)).toBeDefined();
    expect(mockNavigation.dispatch).not.toHaveBeenCalled();
  });

  it('State C: lists what was found and Add by hand replaces the flow with the form (AC4)', async () => {
    await setup(
      session({ status: 'unreadable', fingerprint: 'f'.repeat(64), hints: { amountMinor: 125000, currency: 'PHP', chargedAt: '2026-12-19', cardLast4: '9876' } }, 'pasted-text'),
      true,
    );
    expect(screen.getByText("We couldn't read this one")).toBeTruthy();
    expect(screen.getByText('₱1,250.00')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('preview-add-by-hand'));
    const action = mockNavigation.dispatch.mock.calls[0]![0] as (s: unknown) => { payload: { routes: { name: string; params?: unknown }[] } };
    const result = action({
      routes: [{ key: 't', name: 'Tabs' }, { key: 'p', name: 'PasteReceipt' }, { key: 'r', name: 'ReceiptPreview' }],
      index: 2,
    });
    expect(result.payload.routes.map((r) => r.name)).toEqual(['Tabs', 'SubscriptionForm']);
    expect(result.payload.routes[1]!.params).toEqual({
      mode: 'add',
      prefill: { amountMinor: 125000, currency: 'PHP', nextChargeDate: '2027-01-19', cardId: 'travel' },
    });
  });

  it('State D: already added, with View subscription', async () => {
    const id = session({
      status: 'ready',
      fingerprint: 'f'.repeat(64),
      receipt: RECEIPT,
      analysis: {
        duplicate: { charge: { id: 'c1', merchant: 'Netflix', amountMinor: 54900, currency: 'PHP', chargedAt: '2026-12-20', cardId: 'visa', subscriptionId: 's1' } as never },
        match: { cardId: 'visa', reason: 'last4', matchCount: 1 },
      },
    });
    await setup(id);
    expect(screen.getByText('Already added')).toBeTruthy();
    expect(screen.getByTestId('preview-duplicate-summary')).toHaveTextContent(/Netflix · ₱549\.00 · .* · Everyday Visa/);
    await fireEvent.press(screen.getByTestId('preview-view-subscription'));
    expect(mockNavigation.navigate).not.toHaveBeenCalled();
    const [name, params] = mockNavigation.popTo.mock.calls[0]!;
    expect(name).toBe('Tabs');
    expect(params).toEqual({
      screen: 'SubscriptionsTab',
      params: { screen: 'SubscriptionDetail', params: { subscriptionId: 's1' }, initial: false },
    });

    // What the app stack router does with it: the flow's modals go, and the one Tabs route
    // gets the nested params (no second Tabs on top) (B1).
    const routeNames = ['Tabs', 'CardForm', 'PasteReceipt', 'ReceiptPreview', 'SubscriptionForm'];
    const router = StackRouter({});
    const config = { routeNames, routeParamList: {}, routeGetIdList: {} };
    let state = router.getInitialState(config);
    for (const route of ['PasteReceipt', 'ReceiptPreview'] as const) {
      state = router.getStateForAction(state, StackActions.push(route, {}), config) as typeof state;
    }
    const after = router.getStateForAction(state, StackActions.popTo(name, params), config) as typeof state;
    expect(after.routes.map((r) => r.name)).toEqual(['Tabs']);
    expect(after.routes[0]!.key).toBe(state.routes[0]!.key);
    expect(after.routes[0]!.params).toEqual(params);
  });

  it('State E: too long and no text', async () => {
    await setup(session({ status: 'tooLong' }));
    expect(screen.getByText('This text is too long to read')).toBeTruthy();
  });

  it('State E: no text', async () => {
    await setup(session({ status: 'empty' }));
    expect(screen.getByText("There's no text to read")).toBeTruthy();
  });

  it('starts fresh when a new share replaces the session (keyed by session)', async () => {
    const first = ready({ cardLast4: undefined }, { cardId: null, reason: 'no-digits', matchCount: 0 } as never);
    mockParams = { sessionId: first };
    const store = createAppStore({ cards: { items: CARDS, status: 'ready' } });
    const ui = () => (
      <Provider store={store}>
        <SnackbarProvider>
          <ReceiptPreviewScreen />
        </SnackbarProvider>
      </Provider>
    );
    const view = await renderWithProviders(ui());
    await fireEvent.press(screen.getByTestId('preview-change-card'));
    await fireEvent.press(screen.getByTestId('card-picker-card-travel'));
    expect(screen.getByTestId('preview-card-reason')).toHaveTextContent('You chose this card');
    mockParams = { sessionId: ready({ cardLast4: undefined }, { cardId: null, reason: 'no-digits', matchCount: 0 } as never) };
    await view.rerender(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <ThemeProvider>{ui()}</ThemeProvider>
      </SafeAreaProvider>,
    );
    expect(screen.getByTestId('preview-card-label')).toHaveTextContent('No matching card');
    expect(getSession(first)).toBeUndefined();
  });

  it('closes when the session is gone', async () => {
    await setup('receipt-missing');
    expect(mockNavigation.goBack).toHaveBeenCalled();
  });
});

describe('saveMessage', () => {
  it('matches the table in 5.4', () => {
    expect(saveMessage({ kind: 'subscriptionUpdated', subscriptionId: 's', nextChargeDate: '2027-01-20' }, 'Netflix', CARDS)).toMatch(
      /^Netflix updated\. Next charge .*2027\.$/,
    );
    expect(saveMessage({ kind: 'oneTime', chargeId: 'c', cardId: null }, 'Netflix', CARDS)).toBe(PREVIEW_MESSAGES.unassigned);
    expect(saveMessage({ kind: 'subscriptionCreated', subscriptionId: 's', cardId: null }, 'Netflix', CARDS)).toBe(PREVIEW_MESSAGES.unassigned);
    expect(saveMessage({ kind: 'merged', chargeId: 'c' }, 'Netflix', CARDS)).toBe('Added as a second source for this charge.');
  });
});

describe('Bank SMS on the preview (AC7, AC17)', () => {
  it('says which source the existing charge came from, spoken in full', () => {
    expect(mergeMessage({ chargedAt: '2026-12-20', sources: ['sms-notification'] }, 'shared-text')).toMatch(
      /recorded from SMS\. Saving adds shared text as a second source\.$/,
    );
    expect(mergeMessage({ chargedAt: '2026-12-20', sources: [] }, 'pasted-text')).toMatch(
      /^You already have this charge from Dec 20, 2026\. Saving adds pasted text as a second source\.$/,
    );
  });

  it('has a separate already-added message for a text Bank SMS recorded', () => {
    expect(PREVIEW_MESSAGES.duplicateSms).toBe(
      'Card Tracker already recorded this from your bank text, so nothing new was added.',
    );
  });
});

describe('preview copy helpers', () => {
  it('matchLabel names each reason, and nothing for the rest', () => {
    expect(matchLabel('last4', 'Netflix')).toBe('Matched by the last 4 digits');
    expect(matchLabel('remembered', 'Netflix')).toBe('Your usual card for Netflix');
    expect(matchLabel('none' as never, 'Netflix')).toBeNull();
  });

  it('noCardReason explains a missing card', () => {
    const analysis = (reason: string, matchCount = 0) => ({ duplicate: null, match: { cardId: null, reason, matchCount } }) as never;
    expect(noCardReason(analysis('ambiguous', 2), RECEIPT, true)).toBe('You chose no card.');
    expect(noCardReason(analysis('ambiguous', 2), RECEIPT, false)).toBe('2 of your cards end in 1234.');
    expect(noCardReason(analysis('ambiguous', 2), { ...RECEIPT, cardLast4: undefined }, false)).toBe(
      "The receipt doesn't say which card.",
    );
    expect(noCardReason(analysis('no-match'), RECEIPT, false)).toBe('No card ending in 1234.');
  });

  it('saveMessage covers the remaining outcomes', () => {
    expect(saveMessage({ kind: 'duplicate' }, 'Netflix', CARDS)).toBe(PREVIEW_MESSAGES.duplicate);
    expect(saveMessage({ kind: 'subscriptionUpdated', subscriptionId: 's', nextChargeDate: null } as never, 'Netflix', CARDS)).toBe(
      'Netflix updated.',
    );
    expect(saveMessage({ kind: 'oneTime', chargeId: 'c', cardId: 'travel' }, 'Netflix', CARDS)).toBe('Charge saved to Travel Card.');
  });

  it('mergeMessage reads a source that is not "from …" inline', () => {
    const text = mergeMessage({ chargedAt: '2026-12-20', sources: ['manual'] }, 'pasted-text');
    expect(text).not.toMatch(/recorded/);
    expect(text).toMatch(/, added by hand\. Saving adds pasted text/);
  });
});

describe('ReceiptPreviewScreen edge states', () => {
  it('says it is reading a share', async () => {
    await setup(session({ status: 'reading' }));
    expect(screen.getByLabelText('Reading the shared text')).toBeTruthy();
  });

  it('says it is reading a paste, and Back returns to the paste screen', async () => {
    await setup(session({ status: 'reading' }, 'pasted-text'), true);
    expect(screen.getByLabelText('Reading the pasted text')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('preview-header-leading'));
    expect(mockNavigation.goBack).toHaveBeenCalled();
    expect(mockNavigation.dispatch).not.toHaveBeenCalled();
  });

  it('shows the error state, and Done closes the whole flow, Paste included', async () => {
    await setup(session({ status: 'error' }));
    expect(screen.getByTestId('preview-error')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('preview-done'));
    const reducer = mockNavigation.dispatch.mock.calls[0]![0] as (state: object) => { payload: { routes: { name: string }[]; index: number } };
    const action = reducer({
      key: 'stack',
      index: 2,
      routes: [
        { key: 'a', name: 'Tabs' },
        { key: 'b', name: 'PasteReceipt' },
        { key: 'c', name: 'ReceiptPreview' },
      ],
    });
    expect(action.payload.routes.map((r) => r.name)).toEqual(['Tabs']);
    expect(action.payload.index).toBe(0);
  });

  it('the close button closes the flow for a share', async () => {
    await setup(session({ status: 'empty' }));
    await fireEvent.press(screen.getByTestId('preview-header-leading'));
    expect(mockNavigation.dispatch).toHaveBeenCalled();
  });

  it('keeps the plain preview when the card outlook fails', async () => {
    jest.mocked(outlookForCard).mockRejectedValue(new Error('db'));
    await setup(ready());
    expect(await screen.findByTestId('preview-next-charge')).toBeTruthy();
    expect(screen.queryByTestId('preview-merge')).toBeNull();
  });

  it('already added from a bank text, unassigned and with no subscription', async () => {
    const id = session({
      status: 'ready',
      fingerprint: 'f'.repeat(64),
      receipt: RECEIPT,
      analysis: {
        duplicate: {
          charge: {
            id: 'c1', merchant: '', amountMinor: 54900, currency: 'PHP', chargedAt: '2026-12-20',
            cardId: null, subscriptionId: null, sources: ['sms-notification'],
          } as never,
        },
        match: { cardId: null, reason: 'none', matchCount: 0 } as never,
      },
    });
    await setup(id);
    expect(screen.getByText(PREVIEW_MESSAGES.duplicateSms)).toBeTruthy();
    expect(screen.getByTestId('preview-duplicate-summary')).toHaveTextContent(/^Netflix · ₱549\.00 · .* · Unassigned$/);
    expect(screen.queryByTestId('preview-view-subscription')).toBeNull();
  });

  it('already added with no charge left shows no summary', async () => {
    const id = session({
      status: 'ready',
      fingerprint: 'f'.repeat(64),
      receipt: RECEIPT,
      analysis: { duplicate: { charge: null }, match: { cardId: 'visa', reason: 'last4', matchCount: 1 } },
    });
    await setup(id);
    expect(screen.getByText(PREVIEW_MESSAGES.duplicate)).toBeTruthy();
    expect(screen.queryByTestId('preview-duplicate-summary')).toBeNull();
  });

  it('with no cards, the picker offers Add a card; closing the sheet keeps the preview', async () => {
    await setup(ready({}, { cardId: null, reason: 'no-match', matchCount: 0 } as never), false, []);
    await fireEvent.press(screen.getByTestId('preview-change-card'));
    await fireEvent.press(screen.getByTestId('card-picker-add-first'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('CardForm', { mode: 'add' });
    await fireEvent.press(screen.getByTestId('preview-change-card'));
    await fireEvent.press(screen.getByLabelText('Close', { includeHiddenElements: true }));
    expect(screen.getByTestId('preview-card-label')).toHaveTextContent('No matching card');
  });

  it('choosing no card says so', async () => {
    await setup(ready());
    await fireEvent.press(screen.getByTestId('preview-change-card'));
    await fireEvent.press(screen.getByTestId('card-picker-none'));
    expect(screen.getByTestId('preview-card-reason')).toHaveTextContent(/^You chose no card\./);
    expect(screen.queryByTestId('preview-remember')).toBeNull();
  });
});
