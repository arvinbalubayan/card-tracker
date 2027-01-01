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
