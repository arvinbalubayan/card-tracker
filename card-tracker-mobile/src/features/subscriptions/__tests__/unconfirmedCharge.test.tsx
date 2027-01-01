import { fireEvent, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { renderWithProviders } from '../../../../test/renderWithProviders';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { createAppStore } from '../../../store';
import { getChargeA11yLabel } from '../../../utils/a11y';
import { confirmCharge } from '../../receipts/receiptService';
import { CONFIRM_COPY, ChargeActions } from '../components/ChargeActions';
import { ChargeRow } from '../components/ChargeRow';
import type { Charge } from '../types';

/** AC19: how a charge read from a Messages text only looks, sounds, and is confirmed. Made-up data. */
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn() }),
}));
jest.mock('../../receipts/receiptService', () => ({ confirmCharge: jest.fn(async () => undefined) }));

const charge: Charge = {
  id: 'ch-1',
  cardId: 'card-1',
  subscriptionId: null,
  merchant: 'Netflix',
  serviceKey: 'netflix',
  amountMinor: 54900,
  currency: 'PHP',
  chargedAt: '2026-12-24',
  cardBrand: null,
  cardFirst4: null,
  cardLast4: '1234',
  sources: ['sms-notification'],
  smsOrigins: ['messaging'],
  reviewState: 'unconfirmed',
  cardRemoved: false,
  createdAt: '2026-12-24T02:00:00.000Z',
};

async function render(ui: React.ReactElement) {
  const store = createAppStore({ cards: { items: [], status: 'ready' } });
  await renderWithProviders(
    <Provider store={store}>
      <SnackbarProvider>{ui}</SnackbarProvider>
    </Provider>,
  );
}

describe('an unconfirmed charge (AC19)', () => {
  it('shows "From SMS · not confirmed"', async () => {
    await render(<ChargeRow charge={charge} testID="row" />);
    expect(screen.getByTestId('charge-unconfirmed').props.children).toBe('From SMS · not confirmed');
  });

  it('tells the screen reader it is not confirmed', async () => {
    await render(<ChargeRow charge={charge} testID="row" />);
    expect(screen.getByTestId('row').props.accessibilityLabel).toBe(
      'Netflix, 549.00 Philippine pesos, December 24, 2026, one-time charge, from SMS, not confirmed.',
    );
    expect(getChargeA11yLabel({ ...charge, reviewState: 'confirmed' })).not.toMatch(/not confirmed/);
  });

  it('shows the usual source line once confirmed', async () => {
    await render(<ChargeRow charge={{ ...charge, reviewState: 'confirmed' }} testID="row" />);
    expect(screen.queryByTestId('charge-unconfirmed')).toBeNull();
    expect(screen.getByText('From SMS')).toBeTruthy();
  });

  it('has "Confirm charge" in its actions, which confirms it', async () => {
    await render(<ChargeActions charge={charge} onClose={jest.fn()} />);
    expect(screen.getByText(CONFIRM_COPY.label)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('charge-confirm'));
    expect(confirmCharge).toHaveBeenCalledWith('ch-1');
    expect(screen.getByText(CONFIRM_COPY.done)).toBeTruthy();
  });

  it('has no "Confirm charge" for a confirmed charge', async () => {
    await render(<ChargeActions charge={{ ...charge, reviewState: 'confirmed' }} onClose={jest.fn()} />);
    expect(screen.queryByTestId('charge-confirm')).toBeNull();
    expect(screen.getByTestId('charge-move')).toBeTruthy();
  });
});
