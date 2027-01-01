import type { SqlDriver } from './driver';

/**
 * One transaction at a time per connection. Two overlapping `withTransactionAsync` calls on
 * the shared connection would fail (a BEGIN inside an open transaction) or mix their
 * statements, so each waits for the one before it to finish, committed or rolled back.
 * Never call it from inside a queued transaction: the inner call would wait forever.
 */
const tails = new WeakMap<SqlDriver, Promise<unknown>>();

export function queuedTransaction(db: SqlDriver, task: () => Promise<void>): Promise<void> {
  const tail = tails.get(db) ?? Promise.resolve();
  const run = tail.then(() => db.withTransactionAsync(task));
  tails.set(
    db,
    run.catch(() => undefined),
  );
  return run;
}
