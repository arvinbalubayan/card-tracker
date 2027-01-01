import { DEFAULT_CURRENCY } from '../../constants/currencies';
import { daysBetween, isDateOnly, toDateOnly } from '../../utils/dates';
import { amountInputText, parseAmountInput } from '../../utils/money';
import type { ChargeInput } from './ledgerService';
import type { Charge } from './types';
import { subscriptionMessages, validateAmountText, validateServiceName } from './validation';

/** The charge form (Insights 5.3): the same validators as the subscription form, in charge wording. */
export interface ChargeFormValues {
  merchant: string;
  amount: string;
  currency: string;
  /** "YYYY-MM-DD", or null (legacy data only). */
  chargedAt: string | null;
  cardId: string | null;
}

export type ChargeFormField = 'merchant' | 'amount' | 'chargedAt';

export const CHARGE_FIELD_ORDER: readonly ChargeFormField[] = ['merchant', 'amount', 'chargedAt'];

export const chargeMessages = {
  merchantRequired: 'Enter the merchant or shop name.',
  dateRequired: 'Choose the date of the charge.',
  dateFuture: "The date can't be later than today.",
} as const;

export function initialChargeValues(options: { charge?: Charge; cardId?: string | null; today?: Date } = {}): ChargeFormValues {
  const { charge } = options;
  if (charge) {
    return {
      merchant: charge.merchant,
      amount: amountInputText(charge.amountMinor, charge.currency),
      currency: charge.currency,
      chargedAt: isDateOnly(charge.chargedAt) ? charge.chargedAt : null,
      cardId: charge.cardId,
    };
  }
  return {
    merchant: '',
    amount: '',
    currency: DEFAULT_CURRENCY,
    chargedAt: toDateOnly(options.today ?? new Date()),
    cardId: options.cardId ?? null,
  };
}

export function validateChargeField(field: ChargeFormField, values: ChargeFormValues, today: string): string | null {
  switch (field) {
    case 'merchant': {
      const error = validateServiceName(values.merchant);
      return error === subscriptionMessages.nameRequired ? chargeMessages.merchantRequired : error;
    }
    case 'amount':
      return validateAmountText(values.amount, values.currency);
    case 'chargedAt':
      if (!values.chargedAt || !isDateOnly(values.chargedAt)) return chargeMessages.dateRequired;
      return daysBetween(today, values.chargedAt) > 0 ? chargeMessages.dateFuture : null;
  }
}

export function validateChargeForm(values: ChargeFormValues, today: string): Partial<Record<ChargeFormField, string>> {
  const errors: Partial<Record<ChargeFormField, string>> = {};
  for (const field of CHARGE_FIELD_ORDER) {
    const error = validateChargeField(field, values, today);
    if (error) errors[field] = error;
  }
  return errors;
}

export function visibleChargeError(
  field: ChargeFormField,
  values: ChargeFormValues,
  touched: Partial<Record<ChargeFormField, boolean>>,
  submitted: boolean,
  today: string,
): string | null {
  const value = values[field];
  const show = submitted || (touched[field] === true && value !== '' && value !== null) || field === 'chargedAt';
  return show ? validateChargeField(field, values, today) : null;
}

export function toChargeInput(values: ChargeFormValues, today: string): ChargeInput | null {
  if (Object.keys(validateChargeForm(values, today)).length > 0 || !values.chargedAt) return null;
  const amount = parseAmountInput(values.amount, values.currency);
  if (!amount.ok) return null;
  return {
    merchant: values.merchant.trim(),
    amountMinor: amount.minor,
    currency: values.currency,
    chargedAt: values.chargedAt,
    cardId: values.cardId,
  };
}

export function isChargeFormDirty(current: ChargeFormValues, initial: ChargeFormValues): boolean {
  return (Object.keys(current) as (keyof ChargeFormValues)[]).some((key) => current[key] !== initial[key]);
}
