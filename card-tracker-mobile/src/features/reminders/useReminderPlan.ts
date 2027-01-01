import { useEffect, useState } from 'react';

import type { PlannedReminder } from './planner';
import { getLastInFlight, getLastReminderPlan, onReminderPlanChanged } from './reminderSync';

export type ReminderStatus =
  | { kind: 'scheduled'; reminder: PlannedReminder }
  /** Wanted, but past the scheduling limit (AC9). */
  | { kind: 'deferred' }
  /** Due, not yet delivered (Android's inexact alarms can be late, R6). */
  | { kind: 'dueNow' }
  | { kind: 'none' };

function statusFor(identifier: string): ReminderStatus {
  if (getLastInFlight().has(identifier)) return { kind: 'dueNow' };
  const plan = getLastReminderPlan();
  if (!plan) return { kind: 'none' };
  const scheduled = plan.scheduled.find((r) => r.id === identifier);
  if (scheduled) return { kind: 'scheduled', reminder: scheduled };
  return plan.deferred.some((r) => r.id === identifier) ? { kind: 'deferred' } : { kind: 'none' };
}

/** What the last reconcile planned for one reminder identifier (the detail's "Next: …"). */
export function useReminderStatus(identifier: string): ReminderStatus {
  // Bumped when a reconcile publishes a new plan; the status is read from the plan on render.
  const [, setVersion] = useState(0);
  useEffect(() => onReminderPlanChanged(() => setVersion((v) => v + 1)), []);
  return statusFor(identifier);
}
