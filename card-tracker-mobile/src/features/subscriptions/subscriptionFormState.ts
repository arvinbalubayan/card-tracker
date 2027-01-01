import { DEFAULT_CURRENCY } from '../../constants/currencies';
import type { SubscriptionPrefill } from '../../navigation/types';
import { amountInputText, parseAmountInput, type SubscriptionCycle } from '../../utils/money';
import type { ReminderLeadDays, Subscription, SubscriptionInput, SubscriptionStatus } from './types';
import { subscriptionMessages, validateAmountText, validateManageUrl, validateServiceName } from './validation';

export interface SubscriptionFormValues {
  serviceName: string;
  amount: string;
  currency: string;
  cycle: SubscriptionCycle | null;
  nextChargeDate: string | null;
  cardId: string | null;
  manageUrl: string;
  status: SubscriptionStatus;
  /** Null: "Use default" (Insights AC12). */
  reminderLeadDays: ReminderLeadDays | null;
}

export type SubscriptionFormField = 'serviceName' | 'amount' | 'cycle' | 'manageUrl';

/** Top to bottom, to focus the first invalid field. */
export const SUBSCRIPTION_FIELD_ORDER: readonly SubscriptionFormField[] = ['serviceName', 'amount', 'cycle', 'manageUrl'];

/** Add mode starts on PHP and Monthly (decision 10); edit mode starts from the subscription. */
export function initialSubscriptionValues(
  options: { subscription?: Subscription; prefill?: SubscriptionPrefill; cardId?: string | null } = {},
): SubscriptionFormValues {
  const { subscription, prefill } = options;
  if (subscription) {
    const currency = subscription.currency ?? DEFAULT_CURRENCY;
    return {
      serviceName: subscription.serviceName,
      amount: subscription.amountMinor !== null ? amountInputText(subscription.amountMinor, currency) : '',
      currency,
      cycle: subscription.cycle,
      nextChargeDate: subscription.nextChargeDate,
      cardId: subscription.cardId,
      manageUrl: subscription.manageUrl ?? '',
      status: subscription.status,
      reminderLeadDays: subscription.reminderLeadDays,
    };
  }
  const currency = prefill?.currency ?? DEFAULT_CURRENCY;
  return {
    serviceName: prefill?.serviceName ?? '',
    amount: prefill?.amountMinor !== undefined ? amountInputText(prefill.amountMinor, currency) : '',
    currency,
    cycle: prefill?.cycle ?? 'monthly',
    nextChargeDate: prefill?.nextChargeDate ?? null,
    cardId: prefill?.cardId ?? options.cardId ?? null,
    manageUrl: prefill?.manageUrl ?? '',
    status: 'active',
    reminderLeadDays: null,
  };
}

export function validateSubscriptionField(field: SubscriptionFormField, values: SubscriptionFormValues): string | null {
  switch (field) {
    case 'serviceName':
      return validateServiceName(values.serviceName);
    case 'amount':
      return validateAmountText(values.amount, values.currency);
    case 'cycle':
      return values.cycle ? null : subscriptionMessages.cycleRequired;
    case 'manageUrl':
      return validateManageUrl(values.manageUrl);
  }
}

export function validateSubscriptionForm(values: SubscriptionFormValues): Partial<Record<SubscriptionFormField, string>> {
  const errors: Partial<Record<SubscriptionFormField, string>> = {};
  for (const field of SUBSCRIPTION_FIELD_ORDER) {
    const error = validateSubscriptionField(field, values);
    if (error) errors[field] = error;
  }
  return errors;
}

/** Errors to show now: after the field was left with something in it, or after a Save attempt. */
export function visibleSubscriptionError(
  field: SubscriptionFormField,
  values: SubscriptionFormValues,
  touched: Partial<Record<SubscriptionFormField, boolean>>,
  submitted: boolean,
): string | null {
  const value = values[field];
  const show = submitted || (touched[field] === true && value !== '' && value !== null);
  return show ? validateSubscriptionField(field, values) : null;
}

export function toSubscriptionInput(values: SubscriptionFormValues): SubscriptionInput | null {
  if (Object.keys(validateSubscriptionForm(values)).length > 0 || !values.cycle) return null;
  const amount = parseAmountInput(values.amount, values.currency);
  if (!amount.ok) return null;
  const manageUrl = values.manageUrl.trim();
  return {
    cardId: values.cardId,
    serviceName: values.serviceName.trim(),
    amountMinor: amount.minor,
    currency: values.currency,
    cycle: values.cycle,
    nextChargeDate: values.nextChargeDate,
    manageUrl: manageUrl === '' ? null : manageUrl,
    status: values.status,
    reminderLeadDays: values.reminderLeadDays,
  };
}

export function isSubscriptionFormDirty(current: SubscriptionFormValues, initial: SubscriptionFormValues): boolean {
  return (Object.keys(current) as (keyof SubscriptionFormValues)[]).some((key) => current[key] !== initial[key]);
}

/** Another active subscription with the same name (any case) on the same card (5.8). */
export function findDuplicateSubscription(
  existing: readonly Subscription[],
  input: Pick<SubscriptionInput, 'serviceName' | 'cardId'>,
  excludeId?: string,
): Subscription | undefined {
  const name = input.serviceName.trim().toLocaleLowerCase();
  return existing.find(
    (s) =>
      s.id !== excludeId &&
      s.status === 'active' &&
      s.cardId === input.cardId &&
      s.serviceName.trim().toLocaleLowerCase() === name,
  );
}
