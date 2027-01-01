/**
 * Time for the lock timeout (AC8).
 *
 * `performance.now()` (Hermes) is monotonic: changing the phone's clock doesn't move it. On
 * Android it is based on CLOCK_MONOTONIC, which stops while the phone is asleep, so the wall
 * clock is read too and the larger of the two elapsed times is used:
 * - Clock set backwards while away: the monotonic time still counts.
 * - Phone asleep while away: the wall clock still counts.
 * - Clock set forwards: the app locks sooner, which is the safe direction.
 */
export interface Instant {
  monotonic: number;
  wall: number;
}

function monotonicNow(): number {
  const perf = (globalThis as { performance?: { now?: () => number } }).performance;
  return typeof perf?.now === 'function' ? perf.now() : Date.now();
}

export function now(): Instant {
  return { monotonic: monotonicNow(), wall: Date.now() };
}

/** Milliseconds since `since`, never less than the monotonic clock says. */
export function elapsedSince(since: Instant): number {
  const current = now();
  const monotonic = current.monotonic - since.monotonic;
  const wall = current.wall - since.wall;
  return Math.max(monotonic, wall);
}
