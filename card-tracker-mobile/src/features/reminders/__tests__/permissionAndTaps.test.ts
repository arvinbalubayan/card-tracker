import * as Notifications from 'expo-notifications';

import { DEFAULT_SETTINGS } from '../../../api/db';
import { createAppStore } from '../../../store';
import { ASK } from '../copy';
import {
  askForNotifications,
  noticeAfterSubscriptionFormSave,
  noticeAfterSubscriptionSave,
  readReminderPermission,
} from '../permission';
import type { PlannerSubscription } from '../planner';
import { onReminderTap, startReminderTapCapture, takePendingReminderTap } from '../reminderTaps';

// Insights AC8, AC10 (F7, F9). Made-up service only.
const mockSetMany = jest.fn(async () => undefined);
jest.mock('../../../api/db', () => ({
  ...jest.requireActual('../../../api/db'),
  getRepositories: async () => ({ settings: { setMany: mockSetMany } }),
  getExistingRepositories: async () => null,
}));

const sub: PlannerSubscription = {
  id: 's1',
  serviceName: 'Streamly',
  status: 'active',
  nextChargeDate: '2099-01-20',
  reminderLeadDays: null,
};
const SETTINGS = { ...DEFAULT_SETTINGS };

beforeEach(() => {
  mockSetMany.mockClear();
  jest.mocked(Notifications.requestPermissionsAsync).mockReset();
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: false, canAskAgain: true } as never);
});

const store = () => createAppStore(undefined, { reminders: false });

describe('the automatic ask after a subscription save (F7)', () => {
  it('asks once, saves that it asked, and says what will happen', async () => {
    jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({ granted: true, canAskAgain: true } as never);
    const s = store();
    const message = await noticeAfterSubscriptionSave(sub, 'Streamly added.', SETTINGS, s.dispatch);
    expect(message).toBe(`Streamly added. ${ASK.allowed(3)}`);
    expect(mockSetMany).toHaveBeenCalledWith({ reminderPermissionAskedAt: expect.any(String) });
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith('reminders', expect.objectContaining({ name: 'Reminders' }));
  });

  it('refused: the save message plus the "can\'t show" line', async () => {
    jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({ granted: false, canAskAgain: false } as never);
    const message = await noticeAfterSubscriptionSave(sub, 'Streamly added.', SETTINGS, store().dispatch);
    expect(message).toBe(`Streamly added. ${ASK.refusedSuffix}`);
  });

  it('never asks a second time, for a subscription without a reminder, or when Android won\'t show the prompt', async () => {
    const d = store().dispatch;
    expect(await noticeAfterSubscriptionSave(sub, 'Saved.', { ...SETTINGS, reminderPermissionAskedAt: '2027-01-01T00:00:00Z' }, d)).toBe('Saved.');
    expect(await noticeAfterSubscriptionSave({ ...sub, reminderLeadDays: 0 }, 'Saved.', SETTINGS, d)).toBe('Saved.');
    expect(await noticeAfterSubscriptionSave({ ...sub, status: 'cancelled' }, 'Saved.', SETTINGS, d)).toBe('Saved.');
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: false, canAskAgain: false } as never);
    expect(await noticeAfterSubscriptionSave(sub, 'Saved.', SETTINGS, d)).toBe('Saved.');
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: true, canAskAgain: true } as never);
    expect(await noticeAfterSubscriptionSave(sub, 'Saved.', SETTINGS, d)).toBe('Saved.');
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('the form save also asks when Reminder was set to a day value, unless the automatic ask just did (N2)', async () => {
    jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({ granted: true, canAskAgain: true } as never);
    const asked = { ...SETTINGS, reminderPermissionAskedAt: '2027-01-01T00:00:00Z' };
    const d = store().dispatch;
    expect(await noticeAfterSubscriptionFormSave({ ...sub, reminderLeadDays: 7 }, 'Saved.', asked, d, true)).toBe('Saved.');
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    jest.mocked(Notifications.requestPermissionsAsync).mockClear();
    await noticeAfterSubscriptionFormSave(sub, 'Saved.', asked, d, false);
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    // First save: the automatic ask happens, and no second prompt.
    await noticeAfterSubscriptionFormSave({ ...sub, reminderLeadDays: 7 }, 'Saved.', SETTINGS, d, true);
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('an explicit ask shows the prompt only when Android still will', async () => {
    jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({ granted: true, canAskAgain: true } as never);
    expect(await askForNotifications(store().dispatch)).toBe(true);
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: false, canAskAgain: false } as never);
    expect(await askForNotifications(store().dispatch)).toBe(false);
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('reads the state: not asked, blocked, channel off, allowed', async () => {
    expect(await readReminderPermission()).toBe('notAsked');
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: false, canAskAgain: false } as never);
    expect(await readReminderPermission()).toBe('blocked');
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: true, canAskAgain: true } as never);
    jest.mocked(Notifications.getNotificationChannelAsync).mockResolvedValueOnce({ id: 'reminders', importance: 2 /* AndroidImportance.NONE */ } as never);
    expect(await readReminderPermission()).toBe('channelOff');
    expect(await readReminderPermission()).toBe('allowed');
  });
});

describe('reminder taps (F9)', () => {
  it('installs the foreground handler at app start, without any schedule call (B3)', () => {
    jest.isolateModules(() => {
      jest.mocked(Notifications.setNotificationHandler).mockClear();
      jest.mocked(Notifications.scheduleNotificationAsync).mockClear();
      const taps = jest.requireActual<typeof import('../reminderTaps')>('../reminderTaps');
      const stop = taps.startReminderTapCapture();
      expect(Notifications.setNotificationHandler).toHaveBeenCalledTimes(1);
      expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
      stop();
    });
  });

  const response = (identifier: string, data: object) =>
    ({ notification: { request: { identifier, content: { data } } } }) as unknown as Notifications.NotificationResponse;

  it('captures the tap that opened the app, in memory, and dismisses the notification', () => {
    jest.mocked(Notifications.getLastNotificationResponse).mockReturnValueOnce(response('renewal:s1', { id: 's1' }));
    const listener = jest.fn();
    const off = onReminderTap(listener);
    const stop = startReminderTapCapture();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(takePendingReminderTap()).toEqual({ kind: 'renewal', id: 's1' });
    expect(takePendingReminderTap()).toBeNull();
    expect(Notifications.dismissNotificationAsync).toHaveBeenCalledWith('renewal:s1');
    stop();
    off();
  });

  it('opens the card for a card reminder; ignores the charge alert and a mismatched id', () => {
    let handler: ((r: Notifications.NotificationResponse) => void) | undefined;
    jest.mocked(Notifications.addNotificationResponseReceivedListener).mockImplementationOnce((fn) => {
      handler = fn;
      return { remove: jest.fn() } as never;
    });
    const stop = startReminderTapCapture();
    handler?.(response('charge-recorded', {}));
    expect(takePendingReminderTap()).toBeNull();
    handler?.(response('card-month:c1', { id: 'other' }));
    expect(takePendingReminderTap()).toBeNull();
    handler?.(response('card-early:c1', { id: 'c1' }));
    expect(takePendingReminderTap()).toEqual({ kind: 'card', id: 'c1' });
    stop();
  });
});
