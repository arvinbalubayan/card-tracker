import { StyleSheet } from 'react-native';

import {
  alertsAllowed,
  ensureChargeChannel,
  getAlertPermission,
  requestAlertPermission,
} from '../../../api/notifications/chargeAlerts';
import { AppButton } from '../../../components/AppButton';
import { Banner } from '../../../components/Banner';
import { SettingsRow } from '../../../components/SettingsRow';
import type { useSnackbar } from '../../../context/SnackbarContext';
import type { AppDispatch } from '../../../store';
import { openAppNotificationSettings } from '../../../utils/platform';
import { saveSettings } from '../../settings/settingsSlice';
import { ALERT_ROW, DISCLOSURE, STATUS_ROW } from '../copy';
import type { SmsAccessStatus } from '../useSmsAccessStatus';

/** The "Bank SMS" status row (5.2.1, AC2). */
export function BankSmsStatusRow({
  status,
  onOpen,
  onTurnOff,
}: {
  status: SmsAccessStatus;
  onOpen: (mode: 'setup' | 'info') => void;
  onTurnOff: () => void;
}) {
  const row = {
    on: { pill: STATUS_ROW.pillOn, tone: 'primary' as const, sub: STATUS_ROW.on, hint: STATUS_ROW.infoHint },
    off: { pill: STATUS_ROW.pillOff, tone: 'neutral' as const, sub: STATUS_ROW.off, hint: STATUS_ROW.setupHint },
    paused: { pill: STATUS_ROW.pillOff, tone: 'neutral' as const, sub: STATUS_ROW.paused, hint: STATUS_ROW.setupHint },
    unavailable: { pill: STATUS_ROW.pillUnavailable, tone: 'neutral' as const, sub: STATUS_ROW.unavailable, hint: undefined },
    checking: { pill: null, tone: 'neutral' as const, sub: STATUS_ROW.off, hint: undefined },
  }[status];
  const pressable = status === 'on' || status === 'off' || status === 'paused';
  const a11y =
    status === 'checking' ? `${STATUS_ROW.label}, checking` : `${STATUS_ROW.label}: ${row.pill ?? ''}. ${row.sub}.`;
  return (
    <SettingsRow
      variant="status"
      testID="bank-sms-row"
      label={STATUS_ROW.label}
      subLabel={row.sub}
      pill={row.pill ? { label: row.pill, tone: row.tone } : null}
      onPress={pressable ? () => onOpen(status === 'on' ? 'info' : 'setup') : undefined}
      disabled={!pressable}
      accessibilityLabel={a11y}
      accessibilityHint={row.hint}
      below={
        status === 'on' ? (
          <AppButton
            label={DISCLOSURE.turnOff}
            variant="text"
            accessibilityLabel={STATUS_ROW.turnOffLabel}
            accessibilityHint={DISCLOSURE.opensSettingsHint}
            onPress={onTurnOff}
            style={styles.linkButton}
            testID="bank-sms-turn-off"
          />
        ) : undefined
      }
    />
  );
}

export type AlertNotice = 'none' | 'asking' | 'refused' | 'stopped';

/**
 * F4: turning the alert on. Creates the channel, then asks for POST_NOTIFICATIONS on Android 13+
 * only if it isn't granted and Android will still ask. Returns the notice to show.
 */
export async function turnAlertsOn(
  dispatch: AppDispatch,
  snackbar: ReturnType<typeof useSnackbar>,
  messages: { on: string; failed: string },
): Promise<AlertNotice> {
  await ensureChargeChannel();
  let permission = await getAlertPermission();
  if (!permission.granted) {
    if (!permission.canAskAgain) return 'refused';
    permission = await requestAlertPermission();
    if (!permission.granted) return 'refused';
  }
  try {
    await dispatch(saveSettings({ chargeAlertsEnabled: true })).unwrap();
    snackbar.show(messages.on);
  } catch {
    snackbar.show(messages.failed);
  }
  return 'none';
}

/** F4 step 4: the switch is on but notifications are now blocked, so it is saved off. */
export async function reconcileAlerts(dispatch: AppDispatch, enabled: boolean): Promise<AlertNotice> {
  if (!enabled) return 'none';
  if (await alertsAllowed().catch(() => true)) return 'none';
  await dispatch(saveSettings({ chargeAlertsEnabled: false })).unwrap().catch(() => undefined);
  return 'stopped';
}

/** "Notify me when a charge is recorded" (5.2.2, AC11). Android only. */
export function ChargeAlertRow({
  smsOn,
  enabled,
  notice,
  onToggle,
}: {
  smsOn: boolean;
  enabled: boolean;
  notice: AlertNotice;
  onToggle: (next: boolean) => void;
}) {
  const message = notice === 'refused' ? ALERT_ROW.refused : notice === 'stopped' ? ALERT_ROW.stopped : null;
  return (
    <SettingsRow
      variant="switch"
      testID="charge-alert-row"
      label={ALERT_ROW.label}
      subLabel={smsOn ? ALERT_ROW.subLabel : ALERT_ROW.needsSms}
      value={enabled && notice !== 'asking'}
      disabled={!smsOn || notice === 'asking'}
      onValueChange={onToggle}
      below={
        message ? (
          <Banner tone="warning" icon="bell-off-outline" message={message} live testID={`charge-alert-${notice}`}>
            <AppButton
              label={ALERT_ROW.openSettings}
              variant="text"
              onPress={() => void openAppNotificationSettings()}
              style={styles.linkButton}
              testID="charge-alert-open-settings"
            />
          </Banner>
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  linkButton: { alignSelf: 'flex-start', paddingHorizontal: 0, minHeight: 48 },
});
