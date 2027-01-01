import { addCard, createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';
import {
  addCharge,
  editCharge,
  findPossibleDuplicate,
  loadChargeForm,
  setSubscriptionReminder,
  type ChargeInput,
} from '../ledgerService';
import type { NewCharge, SubscriptionInput } from '../types';

// Made-up services, merchants and cards only.
let t: LedgerDb;
const TODAY = '2027-01-01';

const streamly: SubscriptionInput = {
  cardId: 'visa',
  serviceName: 'Streamly',
  amountMinor: 29900,
  currency: 'PHP',
  cycle: 'monthly',
  nextChargeDate: '2027-01-20',
  manageUrl: null,
  status: 'active',
};

const input = (over: Partial<ChargeInput> = {}): ChargeInput => ({
  merchant: 'Corner Bakery',
  amountMinor: 45000,
  currency: 'PHP',
  chargedAt: '2026-12-28',
  cardId: 'visa',
  ...over,
});

function charge(overrides: Partial<NewCharge> = {}): NewCharge {
  return {
    cardId: 'visa',
    subscriptionId: null,
    merchant: 'Streamly',
    serviceKey: 'm:streamly',
    amountMinor: 29900,
    currency: 'PHP',
    chargedAt: '2026-12-20',
    cardBrand: null,
    cardFirst4: null,
    cardLast4: null,
    sources: ['shared-text'],
    ...overrides,
  };
}

beforeEach(async () => {
  t = await createLedgerDb();
  await addCard(t.db, { id: 'visa', nickname: 'Everyday Visa', last4: '1234' });
  await addCard(t.db, { id: 'travel', nickname: 'Travel Card', brand: 'mastercard', last4: '9876' });
});
afterEach(() => t.db.close());

describe('addCharge (Insights AC4)', () => {
  it('saves a confirmed one-time charge with the "Added by hand" source', async () => {
    const outcome = await addCharge(input(), t.repos, TODAY);
    expect(outcome).toMatchObject({ kind: 'oneTime', cardId: 'visa' });
    const saved = await t.repos.charges.get(outcome.chargeId);
    expect(saved).toMatchObject({
      merchant: 'Corner Bakery',
      amountMinor: 45000,
      subscriptionId: null,
      sources: ['manual'],
      reviewState: 'confirmed',
    });
    expect((await t.repos.charges.listHistory({ source: 'manual' }, null)).map((c) => c.id)).toEqual([outcome.chargeId]);
  });

  it('may be Unassigned', async () => {
    const outcome = await addCharge(input({ cardId: null }), t.repos, TODAY);
    expect(await t.repos.charges.listUnassigned()).toHaveLength(1);
    expect(outcome.kind).toBe('oneTime');
  });

  it('joins the service’s active subscription on that card', async () => {
    const sub = await t.repos.subscriptions.create(streamly, { origin: 'manual', serviceKey: 'm:streamly' });
    const outcome = await addCharge(input({ merchant: 'Streamly', amountMinor: 31900, chargedAt: '2026-12-31' }), t.repos, TODAY);
    expect(outcome).toEqual({ kind: 'joined', chargeId: outcome.chargeId, subscriptionId: sub.id });
    // The newest charge sets the amount and the next date.
    expect(await t.repos.subscriptions.get(sub.id)).toMatchObject({ amountMinor: 31900, nextChargeDate: '2027-01-31' });
  });

  it('makes a subscription when it repeats an earlier confirmed charge a month apart', async () => {
    await t.repos.charges.insert(charge({ merchant: 'Gym Pass', serviceKey: 'm:gym-pass', chargedAt: '2026-11-28' }));
    const outcome = await addCharge(input({ merchant: 'Gym Pass', amountMinor: 29900 }), t.repos, TODAY);
    expect(outcome).toMatchObject({ kind: 'created', cycle: 'monthly' });
    if (outcome.kind !== 'created') return;
    const sub = await t.repos.subscriptions.get(outcome.subscriptionId);
    expect(sub).toMatchObject({ serviceName: 'Gym Pass', origin: 'manual', nextChargeDate: '2027-01-28' });
    expect(await t.repos.charges.listForSubscription(outcome.subscriptionId)).toHaveLength(2);
  });

  it('an unconfirmed charge never counts as the repeat (Bank SMS AC19)', async () => {
    await t.repos.charges.insert(
      charge({ merchant: 'Gym Pass', serviceKey: 'm:gym-pass', chargedAt: '2026-11-28', reviewState: 'unconfirmed', sources: ['sms-notification'] }),
    );
    expect((await addCharge(input({ merchant: 'Gym Pass' }), t.repos, TODAY)).kind).toBe('oneTime');
  });

  it('rejects a missing merchant, a card-number-like name and a future date', async () => {
    await expect(addCharge(input({ merchant: '  ' }), t.repos, TODAY)).rejects.toThrow();
    await expect(addCharge(input({ merchant: '4111111111111111' }), t.repos, TODAY)).rejects.toThrow();
    await expect(addCharge(input({ chargedAt: '2027-01-02' }), t.repos, TODAY)).rejects.toThrow();
    expect(await t.repos.charges.countForCard('visa')).toBe(0);
  });
});

describe('findPossibleDuplicate (design 5.3.4)', () => {
  it('finds the same merchant, amount and card within 2 days, confirmed or not', async () => {
    const existing = await t.repos.charges.insert(
      charge({ merchant: 'Corner Bakery', serviceKey: 'm:corner-bakery', amountMinor: 45000, chargedAt: '2026-12-27', reviewState: 'unconfirmed', sources: ['sms-notification'] }),
    );
    expect((await findPossibleDuplicate(input(), t.repos))?.id).toBe(existing.id);
    expect(await findPossibleDuplicate(input({ amountMinor: 45001 }), t.repos)).toBeNull();
    expect(await findPossibleDuplicate(input({ cardId: 'travel' }), t.repos)).toBeNull();
    expect(await findPossibleDuplicate(input({ chargedAt: '2026-12-31' }), t.repos)).toBeNull();
  });
});

describe('editCharge (Insights AC5)', () => {
  it('changes a one-time charge in place', async () => {
    const { chargeId } = await addCharge(input(), t.repos, TODAY);
    const outcome = await editCharge(chargeId, input({ merchant: 'Corner Café', amountMinor: 46000 }), t.repos, TODAY);
    expect(outcome).toEqual({ moved: false, subscriptionUpdated: false, unconfirmed: false });
    expect(await t.repos.charges.get(chargeId)).toMatchObject({
      merchant: 'Corner Café',
      serviceKey: 'm:corner-cafe',
      amountMinor: 46000,
      sources: ['manual'],
    });
  });

  it('never confirms an unconfirmed charge', async () => {
    const c = await t.repos.charges.insert(
      charge({ merchant: 'Shop', serviceKey: 'm:shop', reviewState: 'unconfirmed', sources: ['sms-notification'], smsOrigins: ['messaging'] }),
    );
    const outcome = await editCharge(c.id, input({ merchant: 'Shop', cardId: 'visa' }), t.repos, TODAY);
    expect(outcome.unconfirmed).toBe(true);
    expect((await t.repos.charges.get(c.id))?.reviewState).toBe('unconfirmed');
  });

  it('the newest charge of a subscription updates its amount and next date; renaming keeps it in', async () => {
    const sub = await t.repos.subscriptions.create(streamly, { origin: 'manual', serviceKey: 'm:streamly' });
    const older = await t.repos.charges.insert(charge({ subscriptionId: sub.id, chargedAt: '2026-11-20' }));
    const newest = await t.repos.charges.insert(charge({ subscriptionId: sub.id, chargedAt: '2026-12-20' }));

    const a = await editCharge(older.id, input({ merchant: 'Streamly', amountMinor: 1000, chargedAt: '2026-11-20' }), t.repos, TODAY);
    expect(a.subscriptionUpdated).toBe(false);
    expect((await t.repos.subscriptions.get(sub.id))?.amountMinor).toBe(29900);

    const b = await editCharge(
      newest.id,
      input({ merchant: 'Streamly Premium', amountMinor: 34900, chargedAt: '2026-12-22' }),
      t.repos,
      TODAY,
    );
    expect(b.subscriptionUpdated).toBe(true);
    expect(await t.repos.subscriptions.get(sub.id)).toMatchObject({ amountMinor: 34900, nextChargeDate: '2027-01-22' });
    expect(await t.repos.charges.get(newest.id)).toMatchObject({ subscriptionId: sub.id, serviceKey: 'm:streamly' });
  });

  it('moving the newest charge earlier makes the subscription follow the new newest one', async () => {
    const sub = await t.repos.subscriptions.create(streamly, { origin: 'manual', serviceKey: 'm:streamly' });
    await t.repos.charges.insert(charge({ subscriptionId: sub.id, chargedAt: '2026-11-20', amountMinor: 27900 }));
    const newest = await t.repos.charges.insert(charge({ subscriptionId: sub.id, chargedAt: '2026-12-20' }));
    const outcome = await editCharge(newest.id, input({ merchant: 'Streamly', amountMinor: 29900, chargedAt: '2026-10-20' }), t.repos, TODAY);
    expect(outcome.subscriptionUpdated).toBe(true);
    expect(await t.repos.subscriptions.get(sub.id)).toMatchObject({ amountMinor: 27900, nextChargeDate: '2026-12-20' });
  });

  it('a new card follows the move rules and is remembered; it never goes back to Unassigned', async () => {
    const sub = await t.repos.subscriptions.create(streamly, { origin: 'manual', serviceKey: 'm:streamly' });
    const c = await t.repos.charges.insert(charge({ subscriptionId: sub.id }));
    const outcome = await editCharge(c.id, input({ merchant: 'Streamly', amountMinor: 29900, chargedAt: '2026-12-20', cardId: 'travel' }), t.repos, TODAY);
    expect(outcome.moved).toBe(true);
    // No Streamly subscription on the travel card, so it leaves the subscription.
    expect(await t.repos.charges.get(c.id)).toMatchObject({ cardId: 'travel', subscriptionId: null });
    expect(await t.repos.assignments.get('m:streamly')).toBe('travel');
    await expect(editCharge(c.id, input({ cardId: null }), t.repos, TODAY)).rejects.toThrow();
  });

  it('moving the newest charge to another card makes the subscription it left follow its new newest (N4)', async () => {
    const sub = await t.repos.subscriptions.create(streamly, { origin: 'manual', serviceKey: 'm:streamly' });
    await t.repos.charges.insert(charge({ subscriptionId: sub.id, chargedAt: '2026-11-20', amountMinor: 27900 }));
    const newest = await t.repos.charges.insert(charge({ subscriptionId: sub.id, chargedAt: '2026-12-20', amountMinor: 31900 }));
    await t.repos.subscriptions.applyCharge(sub.id, { amountMinor: 31900, currency: 'PHP', cycle: 'monthly', nextChargeDate: '2027-01-20' });
    await editCharge(newest.id, input({ merchant: 'Streamly', amountMinor: 31900, chargedAt: '2026-12-20', cardId: 'travel' }), t.repos, TODAY);
    expect(await t.repos.charges.get(newest.id)).toMatchObject({ cardId: 'travel', subscriptionId: null });
    expect(await t.repos.subscriptions.get(sub.id)).toMatchObject({ amountMinor: 27900, nextChargeDate: '2026-12-20' });
  });

  it('loadChargeForm says whether it is the subscription’s newest', async () => {
    const sub = await t.repos.subscriptions.create(streamly, { origin: 'manual', serviceKey: 'm:streamly' });
    const older = await t.repos.charges.insert(charge({ subscriptionId: sub.id, chargedAt: '2026-11-20' }));
    const newest = await t.repos.charges.insert(charge({ subscriptionId: sub.id }));
    expect((await loadChargeForm(newest.id, t.repos)).newest).toBe(true);
    expect((await loadChargeForm(older.id, t.repos)).newest).toBe(false);
    expect(await loadChargeForm('missing', t.repos)).toEqual({ charge: null, subscription: null, newest: false });
  });
});

describe('setSubscriptionReminder (Insights AC12)', () => {
  it('stores the override, Off, or back to the default', async () => {
    const sub = await t.repos.subscriptions.create(streamly, { origin: 'manual', serviceKey: 'm:streamly' });
    expect(sub.reminderLeadDays).toBeNull();
    await setSubscriptionReminder(sub.id, 7, t.repos);
    expect((await t.repos.subscriptions.get(sub.id))?.reminderLeadDays).toBe(7);
    await setSubscriptionReminder(sub.id, 0, t.repos);
    expect((await t.repos.subscriptions.get(sub.id))?.reminderLeadDays).toBe(0);
    // Editing the subscription without the field keeps it.
    await t.repos.subscriptions.update(sub.id, { ...streamly, serviceName: 'Streamly' });
    expect((await t.repos.subscriptions.get(sub.id))?.reminderLeadDays).toBe(0);
    await setSubscriptionReminder(sub.id, null, t.repos);
    expect((await t.repos.subscriptions.get(sub.id))?.reminderLeadDays).toBeNull();
    await expect(setSubscriptionReminder(sub.id, 5 as never, t.repos)).rejects.toThrow();
    await expect(setSubscriptionReminder('missing', 3, t.repos)).rejects.toThrow();
  });
});
