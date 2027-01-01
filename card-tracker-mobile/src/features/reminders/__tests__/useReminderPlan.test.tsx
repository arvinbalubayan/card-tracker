import { act, renderHook } from '@testing-library/react-native';

import type { ReminderPlan } from '../planner';
import * as reminderSync from '../reminderSync';
import { useReminderStatus } from '../useReminderPlan';

// The detail screen's reminder line (Insights AC9, R6): read from the last reconcile.
let mockPlan: ReminderPlan | null = null;
let mockInFlight = new Set<string>();
let mockNotify: () => void = () => undefined;
jest.mock('../reminderSync', () => ({
  getLastReminderPlan: () => mockPlan,
  getLastInFlight: () => mockInFlight,
  onReminderPlanChanged: (listener: () => void) => {
    mockNotify = listener;
    return jest.fn();
  },
}));

const reminder = { id: 'renewal:s1', fireAt: 1000 } as ReminderPlan['scheduled'][number];

beforeEach(() => {
  mockPlan = null;
  mockInFlight = new Set();
});

it('is "none" before the first reconcile', async () => {
  const { result } = await renderHook(() => useReminderStatus('renewal:s1'));
  expect(result.current).toEqual({ kind: 'none' });
});

it('reads scheduled, deferred, due now and none, and updates on a new plan', async () => {
  mockPlan = { scheduled: [reminder], deferred: [] } as unknown as ReminderPlan;
  const { result } = await renderHook(() => useReminderStatus('renewal:s1'));
  expect(result.current).toEqual({ kind: 'scheduled', reminder });

  mockPlan = { scheduled: [], deferred: [reminder] } as unknown as ReminderPlan;
  await act(async () => mockNotify());
  expect(result.current).toEqual({ kind: 'deferred' });

  mockPlan = { scheduled: [], deferred: [] } as unknown as ReminderPlan;
  await act(async () => mockNotify());
  expect(result.current).toEqual({ kind: 'none' });

  mockInFlight = new Set(['renewal:s1']);
  await act(async () => mockNotify());
  expect(result.current).toEqual({ kind: 'dueNow' });
  expect(reminderSync.getLastInFlight()).toBe(mockInFlight);
});
