import { addCard, createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';
import type { InboundMessage } from '../../../api/sources/MessageSource';
import type { Card } from '../../cards/types';
import { createDefaultPipeline } from '../../../api/parsing/ParserPipeline';
import {
  analyseReceipt,
  outlookForCard,
  plannedSubscription,
  readReceipt,
  recordReceipt,
  saveReceipt,
  type ReadReceipt,
} from '../receiptService';

// Made-up texts: invented names, amounts and card digits.
const NETFLIX_DEC = [
  'Thanks for your Netflix membership payment.',
  'Plan: Standard (monthly)',
  'Billing date: December 20, 2026',
  'Amount: ₱549.00',
  'Payment method: Visa •••• 1234',
  'Next billing date: January 20, 2027',
].join('\n');
const BDO_SMS_DEC =
  'BDO: Your BDO Credit Card ending 1234 was used for PHP 549.00 at NETFLIX.COM on 12/21/2026 10:15 AM. Not you? Call the number on the back of your card.';
const NO_DIGITS = 'Your Spotify Premium receipt. Total: ₱279.00 charged on December 18, 2026. Thanks for listening.';

function message(body: string): InboundMessage {
  return { id: 'm', sourceKind: 'shared-text', sender: '', receivedAt: '2026-12-23T00:00:00.000Z', body };
}

const CARDS = [
  { id: 'visa', nickname: 'Everyday Visa', brand: 'visa', last4: '1234', first4: null },
  { id: 'travel', nickname: 'Travel Card', brand: 'mastercard', last4: '9876', first4: null },
] as unknown as Card[];

let t: LedgerDb;

beforeEach(async () => {
  t = await createLedgerDb();
  await addCard(t.db, { id: 'visa', nickname: 'Everyday Visa', last4: '1234' });
  await addCard(t.db, { id: 'travel', nickname: 'Travel Card', brand: 'mastercard', last4: '9876' });
});
afterEach(() => t.db.close());

async function read(text: string): Promise<{ receipt: ReadReceipt; fingerprint: string }> {
  const outcome = await readReceipt(message(text), undefined, t.repos);
  if (outcome.kind !== 'parsed') throw new Error(`not parsed: ${outcome.kind}`);
  return outcome;
}

describe('readReceipt (AC2, AC4, AC5)', () => {
  it('rejects empty and too long text', async () => {
    expect(await readReceipt(message('   '), undefined, t.repos)).toEqual({ kind: 'empty' });
    expect(await readReceipt(message('a'.repeat(20_001)), undefined, t.repos)).toEqual({ kind: 'tooLong' });
    // The share module refused it natively: only the flag came across, no text.
    expect(await readReceipt({ ...message(''), tooLong: true }, undefined, t.repos)).toEqual({ kind: 'tooLong' });
  });

  it('returns hints, not text, when no rule can read it', async () => {
    const outcome = await readReceipt(message('Thanks! You paid ₱1,250.00 on 12/19/2026 with card ending 4821.'), undefined, t.repos);
    expect(outcome.kind).toBe('unreadable');
    if (outcome.kind !== 'unreadable') return;
    expect(outcome.hints).toEqual({ amountMinor: 125000, currency: 'PHP', chargedAt: '2026-12-19', cardLast4: '4821' });
    expect(outcome.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(outcome)).not.toContain('Thanks');
  });

  it('gives the same fingerprint for the same text with different spacing', async () => {
    const a = await read(NETFLIX_DEC);
    const b = await read(NETFLIX_DEC.replace(/\n/g, '\n\n  '));
    expect(a.fingerprint).toBe(b.fingerprint);
  });

  it('keys the fingerprint with the database key: HMAC-SHA-256, not a plain hash', async () => {
    const { fingerprint } = await read(NETFLIX_DEC);
    type Digest = { update: (d: string, e: string) => Digest; digest: (e: string) => string };
    const nodeCrypto = jest.requireActual<{
      createHmac: (a: string, key: Uint8Array) => Digest;
      createHash: (a: string) => Digest;
    }>('crypto');
    const { normaliseForFingerprint, messageText } = jest.requireActual<typeof import('../../../api/parsing/text')>(
      '../../../api/parsing/text',
    );
    const normalised = normaliseForFingerprint(messageText({ body: NETFLIX_DEC }));
    const key = await t.repos.settings.fingerprintKey();
    expect(key).toHaveLength(32);
    expect(fingerprint).toBe(nodeCrypto.createHmac('sha256', key).update(normalised, 'utf8').digest('hex'));
    expect(fingerprint).not.toBe(nodeCrypto.createHash('sha256').update(normalised, 'utf8').digest('hex'));
    // The same key is used every time.
    expect(await t.repos.settings.fingerprintKey()).toEqual(key);
  });
});

describe('saveReceipt', () => {
  it('creates a subscription on the matched card and keeps only parsed fields (AC6, AC7)', async () => {
    const { receipt, fingerprint } = await read(NETFLIX_DEC);
    const analysis = await analyseReceipt(receipt, fingerprint, CARDS, t.repos);
    expect(analysis).toEqual({ duplicate: null, match: { cardId: 'visa', reason: 'last4-brand', matchCount: 1 } });

    const outcome = await saveReceipt(receipt, fingerprint, 'shared-text', {
      cardId: 'visa',
      cardChosen: false,
      isSubscription: true,
      cycle: 'monthly',
      nextChargeDate: '2027-01-20',
    }, t.repos);
    expect(outcome).toMatchObject({ kind: 'subscriptionCreated', cardId: 'visa' });

    const [sub] = await t.repos.subscriptions.list();
    expect(sub).toMatchObject({ serviceName: 'Netflix', amountMinor: 54900, currency: 'PHP', cycle: 'monthly', nextChargeDate: '2027-01-20', cardId: 'visa', origin: 'receipt' });
    const charges = await t.repos.charges.listForSubscription(sub!.id);
    expect(charges).toHaveLength(1);
    expect(charges[0]).toMatchObject({ sources: ['shared-text'], cardLast4: '1234' });

    // Nothing in the database holds the text.
    const dump = JSON.stringify(await t.db.getAllAsync('SELECT * FROM charges;', [])) +
      JSON.stringify(await t.db.getAllAsync('SELECT * FROM message_fingerprints;', []));
    expect(dump).not.toMatch(/membership|Payment method|Billing date/);
  });

  it('says "already added" for the same text twice (AC9)', async () => {
    const { receipt, fingerprint } = await read(NETFLIX_DEC);
    const choices = { cardId: 'visa', cardChosen: false, isSubscription: true, cycle: 'monthly' as const, nextChargeDate: null };
    await saveReceipt(receipt, fingerprint, 'shared-text', choices, t.repos);
    const analysis = await analyseReceipt(receipt, fingerprint, CARDS, t.repos);
    expect(analysis.duplicate?.charge).toMatchObject({ merchant: 'Netflix' });
    expect(await saveReceipt(receipt, fingerprint, 'pasted-text', choices, t.repos)).toEqual({ kind: 'duplicate' });
    expect(await t.repos.charges.countForCard('visa')).toBe(1);
  });

  it('lets the same text be saved again after its charge is deleted', async () => {
    const { receipt, fingerprint } = await read(NETFLIX_DEC);
    const choices = { cardId: 'visa', cardChosen: false, isSubscription: false, cycle: 'monthly' as const, nextChargeDate: null };
    const first = await saveReceipt(receipt, fingerprint, 'shared-text', choices, t.repos);
    if (first.kind !== 'oneTime') throw new Error(first.kind);
    await t.repos.charges.remove([first.chargeId]);
    expect(await t.repos.charges.findFingerprint(fingerprint)).toBeUndefined();
    expect((await analyseReceipt(receipt, fingerprint, CARDS, t.repos)).duplicate).toBeNull();
    expect((await saveReceipt(receipt, fingerprint, 'shared-text', choices, t.repos)).kind).toBe('oneTime');
  });

  it('a subscription made from an older text takes the newer one-off for amount and date (AC10)', async () => {
    const dec = await read(BDO_SMS_DEC.replace('PHP 549.00', 'PHP 619.00').replace('12/21/2026', '12/20/2026'));
    await saveReceipt(dec.receipt, dec.fingerprint, 'pasted-text', {
      cardId: 'visa', cardChosen: false, isSubscription: false, cycle: 'monthly', nextChargeDate: null,
    }, t.repos);
    const nov = await read(BDO_SMS_DEC.replace('12/21/2026', '11/20/2026'));
    const outlook = await outlookForCard(nov.receipt, 'visa', t.repos);
    expect(outlook.repeat?.cycle).toBe('monthly');
    // The preview's date (R7) is the one the save stores.
    expect(plannedSubscription(nov.receipt, outlook.plan, 'monthly', '2026-12-20')).toMatchObject({
      amountMinor: 61900,
      nextChargeDate: '2027-01-20',
    });
    const outcome = await saveReceipt(nov.receipt, nov.fingerprint, 'pasted-text', {
      cardId: 'visa', cardChosen: false, isSubscription: true, cycle: 'monthly', nextChargeDate: '2026-12-20',
    }, t.repos);
    expect(outcome.kind).toBe('subscriptionCreated');
    const [sub] = await t.repos.subscriptions.list();
    expect(sub).toMatchObject({ amountMinor: 61900, nextChargeDate: '2027-01-20' });
    expect(await t.repos.charges.listForSubscription(sub!.id)).toHaveLength(2);
  });

  it('merges the email and the bank SMS for one charge, keeping both sources (AC9, AC23)', async () => {
    const email = await read(NETFLIX_DEC);
    await saveReceipt(email.receipt, email.fingerprint, 'shared-text', {
      cardId: 'visa', cardChosen: false, isSubscription: true, cycle: 'monthly', nextChargeDate: null,
    }, t.repos);

    const sms = await read(BDO_SMS_DEC);
    expect(sms.receipt.serviceKey).toBe('netflix');
    const outlook = await outlookForCard(sms.receipt, 'visa', t.repos);
    expect(outlook.mergeWith).not.toBeNull();
    const outcome = await saveReceipt(sms.receipt, sms.fingerprint, 'pasted-text', {
      cardId: 'visa', cardChosen: false, isSubscription: false, cycle: 'monthly', nextChargeDate: null,
    }, t.repos);
    expect(outcome.kind).toBe('merged');
    const charges = await t.repos.charges.listRecentForCard('visa', 20);
    expect(charges).toHaveLength(1);
    expect(charges[0]!.sources).toEqual(['shared-text', 'pasted-text']);
  });

  it('does not merge the same charge on another card', async () => {
    const email = await read(NETFLIX_DEC);
    await saveReceipt(email.receipt, email.fingerprint, 'shared-text', {
      cardId: 'visa', cardChosen: false, isSubscription: false, cycle: 'monthly', nextChargeDate: null,
    }, t.repos);
    const sms = await read(BDO_SMS_DEC);
    expect((await outlookForCard(sms.receipt, 'travel', t.repos)).mergeWith).toBeNull();
  });

  it('remembers a chosen card and uses it for the next text with no digits (AC8)', async () => {
    const first = await read(NO_DIGITS);
    const analysis = await analyseReceipt(first.receipt, first.fingerprint, CARDS, t.repos);
    expect(analysis.match.reason).toBe('no-digits');
    await saveReceipt(first.receipt, first.fingerprint, 'pasted-text', {
      cardId: 'travel', cardChosen: true, isSubscription: true, cycle: 'monthly', nextChargeDate: null,
    }, t.repos);
    expect(await t.repos.assignments.get('spotify')).toBe('travel');

    const next = await read(NO_DIGITS.replace('December 18', 'January 18').replace('2026', '2027'));
    const again = await analyseReceipt(next.receipt, next.fingerprint, CARDS, t.repos);
    expect(again.match).toEqual({ cardId: 'travel', reason: 'remembered', matchCount: 1 });
  });

  it('saves with no card to Unassigned', async () => {
    const { receipt, fingerprint } = await read(NO_DIGITS);
    const outcome = await saveReceipt(receipt, fingerprint, 'shared-text', {
      cardId: null, cardChosen: false, isSubscription: false, cycle: 'monthly', nextChargeDate: null,
    }, t.repos);
    expect(outcome).toMatchObject({ kind: 'oneTime', cardId: null });
    expect(await t.repos.charges.listUnassigned()).toHaveLength(1);
  });

  it('turns a repeat one-off into a subscription and links the earlier charge (AC10)', async () => {
    const nov = await read(BDO_SMS_DEC.replace('12/21/2026', '11/21/2026'));
    await saveReceipt(nov.receipt, nov.fingerprint, 'pasted-text', {
      cardId: 'visa', cardChosen: false, isSubscription: false, cycle: 'monthly', nextChargeDate: null,
    }, t.repos);
    const dec = await read(BDO_SMS_DEC);
    const outlook = await outlookForCard(dec.receipt, 'visa', t.repos);
    expect(outlook.repeat?.cycle).toBe('monthly');

    const outcome = await saveReceipt(dec.receipt, dec.fingerprint, 'pasted-text', {
      cardId: 'visa', cardChosen: false, isSubscription: true, cycle: 'monthly', nextChargeDate: null,
    }, t.repos);
    expect(outcome.kind).toBe('subscriptionCreated');
    const [sub] = await t.repos.subscriptions.list();
    expect(sub!.nextChargeDate).toBe('2027-01-21');
    expect(await t.repos.charges.listForSubscription(sub!.id)).toHaveLength(2);
  });

  it('updates an existing subscription with a newer charge', async () => {
    const dec = await read(NETFLIX_DEC);
    await saveReceipt(dec.receipt, dec.fingerprint, 'shared-text', {
      cardId: 'visa', cardChosen: false, isSubscription: true, cycle: 'monthly', nextChargeDate: '2027-01-20',
    }, t.repos);
    const jan = await read(
      NETFLIX_DEC.replace('Next billing date: January 20, 2027', 'Next billing date: February 20, 2027').replace(
        'Billing date: December 20, 2026',
        'Billing date: January 20, 2027',
      ),
    );
    expect(jan.receipt.chargedAt).toBe('2027-01-20');
    const outlook = await outlookForCard(jan.receipt, 'visa', t.repos);
    expect(outlook.hasSubscription).toBe(true);
    expect(plannedSubscription(jan.receipt, outlook.plan, 'monthly', '2027-02-20').nextChargeDate).toBe('2027-02-20');
    // An older receipt for the same subscription changes nothing, so the preview shows its date.
    const older = { ...jan.receipt, chargedAt: '2026-11-20' };
    expect(plannedSubscription(older, (await outlookForCard(older, 'visa', t.repos)).plan, 'monthly', '2026-12-20').nextChargeDate).toBe('2027-01-20');
    const outcome = await saveReceipt(jan.receipt, jan.fingerprint, 'shared-text', {
      cardId: 'visa', cardChosen: false, isSubscription: true, cycle: 'monthly', nextChargeDate: '2027-02-20',
    }, t.repos);
    expect(outcome).toMatchObject({ kind: 'subscriptionUpdated', nextChargeDate: '2027-02-20' });
    const subs = await t.repos.subscriptions.list();
    expect(subs).toHaveLength(1);
    expect(subs[0]!.nextChargeDate).toBe('2027-02-20');
  });
});

describe('recordReceipt calling off a save (review B3)', () => {
  const chargeCount = async () => (await t.db.getAllAsync('SELECT id FROM charges;', [])).length;

  it('is "cancelled" when the go-ahead is withdrawn before the save', async () => {
    const outcome = await recordReceipt(message(NETFLIX_DEC), 'shared-text', {
      pipeline: createDefaultPipeline(),
      repos: t.repos,
      proceed: () => false,
    });
    expect(outcome).toEqual({ kind: 'cancelled' });
    expect(await chargeCount()).toBe(0);
  });

  it('is "cancelled" when the go-ahead is withdrawn once the transaction has its turn', async () => {
    let asks = 0;
    const outcome = await recordReceipt(message(NETFLIX_DEC), 'shared-text', {
      pipeline: createDefaultPipeline(),
      repos: t.repos,
      proceed: () => {
        asks += 1;
        return asks === 1;
      },
    });
    expect(outcome).toEqual({ kind: 'cancelled' });
    expect(await chargeCount()).toBe(0);
  });

  it('passes on any other save error', async () => {
    const repos = { ...t.repos, transaction: async () => Promise.reject(new Error('disk full')) };
    await expect(
      recordReceipt(message(NETFLIX_DEC), 'shared-text', { pipeline: createDefaultPipeline(), repos }),
    ).rejects.toThrow('disk full');
  });

  it('answers "notCharge" for a text no rule reads, and "saved" then "duplicate"', async () => {
    const opts = { pipeline: createDefaultPipeline(), repos: t.repos };
    expect(await recordReceipt(message('hello there'), 'shared-text', opts)).toEqual({ kind: 'notCharge' });
    expect((await recordReceipt(message(NETFLIX_DEC), 'shared-text', opts)).kind).toBe('saved');
    expect(await recordReceipt(message(NETFLIX_DEC), 'shared-text', opts)).toEqual({ kind: 'duplicate' });
  });
});
