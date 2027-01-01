import { isDateOnly } from '../../utils/dates';
import { isAmountMinorInRange, isSubscriptionCycle, parseAmountInput, type AmountInputError } from '../../utils/money';
import { validateHttpsUrl } from '../../utils/url';
import { looksLikeCardNumber } from '../../utils/validation';
import type { ReminderLeadDays, SubscriptionInput } from './types';

export const SERVICE_NAME_MAX = 40;

export const subscriptionMessages = {
  nameRequired: 'Enter the service name.',
  nameTooLong: `Use ${SERVICE_NAME_MAX} characters or fewer.`,
  nameCardNumber: 'This looks like a card number. Use a name instead.',
  amountRequired: 'Enter the amount, for example 549.00.',
  amountInvalid: 'Use numbers only, for example 1,299.00.',
  amountZero: 'The amount must be more than 0.',
  amountDecimals: 'Use up to 2 decimal places.',
  amountTooLarge: 'That amount looks too large.',
  cycleRequired: "Choose how often it's charged.",
} as const;

export function validateServiceName(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return subscriptionMessages.nameRequired;
  if (trimmed.length > SERVICE_NAME_MAX) return subscriptionMessages.nameTooLong;
  if (looksLikeCardNumber(trimmed)) return subscriptionMessages.nameCardNumber;
  return null;
}

export function amountErrorMessage(error: AmountInputError, currency: string): string {
  switch (error) {
    case 'empty':
      return subscriptionMessages.amountRequired;
    case 'invalid':
      return subscriptionMessages.amountInvalid;
    case 'zero':
      return subscriptionMessages.amountZero;
    case 'decimals':
      return subscriptionMessages.amountDecimals;
    case 'noDecimals':
      return `${currency} amounts have no decimals.`;
    case 'tooLarge':
      return subscriptionMessages.amountTooLarge;
  }
}

export function validateAmountText(value: string, currency: string): string | null {
  const result = parseAmountInput(value, currency);
  return result.ok ? null : amountErrorMessage(result.error, currency);
}

export function validateManageUrl(value: string): string | null {
  return value.trim() === '' ? null : validateHttpsUrl(value);
}

export class InvalidSubscriptionError extends Error {
  constructor(field: string) {
    // Name the field only, never the value.
    super(`Invalid subscription field: ${field}.`);
    this.name = 'InvalidSubscriptionError';
  }
}

/**
 * Defence in depth for the repository: the form already validates, but nothing invalid is
 * written. Returns the input with the name and link trimmed.
 */
/**
 * The amount, currency, cycle and next date, checked the same way for the form and for a
 * subscription updated from a receipt (applyCharge). Throws InvalidSubscriptionError.
 */
export function checkBillingFields(
  input: Pick<SubscriptionInput, 'amountMinor' | 'currency' | 'cycle' | 'nextChargeDate'>,
): void {
  if (!isAmountMinorInRange(input.amountMinor, input.currency)) throw new InvalidSubscriptionError('amountMinor');
  if (!/^[A-Z]{3}$/.test(input.currency)) throw new InvalidSubscriptionError('currency');
  if (!isSubscriptionCycle(input.cycle)) throw new InvalidSubscriptionError('cycle');
  if (input.nextChargeDate !== null && !isDateOnly(input.nextChargeDate)) {
    throw new InvalidSubscriptionError('nextChargeDate');
  }
}

export const REMINDER_LEAD_OPTIONS: readonly ReminderLeadDays[] = [0, 1, 3, 7, 14];

export function isReminderLeadDays(value: unknown): value is ReminderLeadDays {
  return (REMINDER_LEAD_OPTIONS as readonly unknown[]).includes(value);
}

export function normaliseSubscriptionInput(input: SubscriptionInput): SubscriptionInput {
  if (validateServiceName(input.serviceName)) throw new InvalidSubscriptionError('serviceName');
  checkBillingFields(input);
  const manageUrl = input.manageUrl?.trim() ?? '';
  if (manageUrl !== '' && validateHttpsUrl(manageUrl)) throw new InvalidSubscriptionError('manageUrl');
  if (input.status !== 'active' && input.status !== 'cancelled') throw new InvalidSubscriptionError('status');
  if (input.reminderLeadDays !== undefined && input.reminderLeadDays !== null && !isReminderLeadDays(input.reminderLeadDays)) {
    throw new InvalidSubscriptionError('reminderLeadDays');
  }
  return {
    ...input,
    serviceName: input.serviceName.trim(),
    manageUrl: manageUrl === '' ? null : manageUrl,
  };
}
