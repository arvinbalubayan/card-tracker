import { AppSelect } from '../../../components/AppSelect';
import { AppText } from '../../../components/AppText';
import type { ReminderLeadDays } from '../../subscriptions/types';
import { REMINDER_LEAD_OPTIONS } from '../../subscriptions/validation';
import { leadLabel, OVERRIDE, defaultLeadLabel } from '../copy';

type OptionId = 'default' | `${ReminderLeadDays}`;

export function reminderOptions(defaultDays: number): { id: OptionId; label: string }[] {
  return [
    { id: 'default', label: defaultLeadLabel(defaultDays) },
    ...REMINDER_LEAD_OPTIONS.map((d) => ({ id: `${d}` as OptionId, label: leadLabel(d) })),
  ];
}

export function toOptionId(value: ReminderLeadDays | null): OptionId {
  return value === null ? 'default' : (`${value}` as OptionId);
}

export function fromOptionId(id: string): ReminderLeadDays | null {
  if (id === 'default') return null;
  const n = Number(id);
  return (REMINDER_LEAD_OPTIONS as readonly number[]).includes(n) ? (n as ReminderLeadDays) : null;
}

/** The first helper that applies (5.7.1). */
export function reminderFieldHelper(options: {
  cancelled: boolean;
  hasDate: boolean;
  effectiveDays: number;
  blocked: boolean;
}): { text: string; warning: boolean } | null {
  if (options.cancelled) return { text: OVERRIDE.formCancelled, warning: false };
  if (!options.hasDate) return { text: OVERRIDE.formNoDate, warning: false };
  if (options.effectiveDays <= 0) return null;
  if (options.blocked) return { text: OVERRIDE.formBlocked, warning: true };
  return null;
}

/** The subscription form's "Reminder" field (5.7.1, AC12). */
export function ReminderField({
  value,
  defaultDays,
  onChange,
  cancelled,
  hasDate,
  blocked,
}: {
  value: ReminderLeadDays | null;
  defaultDays: number;
  onChange: (value: ReminderLeadDays | null) => void;
  cancelled: boolean;
  hasDate: boolean;
  blocked: boolean;
}) {
  const helper = reminderFieldHelper({ cancelled, hasDate, effectiveDays: value ?? defaultDays, blocked });
  return (
    <AppSelect
      testID="select-reminder"
      label={OVERRIDE.label}
      placeholder={defaultLeadLabel(defaultDays)}
      options={reminderOptions(defaultDays)}
      value={toOptionId(value)}
      onChange={(id) => onChange(fromOptionId(id))}
      helper={
        helper ? (
          <AppText variant="small" color={helper.warning ? 'warning' : 'textSecondary'} style={{ marginTop: 6 }} testID="reminder-helper">
            {helper.text}
          </AppText>
        ) : null
      }
    />
  );
}
