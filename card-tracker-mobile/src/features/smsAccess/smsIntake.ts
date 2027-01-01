import { getExistingRepositories, type AppSettings, type Repositories } from '../../api/db';
import { alertsAllowed, postChargeAlert } from '../../api/notifications/chargeAlerts';
import { containsLink } from '../../api/parsing/links';
import { createBankAlertPipeline } from '../../api/parsing/ParserPipeline';
import type { InboundMessage } from '../../api/sources/MessageSource';
import { BANK_NOTIFICATION_MAX_CHARS, isNotificationAccessGranted } from '../../api/sources/notificationIntake';
import { bankById } from '../../constants/bankSenders';
import { isSmsOrigin, type SmsOrigin } from '../../constants/sources';
import { store } from '../../store';
import { recordReceipt } from '../receipts/receiptService';
import { ledgerChanged } from '../subscriptions/ledgerSlice';
import { presentChargeInApp } from './chargeNotice';

/**
 * Bank SMS in the background (AC6 to AC10, AC15). The native listener has already dropped every
 * notification that isn't from a listed bank (modules/notification-intake); what arrives here is
 * one bank text, in memory. It is parsed with that bank's rule and saved through the same
 * receipt service as a share (card match, remembered card, ±2-day merge, subscription
 * detection, HMAC fingerprint against repeats). The text is never logged, stored, put in Redux
 * or queued anywhere but this in-memory chain, and is dropped as soon as it is processed.
 *
 * It is recorded only when all of these hold; otherwise it is dropped, never kept for later:
 * - the encrypted database and its key are already there and readable (not before setup, not
 *   mid-reset, not while secure storage is locked after a restart);
 * - onboarding is done and Card Tracker's own consent flag is set (Continue on the disclosure);
 * - Android's notification access is still on.
 *
 * - the text was posted after that consent (review B2): Messages notifications carry recent
 *   history, and older texts are never read (the disclosure says so).
 *
 * Texts are processed one at a time, each within TASK_TIMEOUT_MS (AC10). A text that runs out
 * of time is abandoned: it can't write any more (each step, and the save transaction itself,
 * checks first), and the next text waits a little for it to wind down. Reset app data pauses
 * recording and waits for every run still going (review B3).
 */
export interface BankNotificationPayload {
  bankId: string;
  text: string;
  /** Epoch milliseconds: the message's own time (or the notification's, when it has none). */
  postedAt: number;
  /** Which kind of app posted it (review S4). */
  origin: SmsOrigin;
}

export type IntakeResult =
  | 'saved'
  /** The same purchase was already recorded from another source: only a source was added. */
  | 'merged'
  | 'duplicate'
  | 'notCharge'
  | 'noConsent'
  /** Posted before the user agreed in the app (review B2). */
  | 'beforeConsent'
  /** A Messages text with a link: never saved automatically (AC19). */
  | 'hasLink'
  | 'unavailable'
  | 'paused'
  | 'timeout'
  | 'busy'
  | 'invalid'
  | 'error';

export const TASK_TIMEOUT_MS = 10_000;
/** How long the next text (or a reset) waits for an abandoned one to wind down. */
export const STRAGGLER_WAIT_MS = 5_000;
/** How long a reset waits, at most, for the texts being processed (review B3). */
export const PAUSE_WAIT_MS = 15_000;
/** Texts waiting in memory at most; a burst beyond this is dropped (AC10). */
export const MAX_PENDING = 60;

export interface IntakeDeps {
  openRepositories: () => Promise<Repositories | null>;
  accessGranted: () => boolean;
  record: typeof recordReceipt;
  /** After a new charge is saved: refresh open lists, then a snackbar (app open) or the optional alert. */
  onRecorded: (settings: AppSettings) => Promise<void>;
  /** After a merge into a charge already there: refresh open lists only (review S5). */
  onMerged: () => void;
  timeoutMs: number;
  /** How long the next text waits for one that ran out of time. */
  stragglerWaitMs: number;
}

async function notifyRecorded(settings: AppSettings): Promise<void> {
  store.dispatch(ledgerChanged());
  if (presentChargeInApp()) return;
  if (settings.chargeAlertsEnabled && (await alertsAllowed())) await postChargeAlert();
}

export const defaultIntakeDeps: IntakeDeps = {
  openRepositories: () => getExistingRepositories(),
  accessGranted: isNotificationAccessGranted,
  record: recordReceipt,
  onRecorded: notifyRecorded,
  onMerged: () => store.dispatch(ledgerChanged()),
  timeoutMs: TASK_TIMEOUT_MS,
  stragglerWaitMs: STRAGGLER_WAIT_MS,
};

/** The task data from HeadlessDispatcher.kt, checked: a known bank, a bounded text, a time, an origin. */
export function parsePayload(data: unknown): BankNotificationPayload | null {
  if (typeof data !== 'object' || data === null) return null;
  const { bankId, text, postedAt, origin } = data as Record<string, unknown>;
  if (typeof bankId !== 'string' || !bankById(bankId)) return null;
  if (typeof text !== 'string' || text.trim().length === 0 || text.length > BANK_NOTIFICATION_MAX_CHARS) return null;
  if (typeof postedAt !== 'number' || !Number.isFinite(postedAt) || postedAt <= 0) return null;
  if (!isSmsOrigin(origin)) return null;
  return { bankId, text, postedAt, origin };
}

let paused = false;
let pending = 0;
let tail: Promise<unknown> = Promise.resolve();
let counter = 0;
/** The real work of every run still going, timed out or not (review B3). */
const inFlight = new Set<Promise<unknown>>();

function withTimeout<T>(work: Promise<T>, ms: number, onTimeout: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(onTimeout), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

interface Run {
  /** Set when the run timed out: it must not write any more. */
  abandoned: boolean;
}

async function processPayload(payload: BankNotificationPayload, deps: IntakeDeps, run: Run): Promise<IntakeResult> {
  const stopped = () => paused || run.abandoned;
  if (stopped()) return 'paused';
  const bank = bankById(payload.bankId);
  if (!bank) return 'invalid';
  const repos = await deps.openRepositories();
  if (!repos) return 'unavailable';
  if (stopped()) return 'paused';
  const settings = await repos.settings.getAll();
  if (!settings.onboardingDone || settings.smsConsentAt === '' || !deps.accessGranted()) return 'noConsent';
  const consentAt = Date.parse(settings.smsConsentAt);
  if (!Number.isFinite(consentAt) || payload.postedAt < consentAt) return 'beforeConsent';
  // A faked bank sender ID usually comes with a link (AC19). Bank-app alerts can't be faked.
  if (payload.origin === 'messaging' && containsLink(payload.text)) return 'hasLink';
  counter += 1;
  const message: InboundMessage = {
    id: `sms-${payload.postedAt}-${counter}`,
    sourceKind: 'sms-notification',
    sender: bank.id,
    receivedAt: new Date(payload.postedAt).toISOString(),
    // The bank's name, so its rule recognises a text (or app alert) that doesn't name the bank.
    subject: bank.displayName,
    body: payload.text,
  };
  if (stopped()) return 'paused';
  const outcome = await deps.record(message, 'sms-notification', {
    pipeline: createBankAlertPipeline(bank.ruleId),
    repos,
    smsOrigin: payload.origin,
    proceed: () => !stopped(),
  });
  if (outcome.kind === 'notCharge') return 'notCharge';
  if (outcome.kind === 'duplicate') return 'duplicate';
  if (outcome.kind === 'cancelled') return 'paused';
  if (outcome.outcome.kind === 'merged') {
    deps.onMerged();
    return 'merged';
  }
  await deps.onRecorded(settings).catch(() => undefined);
  return 'saved';
}

/** One text: its real work is tracked until it ends, even after its time is up. */
async function runOne(payload: BankNotificationPayload, deps: IntakeDeps): Promise<IntakeResult> {
  const run: Run = { abandoned: false };
  const work = processPayload(payload, deps, run).catch((): IntakeResult => 'error');
  inFlight.add(work);
  void work.finally(() => inFlight.delete(work));
  const result = await withTimeout<IntakeResult>(work, deps.timeoutMs, 'timeout');
  if (result === 'timeout') {
    run.abandoned = true;
    // Let it wind down before the next text starts, but not for ever.
    await withTimeout<unknown>(work, deps.stragglerWaitMs, undefined);
  }
  return result;
}

/**
 * Queues one bank text and resolves when it has been processed (or dropped). Never rejects.
 * Each text waits for the one before it, so a burst is handled one at a time.
 */
export function submitBankNotification(data: unknown, deps: IntakeDeps = defaultIntakeDeps): Promise<IntakeResult> {
  const payload = parsePayload(data);
  if (!payload) return Promise.resolve('invalid');
  if (paused) return Promise.resolve('paused');
  if (pending >= MAX_PENDING) return Promise.resolve('busy');
  pending += 1;
  const run = tail
    .then(() => runOne(payload, deps))
    .finally(() => {
      pending -= 1;
    });
  tail = run.catch(() => undefined);
  return run.catch((): IntakeResult => 'error');
}

/**
 * Reset app data: stop recording and wait for every text still being processed (including one
 * that ran out of time), so nothing opens or writes the database while it is closed and
 * deleted. Texts that arrive meanwhile are dropped. Waits at most `maxWaitMs`; by then any run
 * still going is stopped from writing (each step checks `paused`), and the database open it may
 * be in never creates a key.
 */
export async function pauseSmsIntake(maxWaitMs: number = PAUSE_WAIT_MS): Promise<void> {
  paused = true;
  const all = Promise.all([tail, ...inFlight]).then(() => undefined);
  await withTimeout<unknown>(all, maxWaitMs, undefined);
}

export function resumeSmsIntake(): void {
  paused = false;
}

/** Test helper. */
export function resetSmsIntakeForTests(): void {
  paused = false;
  pending = 0;
  tail = Promise.resolve();
  counter = 0;
  inFlight.clear();
}
