import type { SubscriptionInput } from '../types';
import {
  amountErrorMessage,
  checkBillingFields,
  InvalidSubscriptionError,
  normaliseSubscriptionInput,
  subscriptionMessages,
  validateAmountText,
  validateManageUrl,
  validateServiceName,
} from '../validation';

const input = (over: Partial<SubscriptionInput> = {}): SubscriptionInput => ({
  cardId: null,
  serviceName: 'Netflix',
  amountMinor: 54900,
  currency: 'PHP',
  cycle: 'monthly',
  nextChargeDate: '2027-01-05',
  manageUrl: null,
  status: 'active',
  ...over,
});

describe('form field messages', () => {
  it('checks the service name', () => {
    expect(validateServiceName('  ')).toBe(subscriptionMessages.nameRequired);
    expect(validateServiceName('x'.repeat(41))).toBe(subscriptionMessages.nameTooLong);
    expect(validateServiceName('4111 1111 1111 1111')).toBe(subscriptionMessages.nameCardNumber);
    expect(validateServiceName(' Netflix ')).toBeNull();
  });

  it('has a message for each amount error', () => {
    expect(amountErrorMessage('empty', 'PHP')).toBe(subscriptionMessages.amountRequired);
    expect(amountErrorMessage('invalid', 'PHP')).toBe(subscriptionMessages.amountInvalid);
    expect(amountErrorMessage('zero', 'PHP')).toBe(subscriptionMessages.amountZero);
    expect(amountErrorMessage('decimals', 'PHP')).toBe(subscriptionMessages.amountDecimals);
    expect(amountErrorMessage('noDecimals', 'JPY')).toBe('JPY amounts have no decimals.');
    expect(amountErrorMessage('tooLarge', 'PHP')).toBe(subscriptionMessages.amountTooLarge);
    expect(validateAmountText('1.5', 'JPY')).toBe('JPY amounts have no decimals.');
    expect(validateAmountText('549.00', 'PHP')).toBeNull();
  });

  it('allows an empty manage link', () => {
    expect(validateManageUrl('  ')).toBeNull();
    expect(validateManageUrl('http://example.com')).not.toBeNull();
  });
});

describe('checkBillingFields', () => {
  it.each([
    ['amountMinor', { amountMinor: 0 }],
    ['currency', { currency: 'php' }],
    ['cycle', { cycle: 'daily' as never }],
    ['nextChargeDate', { nextChargeDate: '2027-02-30' }],
  ])('rejects a bad %s, naming only the field', (field, over) => {
    expect(() => checkBillingFields(input(over))).toThrow(new InvalidSubscriptionError(field));
  });

  it('accepts no next date', () => {
    expect(() => checkBillingFields(input({ nextChargeDate: null }))).not.toThrow();
  });
});

describe('normaliseSubscriptionInput', () => {
  it('trims the name and link, and stores an empty link as null', () => {
    expect(normaliseSubscriptionInput(input({ serviceName: ' Netflix ', manageUrl: ' https://netflix.com ' }))).toMatchObject({
      serviceName: 'Netflix',
      manageUrl: 'https://netflix.com',
    });
    expect(normaliseSubscriptionInput(input({ manageUrl: '   ' })).manageUrl).toBeNull();
  });

  it.each([
    ['serviceName', { serviceName: '' }],
    ['manageUrl', { manageUrl: 'http://netflix.com' }],
    ['status', { status: 'paused' as never }],
    ['reminderLeadDays', { reminderLeadDays: 2 as never }],
  ])('rejects a bad %s', (field, over) => {
    expect(() => normaliseSubscriptionInput(input(over))).toThrow(`Invalid subscription field: ${field}.`);
  });

  it('accepts each reminder choice, "Use default" (null) and absent', () => {
    for (const lead of [0, 1, 3, 7, 14, null, undefined] as const) {
      expect(() => normaliseSubscriptionInput(input({ reminderLeadDays: lead }))).not.toThrow();
    }
  });
});
