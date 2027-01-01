import { AppRegistry } from 'react-native';

import {
  BANK_NOTIFICATION_TASK,
  isBankSmsSupported,
  isNotificationAccessGranted,
  openIntakeSettings,
  registerBankNotificationTask,
} from '../notificationIntake';

// Without the native module (Jest, iOS) Bank SMS is never available and nothing opens.
it('reports Bank SMS as unavailable without the native module', () => {
  expect(isBankSmsSupported()).toBe(false);
  expect(isNotificationAccessGranted()).toBe(false);
  expect(openIntakeSettings('access')).toBe(false);
});

it('registers the handler as the headless task the listener starts', () => {
  const spy = jest.spyOn(AppRegistry, 'registerHeadlessTask').mockImplementation(() => undefined);
  const handler = jest.fn(async () => undefined);
  registerBankNotificationTask(handler);
  expect(spy).toHaveBeenCalledWith(BANK_NOTIFICATION_TASK, expect.any(Function));
  const provider = spy.mock.calls[0]?.[1] as () => typeof handler;
  expect(provider()).toBe(handler);
  spy.mockRestore();
});
