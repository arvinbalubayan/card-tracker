import { fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '../../../../test/renderWithProviders';
import { SubscriptionForm } from '../components/SubscriptionForm';
import { initialSubscriptionValues } from '../subscriptionFormState';
import type { Subscription, SubscriptionInput } from '../types';
import { subscriptionMessages } from '../validation';

const existing: Subscription[] = [
  {
    id: 's1', cardId: null, serviceName: 'Netflix', serviceKey: 'netflix', amountMinor: 54900, currency: 'PHP', cycle: 'monthly',
    nextChargeDate: null, manageUrl: null, status: 'active', origin: 'manual', createdAt: 't', updatedAt: 't',
  } as Subscription,
];

async function setup(overrides: Partial<Parameters<typeof SubscriptionForm>[0]> = {}) {
  const onSubmit = jest.fn<Promise<void>, [SubscriptionInput]>(async () => undefined);
  await renderWithProviders(
    <SubscriptionForm
      mode="add"
      initial={initialSubscriptionValues()}
      cards={[]}
      existing={[]}
      onSubmit={onSubmit}
      onCancel={jest.fn()}
      {...overrides}
    />,
  );
  return { onSubmit };
}

describe('SubscriptionForm (5.8, AC13, AC14)', () => {
  it('turns autofill off on the name and link fields', async () => {
    await setup();
    for (const id of ['input-service-name', 'input-manage-url']) {
      expect(screen.getByTestId(id).props).toMatchObject({
        autoComplete: 'off',
        importantForAutofill: 'no',
        autoCorrect: false,
        spellCheck: false,
      });
    }
  });

  it('starts on PHP and Monthly, and validates on Save', async () => {
    const { onSubmit } = await setup();
    expect(screen.getByTestId('segment-cycle-monthly').props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(screen.getByTestId('subscription-form-save'));
    expect(screen.getByText(subscriptionMessages.nameRequired)).toBeTruthy();
    expect(screen.getByText(subscriptionMessages.amountRequired)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('rejects a card number as the name and an http link', async () => {
    const { onSubmit } = await setup();
    await fireEvent.changeText(screen.getByTestId('input-service-name'), '4111 1111 1111 1111');
    await fireEvent.changeText(screen.getByTestId('input-amount'), '549');
    await fireEvent.changeText(screen.getByTestId('input-manage-url'), 'http://example.com');
    await fireEvent.press(screen.getByTestId('subscription-form-save'));
    expect(screen.getByText(subscriptionMessages.nameCardNumber)).toBeTruthy();
    expect(screen.getByText('Use a link that starts with https://')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('fills a known service\'s manage link and saves minor units', async () => {
    const { onSubmit } = await setup();
    await fireEvent.changeText(screen.getByTestId('input-service-name'), 'Spotify');
    await fireEvent(screen.getByTestId('input-service-name'), 'blur');
    await fireEvent.changeText(screen.getByTestId('input-amount'), '1,299.50');
    await fireEvent.press(screen.getByTestId('subscription-form-save'));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ serviceName: 'Spotify', amountMinor: 129950, currency: 'PHP', cycle: 'monthly', cardId: null }),
    );
    expect(onSubmit.mock.calls[0]![0].manageUrl).toMatch(/^https:\/\/.*spotify\.com/);
  });

  it('asks before adding a duplicate on the same card', async () => {
    const { onSubmit } = await setup({ existing });
    await fireEvent.changeText(screen.getByTestId('input-service-name'), 'netflix');
    await fireEvent.changeText(screen.getByTestId('input-amount'), '549');
    await fireEvent.press(screen.getByTestId('subscription-form-save'));
    expect(screen.getByTestId('subscription-duplicate-dialog')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('subscription-duplicate-add'));
    expect(onSubmit).toHaveBeenCalled();
  });

  it('shows the prefill banner when opened from a receipt', async () => {
    await setup({ prefilled: true, initial: initialSubscriptionValues({ prefill: { amountMinor: 125000, currency: 'PHP' } }) });
    expect(screen.getByTestId('prefill-banner')).toBeTruthy();
    expect(screen.getByTestId('input-amount').props.value).toBe('1250.00');
  });
});

describe('SubscriptionForm edge cases', () => {
  const card = { id: 'visa', nickname: 'Everyday Visa', brand: 'visa', last4: '1234', colorId: 'midnight' } as never;
  const saved = { ...existing[0]!, cardId: 'visa' } as Subscription;

  it('shows field errors on blur, before Save', async () => {
    await setup();
    await fireEvent.changeText(screen.getByTestId('input-amount'), 'abc');
    await fireEvent(screen.getByTestId('input-amount'), 'blur');
    expect(screen.getByText(subscriptionMessages.amountInvalid)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('input-manage-url'), 'http://example.com');
    await fireEvent(screen.getByTestId('input-manage-url'), 'blur');
    expect(screen.getByText('Use a link that starts with https://')).toBeTruthy();
  });

  it('saves the chosen currency', async () => {
    const { onSubmit } = await setup();
    await fireEvent.changeText(screen.getByTestId('input-service-name'), 'Cloud Box');
    await fireEvent.changeText(screen.getByTestId('input-amount'), '9.99');
    await fireEvent.press(screen.getByTestId('select-currency'));
    await fireEvent.press(screen.getByTestId('select-currency-option-USD'));
    await fireEvent.press(screen.getByTestId('subscription-form-save'));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ currency: 'USD', amountMinor: 999 }));
  });

  it('"Go back" on the duplicate warning saves nothing', async () => {
    const { onSubmit } = await setup({ existing });
    await fireEvent.changeText(screen.getByTestId('input-service-name'), 'Netflix');
    await fireEvent.changeText(screen.getByTestId('input-amount'), '549');
    await fireEvent.press(screen.getByTestId('subscription-form-save'));
    await fireEvent.press(screen.getByTestId('subscription-duplicate-back'));
    expect(screen.queryByTestId('subscription-duplicate-dialog')).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it.each([
    [1, [card], /Its 1 charge stays on Everyday Visa as one-time charges\./],
    [3, [], /Its 3 charges stay in your records as one-time charges\./],
    [0, [card], /^Netflix will be removed from this phone\./],
  ])('the Delete dialog for %i charges says where they stay', async (chargeCount, cards, body) => {
    await setup({
      mode: 'edit',
      subscription: saved,
      initial: initialSubscriptionValues({ subscription: saved }),
      cards,
      chargeCount,
      onDelete: jest.fn(async () => undefined),
    });
    await fireEvent.press(screen.getByTestId('subscription-delete'));
    expect(screen.getByText(body)).toBeTruthy();
  });

  it('a failed delete closes the dialog and shows the save error', async () => {
    const onDelete = jest.fn(async () => {
      throw new Error('db');
    });
    await setup({ mode: 'edit', subscription: saved, initial: initialSubscriptionValues({ subscription: saved }), onDelete });
    await fireEvent.press(screen.getByTestId('subscription-delete'));
    await fireEvent.press(screen.getByTestId('subscription-delete-confirm'));
    expect(screen.getByTestId('subscription-save-error')).toBeTruthy();
    expect(screen.queryByTestId('subscription-delete-dialog')).toBeNull();
  });
});
