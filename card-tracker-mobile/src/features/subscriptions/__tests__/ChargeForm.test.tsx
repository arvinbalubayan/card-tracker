import { fireEvent, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { renderWithProviders } from '../../../../test/renderWithProviders';
import { SnackbarProvider } from '../../../context/SnackbarContext';
import { createAppStore } from '../../../store';
import type { Card } from '../../cards/types';
import { CHARGE_FORM } from '../chargeCopy';
import { initialChargeValues } from '../chargeFormState';
import { ChargeForm, type ChargeFormProps } from '../components/ChargeForm';
import type { Charge, Subscription } from '../types';

// Insights AC4, AC5: the charge form. Made-up cards, merchants and amounts only.
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn() }),
}));

const TODAY = new Date(2027, 0, 1, 12);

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

const existing: Charge = {
  id: 'ch-1',
  cardId: 'visa',
  subscriptionId: 'sub-1',
  merchant: 'Streamly',
  serviceKey: 'm:streamly',
  amountMinor: 29900,
  currency: 'PHP',
  chargedAt: '2026-12-20',
  cardBrand: null,
  cardFirst4: null,
  cardLast4: null,
  sources: ['shared-text'],
  reviewState: 'confirmed',
  cardRemoved: false,
  createdAt: '2026-12-20T02:00:00.000Z',
};

const subscription = { id: 'sub-1', serviceName: 'Streamly', serviceKey: 'm:streamly', cardId: 'visa' } as Subscription;

async function render(props: Partial<ChargeFormProps> = {}) {
  const onSubmit = jest.fn(async () => undefined);
  const store = createAppStore({ cards: { items: CARDS, status: 'ready' } }, { reminders: false });
  await renderWithProviders(
    <Provider store={store}>
      <SnackbarProvider>
        <ChargeForm
          mode="add"
          initial={initialChargeValues({ cardId: 'visa', today: TODAY })}
          cards={CARDS}
          onSubmit={onSubmit}
          onCancel={jest.fn()}
          today={TODAY}
          {...props}
        />
      </SnackbarProvider>
    </Provider>,
  );
  return { onSubmit };
}

describe('ChargeForm: add (AC4)', () => {
  it('asks for the merchant and the amount before saving', async () => {
    const { onSubmit } = await render();
    expect(screen.getByText(CHARGE_FORM.addTitle)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('charge-form-save'));
    expect(screen.getByText('Enter the merchant or shop name.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('saves the parsed input in minor units, dated today by default', async () => {
    const { onSubmit } = await render();
    await fireEvent.changeText(screen.getByTestId('input-merchant'), '  Corner Bakery ');
    await fireEvent.changeText(screen.getByTestId('input-charge-amount'), '450.50');
    await fireEvent.press(screen.getByTestId('charge-form-save'));
    expect(onSubmit).toHaveBeenCalledWith({
      merchant: 'Corner Bakery',
      amountMinor: 45050,
      currency: 'PHP',
      chargedAt: '2027-01-01',
      cardId: 'visa',
    });
  });

  it('says where a charge without a card goes', async () => {
    await render({ initial: initialChargeValues({ today: TODAY }) });
    expect(screen.getByText(CHARGE_FORM.noCardHelper)).toBeTruthy();
  });

  it('asks "This charge may already be here" and only adds when told to', async () => {
    const findDuplicate = jest.fn(async () => ({ ...existing, merchant: 'Corner Bakery', subscriptionId: null }));
    const { onSubmit } = await render({ findDuplicate });
    await fireEvent.changeText(screen.getByTestId('input-merchant'), 'Corner Bakery');
    await fireEvent.changeText(screen.getByTestId('input-charge-amount'), '299');
    await fireEvent.press(screen.getByTestId('charge-form-save'));
    expect(screen.getByText(CHARGE_FORM.duplicateTitle)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('charge-duplicate-add'));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('shows the save error and keeps what was typed', async () => {
    const onSubmit = jest.fn(async () => Promise.reject(new Error('db')));
    await render({ onSubmit });
    await fireEvent.changeText(screen.getByTestId('input-merchant'), 'Corner Bakery');
    await fireEvent.changeText(screen.getByTestId('input-charge-amount'), '10');
    await fireEvent.press(screen.getByTestId('charge-form-save'));
    expect(screen.getByTestId('charge-save-error')).toBeTruthy();
    expect(screen.getByTestId('input-merchant').props.value).toBe('Corner Bakery');
  });
});

describe('ChargeForm: edit (AC5)', () => {
  const edit = (over: Partial<ChargeFormProps> = {}) =>
    render({
      mode: 'edit',
      charge: existing,
      subscription,
      newest: true,
      initial: initialChargeValues({ charge: existing }),
      ...over,
    });

  it('the newest charge of a subscription says the subscription follows it', async () => {
    await edit();
    expect(screen.getByText(CHARGE_FORM.editTitle)).toBeTruthy();
    expect(screen.getByText(CHARGE_FORM.bannerNewest('Streamly'))).toBeTruthy();
    expect(screen.getByTestId('input-charge-amount').props.value).toBe('299.00');
  });

  it('an older charge says the subscription does not change', async () => {
    await edit({ newest: false });
    expect(screen.getByText(CHARGE_FORM.bannerOlder('Streamly'))).toBeTruthy();
  });

  it('an unconfirmed charge says saving will not confirm it', async () => {
    await edit({ charge: { ...existing, subscriptionId: null, reviewState: 'unconfirmed' }, subscription: null });
    expect(screen.getByText(CHARGE_FORM.bannerUnconfirmed)).toBeTruthy();
  });

  it('renaming a subscription charge says it stays part of it', async () => {
    await edit();
    await fireEvent.changeText(screen.getByTestId('input-merchant'), 'Streamly Premium');
    expect(screen.getByText(CHARGE_FORM.staysPart('Streamly'))).toBeTruthy();
  });

  it('has Delete charge, which asks first', async () => {
    const onDelete = jest.fn(async () => undefined);
    await edit({ onDelete });
    await fireEvent.press(screen.getByTestId('charge-form-delete'));
    await fireEvent.press(screen.getByTestId('charge-form-delete-confirm'));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});
