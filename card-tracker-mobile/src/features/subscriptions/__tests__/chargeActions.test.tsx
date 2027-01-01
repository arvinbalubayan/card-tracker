import { fireEvent, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { renderWithProviders } from '../../../../test/renderWithProviders';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { createAppStore } from '../../../store';
import { ChargeActions, EDIT_COPY } from '../components/ChargeActions';
import { ChargeRow } from '../components/ChargeRow';
import type { Charge } from '../types';

// Insights AC3, AC5: Edit charge and View subscription in a charge's actions. Made-up data.
const mockNavigate = jest.fn();
const mockPush = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, push: mockPush }),
}));

const charge: Charge = {
  id: 'ch-1',
  cardId: null,
  subscriptionId: 'sub-1',
  merchant: 'Streamly',
  serviceKey: 'm:streamly',
  amountMinor: 29900,
  currency: 'PHP',
  chargedAt: '2026-12-24',
  cardBrand: null,
  cardFirst4: null,
  cardLast4: null,
  sources: ['manual'],
  reviewState: 'confirmed',
  cardRemoved: false,
  createdAt: '2026-12-24T02:00:00.000Z',
};

async function render(ui: React.ReactElement) {
  const store = createAppStore({ cards: { items: [], status: 'ready' } }, { reminders: false });
  await renderWithProviders(
    <Provider store={store}>
      <SnackbarProvider>{ui}</SnackbarProvider>
    </Provider>,
  );
}

beforeEach(() => {
  mockNavigate.mockClear();
  mockPush.mockClear();
});

describe('charge actions', () => {
  it('"Edit charge" opens the charge form for that charge', async () => {
    await render(<ChargeActions charge={charge} onClose={jest.fn()} />);
    expect(screen.getByText(EDIT_COPY.label)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('charge-edit'));
    expect(mockNavigate).toHaveBeenCalledWith('ChargeForm', { mode: 'edit', chargeId: 'ch-1' });
  });

  it('"View subscription" only in payment history, for a subscription charge', async () => {
    await render(<ChargeActions charge={charge} onClose={jest.fn()} />);
    expect(screen.queryByTestId('charge-view-subscription')).toBeNull();
  });

  it('"View subscription" opens the subscription in the current stack', async () => {
    await render(<ChargeActions charge={charge} onClose={jest.fn()} showSubscriptionLink subscriptionName="Streamly" />);
    await fireEvent.press(screen.getByTestId('charge-view-subscription'));
    expect(mockPush).toHaveBeenCalledWith('SubscriptionDetail', { subscriptionId: 'sub-1' });
  });

  it('a hand-added Unassigned charge in history reads its card and source', async () => {
    await render(<ChargeRow charge={charge} showCard card={null} testID="row" />);
    expect(screen.getByText('Added by hand')).toBeTruthy();
    expect(screen.getByTestId('row').props.accessibilityLabel).toMatch(/added by hand/);
    expect(screen.getByTestId('row').props.accessibilityLabel).toMatch(/Unassigned/);
  });
});
