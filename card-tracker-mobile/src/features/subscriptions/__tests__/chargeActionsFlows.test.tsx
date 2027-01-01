import { fireEvent, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { renderWithProviders } from '../../../../test/renderWithProviders';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { createAppStore } from '../../../store';
import type { Card } from '../../cards/types';
import { confirmCharge } from '../../receipts/receiptService';
import { ChargeActions, MOVE_FAILED } from '../components/ChargeActions';
import { deleteCharge, moveCharge } from '../ledgerService';
import type { Charge } from '../types';

// Fixing one charge (AC22, AC19): move, delete and confirm, and what happens when they fail.
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, push: jest.fn() }),
}));
jest.mock('../ledgerService', () => ({ moveCharge: jest.fn(async () => undefined), deleteCharge: jest.fn(async () => undefined) }));
jest.mock('../../receipts/receiptService', () => ({ confirmCharge: jest.fn(async () => undefined) }));

const visa = {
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
} as Card;
const travel = { ...visa, id: 'travel', nickname: 'Travel Card', last4: '9876' };

const charge: Charge = {
  id: 'ch-1',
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
  reviewState: 'unconfirmed',
  cardRemoved: false,
  createdAt: 't',
};

let store: ReturnType<typeof createAppStore>;
async function render(onClose = jest.fn()) {
  store = createAppStore({ cards: { items: [visa, travel], status: 'ready' } }, { reminders: false });
  await renderWithProviders(
    <Provider store={store}>
      <SnackbarProvider>
        <ChargeActions charge={charge} onClose={onClose} />
      </SnackbarProvider>
    </Provider>,
  );
  return onClose;
}

beforeEach(() => {
  jest.mocked(moveCharge).mockReset().mockResolvedValue(undefined);
  jest.mocked(deleteCharge).mockReset().mockResolvedValue(undefined);
  jest.mocked(confirmCharge).mockReset().mockResolvedValue(undefined as never);
  mockNavigate.mockClear();
});

it('moves the charge to another card (not its own) and says later receipts follow', async () => {
  const onClose = await render();
  await fireEvent.press(screen.getByTestId('charge-move'));
  expect(screen.queryByTestId('charge-move-picker-card-visa')).toBeNull();
  await fireEvent.press(screen.getByTestId('charge-move-picker-card-travel'));
  expect(moveCharge).toHaveBeenCalledWith(charge, 'travel');
  expect(screen.getByText('Moved to Travel Card. Corner Bakery receipts without card digits will go there too.')).toBeTruthy();
  expect(onClose).toHaveBeenCalled();
  expect(store.getState().ledger.version).toBe(1);
});

it('says so when a move fails', async () => {
  jest.mocked(moveCharge).mockRejectedValueOnce(new Error('locked'));
  await render();
  await fireEvent.press(screen.getByTestId('charge-move'));
  await fireEvent.press(screen.getByTestId('charge-move-picker-card-travel'));
  expect(screen.getByText(MOVE_FAILED)).toBeTruthy();
  expect(store.getState().ledger.version).toBe(0);
});

it('Add a card from the move picker opens the card form', async () => {
  await render();
  await fireEvent.press(screen.getByTestId('charge-move'));
  await fireEvent.press(screen.getByTestId('charge-move-picker-add'));
  expect(mockNavigate).toHaveBeenCalledWith('CardForm', { mode: 'add' });
});

it('deletes after confirming, and says so when it fails', async () => {
  const onClose = await render();
  await fireEvent.press(screen.getByTestId('charge-delete'));
  expect(screen.getByText(/Corner Bakery, ₱450.00 on .* will be deleted from this phone/)).toBeTruthy();
  await fireEvent.press(screen.getByTestId('charge-delete-cancel'));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(deleteCharge).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByTestId('charge-delete'));
  await fireEvent.press(screen.getByTestId('charge-delete-confirm'));
  expect(deleteCharge).toHaveBeenCalledWith('ch-1');
  expect(screen.getByText('Charge deleted.')).toBeTruthy();

  jest.mocked(deleteCharge).mockRejectedValueOnce(new Error('locked'));
  await fireEvent.press(screen.getByTestId('charge-delete'));
  await fireEvent.press(screen.getByTestId('charge-delete-confirm'));
  expect(screen.getByText(MOVE_FAILED)).toBeTruthy();
});

it('says so when confirming fails', async () => {
  jest.mocked(confirmCharge).mockRejectedValueOnce(new Error('locked'));
  await render();
  await fireEvent.press(screen.getByTestId('charge-confirm'));
  expect(screen.getByText(MOVE_FAILED)).toBeTruthy();
});
