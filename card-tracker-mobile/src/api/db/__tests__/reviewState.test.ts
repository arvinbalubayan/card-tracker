import { addCard, createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';
import type { NewCharge } from '../../../features/subscriptions/types';
import { InvalidChargeError } from '../chargesRepository';

/** AC19 in the repository itself: an unconfirmed charge never joins a subscription. */
let t: LedgerDb;
beforeEach(async () => {
  t = await createLedgerDb();
  await addCard(t.db, { id: 'card-1', nickname: 'Everyday', brand: 'visa', last4: '1234' });
});
afterEach(() => t.db.close());

const base: NewCharge = {
  cardId: 'card-1',
  subscriptionId: null,
  merchant: 'Netflix',
  serviceKey: 'netflix',
  amountMinor: 54900,
  currency: 'PHP',
  chargedAt: '2026-12-24',
  cardBrand: null,
  cardFirst4: null,
  cardLast4: '1234',
  sources: ['sms-notification'],
  smsOrigins: ['messaging'],
};

async function subscription() {
  return t.repos.subscriptions.create(
    { cardId: 'card-1', serviceName: 'Netflix', amountMinor: 54900, currency: 'PHP', cycle: 'monthly', nextChargeDate: '2027-01-24', manageUrl: null, status: 'active' },
    { serviceKey: 'netflix', origin: 'receipt' },
  );
}

it('stores and reads the review state, confirmed by default', async () => {
  const unconfirmed = await t.repos.charges.insert({ ...base, reviewState: 'unconfirmed' });
  const confirmed = await t.repos.charges.insert({ ...base, chargedAt: '2026-11-24' });
  expect((await t.repos.charges.get(unconfirmed.id))?.reviewState).toBe('unconfirmed');
  expect((await t.repos.charges.get(confirmed.id))?.reviewState).toBe('confirmed');
  await t.repos.charges.confirm(unconfirmed.id);
  expect((await t.repos.charges.get(unconfirmed.id))?.reviewState).toBe('confirmed');
});

it('refuses an unconfirmed charge on a subscription', async () => {
  const sub = await subscription();
  await expect(t.repos.charges.insert({ ...base, reviewState: 'unconfirmed', subscriptionId: sub.id })).rejects.toBeInstanceOf(InvalidChargeError);
});

it('never links an unconfirmed charge, whoever asks', async () => {
  const sub = await subscription();
  const unconfirmed = await t.repos.charges.insert({ ...base, reviewState: 'unconfirmed' });
  const confirmed = await t.repos.charges.insert({ ...base, chargedAt: '2026-11-24' });
  await t.repos.charges.setSubscription([unconfirmed.id, confirmed.id], sub.id);
  expect((await t.repos.charges.get(unconfirmed.id))?.subscriptionId).toBeNull();
  expect((await t.repos.charges.get(confirmed.id))?.subscriptionId).toBe(sub.id);
});

it('leaves unconfirmed charges out of the nearby charges used for repeats', async () => {
  await t.repos.charges.insert({ ...base, reviewState: 'unconfirmed', chargedAt: '2026-11-24' });
  expect(await t.repos.charges.listNearby('card-1', 'netflix', '2026-12-24', 400)).toEqual([]);
});
