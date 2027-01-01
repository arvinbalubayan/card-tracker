import {
  chargeMessages,
  initialChargeValues,
  isChargeFormDirty,
  toChargeInput,
  validateChargeField,
  visibleChargeError,
} from '../chargeFormState';
import {
  initialSubscriptionValues,
  isSubscriptionFormDirty,
  toSubscriptionInput,
  validateSubscriptionField,
  visibleSubscriptionError,
} from '../subscriptionFormState';
import type { Charge, Subscription } from '../types';
import { subscriptionMessages } from '../validation';

// The subscription and charge form state (5.8, Insights 5.3). Made-up services only.
const subscription: Subscription = {
  id: 's1',
  cardId: 'visa',
  serviceName: 'Netflix',
  serviceKey: 'netflix',
  amountMinor: 54900,
  currency: 'USD',
  cycle: 'yearly',
  nextChargeDate: '2027-01-20',
  manageUrl: 'https://netflix.com',
  status: 'cancelled',
  origin: 'receipt',
  reminderLeadDays: 3,
  createdAt: 't',
  updatedAt: 't',
};

describe('subscription form state', () => {
  it('starts an edit from the subscription', () => {
    expect(initialSubscriptionValues({ subscription })).toEqual({
      serviceName: 'Netflix',
      amount: '549.00',
      currency: 'USD',
      cycle: 'yearly',
      nextChargeDate: '2027-01-20',
      cardId: 'visa',
      manageUrl: 'https://netflix.com',
      status: 'cancelled',
      reminderLeadDays: 3,
    });
  });

  it('fills the gaps of a subscription read from a receipt', () => {
    const values = initialSubscriptionValues({
      subscription: { ...subscription, amountMinor: null, currency: null, manageUrl: null, cycle: null },
    });
    expect(values).toMatchObject({ amount: '', currency: 'PHP', manageUrl: '', cycle: null });
  });

  it('starts an add from the prefill, then the card given, on PHP and Monthly', () => {
    expect(initialSubscriptionValues({ cardId: 'travel' })).toMatchObject({ currency: 'PHP', cycle: 'monthly', cardId: 'travel' });
    expect(initialSubscriptionValues()).toMatchObject({ cardId: null, amount: '' });
    expect(
      initialSubscriptionValues({ cardId: 'travel', prefill: { serviceName: 'Spotify', amountMinor: 1500, currency: 'JPY', cardId: 'visa' } }),
    ).toMatchObject({ serviceName: 'Spotify', amount: '1500', currency: 'JPY', cardId: 'visa' });
  });

  it('requires a cycle', () => {
    const values = { ...initialSubscriptionValues(), cycle: null };
    expect(validateSubscriptionField('cycle', values)).toBe(subscriptionMessages.cycleRequired);
    expect(toSubscriptionInput({ ...values, serviceName: 'Netflix', amount: '549' })).toBeNull();
  });

  it('shows an error after the field is left with something in it, or after Save', () => {
    const values = { ...initialSubscriptionValues(), amount: 'abc' };
    expect(visibleSubscriptionError('amount', values, {}, false)).toBeNull();
    expect(visibleSubscriptionError('amount', values, { amount: true }, false)).toBe(subscriptionMessages.amountInvalid);
    expect(visibleSubscriptionError('serviceName', values, { serviceName: true }, false)).toBeNull();
    expect(visibleSubscriptionError('serviceName', values, {}, true)).toBe(subscriptionMessages.nameRequired);
  });

  it('builds the input with a trimmed name and no empty link', () => {
    expect(toSubscriptionInput({ ...initialSubscriptionValues(), serviceName: ' Netflix ', amount: '549', manageUrl: ' ' })).toEqual({
      cardId: null,
      serviceName: 'Netflix',
      amountMinor: 54900,
      currency: 'PHP',
      cycle: 'monthly',
      nextChargeDate: null,
      manageUrl: null,
      status: 'active',
      reminderLeadDays: null,
    });
  });

  it('is dirty once any value changes', () => {
    const initial = initialSubscriptionValues({ subscription });
    expect(isSubscriptionFormDirty({ ...initial }, initial)).toBe(false);
    expect(isSubscriptionFormDirty({ ...initial, reminderLeadDays: null }, initial)).toBe(true);
  });
});

describe('charge form state', () => {
  const charge = {
    id: 'c1',
    merchant: 'Corner Bakery',
    amountMinor: 1500,
    currency: 'JPY',
    chargedAt: '2026-12-20',
    cardId: 'visa',
  } as Charge;
  const TODAY = '2026-12-23';

  it('starts an edit from the charge, dropping a date that is not a calendar date', () => {
    expect(initialChargeValues({ charge })).toEqual({
      merchant: 'Corner Bakery',
      amount: '1500',
      currency: 'JPY',
      chargedAt: '2026-12-20',
      cardId: 'visa',
    });
    expect(initialChargeValues({ charge: { ...charge, chargedAt: '2026-12-20T00:00:00Z' } }).chargedAt).toBeNull();
  });

  it('starts an add on today, by default the real today', () => {
    expect(initialChargeValues({ today: new Date(2026, 11, 23), cardId: 'visa' })).toMatchObject({
      chargedAt: '2026-12-23',
      cardId: 'visa',
    });
    jest.useFakeTimers({ now: new Date(2026, 0, 2) });
    expect(initialChargeValues()).toMatchObject({ chargedAt: '2026-01-02', cardId: null, currency: 'PHP' });
    jest.useRealTimers();
  });

  it('checks the merchant in charge wording, and the date', () => {
    const values = initialChargeValues({ today: new Date(2026, 11, 23) });
    expect(validateChargeField('merchant', values, TODAY)).toBe(chargeMessages.merchantRequired);
    expect(validateChargeField('merchant', { ...values, merchant: 'x'.repeat(41) }, TODAY)).toBe(subscriptionMessages.nameTooLong);
    expect(validateChargeField('chargedAt', { ...values, chargedAt: null }, TODAY)).toBe(chargeMessages.dateRequired);
    expect(validateChargeField('chargedAt', { ...values, chargedAt: '2026-02-30' }, TODAY)).toBe(chargeMessages.dateRequired);
    expect(validateChargeField('chargedAt', { ...values, chargedAt: '2026-12-24' }, TODAY)).toBe(chargeMessages.dateFuture);
    expect(validateChargeField('chargedAt', values, TODAY)).toBeNull();
  });

  it('always shows a date error, other errors only once touched or after Save', () => {
    const values = { ...initialChargeValues({ today: new Date(2026, 11, 23) }), chargedAt: '2027-01-01', amount: '0' };
    expect(visibleChargeError('chargedAt', values, {}, false, TODAY)).toBe(chargeMessages.dateFuture);
    expect(visibleChargeError('amount', values, {}, false, TODAY)).toBeNull();
    expect(visibleChargeError('amount', values, { amount: true }, false, TODAY)).toBe(subscriptionMessages.amountZero);
    expect(visibleChargeError('merchant', values, { merchant: true }, false, TODAY)).toBeNull();
    expect(visibleChargeError('merchant', values, {}, true, TODAY)).toBe(chargeMessages.merchantRequired);
  });

  it('builds the input only from a valid form', () => {
    const values = initialChargeValues({ charge });
    expect(toChargeInput({ ...values, merchant: ' Cafe ' }, TODAY)).toEqual({
      merchant: 'Cafe',
      amountMinor: 1500,
      currency: 'JPY',
      chargedAt: '2026-12-20',
      cardId: 'visa',
    });
    expect(toChargeInput({ ...values, chargedAt: null }, TODAY)).toBeNull();
  });

  it('is dirty once any value changes', () => {
    const initial = initialChargeValues({ charge });
    expect(isChargeFormDirty({ ...initial }, initial)).toBe(false);
    expect(isChargeFormDirty({ ...initial, cardId: null }, initial)).toBe(true);
  });
});
