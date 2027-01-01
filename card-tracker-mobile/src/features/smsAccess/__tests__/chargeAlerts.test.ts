import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications';

import {
  addChargeAlertTapListener,
  alertsAllowed,
  CHARGE_ALERT_ID,
  CHARGE_CHANNEL_ID,
  deleteChargeChannel,
  dismissChargeAlert,
  ensureChargeChannel,
  postChargeAlert,
} from '../../../api/notifications/chargeAlerts';

/** Bank SMS AC11 and AC18: a private, detail-free local alert, one at a time. */
const mocked = jest.mocked(Notifications);

beforeEach(async () => {
  jest.clearAllMocks();
  await dismissChargeAlert();
  jest.clearAllMocks();
});

function lastContent() {
  const call = mocked.scheduleNotificationAsync.mock.calls.at(-1)?.[0];
  if (!call) throw new Error('no alert posted');
  return call;
}

it('deletes the channel (Reset app data, security review AC20)', async () => {
  await deleteChargeChannel();
  expect(mocked.deleteNotificationChannelAsync).toHaveBeenCalledWith(CHARGE_CHANNEL_ID);
});

it('creates a private channel without a badge', async () => {
  await ensureChargeChannel();
  expect(mocked.setNotificationChannelAsync).toHaveBeenCalledWith(
    CHARGE_CHANNEL_ID,
    expect.objectContaining({
      name: 'Charge alerts',
      lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
      showBadge: false,
    }),
  );
});

it('posts a local alert with no details and no data, then updates it in place', async () => {
  await postChargeAlert();
  const first = lastContent();
  expect(first.identifier).toBe(CHARGE_ALERT_ID);
  expect(first.content).toMatchObject({ title: 'New charge recorded', body: 'Open Card Tracker to see it.', data: {} });
  expect(first.trigger).toEqual({ channelId: CHARGE_CHANNEL_ID });
  await postChargeAlert();
  const second = lastContent();
  expect(second.identifier).toBe(CHARGE_ALERT_ID);
  expect(second.content).toMatchObject({ title: '2 new charges recorded', body: 'Open Card Tracker to see them.' });
  expect(mocked.getDevicePushTokenAsync).not.toHaveBeenCalled();
  expect(mocked.getExpoPushTokenAsync).not.toHaveBeenCalled();
});

it('continues the count of an alert still showing after a restart', async () => {
  mocked.getPresentedNotificationsAsync.mockResolvedValueOnce([
    { request: { identifier: CHARGE_ALERT_ID, content: { title: '3 new charges recorded' } } },
  ] as unknown as Notifications.Notification[]);
  await postChargeAlert();
  expect(lastContent().content.title).toBe('4 new charges recorded');
});

it('starts again from one after the alert is dismissed', async () => {
  await postChargeAlert();
  await postChargeAlert();
  await dismissChargeAlert();
  expect(mocked.dismissNotificationAsync).toHaveBeenCalledWith(CHARGE_ALERT_ID);
  await postChargeAlert();
  expect(lastContent().content.title).toBe('New charge recorded');
});

it('is not allowed without the permission or with the channel turned off', async () => {
  expect(await alertsAllowed()).toBe(false);
  const granted = { granted: true } as Notifications.NotificationPermissionsStatus;
  mocked.getPermissionsAsync.mockResolvedValueOnce(granted).mockResolvedValueOnce(granted);
  expect(await alertsAllowed()).toBe(true);
  mocked.getNotificationChannelAsync.mockResolvedValueOnce({
    importance: AndroidImportance.NONE,
  } as Notifications.NotificationChannel);
  expect(await alertsAllowed()).toBe(false);
});

it('opens the app on a tap on the alert only', () => {
  const onTap = jest.fn();
  let listener: (r: Notifications.NotificationResponse) => void = () => undefined;
  mocked.addNotificationResponseReceivedListener.mockImplementationOnce((l) => {
    listener = l;
    return { remove: jest.fn() } as unknown as ReturnType<typeof Notifications.addNotificationResponseReceivedListener>;
  });
  addChargeAlertTapListener(onTap);
  const response = (identifier: string) =>
    ({ notification: { request: { identifier } } }) as unknown as Notifications.NotificationResponse;
  listener(response('other'));
  expect(onTap).not.toHaveBeenCalled();
  listener(response(CHARGE_ALERT_ID));
  expect(onTap).toHaveBeenCalledTimes(1);
});
