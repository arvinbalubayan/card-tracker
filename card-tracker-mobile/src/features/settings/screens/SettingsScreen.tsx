import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { authenticate } from '../../../api/security/biometrics';
import { AppButton } from '../../../components/AppButton';
import { Banner } from '../../../components/Banner';
import { ScreenContainer } from '../../../components/ScreenContainer';
import { SettingsRow, SettingsSection } from '../../../components/SettingsRow';
import { useSnackbar } from '../../../context/SnackbarContext';
import type { SettingsNavigation } from '../../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { openSecuritySettings } from '../../../utils/platform';
import { RemindersSection } from '../../reminders/components/RemindersSection';
import { useReminderPermission } from '../../reminders/useReminderPermission';
import { BankSmsStatusRow, ChargeAlertRow, reconcileAlerts, turnAlertsOn, type AlertNotice } from '../../smsAccess/components/BankSmsRows';
import { SNACKBAR } from '../../smsAccess/copy';
import { useSmsAccessStatus } from '../../smsAccess/useSmsAccessStatus';
import { useTurnOffBankSms } from '../../smsAccess/useTurnOffBankSms';
import { refreshLockAvailability, saveSettings } from '../settingsSlice';

export const NO_LOCK_NOTE =
  "Your phone has no screen lock set up, so App lock is off. Set up a fingerprint, face unlock or PIN in your phone's settings to use it.";

export function SettingsScreen() {
  const navigation = useNavigation<SettingsNavigation>();
  const dispatch = useAppDispatch();
  const snackbar = useSnackbar();
  const enabled = useAppSelector((s) => s.settings.appLockEnabled);
  const available = useAppSelector((s) => s.settings.lockAvailable);
  const [busy, setBusy] = useState(false);
  const unavailable = available === false;

  // Bank SMS (AC2, AC11): the status is read again whenever Settings gets focus.
  const sms = useSmsAccessStatus();
  const alertsEnabled = useAppSelector((s) => s.settings.chargeAlertsEnabled);
  const [alertNotice, setAlertNotice] = useState<AlertNotice>('none');
  const turnOff = useTurnOffBankSms(sms.refresh);
  const refreshSms = sms.refresh;
  // Reminders (5.6.1): the notification state is read again on focus, as Bank SMS is.
  const reminderPermission = useReminderPermission();
  const refreshReminders = reminderPermission.refresh;
  useFocusEffect(
    useCallback(() => {
      refreshSms();
      refreshReminders();
      let active = true;
      void reconcileAlerts(dispatch, alertsEnabled).then((notice) => {
        if (active && notice !== 'none') setAlertNotice(notice);
      });
      return () => {
        active = false;
        // The refused and stopped notes show until the screen loses focus.
        setAlertNotice('none');
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [refreshSms, refreshReminders, dispatch]),
  );

  async function toggleAlerts(next: boolean) {
    if (alertNotice === 'asking') return;
    if (!next) {
      try {
        await dispatch(saveSettings({ chargeAlertsEnabled: false })).unwrap();
        snackbar.show(SNACKBAR.alertsOff);
      } catch {
        snackbar.show(SNACKBAR.saveFailed);
      }
      setAlertNotice('none');
      return;
    }
    setAlertNotice('asking');
    const notice = await turnAlertsOn(dispatch, snackbar, { on: SNACKBAR.alertsOn, failed: SNACKBAR.saveFailed }).catch(
      (): AlertNotice => 'refused',
    );
    setAlertNotice(notice);
  }

  async function toggleLock(next: boolean) {
    if (busy || unavailable) return;
    setBusy(true);
    const outcome = await authenticate(
      next ? "Confirm it's you to turn on App lock" : "Confirm it's you to turn off App lock",
    );
    if (outcome === 'success') {
      try {
        await dispatch(saveSettings({ appLockEnabled: next })).unwrap();
        snackbar.show(next ? 'App lock is on.' : 'App lock is off.');
      } catch {
        snackbar.show("Couldn't save the setting. Please try again.");
      }
    } else if (outcome === 'unavailable') {
      void dispatch(refreshLockAvailability());
    }
    // Cancelled or failed: the switch stays as it was, with no error (the user chose to cancel).
    setBusy(false);
  }

  return (
    <ScreenContainer scroll edges={['left', 'right']} testID="settings-screen">
      <View style={styles.top}>
        <SettingsSection title="Security">
          <SettingsRow
            variant="switch"
            testID="app-lock-row"
            label="App lock"
            subLabel={unavailable ? undefined : 'Ask for fingerprint, face or PIN when you open the app'}
            value={enabled && !unavailable}
            disabled={busy || unavailable}
            onValueChange={(next) => void toggleLock(next)}
            below={
              unavailable ? (
                <Banner tone="warning" icon="lock-off-outline" message={NO_LOCK_NOTE} testID="no-lock-note">
                  <AppButton
                    label="Open phone settings"
                    variant="text"
                    onPress={() => void openSecuritySettings()}
                    style={styles.linkButton}
                  />
                </Banner>
              ) : undefined
            }
          />
        </SettingsSection>

        <RemindersSection permission={reminderPermission.state} onPermissionChanged={refreshReminders} />

        <SettingsSection title="Email & texts">
          <BankSmsStatusRow
            status={sms.status}
            onOpen={(mode) => navigation.navigate('SmsAccess', { mode, from: 'settings' })}
            onTurnOff={turnOff.start}
          />
          {sms.status === 'unavailable' ? null : (
            <ChargeAlertRow
              smsOn={sms.status === 'on'}
              enabled={alertsEnabled}
              notice={alertNotice}
              onToggle={(next) => void toggleAlerts(next)}
            />
          )}
          <SettingsRow variant="comingSoon" label="Linked email accounts" subLabel="Connect Gmail, Outlook or Yahoo" />
          <SettingsRow variant="comingSoon" label="Background scan" subLabel="Check for new receipts automatically" />
          <SettingsRow variant="comingSoon" label="Scan older emails" subLabel="Look further back than 12 months" />
        </SettingsSection>

        <SettingsSection title="About">
          <SettingsRow variant="navigate" label="Privacy" onPress={() => navigation.navigate('Privacy')} testID="privacy-row" />
          <SettingsRow variant="navigate" label="About" onPress={() => navigation.navigate('About')} testID="about-row" />
        </SettingsSection>
      </View>
      {turnOff.dialog}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  top: { paddingTop: 16 },
  linkButton: { alignSelf: 'flex-start', paddingHorizontal: 0, minHeight: 48 },
});
