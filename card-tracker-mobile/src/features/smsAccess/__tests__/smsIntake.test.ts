import { addCard, createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';
import type { Repositories } from '../../../api/db';
import { formatSources } from '../../../constants/sources';
import { confirmCharge, readReceipt, recordReceipt, saveReceipt } from '../../receipts/receiptService';
import {
  MAX_PENDING,
  parsePayload,
  pauseSmsIntake,
  resetSmsIntakeForTests,
  resumeSmsIntake,
  submitBankNotification,
  type IntakeDeps,
} from '../smsIntake';

/**
 * Bank SMS end to end (AC6 to AC10, AC15): a payload as the native listener sends it, through
 * the same receipt service as a share, into a real (in-memory) SQLite database. Made-up texts.
 */
const METRO = 'Metrobank: Your card ending 2468 was charged PHP 279.00 at SAMPLE COFFEE CO on 2026-12-20. Not you? Call us.';
const POSTED = Date.UTC(2026, 11, 20, 2, 0, 0);
/** Consent was given before the texts in these tests were posted. */
const CONSENT_AT = '2026-12-01T00:00:00.000Z';

let t: LedgerDb;
let onRecorded: jest.Mock;
let onMerged: jest.Mock;

function deps(overrides: Partial<IntakeDeps> = {}): IntakeDeps {
  return {
    openRepositories: async () => t.repos,
    accessGranted: () => true,
    record: recordReceipt,
    onRecorded,
    onMerged,
    timeoutMs: 10_000,
    stragglerWaitMs: 50,
    ...overrides,
  };
}

async function consent(repos: Repositories = t.repos) {
  await repos.settings.setMany({ onboardingDone: true, smsConsentAt: CONSENT_AT });
}

async function allRows(): Promise<string> {
  const tables = await t.db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table';", []);
  const dump: unknown[] = [];
  for (const { name } of tables) dump.push(await t.db.getAllAsync(`SELECT * FROM "${name}";`, []));
  return JSON.stringify(dump);
}

beforeEach(async () => {
  resetSmsIntakeForTests();
  onRecorded = jest.fn(async () => undefined);
  onMerged = jest.fn();
  t = await createLedgerDb();
  await addCard(t.db, { id: 'metro', nickname: 'Metro Card', brand: 'visa', last4: '2468' });
});
afterEach(() => t.db.close());

describe('parsePayload', () => {
  it('accepts only a known bank, a bounded non-empty text and a time', () => {
    expect(parsePayload({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' })).toEqual({
      bankId: 'metrobank',
      text: METRO,
      postedAt: POSTED,
      origin: 'messaging',
    });
    expect(parsePayload({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'bank-app' })?.origin).toBe('bank-app');
    expect(parsePayload({ bankId: 'metrobank', text: METRO, postedAt: POSTED })).toBeNull();
    expect(parsePayload({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'chat' })).toBeNull();
    expect(parsePayload({ bankId: 'gcash', text: METRO, postedAt: POSTED, origin: 'messaging' })).toBeNull();
    expect(parsePayload({ bankId: 'bdo', text: '  ', postedAt: POSTED, origin: 'messaging' })).toBeNull();
    expect(parsePayload({ bankId: 'bdo', text: 'x'.repeat(4001), postedAt: POSTED, origin: 'messaging' })).toBeNull();
    expect(parsePayload({ bankId: 'bdo', text: METRO, postedAt: Number.NaN, origin: 'messaging' })).toBeNull();
    expect(parsePayload(null)).toBeNull();
    expect(parsePayload('text')).toBeNull();
  });
});

describe('a bank charge notification is saved (AC6)', () => {
  it('matches the card, tags the source From SMS and refreshes the app', async () => {
    await consent();
    expect(await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps())).toBe('saved');
    const charges = await t.repos.charges.listRecentForCard('metro', 10);
    expect(charges).toHaveLength(1);
    expect(charges[0]).toMatchObject({
      merchant: 'SAMPLE COFFEE CO',
      amountMinor: 27900,
      currency: 'PHP',
      chargedAt: '2026-12-20',
      cardId: 'metro',
      sources: ['sms-notification'],
    });
    expect(formatSources(charges[0]?.sources ?? [])).toBe('From SMS');
    expect(onRecorded).toHaveBeenCalledTimes(1);
  });

  it('reads a bank-app alert that does not name the bank', async () => {
    await consent();
    const text = 'Card alert\nYour card ending 2468 was charged PHP 99.00 at SAMPLE BAKERY on 2026-12-21.';
    expect(await submitBankNotification({ bankId: 'metrobank', text, postedAt: POSTED, origin: 'messaging' }, deps())).toBe('saved');
    expect(await t.repos.charges.listRecentForCard('metro', 10)).toHaveLength(1);
  });

  it('uses the remembered card when the text has no card digits', async () => {
    await consent();
    await t.repos.assignments.set('m:sample-coffee-co', 'metro');
    const text = 'Metrobank: A purchase of PHP 150.00 at SAMPLE COFFEE CO was made on 2026-12-22.';
    expect(await submitBankNotification({ bankId: 'metrobank', text, postedAt: POSTED, origin: 'messaging' }, deps())).toBe('saved');
    expect((await t.repos.charges.listRecentForCard('metro', 10))[0]?.amountMinor).toBe(15000);
  });

  it("detects a subscription from a known service in a bank-app alert, with no one to ask", async () => {
    await consent();
    const text = 'BDO: Your BDO Credit Card ending 2468 was used for PHP 549.00 at NETFLIX.COM on 12/20/2026.';
    expect(await submitBankNotification({ bankId: 'bdo', text, postedAt: POSTED, origin: 'bank-app' }, deps())).toBe('saved');
    const sub = await t.repos.subscriptions.findActive('netflix', 'metro');
    expect(sub).toMatchObject({ serviceName: 'Netflix', amountMinor: 54900, cycle: 'monthly', nextChargeDate: '2027-01-20' });
  });
});

describe('repeats and merges (AC7)', () => {
  it('saves nothing new when the same notification is posted again', async () => {
    await consent();
    const payload = { bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' };
    expect(await submitBankNotification(payload, deps())).toBe('saved');
    expect(await submitBankNotification({ ...payload, postedAt: POSTED + 60_000, origin: 'messaging' }, deps())).toBe('duplicate');
    expect(await t.repos.charges.listRecentForCard('metro', 10)).toHaveLength(1);
    expect(onRecorded).toHaveBeenCalledTimes(1);
  });

  it('merges with the same charge already shared, as "From SMS · Shared text"', async () => {
    await consent();
    // The user shared the bank text first (no subject): the share path saves it.
    const shared = await readReceipt(
      { id: 's', sourceKind: 'shared-text', sender: '', receivedAt: '2026-12-20T03:00:00.000Z', body: METRO },
      undefined,
      t.repos,
    );
    if (shared.kind !== 'parsed') throw new Error('not parsed');
    await saveReceipt(shared.receipt, shared.fingerprint, 'shared-text', {
      cardId: 'metro',
      cardChosen: false,
      isSubscription: false,
      cycle: 'monthly',
      nextChargeDate: null,
    }, t.repos);
    expect(await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps())).toBe('merged');
    const charges = await t.repos.charges.listRecentForCard('metro', 10);
    expect(charges).toHaveLength(1);
    expect(formatSources(charges[0]?.sources ?? [])).toBe('From SMS · Shared text');
    // Nothing new to tell the user about (review S5): lists refresh, no alert or snackbar.
    expect(onMerged).toHaveBeenCalledTimes(1);
    expect(onRecorded).not.toHaveBeenCalled();
  });

  it('a shared copy of a charge Bank SMS recorded merges within two days, not later', async () => {
    await consent();
    expect(await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps())).toBe('saved');
    const later = METRO.replace('2026-12-20', '2026-12-22');
    const far = METRO.replace('2026-12-20', '2026-12-25');
    for (const body of [later, far]) {
      const read = await readReceipt({ id: 's', sourceKind: 'shared-text', sender: '', receivedAt: '2026-12-25T03:00:00.000Z', body }, undefined, t.repos);
      if (read.kind !== 'parsed') throw new Error('not parsed');
      await saveReceipt(read.receipt, read.fingerprint, 'shared-text', { cardId: 'metro', cardChosen: false, isSubscription: false, cycle: 'monthly', nextChargeDate: null }, t.repos);
    }
    const charges = await t.repos.charges.listRecentForCard('metro', 10);
    expect(charges.map((c) => [c.chargedAt, formatSources(c.sources)])).toEqual([
      ['2026-12-25', 'Shared text'],
      ['2026-12-20', 'From SMS · Shared text'],
    ]);
  });
});

describe('repeat purchases (review S4)', () => {
  // The same coffee twice in a day: two texts that differ only in their time.
  const first = 'Metrobank: Your card ending 2468 was charged PHP 279.00 at SAMPLE COFFEE CO on 2026-12-20 08:10.';
  const second = 'Metrobank: Your card ending 2468 was charged PHP 279.00 at SAMPLE COFFEE CO on 2026-12-20 15:42.';

  it('keeps two bank texts for the same amount apart: two purchases', async () => {
    await consent();
    expect(await submitBankNotification({ bankId: 'metrobank', text: first, postedAt: POSTED, origin: 'messaging' }, deps())).toBe('saved');
    expect(await submitBankNotification({ bankId: 'metrobank', text: second, postedAt: POSTED + 1, origin: 'messaging' }, deps())).toBe('saved');
    expect(await t.repos.charges.listRecentForCard('metro', 10)).toHaveLength(2);
    expect(onRecorded).toHaveBeenCalledTimes(2);
  });

  it('keeps two bank-app alerts for the same amount apart', async () => {
    await consent();
    expect(await submitBankNotification({ bankId: 'metrobank', text: first, postedAt: POSTED, origin: 'bank-app' }, deps())).toBe('saved');
    expect(await submitBankNotification({ bankId: 'metrobank', text: second, postedAt: POSTED + 1, origin: 'bank-app' }, deps())).toBe('saved');
    expect(await t.repos.charges.listRecentForCard('metro', 10)).toHaveLength(2);
  });

  it('merges the bank text and the bank-app alert for one purchase, and records both origins', async () => {
    await consent();
    const appAlert = 'Card alert\nYour card ending 2468 was charged PHP 279.00 at SAMPLE COFFEE CO on 2026-12-20.';
    expect(await submitBankNotification({ bankId: 'metrobank', text: first, postedAt: POSTED, origin: 'messaging' }, deps())).toBe('saved');
    expect(await submitBankNotification({ bankId: 'metrobank', text: appAlert, postedAt: POSTED + 1, origin: 'bank-app' }, deps())).toBe('merged');
    const charges = await t.repos.charges.listRecentForCard('metro', 10);
    expect(charges).toHaveLength(1);
    expect(charges[0]?.smsOrigins).toEqual(['messaging', 'bank-app']);
    expect(formatSources(charges[0]?.sources ?? [])).toBe('From SMS');
    // A third report of the same amount is another purchase: both kinds of app have reported this one.
    expect(await submitBankNotification({ bankId: 'metrobank', text: second, postedAt: POSTED + 2, origin: 'messaging' }, deps())).toBe('saved');
    expect(await t.repos.charges.listRecentForCard('metro', 10)).toHaveLength(2);
    expect(onRecorded).toHaveBeenCalledTimes(2);
  });

  it('merges a bank-app alert into the right purchase when the first is already paired', async () => {
    await consent();
    const appAlert = 'Card alert\nYour card ending 2468 was charged PHP 279.00 at SAMPLE COFFEE CO on 2026-12-20.';
    const appAlert2 = 'Card alert\nYour card ending 2468 was charged PHP 279.00 at SAMPLE COFFEE CO on 2026-12-20 (2).';
    await submitBankNotification({ bankId: 'metrobank', text: first, postedAt: POSTED, origin: 'messaging' }, deps());
    await submitBankNotification({ bankId: 'metrobank', text: appAlert, postedAt: POSTED + 1, origin: 'bank-app' }, deps());
    await submitBankNotification({ bankId: 'metrobank', text: second, postedAt: POSTED + 2, origin: 'messaging' }, deps());
    expect(await submitBankNotification({ bankId: 'metrobank', text: appAlert2, postedAt: POSTED + 3, origin: 'bank-app' }, deps())).toBe('merged');
    const charges = await t.repos.charges.listRecentForCard('metro', 10);
    expect(charges.map((c) => c.smsOrigins)).toEqual([
      ['messaging', 'bank-app'],
      ['messaging', 'bank-app'],
    ]);
  });
});

describe('older texts (review B2)', () => {
  it('drops a text posted before the user agreed in the app', async () => {
    await t.repos.settings.setMany({ onboardingDone: true, smsConsentAt: new Date(POSTED + 60_000).toISOString() });
    const record = jest.fn(recordReceipt);
    expect(
      await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps({ record })),
    ).toBe('beforeConsent');
    expect(record).not.toHaveBeenCalled();
    expect(
      await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED + 120_000, origin: 'messaging' }, deps({ record })),
    ).toBe('saved');
  });

  it('drops everything when the consent time is unreadable', async () => {
    await t.repos.settings.setMany({ onboardingDone: true, smsConsentAt: 'yes' });
    expect(await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps())).toBe('beforeConsent');
  });
});

describe('not a charge (AC5)', () => {
  it.each([
    ['an OTP', 'Metrobank: Your OTP is 219384. Use it to confirm your purchase of USD 20.00 at SAMPLE SOFTWARE with card ending 2468.'],
    ['a payment received', 'Metrobank: Payment of PHP 8,410.25 has been received for your card ending 2468. Thank you.'],
    ['a promo', 'Metrobank: Exclusive offer! Earn double rewards points on every purchase of PHP 1,000 at SAMPLE CAFE.'],
  ])('drops %s and saves nothing, not even a fingerprint', async (_kind, text) => {
    await consent();
    expect(await submitBankNotification({ bankId: 'metrobank', text, postedAt: POSTED, origin: 'messaging' }, deps())).toBe('notCharge');
    expect(await t.db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM charges;', [])).toEqual({ n: 0 });
    expect(await t.db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM message_fingerprints;', [])).toEqual({ n: 0 });
    expect(onRecorded).not.toHaveBeenCalled();
  });
});

describe('no text kept (AC8)', () => {
  it('stores only the parsed fields and an HMAC, never the text', async () => {
    await consent();
    await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps());
    const dump = await allRows();
    expect(dump).not.toContain('Not you? Call us');
    expect(dump).not.toContain('was charged');
    expect(dump).not.toContain(METRO);
  });

  it('drops the text when the database is not available (locked storage, mid-reset, not set up)', async () => {
    const record = jest.fn(recordReceipt);
    expect(
      await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps({ openRepositories: async () => null, record })),
    ).toBe('unavailable');
    expect(record).not.toHaveBeenCalled();
  });
});

describe('consent (AC15)', () => {
  it('records nothing without the consent flag, even with access granted', async () => {
    await t.repos.settings.setMany({ onboardingDone: true });
    expect(await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps())).toBe('noConsent');
    expect(await t.repos.charges.listRecentForCard('metro', 10)).toHaveLength(0);
  });

  it('records nothing before onboarding is done', async () => {
    await t.repos.settings.setMany({ smsConsentAt: CONSENT_AT });
    expect(await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps())).toBe('noConsent');
  });

  it('records nothing when Android access was turned off', async () => {
    await consent();
    expect(
      await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps({ accessGranted: () => false })),
    ).toBe('noConsent');
  });

  it('after Reset app data, saves nothing until onboarding and consent are given again', async () => {
    await consent();
    expect(await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps())).toBe('saved');
    // Reset: a new, empty database (the consent flag went with the old one). Access is still on.
    t.db.close();
    t = await createLedgerDb();
    await addCard(t.db, { id: 'metro', nickname: 'Metro Card', brand: 'visa', last4: '2468' });
    expect(await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps())).toBe('noConsent');
    await t.repos.settings.setMany({ onboardingDone: true });
    expect(await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps())).toBe('noConsent');
    await consent();
    expect(await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps())).toBe('saved');
  });

  it('drops texts while a reset is running, and waits for the one in progress', async () => {
    await consent();
    let release: () => void = () => undefined;
    const slow: IntakeDeps['record'] = async (...args) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return recordReceipt(...args);
    };
    const first = submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps({ record: slow }));
    await new Promise((r) => setTimeout(r, 20));
    let paused = false;
    const pausing = pauseSmsIntake().then(() => {
      paused = true;
    });
    expect(await submitBankNotification({ bankId: 'bdo', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps())).toBe('paused');
    await new Promise((r) => setTimeout(r, 20));
    expect(paused).toBe(false);
    release();
    await pausing;
    // The run going when the reset began finished without writing: the reset deletes everything anyway.
    expect(await first).toBe('paused');
    expect(await t.db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM charges;', [])).toEqual({ n: 0 });
    resumeSmsIntake();
  });
});

describe('budget (AC10)', () => {
  it('processes a burst of 50 one at a time', async () => {
    await consent();
    let running = 0;
    let most = 0;
    const counting: IntakeDeps['record'] = async (...args) => {
      running += 1;
      most = Math.max(most, running);
      try {
        return await recordReceipt(...args);
      } finally {
        running -= 1;
      }
    };
    const results = await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        submitBankNotification(
          {
            bankId: 'metrobank',
            text: `Metrobank: Your card ending 2468 was charged PHP ${100 + i}.00 at SAMPLE SHOP ${i} on 2026-12-20.`,
            postedAt: POSTED + i,
            origin: 'messaging',
          },
          deps({ record: counting }),
        ),
      ),
    );
    expect(results.filter((r) => r !== 'saved')).toEqual([]);
    expect(most).toBe(1);
    expect(await t.db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM charges;', [])).toEqual({ n: 50 });
  });

  it(`drops texts beyond ${MAX_PENDING} waiting`, async () => {
    await consent();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const blocked: IntakeDeps['record'] = async (...args) => {
      await gate;
      return recordReceipt(...args);
    };
    const runs = Array.from({ length: MAX_PENDING + 5 }, (_, i) =>
      submitBankNotification({ bankId: 'metrobank', text: `${METRO} ${i}`, postedAt: POSTED + i, origin: 'messaging' }, deps({ record: blocked })),
    );
    release();
    const results = await Promise.all(runs);
    expect(results.filter((r) => r === 'busy')).toHaveLength(5);
  });

  it('a text that ran out of time never writes, and a reset waits for it (review B3)', async () => {
    await consent();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let finished = false;
    // Stuck before its write (a slow database), past its time limit.
    const slow: IntakeDeps['record'] = async (...args) => {
      await gate;
      try {
        return await recordReceipt(...args);
      } finally {
        finished = true;
      }
    };
    expect(
      await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps({ record: slow, timeoutMs: 20 })),
    ).toBe('timeout');
    let pauseDone = false;
    const pausing = pauseSmsIntake().then(() => {
      pauseDone = true;
    });
    await new Promise((r) => setTimeout(r, 30));
    // The reset is still waiting for the abandoned run.
    expect(pauseDone).toBe(false);
    release();
    await pausing;
    expect(finished).toBe(true);
    // Abandoned: it reached the save, which called itself off.
    expect(await t.db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM charges;', [])).toEqual({ n: 0 });
    resumeSmsIntake();
  });

  it('a reset does not wait for ever for a run that never ends', async () => {
    const never: IntakeDeps['record'] = () => new Promise(() => undefined);
    await consent();
    expect(
      await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps({ record: never, timeoutMs: 10 })),
    ).toBe('timeout');
    const started = Date.now();
    await pauseSmsIntake(50);
    expect(Date.now() - started).toBeLessThan(2_000);
    resumeSmsIntake();
  });

  it('gives up on a text after the time limit and goes on to the next', async () => {
    await consent();
    const never: IntakeDeps['record'] = () => new Promise(() => undefined);
    const first = submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps({ record: never, timeoutMs: 30 }));
    const second = submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps());
    expect(await first).toBe('timeout');
    expect(await second).toBe('saved');
  });

  it('never rejects, even when saving fails', async () => {
    await consent();
    const failing: IntakeDeps['record'] = async () => {
      throw new Error('disk full');
    };
    expect(await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps({ record: failing }))).toBe('error');
  });
});

describe('texts from Messages only are unconfirmed (AC19)', () => {
  // The security checker's spoofed text: a faked "BDO" sender ID, with a date the sender picks.
  const SPOOF = 'BDO: Your card ending 2468 was charged PHP 549.00 at NETFLIX.COM on 12/24/2026. Not you? Call 0917-000-0000.';
  const APP_ALERT = 'BDO: Your card ending 2468 was used for PHP 549.00 at NETFLIX.COM on 12/24/2026.';
  const SPOOF_AT = Date.UTC(2026, 11, 24, 2, 0, 0);

  async function onlyCharge() {
    const charges = await t.repos.charges.listRecentForCard('metro', 10);
    expect(charges).toHaveLength(1);
    const [charge] = charges;
    if (!charge) throw new Error('no charge');
    return charge;
  }

  it('saves the spoofed Netflix text as an unconfirmed one-off, with no subscription', async () => {
    await consent();
    expect(await submitBankNotification({ bankId: 'bdo', text: SPOOF, postedAt: SPOOF_AT, origin: 'messaging' }, deps())).toBe('saved');
    const charge = await onlyCharge();
    expect(charge).toMatchObject({ merchant: 'Netflix', amountMinor: 54900, subscriptionId: null, reviewState: 'unconfirmed' });
    expect(formatSources(charge.sources, { unconfirmed: true })).toBe('From SMS · not confirmed');
    expect(await t.repos.subscriptions.list()).toEqual([]);
    // The alert and snackbar still say a charge was recorded.
    expect(onRecorded).toHaveBeenCalledTimes(1);
  });

  it('leaves an existing subscription as it was: amount, cycle and next date', async () => {
    await consent();
    const existing = await t.repos.subscriptions.create(
      { cardId: 'metro', serviceName: 'Netflix', amountMinor: 54900, currency: 'PHP', cycle: 'monthly', nextChargeDate: '2027-01-05', manageUrl: null, status: 'active' },
      { serviceKey: 'netflix', origin: 'receipt' },
    );
    const forged = SPOOF.replace('PHP 549.00', 'PHP 9,999.00').replace('12/24/2026', '12/31/2026');
    expect(await submitBankNotification({ bankId: 'bdo', text: forged, postedAt: SPOOF_AT, origin: 'messaging' }, deps())).toBe('saved');
    expect(await t.repos.subscriptions.get(existing.id)).toMatchObject({ amountMinor: 54900, cycle: 'monthly', nextChargeDate: '2027-01-05' });
    expect((await onlyCharge()).subscriptionId).toBeNull();
    expect(await t.repos.charges.listForSubscription(existing.id)).toEqual([]);
  });

  it('is confirmed by the bank-app alert for the same charge, which then creates the subscription', async () => {
    await consent();
    await submitBankNotification({ bankId: 'bdo', text: SPOOF, postedAt: SPOOF_AT, origin: 'messaging' }, deps());
    expect(await submitBankNotification({ bankId: 'bdo', text: APP_ALERT, postedAt: SPOOF_AT + 1, origin: 'bank-app' }, deps())).toBe('merged');
    const charge = await onlyCharge();
    expect(charge.reviewState).toBe('confirmed');
    expect(charge.smsOrigins).toEqual(['messaging', 'bank-app']);
    const sub = await t.repos.subscriptions.findActive('netflix', 'metro');
    expect(sub).toMatchObject({ serviceName: 'Netflix', amountMinor: 54900, cycle: 'monthly', nextChargeDate: '2027-01-24' });
    expect(charge.subscriptionId).toBe(sub?.id);
  });

  it('once confirmed by the bank-app alert, joins the existing subscription', async () => {
    await consent();
    const existing = await t.repos.subscriptions.create(
      { cardId: 'metro', serviceName: 'Netflix', amountMinor: 54900, currency: 'PHP', cycle: 'monthly', nextChargeDate: '2026-12-24', manageUrl: null, status: 'active' },
      { serviceKey: 'netflix', origin: 'receipt' },
    );
    await submitBankNotification({ bankId: 'bdo', text: SPOOF, postedAt: SPOOF_AT, origin: 'messaging' }, deps());
    expect((await onlyCharge()).subscriptionId).toBeNull();
    await submitBankNotification({ bankId: 'bdo', text: APP_ALERT, postedAt: SPOOF_AT + 1, origin: 'bank-app' }, deps());
    expect((await onlyCharge()).subscriptionId).toBe(existing.id);
    expect(await t.repos.subscriptions.get(existing.id)).toMatchObject({ nextChargeDate: '2027-01-24' });
  });

  it('is confirmed by a shared copy of the same charge', async () => {
    await consent();
    await submitBankNotification({ bankId: 'bdo', text: SPOOF, postedAt: SPOOF_AT, origin: 'messaging' }, deps());
    const shared = await readReceipt({ id: 's', sourceKind: 'shared-text', sender: '', receivedAt: '2026-12-24T03:00:00.000Z', body: APP_ALERT }, undefined, t.repos);
    if (shared.kind !== 'parsed') throw new Error('not parsed');
    const outcome = await saveReceipt(
      shared.receipt,
      shared.fingerprint,
      'shared-text',
      { cardId: 'metro', cardChosen: false, isSubscription: true, cycle: 'monthly', nextChargeDate: '2027-01-24' },
      t.repos,
    );
    expect(outcome).toMatchObject({ kind: 'merged', confirmed: true });
    const charge = await onlyCharge();
    expect(charge.reviewState).toBe('confirmed');
    expect(formatSources(charge.sources)).toBe('From SMS · Shared text');
    expect(charge.subscriptionId).not.toBeNull();
  });

  it('stays unconfirmed when another Messages text arrives', async () => {
    await consent();
    await submitBankNotification({ bankId: 'bdo', text: SPOOF, postedAt: SPOOF_AT, origin: 'messaging' }, deps());
    await submitBankNotification({ bankId: 'bdo', text: SPOOF.replace('Not you?', 'Not you'), postedAt: SPOOF_AT + 1, origin: 'messaging' }, deps());
    const charges = await t.repos.charges.listRecentForCard('metro', 10);
    expect(charges.every((c) => c.reviewState === 'unconfirmed' && c.subscriptionId === null)).toBe(true);
    expect(await t.repos.subscriptions.list()).toEqual([]);
  });

  it('is never taken as the earlier charge that makes a repeat a subscription', async () => {
    await consent();
    const nov = 'BDO: Your card ending 2468 was charged PHP 300.00 at SAMPLE GYM on 11/20/2026.';
    const dec = 'BDO: Your card ending 2468 was used for PHP 300.00 at SAMPLE GYM on 12/20/2026.';
    await submitBankNotification({ bankId: 'bdo', text: nov, postedAt: POSTED, origin: 'messaging' }, deps());
    await submitBankNotification({ bankId: 'bdo', text: dec, postedAt: POSTED + 1, origin: 'bank-app' }, deps());
    expect(await t.repos.subscriptions.list()).toEqual([]);
  });

  it('"Confirm charge" confirms it and then puts it on its subscription', async () => {
    await consent();
    await submitBankNotification({ bankId: 'bdo', text: SPOOF, postedAt: SPOOF_AT, origin: 'messaging' }, deps());
    await confirmCharge((await onlyCharge()).id, t.repos);
    const charge = await onlyCharge();
    expect(charge.reviewState).toBe('confirmed');
    const sub = await t.repos.subscriptions.findActive('netflix', 'metro');
    expect(sub).toMatchObject({ amountMinor: 54900, cycle: 'monthly', nextChargeDate: '2027-01-24' });
    expect(charge.subscriptionId).toBe(sub?.id);
    // Confirming again does nothing.
    await confirmCharge(charge.id, t.repos);
    expect(await t.repos.subscriptions.list()).toHaveLength(1);
  });

  it('"Confirm charge" on a shop that is not a subscription leaves a confirmed one-off', async () => {
    await consent();
    await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps());
    await confirmCharge((await onlyCharge()).id, t.repos);
    expect(await onlyCharge()).toMatchObject({ reviewState: 'confirmed', subscriptionId: null });
    expect(await t.repos.subscriptions.list()).toEqual([]);
  });

  it('a bank-app alert alone is saved confirmed', async () => {
    await consent();
    await submitBankNotification({ bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'bank-app' }, deps());
    expect((await onlyCharge()).reviewState).toBe('confirmed');
  });

  it.each([
    'http://sample.example/verify',
    'https://sample.example',
    'www.sample-bank.example',
    'bit.ly/abc123',
    'tinyurl.com/abc',
    't.co/abc',
    'goo.gl/abc',
    'rb.gy/abc',
    'is.gd/abc',
    'cutt.ly/abc',
    'shorturl.at/abc',
  ])('does not save a Messages text with a link: %s', async (link) => {
    await consent();
    const record = jest.fn(recordReceipt);
    const text = `${METRO} Details: ${link}`;
    expect(await submitBankNotification({ bankId: 'metrobank', text, postedAt: POSTED, origin: 'messaging' }, deps({ record }))).toBe('hasLink');
    expect(record).not.toHaveBeenCalled();
  });

  it('saves a bank-app alert with a link, and does not mistake NETFLIX.COM for a link', async () => {
    await consent();
    const withLink = `${METRO} Details: https://sample.example`;
    expect(await submitBankNotification({ bankId: 'metrobank', text: withLink, postedAt: POSTED, origin: 'bank-app' }, deps())).toBe('saved');
    expect(await submitBankNotification({ bankId: 'bdo', text: SPOOF, postedAt: SPOOF_AT, origin: 'messaging' }, deps())).toBe('saved');
  });
});

describe('intake edge cases', () => {
  const payload = { bankId: 'metrobank', text: METRO, postedAt: POSTED, origin: 'messaging' };

  it('answers "invalid" for a payload that fails the checks', async () => {
    expect(await submitBankNotification({ bankId: 'nope', text: METRO, postedAt: POSTED, origin: 'messaging' }, deps())).toBe('invalid');
  });

  it('stops a run paused while the database opens, and the text queued behind it', async () => {
    await consent();
    let open: (() => void) | undefined;
    const slowOpen = () =>
      new Promise<Repositories>((resolve) => {
        open = () => resolve(t.repos);
      });
    const first = submitBankNotification(payload, deps({ openRepositories: slowOpen }));
    const second = submitBankNotification(payload, deps());
    await waitForCondition(() => open !== undefined);
    const pausing = pauseSmsIntake(1_000);
    open?.();
    expect(await first).toBe('paused');
    expect(await second).toBe('paused');
    await pausing;
    resumeSmsIntake();
    expect(await t.db.getAllAsync('SELECT id FROM charges;', [])).toHaveLength(0);
  });

  it('stops a run paused while the settings are read', async () => {
    await consent();
    const repos = {
      ...t.repos,
      settings: {
        ...t.repos.settings,
        getAll: async () => {
          void pauseSmsIntake(1_000);
          return t.repos.settings.getAll();
        },
      },
    } as Repositories;
    expect(await submitBankNotification(payload, deps({ openRepositories: async () => repos }))).toBe('paused');
    resumeSmsIntake();
  });

  it('answers "paused" when the save was cancelled', async () => {
    await consent();
    const cancelled: IntakeDeps['record'] = async () => ({ kind: 'cancelled' });
    expect(await submitBankNotification(payload, deps({ record: cancelled }))).toBe('paused');
  });

  it('still answers "saved" when the follow-up refresh fails', async () => {
    await consent();
    onRecorded.mockRejectedValueOnce(new Error('ui gone'));
    expect(await submitBankNotification(payload, deps())).toBe('saved');
  });
});

async function waitForCondition(check: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !check(); i += 1) await new Promise((r) => setTimeout(r, 1));
}
