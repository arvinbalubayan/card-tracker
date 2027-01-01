import { createSettingsRepository, DEFAULT_SETTINGS } from '../settingsRepository';
import { createMockDriver } from '../../../../test/mockDriver';

describe('settingsRepository', () => {
  it('returns defaults when nothing is stored (App lock on by default)', async () => {
    const db = createMockDriver();
    const settings = await createSettingsRepository(db).getAll();
    expect(settings).toEqual(DEFAULT_SETTINGS);
    expect(settings.appLockEnabled).toBe(true);
    expect(settings.onboardingDone).toBe(false);
  });

  it('reads stored values and ignores unknown, malformed or mistyped rows', async () => {
    const db = createMockDriver();
    db.getAllAsync.mockResolvedValueOnce([
      { key: 'onboardingDone', value: 'true' },
      { key: 'appLockEnabled', value: 'false' },
      { key: 'somethingElse', value: '1' },
    ]);
    expect(await createSettingsRepository(db).getAll()).toEqual({ ...DEFAULT_SETTINGS, onboardingDone: true, appLockEnabled: false });

    db.getAllAsync.mockResolvedValueOnce([
      { key: 'onboardingDone', value: 'not json' },
      { key: 'appLockEnabled', value: '"yes"' },
    ]);
    expect(await createSettingsRepository(db).getAll()).toEqual(DEFAULT_SETTINGS);
  });

  it('upserts values in one transaction', async () => {
    const db = createMockDriver();
    await createSettingsRepository(db).setMany({ onboardingDone: true, appLockEnabled: false });
    expect(db.withTransactionAsync).toHaveBeenCalledTimes(1);
    expect(db.runAsync.mock.calls.map((c) => c[1])).toEqual([
      ['onboardingDone', 'true'],
      ['appLockEnabled', 'false'],
    ]);
    expect(db.runAsync.mock.calls[0]![0]).toMatch(/ON CONFLICT \(key\) DO UPDATE/);
  });

  it('does nothing for an empty update', async () => {
    const db = createMockDriver();
    await createSettingsRepository(db).setMany({});
    expect(db.withTransactionAsync).not.toHaveBeenCalled();
  });

  it('reminder settings: defaults, and values that are not one of the choices are ignored (Insights AC11)', async () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ renewalLeadDays: 3, expiryLeadDays: 60, reminderTime: '09:00' });
    const db = createMockDriver();
    db.getAllAsync.mockResolvedValueOnce([
      { key: 'renewalLeadDays', value: '7' },
      { key: 'expiryLeadDays', value: '0' },
      { key: 'reminderTime', value: '"21:30"' },
    ]);
    expect(await createSettingsRepository(db).getAll()).toMatchObject({ renewalLeadDays: 7, expiryLeadDays: 0, reminderTime: '21:30' });
    db.getAllAsync.mockResolvedValueOnce([
      { key: 'renewalLeadDays', value: '5' },
      { key: 'expiryLeadDays', value: '7' },
      { key: 'reminderTime', value: '"9:00"' },
    ]);
    expect(await createSettingsRepository(db).getAll()).toMatchObject({ renewalLeadDays: 3, expiryLeadDays: 60, reminderTime: '09:00' });

    const write = createMockDriver();
    await createSettingsRepository(write).setMany({ renewalLeadDays: 2, reminderTime: '25:00', expiryLeadDays: 14 });
    expect(write.runAsync.mock.calls.map((c) => c[1])).toEqual([['expiryLeadDays', '14']]);
  });

  it('the reminder log keeps only well-formed entries and is written in one statement', async () => {
    const db = createMockDriver();
    db.getFirstAsync.mockResolvedValueOnce({
      value: JSON.stringify({
        'renewal:a:2027-01-20': { at: 5, settled: false },
        'renewal:b:2027-01-20': 7, // the first format: treated as delivered
        bad: 'x',
        half: { at: 1 },
        [`k${'x'.repeat(200)}`]: { at: 1, settled: true },
      }),
    });
    expect(await createSettingsRepository(db).getReminderLog()).toEqual({
      'renewal:a:2027-01-20': { at: 5, settled: false },
      'renewal:b:2027-01-20': { at: 7, settled: true },
    });
    db.getFirstAsync.mockResolvedValueOnce({ value: 'not json' });
    expect(await createSettingsRepository(db).getReminderLog()).toEqual({});
    await createSettingsRepository(db).setReminderLog({ a: { at: 1, settled: true }, b: { at: 2, settled: false } });
    expect(db.runAsync).toHaveBeenCalledTimes(1);
    expect(db.runAsync.mock.calls[0]![1]).toEqual([
      'reminderLog',
      JSON.stringify({ b: { at: 2, settled: false }, a: { at: 1, settled: true } }),
    ]);
  });
});

describe('settingsRepository: stored values of the wrong shape', () => {
  it('reads a reminder log that is not an object as empty', async () => {
    const db = createMockDriver();
    for (const value of ['[1,2]', 'null', '5']) {
      db.getFirstAsync.mockResolvedValueOnce({ value });
      expect(await createSettingsRepository(db).getReminderLog()).toEqual({});
    }
  });

  it('reads "reminders allowed since" only as a finite number', async () => {
    const db = createMockDriver();
    const repo = createSettingsRepository(db);
    db.getFirstAsync.mockResolvedValueOnce({ value: '1700000000000' });
    expect(await repo.getRemindersAllowedSince()).toBe(1700000000000);
    db.getFirstAsync.mockResolvedValueOnce({ value: '"soon"' });
    expect(await repo.getRemindersAllowedSince()).toBeNull();
    db.getFirstAsync.mockResolvedValueOnce({ value: '{' });
    expect(await repo.getRemindersAllowedSince()).toBeNull();
    db.getFirstAsync.mockResolvedValueOnce(null);
    expect(await repo.getRemindersAllowedSince()).toBeNull();
  });
});
