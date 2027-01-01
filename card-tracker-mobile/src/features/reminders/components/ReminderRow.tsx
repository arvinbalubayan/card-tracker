import { useState } from 'react';

import { AppButton } from '../../../components/AppButton';
import { DetailRow } from '../../../components/DetailRow';
import { RadioSheet } from '../../../components/RadioSheet';
import { useSnackbar } from '../../../context/SnackbarContext';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { formatLongDate, formatShortDate, toDateOnly } from '../../../utils/dates';
import { setSubscriptionReminder } from '../../subscriptions/ledgerService';
import { ledgerChanged } from '../../subscriptions/ledgerSlice';
import type { Subscription } from '../../subscriptions/types';
import { leadLabel, OVERRIDE, defaultLeadLabel } from '../copy';
import { askForNotifications } from '../permission';
import { REMINDER_PREFIX } from '../planner';
import { useReminderPermission } from '../useReminderPermission';
import { useReminderStatus } from '../useReminderPlan';
import { formatReminderTime } from './RemindersSection';
import { fromOptionId, reminderOptions, toOptionId } from './ReminderField';

function timeOf(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Subscription detail → Reminder (5.7.2, AC12): the value, when it's next due, and Change. */
export function ReminderRow({ subscription }: { subscription: Subscription }) {
  const dispatch = useAppDispatch();
  const snackbar = useSnackbar();
  const defaultDays = useAppSelector((s) => s.settings.renewalLeadDays);
  const permission = useReminderPermission();
  const status = useReminderStatus(`${REMINDER_PREFIX.renewal}${subscription.id}`);
  const [open, setOpen] = useState(false);

  const value = subscription.reminderLeadDays;
  const effective = value ?? defaultDays;
  const valueLabel = value === null ? defaultLeadLabel(defaultDays) : leadLabel(value);

  let sub: string | undefined;
  let spokenSub = '';
  if (subscription.status === 'cancelled') sub = OVERRIDE.detailCancelled;
  else if (!subscription.nextChargeDate) sub = OVERRIDE.detailNoDate;
  else if (effective <= 0) sub = undefined;
  else if (permission.state === 'blocked' || permission.state === 'channelOff') sub = OVERRIDE.detailBlocked;
  else if (status.kind === 'scheduled') {
    const at = new Date(status.reminder.fireAt);
    const time = formatReminderTime(timeOf(status.reminder.fireAt));
    sub = OVERRIDE.detailNext(`${formatShortDate(toDateOnly(at))}, ${time}`);
    spokenSub = `Next reminder ${formatLongDate(toDateOnly(at))} at ${time}.`;
  } else if (status.kind === 'deferred') sub = OVERRIDE.detailDeferred;
  else if (status.kind === 'dueNow') sub = OVERRIDE.detailDueNow;
  const spokenValue = value === null ? `use default, ${leadLabel(defaultDays)}` : valueLabel;

  async function pick(next: ReturnType<typeof fromOptionId>) {
    if (next === value) return;
    try {
      await setSubscriptionReminder(subscription.id, next);
      dispatch(ledgerChanged());
      snackbar.show(OVERRIDE.saved(subscription.serviceName, next === null ? defaultLeadLabel(defaultDays) : leadLabel(next)));
    } catch {
      snackbar.show(OVERRIDE.failed);
      return;
    }
    // Picking a day value is an explicit ask (F7).
    if (next !== null && next > 0 && permission.state !== 'allowed') {
      await askForNotifications(dispatch).catch(() => false);
      permission.refresh();
    }
  }

  return (
    <>
      <DetailRow
        label={OVERRIDE.label}
        value={valueLabel}
        sub={sub}
        testID="reminder-row"
        a11yLabel={`${OVERRIDE.label}, ${spokenValue}.${spokenSub ? ` ${spokenSub}` : sub ? ` ${sub}.` : ''}`}
        action={
          <AppButton
            label={OVERRIDE.change}
            variant="text"
            accessibilityLabel={OVERRIDE.changeA11y(subscription.serviceName)}
            onPress={() => setOpen(true)}
            testID="reminder-change"
          />
        }
      />
      <RadioSheet
        visible={open}
        title={OVERRIDE.sheetTitle(subscription.serviceName)}
        options={reminderOptions(defaultDays)}
        value={toOptionId(value)}
        onSelect={(id) => void pick(fromOptionId(id))}
        onClose={() => setOpen(false)}
        testID="reminder-sheet"
      />
    </>
  );
}
