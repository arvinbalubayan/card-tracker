import { Platform } from 'react-native';

import { alarmsRestoredAtMs, bootTimeMs } from '../../../../modules/notification-intake';
import { getBootTimeMs, getRestartCutoffMs, resetBootTimeForTests } from '../bootTime';

jest.mock('../../../../modules/notification-intake', () => ({
  bootTimeMs: jest.fn(() => 1_800_000_000_000),
  alarmsRestoredAtMs: jest.fn(() => null),
}));

const BOOT = 1_800_000_000_000;

beforeEach(() => {
  resetBootTimeForTests();
  jest.mocked(bootTimeMs).mockReset().mockReturnValue(BOOT);
  jest.mocked(alarmsRestoredAtMs).mockReset().mockReturnValue(null);
});

describe('getBootTimeMs (Insights B2, R5)', () => {
  it('reads the boot time from the native module on Android', () => {
    expect(Platform.OS).toBe('android');
    expect(getBootTimeMs()).toBe(BOOT);
  });

  it('keeps the smallest value seen within the same boot (the two clocks drift a little)', () => {
    expect(getBootTimeMs()).toBe(BOOT);
    jest.mocked(bootTimeMs).mockReturnValue(BOOT + 40);
    expect(getBootTimeMs()).toBe(BOOT);
    jest.mocked(bootTimeMs).mockReturnValue(BOOT - 25);
    expect(getBootTimeMs()).toBe(BOOT - 25);
  });

  it('a value more than a minute away is a new boot', () => {
    expect(getBootTimeMs()).toBe(BOOT);
    jest.mocked(bootTimeMs).mockReturnValue(BOOT + 3_600_000);
    expect(getBootTimeMs()).toBe(BOOT + 3_600_000);
  });

  it('is null when the module is missing; keeps the last value when it throws', () => {
    jest.mocked(bootTimeMs).mockReturnValueOnce(null);
    expect(getBootTimeMs()).toBeNull();
    expect(getBootTimeMs()).toBe(BOOT);
    jest.mocked(bootTimeMs).mockImplementationOnce(() => {
      throw new Error('gone');
    });
    expect(getBootTimeMs()).toBe(BOOT);
  });
});

describe('getRestartCutoffMs (R2)', () => {
  it('uses when BOOT_COMPLETED arrived, if that is after the boot', () => {
    jest.mocked(alarmsRestoredAtMs).mockReturnValue(BOOT + 45_000);
    expect(getRestartCutoffMs()).toBe(BOOT + 45_000);
  });

  it('ignores a stamp from an earlier boot, or none', () => {
    jest.mocked(alarmsRestoredAtMs).mockReturnValue(BOOT - 86_400_000);
    expect(getRestartCutoffMs()).toBe(BOOT);
    jest.mocked(alarmsRestoredAtMs).mockReturnValue(null);
    expect(getRestartCutoffMs()).toBe(BOOT);
  });

  it('is null without a boot time', () => {
    jest.mocked(bootTimeMs).mockReturnValue(null);
    expect(getRestartCutoffMs()).toBeNull();
  });
});
