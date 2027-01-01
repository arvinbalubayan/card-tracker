import { DEFAULT_SETTINGS, type AppSettings } from '../../../api/db/settingsRepository';
import { defaultIntakeDeps } from '../smsIntake';

const makeDefaultSettings = (over: Partial<AppSettings>): AppSettings => ({ ...DEFAULT_SETTINGS, ...over });

// The production wiring of the intake: what happens after a bank text is saved or merged.
const mockDispatch = jest.fn();
jest.mock('../../../store', () => ({ store: { dispatch: (a: unknown) => mockDispatch(a) } }));
const mockPresent = jest.fn();
jest.mock('../chargeNotice', () => ({ presentChargeInApp: () => mockPresent() }));
const mockAllowed = jest.fn();
const mockPost = jest.fn(async () => undefined);
jest.mock('../../../api/notifications/chargeAlerts', () => ({
  alertsAllowed: () => mockAllowed(),
  postChargeAlert: () => mockPost(),
}));
const mockExisting = jest.fn(async () => null);
jest.mock('../../../api/db', () => ({ getExistingRepositories: () => mockExisting() }));

beforeEach(() => {
  jest.clearAllMocks();
  mockPresent.mockReturnValue(false);
  mockAllowed.mockResolvedValue(true);
});

describe('defaultIntakeDeps', () => {
  it('refreshes the lists and shows the charge in the app when it is open', async () => {
    mockPresent.mockReturnValue(true);
    await defaultIntakeDeps.onRecorded(makeDefaultSettings({ chargeAlertsEnabled: true }));
    expect(mockDispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'ledger/ledgerChanged' }));
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('posts an alert when the app is closed, alerts are on and allowed', async () => {
    await defaultIntakeDeps.onRecorded(makeDefaultSettings({ chargeAlertsEnabled: true }));
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it('posts nothing when alerts are off, or not allowed', async () => {
    await defaultIntakeDeps.onRecorded(makeDefaultSettings({ chargeAlertsEnabled: false }));
    mockAllowed.mockResolvedValue(false);
    await defaultIntakeDeps.onRecorded(makeDefaultSettings({ chargeAlertsEnabled: true }));
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('a merge only refreshes the lists, and the database is never created', async () => {
    defaultIntakeDeps.onMerged();
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(await defaultIntakeDeps.openRepositories()).toBeNull();
    expect(mockExisting).toHaveBeenCalled();
  });
});
