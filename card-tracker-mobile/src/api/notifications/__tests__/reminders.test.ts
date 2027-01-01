import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications';
import { Platform } from 'react-native';

import * as chargeAlerts from '../chargeAlerts';
import { ensureNotificationHandler } from '../handler';
import {
  addReminderTapListener,
  cancelAllScheduled,
  cancelReminder,
  deleteReminderChannel,
  dismissReminder,
  ensureReminderChannel,
  getNotificationPermission,
  isReminderChannelBlocked,
  listPresentedIdentifiers,
  listScheduledNotifications,
  REMINDER_CHANNEL_ID,
  requestNotificationPermission,
  scheduleReminder,
} from '../reminders';

// The expo-notifications wrapper for renewal and card reminders (Insights AC6 to AC9, AC13).
const mocked = jest.mocked(Notifications);
const isReminder = (id: string) => id.startsWith('renewal:');
const response = (identifier: string, data: unknown) =>
  ({ notification: { request: { identifier, content: { data } } } }) as unknown as Notifications.NotificationResponse;

beforeEach(() => jest.clearAllMocks());

describe('on Android', () => {
  it('creates a private "Reminders" channel without a badge, and deletes it', async () => {
    await ensureReminderChannel({ name: 'Reminders', description: 'Renewals' });
    expect(mocked.setNotificationChannelAsync).toHaveBeenCalledWith(REMINDER_CHANNEL_ID, {
      name: 'Reminders',
      description: 'Renewals',
      importance: AndroidImportance.DEFAULT,
      lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
      showBadge: false,
    });
    await deleteReminderChannel();
    expect(mocked.deleteNotificationChannelAsync).toHaveBeenCalledWith(REMINDER_CHANNEL_ID);
  });

  it('reads the channel as blocked only when it exists and is turned off', async () => {
    mocked.getNotificationChannelAsync.mockResolvedValueOnce(null);
    expect(await isReminderChannelBlocked()).toBe(false);
    mocked.getNotificationChannelAsync.mockResolvedValueOnce({ importance: AndroidImportance.NONE } as Notifications.NotificationChannel);
    expect(await isReminderChannelBlocked()).toBe(true);
    mocked.getNotificationChannelAsync.mockResolvedValueOnce({ importance: AndroidImportance.DEFAULT } as Notifications.NotificationChannel);
    expect(await isReminderChannelBlocked()).toBe(false);
  });

  it('reports the permission, asked or not', async () => {
    mocked.getPermissionsAsync.mockResolvedValueOnce({ granted: true } as Notifications.NotificationPermissionsStatus);
    expect(await getNotificationPermission()).toEqual({ granted: true });
    expect(await getNotificationPermission()).toEqual({ granted: false, canAskAgain: true });
    mocked.requestPermissionsAsync.mockResolvedValueOnce({ granted: true } as Notifications.NotificationPermissionsStatus);
    expect(await requestNotificationPermission()).toEqual({ granted: true });
    expect(await requestNotificationPermission()).toEqual({ granted: false, canAskAgain: false });
  });

  it('lists scheduled notifications with the time of a date trigger only', async () => {
    mocked.getAllScheduledNotificationsAsync.mockResolvedValueOnce([
      { identifier: 'a', content: { title: 'Netflix renews in 3 days', body: 'b' }, trigger: { type: 'date', value: 1000 } },
      { identifier: 'b', content: {}, trigger: { date: new Date(2000) } },
      { identifier: 'c', content: {}, trigger: { value: Number.NaN } },
      { identifier: 'd', content: {}, trigger: null },
      { identifier: 'e', content: {}, trigger: { seconds: 60 } },
    ] as unknown as Notifications.NotificationRequest[]);
    expect(await listScheduledNotifications()).toEqual([
      { identifier: 'a', title: 'Netflix renews in 3 days', body: 'b', fireAt: 1000 },
      { identifier: 'b', title: null, body: null, fireAt: 2000 },
      { identifier: 'c', title: null, body: null, fireAt: null },
      { identifier: 'd', title: null, body: null, fireAt: null },
      { identifier: 'e', title: null, body: null, fireAt: null },
    ]);
  });

  it('schedules an inexact date reminder on its channel, with only the id as data', async () => {
    await scheduleReminder({
      identifier: 'renewal:s1',
      title: 'Netflix renews in 3 days',
      body: 'Tap to see it.',
      data: { id: 's1', extra: 'dropped' } as { id: string },
      fireAt: 5000,
    });
    expect(mocked.scheduleNotificationAsync).toHaveBeenCalledWith({
      identifier: 'renewal:s1',
      content: { title: 'Netflix renews in 3 days', body: 'Tap to see it.', data: { id: 's1' }, autoDismiss: true },
      trigger: { type: 'date', date: 5000, channelId: REMINDER_CHANNEL_ID },
    });
  });

  it('cancels, dismisses and lists what is showing', async () => {
    await cancelReminder('renewal:s1');
    expect(mocked.cancelScheduledNotificationAsync).toHaveBeenCalledWith('renewal:s1');
    await dismissReminder('renewal:s1');
    expect(mocked.dismissNotificationAsync).toHaveBeenCalledWith('renewal:s1');
    await cancelAllScheduled();
    expect(mocked.cancelAllScheduledNotificationsAsync).toHaveBeenCalled();
    mocked.getPresentedNotificationsAsync.mockResolvedValueOnce([
      { request: { identifier: 'renewal:s1' } },
    ] as unknown as Notifications.Notification[]);
    expect(await listPresentedIdentifiers()).toEqual(['renewal:s1']);
  });

  it('passes on the tap that opened the app, then later reminder taps only', () => {
    let listener: (r: Notifications.NotificationResponse) => void = () => undefined;
    const remove = jest.fn();
    mocked.addNotificationResponseReceivedListener.mockImplementationOnce((l) => {
      listener = l;
      return { remove } as unknown as ReturnType<typeof Notifications.addNotificationResponseReceivedListener>;
    });
    mocked.getLastNotificationResponse.mockReturnValueOnce(response('renewal:s1', { id: 's1' }));
    const onTap = jest.fn();
    const stop = addReminderTapListener(isReminder, onTap);
    expect(onTap).toHaveBeenLastCalledWith({ identifier: 'renewal:s1', id: 's1' });
    expect(mocked.clearLastNotificationResponse).toHaveBeenCalledTimes(1);

    listener(response('charge-recorded', {}));
    expect(onTap).toHaveBeenCalledTimes(1);
    listener(response('renewal:s2', { id: 42 }));
    expect(onTap).toHaveBeenLastCalledWith({ identifier: 'renewal:s2', id: null });
    listener(response('renewal:s3', null));
    expect(onTap).toHaveBeenLastCalledWith({ identifier: 'renewal:s3', id: null });
    expect(mocked.clearLastNotificationResponse).toHaveBeenCalledTimes(3);

    stop();
    expect(remove).toHaveBeenCalled();
  });

  it('ignores a last response that is not a reminder', () => {
    mocked.getLastNotificationResponse.mockReturnValueOnce(response('charge-recorded', {}));
    const onTap = jest.fn();
    addReminderTapListener(isReminder, onTap);
    expect(onTap).not.toHaveBeenCalled();
    expect(mocked.clearLastNotificationResponse).not.toHaveBeenCalled();
  });
});

describe('the foreground handler', () => {
  it('is installed once and shows a banner without a badge', async () => {
    let ensure: typeof ensureNotificationHandler = () => undefined;
    jest.isolateModules(() => {
      ensure = (jest.requireActual('../handler') as typeof import('../handler')).ensureNotificationHandler;
    });
    ensure();
    ensure();
    expect(mocked.setNotificationHandler).toHaveBeenCalledTimes(1);
    const handler = mocked.setNotificationHandler.mock.calls[0]?.[0];
    await expect(handler?.handleNotification({} as Notifications.Notification)).resolves.toEqual({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    });
  });
});

describe('on other platforms', () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'ios');
  });
  afterEach(() => jest.restoreAllMocks());

  it('does nothing and reports nothing allowed', async () => {
    await ensureReminderChannel({ name: 'n', description: 'd' });
    await deleteReminderChannel();
    await scheduleReminder({ identifier: 'renewal:s1', title: 't', body: 'b', data: { id: 's1' }, fireAt: 1 });
    await cancelReminder('renewal:s1');
    await dismissReminder('renewal:s1');
    await cancelAllScheduled();
    expect(await isReminderChannelBlocked()).toBe(false);
    expect(await getNotificationPermission()).toEqual({ granted: false, canAskAgain: false });
    expect(await requestNotificationPermission()).toEqual({ granted: false, canAskAgain: false });
    expect(await listScheduledNotifications()).toEqual([]);
    expect(await listPresentedIdentifiers()).toEqual([]);
    const stop = addReminderTapListener(isReminder, jest.fn());
    stop();

    await chargeAlerts.ensureChargeChannel();
    await chargeAlerts.deleteChargeChannel();
    await chargeAlerts.postChargeAlert();
    await chargeAlerts.dismissChargeAlert();
    expect(await chargeAlerts.alertsAllowed()).toBe(false);
    expect(await chargeAlerts.getAlertPermission()).toEqual({ granted: false, canAskAgain: false });
    expect(await chargeAlerts.requestAlertPermission()).toEqual({ granted: false, canAskAgain: false });
    chargeAlerts.addChargeAlertTapListener(jest.fn())();

    for (const fn of Object.values(mocked)) {
      if (jest.isMockFunction(fn)) expect(fn).not.toHaveBeenCalled();
    }
  });
});
