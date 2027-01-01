import { createAsyncThunk } from '@reduxjs/toolkit';

import { resetAppData } from '../../api/db/resetAppData';
import { deleteChargeChannel, dismissChargeAlert } from '../../api/notifications/chargeAlerts';
import { discardPendingShare } from '../../api/sources/shareIntent';
import { appReset } from '../../store/appActions';
import { clearAllSessions } from '../receipts/receiptSession';
import { requestReminderSync, resumeReminderSync, stopAndClearReminders } from '../reminders/reminderSync';
import { loadSettings } from '../settings/settingsSlice';
import { pauseSmsIntake, resumeSmsIntake } from '../smsAccess/smsIntake';

/**
 * Reset app data: deletes the database and its key, clears all in-memory state (receipt previews and a
 * waiting share included), then loads
 * settings again, which creates a new key and an empty database and starts at onboarding.
 *
 * Bank SMS (AC12, AC15): recording is paused first, and the bank text being processed is waited
 * for, so nothing writes while the database is closed and deleted. The consent flag, the alert
 * switch and the banner flag are in the database, so they go with it: after the reset nothing is
 * recorded until onboarding is done and the user taps Continue on the disclosure again, even
 * though Android keeps the notification access. The alert showing and the "Charge alerts"
 * notification channel are deleted too.
 *
 * Insights AC13 (F10): first every scheduled reminder is cancelled, reminders showing are
 * removed and the "Reminders" channel is deleted, with reconciling stopped so nothing schedules
 * again while the database goes. It starts again after the reset, on the new empty database.
 */
export const resetApp = createAsyncThunk('app/resetApp', async (_, { dispatch }) => {
  await pauseSmsIntake();
  try {
    await stopAndClearReminders();
    try {
      await resetAppData();
    } catch {
      throw new Error('Reset failed');
    }
    // Receipt previews in memory, and a shared text still waiting, go too.
    clearAllSessions();
    discardPendingShare();
    await dismissChargeAlert().catch(() => undefined);
    // The "Charge alerts" channel goes too (security review AC20).
    await deleteChargeChannel().catch(() => undefined);
    dispatch(appReset());
    await dispatch(loadSettings());
  } finally {
    resumeSmsIntake();
    resumeReminderSync();
    // A failed reset keeps the data, so its reminders are scheduled again.
    void requestReminderSync();
  }
});
