import { addCard, createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';
import type { Repositories } from '../../../api/db';
import {
  addCharge,
  assignItem,
  editCharge,
  findActiveSubscription,
  listUnassignedItems,
  loadCardLedger,
  loadChargeForm,
  loadOverview,
  loadSubscriptionDetail,
  loadSubscriptionForm,
  moveCharge,
  setSubscriptionCard,
  unassignedReason,
  type ChargeInput,
} from '../ledgerService';
import type { NewCharge, SubscriptionInput } from '../types';

// Branches of the ledger service the main suites don't reach. Made-up services and cards only.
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

const charge = (over: Partial<NewCharge> = {}): NewCharge => ({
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
  ...over,
});

const input = (over: Partial<ChargeInput> = {}): ChargeInput => ({
  merchant: 'Streamly',
  amountMinor: 29900,
  currency: 'PHP',
  chargedAt: '2026-12-20',
  cardId: 'visa',
  ...over,
});

const createSub = (over: Partial<SubscriptionInput> = {}) =>
  t.repos.subscriptions.create({ ...streamly, ...over }, { origin: 'receipt', serviceKey: 'm:streamly' });

beforeEach(async () => {
  t = await createLedgerDb();
  await addCard(t.db, { id: 'visa', nickname: 'Everyday Visa', last4: '1234' });
  await addCard(t.db, { id: 'travel', nickname: 'Travel Card', last4: '9876' });
});
afterEach(() => t.db.close());

describe('Unassigned inbox', () => {
  it('names how many cards end in the receipt digits', async () => {
    await t.repos.charges.insert(charge({ cardId: null, cardLast4: '1234' }));
    const [item] = await listUnassignedItems(t.repos);
    expect(unassignedReason(item!, [{ last4: '1234' }])).toBe('The receipt says the card ends in 1234.');
    expect(unassignedReason(item!, [{ last4: '1234' }, { last4: '1234' }])).toBe('2 of your cards end in 1234.');
  });

  it('orders items on the same day by key, and lists a group whose subscription is gone as charges', async () => {
    const a = await t.repos.charges.insert(charge({ cardId: null, merchant: 'Bakery', serviceKey: 'm:bakery' }));
    const b = await t.repos.charges.insert(charge({ cardId: null, merchant: 'Cafe', serviceKey: 'm:cafe' }));
    const sub = await createSub({ cardId: null });
    const c = await t.repos.charges.insert(charge({ cardId: null, subscriptionId: sub.id }));
    const gone: Repositories = { ...t.repos, subscriptions: { ...t.repos.subscriptions, get: async () => null } };
    const items = await listUnassignedItems(gone);
    expect(items.map((i) => i.key)).toEqual([`charge:${a.id}`, `charge:${b.id}`, `charge:${c.id}`].sort());
    expect(items.every((i) => i.kind === 'charge')).toBe(true);
  });

  it('assigning a single charge remembers the card for its service', async () => {
    await t.repos.charges.insert(charge({ cardId: null, serviceKey: 'm:bakery', merchant: 'Bakery' }));
    const [item] = await listUnassignedItems(t.repos);
    await assignItem(item!, 'travel', t.repos);
    expect(await t.repos.assignments.get('m:bakery')).toBe('travel');
  });
});

describe('moveCharge', () => {
  it('a one-off joins the active subscription for its service on the new card', async () => {
    const sub = await createSub({ cardId: 'travel' });
    const one = await t.repos.charges.insert(charge());
    await moveCharge(one, 'travel', t.repos);
    expect(await t.repos.charges.get(one.id)).toMatchObject({ cardId: 'travel', subscriptionId: sub.id });
  });

  it('an unconfirmed one-off never joins a subscription (AC19)', async () => {
    await createSub({ cardId: 'travel' });
    const one = await t.repos.charges.insert(charge({ reviewState: 'unconfirmed', sources: ['sms-notification'] }));
    await moveCharge(one, 'travel', t.repos);
    expect(await t.repos.charges.get(one.id)).toMatchObject({ cardId: 'travel', subscriptionId: null });
  });

  it('a one-off stays one when there is no subscription on the new card', async () => {
    const one = await t.repos.charges.insert(charge());
    await moveCharge(one, 'travel', t.repos);
    expect(await t.repos.charges.get(one.id)).toMatchObject({ cardId: 'travel', subscriptionId: null });
  });

  it("keeps a subscription's charge in it when it moves to the subscription's own card", async () => {
    const sub = await createSub({ cardId: 'travel' });
    const one = await t.repos.charges.insert(charge({ cardId: null, subscriptionId: sub.id }));
    await moveCharge(one, 'travel', t.repos);
    expect(await t.repos.charges.get(one.id)).toMatchObject({ cardId: 'travel', subscriptionId: sub.id });
  });
});

describe('addCharge and editCharge', () => {
  it('joins a subscription with no cycle as a monthly one', async () => {
    const sub = await createSub();
    await t.db.runAsync('UPDATE subscriptions SET cycle = NULL WHERE id = ?;', [sub.id]);
    const outcome = await addCharge(input({ chargedAt: '2026-12-20' }), t.repos, TODAY);
    expect(outcome).toMatchObject({ kind: 'joined', subscriptionId: sub.id });
  });

  it('uses today by default, so a future date is refused', async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 20, 12, 0), doNotFake: ['setImmediate', 'nextTick'] });
    try {
      await expect(addCharge(input({ chargedAt: '2026-12-21' }), t.repos)).rejects.toThrow();
      await expect(editCharge('x', input({ chargedAt: '2026-12-21' }), t.repos)).rejects.toThrow();
    } finally {
      jest.useRealTimers();
    }
  });

  it('refuses a currency that is not an ISO code, and an unknown charge', async () => {
    await expect(addCharge(input({ currency: 'php' }), t.repos, TODAY)).rejects.toThrow(/amountMinor/);
    await expect(editCharge('missing', input(), t.repos, TODAY)).rejects.toThrow(/id/);
  });

  it('leaves the subscription alone when the newest charge already matches it', async () => {
    const sub = await createSub({ nextChargeDate: '2027-01-20' });
    const newest = await t.repos.charges.insert(charge({ subscriptionId: sub.id, chargedAt: '2026-12-20' }));
    const outcome = await editCharge(newest.id, input({ chargedAt: '2026-12-20' }), t.repos, TODAY);
    expect(outcome).toEqual({ moved: false, subscriptionUpdated: false, unconfirmed: false });
  });

  it('follows the newest charge of a subscription with no cycle as monthly', async () => {
    const sub = await createSub();
    await t.db.runAsync('UPDATE subscriptions SET cycle = NULL WHERE id = ?;', [sub.id]);
    const newest = await t.repos.charges.insert(charge({ subscriptionId: sub.id, chargedAt: '2026-12-20' }));
    const outcome = await editCharge(newest.id, input({ amountMinor: 34900 }), t.repos, TODAY);
    expect(outcome.subscriptionUpdated).toBe(true);
    expect(await t.repos.subscriptions.get(sub.id)).toMatchObject({ amountMinor: 34900, nextChargeDate: '2027-01-20' });
  });

  it('editing an older charge leaves the subscription alone', async () => {
    const sub = await createSub();
    const older = await t.repos.charges.insert(charge({ subscriptionId: sub.id, chargedAt: '2026-11-20' }));
    await t.repos.charges.insert(charge({ subscriptionId: sub.id, chargedAt: '2026-12-20' }));
    const outcome = await editCharge(older.id, input({ chargedAt: '2026-11-20', amountMinor: 100 }), t.repos, TODAY);
    expect(outcome.subscriptionUpdated).toBe(false);
  });
});

describe('reads for the screens', () => {
  it('loadChargeForm: a missing charge, and a one-off', async () => {
    expect(await loadChargeForm('missing', t.repos)).toEqual({ charge: null, subscription: null, newest: false });
    const one = await t.repos.charges.insert(charge());
    expect(await loadChargeForm(one.id, t.repos)).toMatchObject({ subscription: null, newest: false });
  });

  it('findActiveSubscription finds the service on that card only', async () => {
    const sub = await createSub();
    expect((await findActiveSubscription('m:streamly', 'visa', t.repos))?.id).toBe(sub.id);
    expect(await findActiveSubscription('m:streamly', 'travel', t.repos)).toBeNull();
  });

  it('setSubscriptionCard moves the cardless charges and remembers the card', async () => {
    const sub = await createSub({ cardId: null });
    const loose = await t.repos.charges.insert(charge({ cardId: null, subscriptionId: sub.id }));
    await setSubscriptionCard(sub, 'travel', t.repos);
    expect(await t.repos.subscriptions.get(sub.id)).toMatchObject({ cardId: 'travel' });
    expect(await t.repos.charges.get(loose.id)).toMatchObject({ cardId: 'travel' });
    expect(await t.repos.assignments.get('m:streamly')).toBe('travel');
  });

  it('loadOverview counts the Unassigned items', async () => {
    await createSub();
    await t.repos.charges.insert(charge({ cardId: null }));
    expect(await loadOverview(t.repos)).toMatchObject({ unassignedCount: 1, subscriptions: [expect.any(Object)] });
  });

  it("loadCardLedger lists a card's subscriptions and recent charges", async () => {
    await createSub();
    await t.repos.charges.insert(charge());
    await t.repos.charges.insert(charge({ cardId: 'travel' }));
    const ledger = await loadCardLedger('visa', t.repos);
    expect(ledger.subscriptions).toHaveLength(1);
    expect(ledger.charges.map((c) => c.cardId)).toEqual(['visa']);
  });

  it('loadSubscriptionDetail: with its charges, or nothing when it is gone', async () => {
    const sub = await createSub();
    await t.repos.charges.insert(charge({ subscriptionId: sub.id }));
    expect((await loadSubscriptionDetail(sub.id, t.repos)).charges).toHaveLength(1);
    expect(await loadSubscriptionDetail('missing', t.repos)).toEqual({ subscription: null, charges: [] });
  });

  it('loadSubscriptionForm: an edit id that no longer exists', async () => {
    await createSub();
    expect(await loadSubscriptionForm('missing', t.repos)).toMatchObject({ subscription: null, chargeCount: 0 });
  });
});
