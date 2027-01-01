import * as LocalAuthentication from 'expo-local-authentication';

import { authenticate, isAuthInProgress, onAuthSettled } from '../biometrics';

// The unlock prompt's outcomes, and the one-prompt-at-a-time rule.
beforeEach(() => jest.mocked(LocalAuthentication.authenticateAsync).mockReset());

describe('authenticate', () => {
  it.each([
    ['lockout', 'lockout'],
    ['user_cancel', 'cancelled'],
    ['passcode_not_set', 'unavailable'],
    ['unknown', 'failed'],
  ])('maps the "%s" error to "%s"', async (error, outcome) => {
    jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: false, error } as never);
    await expect(authenticate('Unlock')).resolves.toBe(outcome);
  });

  it('is "failed" when the prompt itself throws', async () => {
    jest.mocked(LocalAuthentication.authenticateAsync).mockRejectedValue(new Error('no activity'));
    await expect(authenticate('Unlock')).resolves.toBe('failed');
  });

  it('answers "cancelled" to a second prompt while one is open, and tells listeners when it settles', async () => {
    let finish: (() => void) | undefined;
    jest.mocked(LocalAuthentication.authenticateAsync).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ success: true });
        }),
    );
    const settled = jest.fn();
    const stop = onAuthSettled(settled);
    const first = authenticate('Unlock');
    expect(isAuthInProgress()).toBe(true);
    await expect(authenticate('Unlock again')).resolves.toBe('cancelled');
    expect(LocalAuthentication.authenticateAsync).toHaveBeenCalledTimes(1);
    finish?.();
    await expect(first).resolves.toBe('success');
    expect(isAuthInProgress()).toBe(false);
    expect(settled).toHaveBeenCalledTimes(1);
    stop();
  });
});
