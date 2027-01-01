import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { EXPIRY_LEAD_CHOICES, RENEWAL_LEAD_CHOICES } from '../../../api/db';
import { REMINDER_CHANNEL_ID } from '../../../api/notifications/reminders';
import { AppButton } from '../../../components/AppButton';
import { AppText } from '../../../components/AppText';
import { Banner } from '../../../components/Banner';
import { BottomSheet } from '../../../components/BottomSheet';
import { RadioSheet } from '../../../components/RadioSheet';
import { SettingsRow, SettingsSection } from '../../../components/SettingsRow';
import { useSnackbar } from '../../../context/SnackbarContext';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import {
  openAppNotificationSettings,
  openReminderChannelSettings,
  openTimePicker,
  timePickerPresentation,
} from '../../../utils/platform';
import { saveSettings } from '../../settings/settingsSlice';
import { leadLabel, SETTINGS } from '../copy';
import { askForNotifications, type ReminderPermissionState } from '../permission';

/** "9:00 AM" or "09:00", as the device shows times. */
export function formatReminderTime(value: string, locale?: string): string {
  const [h, m] = value.split(':').map(Number);
  const date = new Date(2000, 0, 1, h ?? 9, m ?? 0);
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(date);
}

function timeToDate(value: string): Date {
  const [h, m] = value.split(':').map(Number);
  const date = new Date();
  date.setHours(h ?? 9, m ?? 0, 0, 0);
  return date;
}

function dateToTime(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** Settings → Reminders (5.6, AC10, AC11). Each change saves and reschedules at once. */
export function RemindersSection({ permission, onPermissionChanged }: { permission: ReminderPermissionState; onPermissionChanged: () => void }) {
  const dispatch = useAppDispatch();
  const snackbar = useSnackbar();
  const renewal = useAppSelector((s) => s.settings.renewalLeadDays);
  const expiry = useAppSelector((s) => s.settings.expiryLeadDays);
  const time = useAppSelector((s) => s.settings.reminderTime);
  const [sheet, setSheet] = useState<'renewal' | 'expiry' | 'time' | null>(null);

  async function save(values: Parameters<typeof saveSettings>[0], turnsOn: boolean) {
    try {
      // The reconcile runs from the store listener once the save lands.
      await dispatch(saveSettings(values)).unwrap();
    } catch {
      snackbar.show(SETTINGS.saveFailed);
      return;
    }
    // Turning a reminder on is an explicit ask (F7).
    if (turnsOn && permission !== 'allowed') {
      await askForNotifications(dispatch).catch(() => false);
      onPermissionChanged();
    }
  }

  async function pickTime() {
    if (timePickerPresentation === 'sheet') {
      setSheet('time');
      return;
    }
    const picked = await openTimePicker(time);
    if (picked && picked !== time) await save({ reminderTime: picked }, false);
  }

  const pill = {
    checking: null,
    allowed: { label: SETTINGS.allowed, tone: 'primary' as const },
    notAsked: { label: SETTINGS.notAllowed, tone: 'neutral' as const },
    blocked: { label: SETTINGS.blocked, tone: 'neutral' as const },
    channelOff: { label: SETTINGS.off, tone: 'neutral' as const },
  }[permission];

  let below: React.ReactNode;
  if (permission === 'notAsked') {
    below = (
      <AppButton
        label={SETTINGS.allowButton}
        variant="text"
        onPress={() =>
          void askForNotifications(dispatch)
            .catch(() => false)
            .then(onPermissionChanged)
        }
        style={styles.linkButton}
        testID="reminders-allow"
      />
    );
  } else if (permission === 'blocked' || permission === 'channelOff') {
    below = (
      <Banner
        tone="warning"
        icon="bell-off-outline"
        message={permission === 'blocked' ? SETTINGS.blockedBanner : SETTINGS.channelOffBanner}
        live
        testID={`reminders-${permission}`}
      >
        <AppButton
          label={SETTINGS.openSettings}
          variant="text"
          onPress={() =>
            void (permission === 'channelOff'
              ? openReminderChannelSettings(REMINDER_CHANNEL_ID)
              : Promise.resolve(openAppNotificationSettings()))
          }
          style={styles.linkButton}
          testID="reminders-open-settings"
        />
      </Banner>
    );
  }
  const spokenState = pill ? `${SETTINGS.notificationsLabel} for reminders: ${pill.label}.` : `${SETTINGS.notificationsLabel}, checking`;

  return (
    <View>
      <SettingsSection title={SETTINGS.section}>
        <SettingsRow
          variant="status"
          testID="reminders-permission-row"
          label={SETTINGS.notificationsLabel}
          subLabel={permission === 'notAsked' ? SETTINGS.notAskedSub : undefined}
          pill={pill}
          accessibilityLabel={
            permission === 'blocked' ? `${spokenState.slice(0, -1)}. ${SETTINGS.blockedBanner}` : spokenState
          }
          below={below}
        />
        <SettingsRow
          variant="value"
          testID="reminders-renewal-row"
          label={SETTINGS.renewalsLabel}
          subLabel={SETTINGS.renewalsSub}
          value={leadLabel(renewal)}
          onPress={() => setSheet('renewal')}
        />
        <SettingsRow
          variant="value"
          testID="reminders-expiry-row"
          label={SETTINGS.expiryLabel}
          subLabel={expiry > 0 ? SETTINGS.expirySubOn : SETTINGS.expirySubOff}
          value={leadLabel(expiry)}
          onPress={() => setSheet('expiry')}
        />
        <SettingsRow
          variant="value"
          testID="reminders-time-row"
          label={SETTINGS.timeLabel}
          subLabel={SETTINGS.timeSub}
          value={formatReminderTime(time)}
          onPress={() => void pickTime()}
        />
      </SettingsSection>
      <AppText variant="caption" color="textMuted" style={styles.caption}>
        {SETTINGS.caption}
      </AppText>

      <RadioSheet
        visible={sheet === 'renewal'}
        title={SETTINGS.renewalsSheet}
        options={RENEWAL_LEAD_CHOICES.map((d) => ({ id: d, label: leadLabel(d) }))}
        value={renewal}
        note={SETTINGS.renewalsNote}
        onSelect={(d) => {
          if (d !== renewal) void save({ renewalLeadDays: d }, renewal === 0 && d > 0);
        }}
        onClose={() => setSheet(null)}
        testID="reminders-renewal-sheet"
      />
      <RadioSheet
        visible={sheet === 'expiry'}
        title={SETTINGS.expirySheet}
        options={EXPIRY_LEAD_CHOICES.map((d) => ({ id: d, label: leadLabel(d) }))}
        value={expiry}
        onSelect={(d) => {
          if (d !== expiry) void save({ expiryLeadDays: d }, expiry === 0 && d > 0);
        }}
        onClose={() => setSheet(null)}
        testID="reminders-expiry-sheet"
      />
      {timePickerPresentation === 'sheet' ? (
        <BottomSheet visible={sheet === 'time'} onClose={() => setSheet(null)} title={SETTINGS.timeLabel}>
          <DateTimePicker
            value={timeToDate(time)}
            mode="time"
            display="spinner"
            onChange={(_event, date) => {
              if (date) void save({ reminderTime: dateToTime(date) }, false);
            }}
          />
          <AppButton label="Done" onPress={() => setSheet(null)} style={styles.done} />
        </BottomSheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  linkButton: { alignSelf: 'flex-start', paddingHorizontal: 0, minHeight: 48 },
  caption: { marginTop: -16, marginBottom: 24, marginHorizontal: 4 },
  done: { margin: 16 },
});
