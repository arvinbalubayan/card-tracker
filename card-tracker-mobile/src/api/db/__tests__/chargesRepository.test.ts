import { createLedgerDb, addCard, type LedgerDb } from '../../../../test/ledgerDb';
import type { NewCharge } from '../../../features/subscriptions/types';
import { InvalidChargeError } from '../chargesRepository';

// The charges repository's checks and the stored-row reading. Made-up merchants and digits only.
let t: LedgerDb;

const charge = (over: Partial<NewCharge> = {}): NewCharge => ({
  cardId: 'visa',
  subscriptionId: null,
  merchant: 'Corner Bakery',
  serviceKey: 'm:corner-bakery',
  amountMinor: 12000,
  currency: 'PHP',
  chargedAt: '2026-12-20',
  cardBrand: null,
  cardFirst4: null,
  cardLast4: null,
  sources: ['shared-text'],
  ...over,
});

beforeEach(async () => {
  t = await createLedgerDb();
  await addCard(t.db, { id: 'visa', nickname: 'Everyday Visa', last4: '1234' });
});
afterEach(() => t.db.close());

describe('what is never written', () => {
  it.each([
    ['merchant', { merchant: '   ' }],
    ['merchant', { merchant: 'x'.repeat(81) }],
    ['merchant', { merchant: '4111111111111111' }],
    ['currency', { currency: 'Php' }],
    ['amountMinor', { amountMinor: 0 }],
    ['amountMinor', { amountMinor: 1.5 }],
    ['chargedAt', { chargedAt: '2026-12-32' }],
    ['cardLast4', { cardLast4: '12345' }],
    ['cardFirst4', { cardFirst4: '41a1' }],
    ['sources', { sources: [] }],
    ['sources', { sources: ['email' as never] }],
    ['smsOrigins', { sources: ['sms-notification' as const], smsOrigins: ['carrier' as never] }],
    ['reviewState', { reviewState: 'maybe' as never }],
    ['subscriptionId', { reviewState: 'unconfirmed' as const, subscriptionId: 'sub-1' }],
  ])('refuses a bad %s', async (field, over) => {
    await expect(t.repos.charges.insert(charge(over))).rejects.toThrow(new InvalidChargeError(field));
    expect(await t.repos.charges.listRecentForCard('visa', 10)).toEqual([]);
  });

  it('refuses an edit of a charge that is not there, or one that breaks the rules', async () => {
    const edit = { merchant: 'Cafe', serviceKey: 'm:cafe', amountMinor: 100, currency: 'PHP', chargedAt: '2026-12-20' };
    await expect(t.repos.charges.update('missing', edit)).rejects.toThrow(new InvalidChargeError('id'));
    const saved = await t.repos.charges.insert(charge());
    await expect(t.repos.charges.update(saved.id, { ...edit, amountMinor: -1 })).rejects.toThrow(/amountMinor/);
  });

  it('refuses a fingerprint that is not a SHA-256 hex digest', async () => {
    const saved = await t.repos.charges.insert(charge());
    await expect(t.repos.charges.addFingerprint('abc', saved.id)).rejects.toThrow(/fingerprint/);
  });
});

describe('reading stored rows', () => {
  it('reads damaged JSON and unknown values safely', async () => {
    const saved = await t.repos.charges.insert(charge());
    await t.db.runAsync(
      "UPDATE charges SET sources = 'not json', sms_origins = '{\"a\":1}', service_key = NULL, card_brand = 'unknown-brand' WHERE id = ?;",
      [saved.id],
    );
    expect(await t.repos.charges.get(saved.id)).toMatchObject({
      sources: [],
      smsOrigins: [],
      serviceKey: 'm:corner-bakery',
      cardBrand: null,
    });
    await t.db.runAsync("UPDATE charges SET sources = '{}', sms_origins = 'oops' WHERE id = ?;", [saved.id]);
    expect(await t.repos.charges.get(saved.id)).toMatchObject({ sources: [], smsOrigins: [] });
    await t.db.runAsync("UPDATE charges SET sources = '[\"shared-text\",\"email\"]', sms_origins = '[\"bank-app\",\"x\"]' WHERE id = ?;", [saved.id]);
    expect(await t.repos.charges.get(saved.id)).toMatchObject({ sources: ['shared-text'], smsOrigins: ['bank-app'] });
  });
});

describe('addSource', () => {
  it('adds a new source once, and the SMS origin only for an SMS source', async () => {
    const saved = await t.repos.charges.insert(charge());
    await t.repos.charges.addSource('missing', 'pasted-text');
    await t.repos.charges.addSource(saved.id, 'shared-text');
    expect((await t.repos.charges.get(saved.id))?.sources).toEqual(['shared-text']);
    await t.repos.charges.addSource(saved.id, 'pasted-text', 'bank-app');
    expect(await t.repos.charges.get(saved.id)).toMatchObject({ sources: ['shared-text', 'pasted-text'], smsOrigins: [] });
    await t.repos.charges.addSource(saved.id, 'sms-notification', 'bank-app');
    await t.repos.charges.addSource(saved.id, 'sms-notification', 'bank-app');
    await t.repos.charges.addSource(saved.id, 'sms-notification', 'messaging');
    expect(await t.repos.charges.get(saved.id)).toMatchObject({
      sources: ['shared-text', 'pasted-text', 'sms-notification'],
      smsOrigins: ['bank-app', 'messaging'],
    });
  });
});

describe('bulk writes and counts', () => {
  it('does nothing for an empty list of ids', async () => {
    const saved = await t.repos.charges.insert(charge());
    await t.repos.charges.setCard([], null);
    await t.repos.charges.remove([]);
    expect(await t.repos.charges.get(saved.id)).toMatchObject({ cardId: 'visa' });
  });

  it('marks the charges of a removed card', async () => {
    const saved = await t.repos.charges.insert(charge());
    await t.repos.charges.markCardRemoved('visa');
    expect((await t.repos.charges.get(saved.id))?.cardRemoved).toBe(true);
  });

  it('counts per card and subscription, and limits the recent list to at least one', async () => {
    await t.repos.charges.insert(charge());
    await t.repos.charges.insert(charge({ chargedAt: '2026-12-21' }));
    expect(await t.repos.charges.countForCard('visa')).toBe(2);
    expect(await t.repos.charges.countForSubscription('none')).toBe(0);
    expect(await t.repos.charges.listRecentForCard('visa', 0)).toHaveLength(1);
  });
});
