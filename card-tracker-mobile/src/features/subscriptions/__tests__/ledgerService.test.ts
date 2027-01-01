import { addCard, createLedgerDb, type LedgerDb } from '../../../../test/ledgerDb';
import {
  addSubscription,
  assignItem,
  countForCard,
  deleteCharge,
  deleteSubscription,
  dismissItem,
  listUnassignedItems,
  loadSubscriptionForm,
  moveCharge,
  unassignedReason,
  updateSubscription,
} from '../ledgerService';
import type { NewCharge, SubscriptionInput } from '../types';

let t: LedgerDb;

const netflix: SubscriptionInput = {
  cardId: 'visa',
  serviceName: 'Netflix',
  amountMinor: 54900,
  currency: 'PHP',
  cycle: 'monthly',
  nextChargeDate: '2027-01-20',
  manageUrl: 'https://www.netflix.com/youraccount',
  status: 'active',
};

function charge(overrides: Partial<NewCharge> = {}): NewCharge {
  return {
    cardId: 'visa',
    subscriptionId: null,
    merchant: 'Netflix',
    serviceKey: 'netflix',
    amountMinor: 54900,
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

describe('Unassigned inbox (AC16)', () => {
  it("groups a subscription's charges as one item, newest first", async () => {
    const sub = await t.repos.subscriptions.create({ ...netflix, cardId: null }, { origin: 'receipt', serviceKey: 'netflix' });
    await t.repos.charges.insert(charge({ cardId: null, subscriptionId: sub.id, chargedAt: '2026-11-20' }));
    await t.repos.charges.insert(charge({ cardId: null, subscriptionId: sub.id, chargedAt: '2026-12-20' }));
    await t.repos.charges.insert(
      charge({ cardId: null, merchant: 'Sample Store', serviceKey: 'm:sample store', chargedAt: '2026-12-01', cardLast4: '4821' }),
    );

    const items = await listUnassignedItems(t.repos);
    expect(items.map((i) => i.kind)).toEqual(['group', 'charge']);
    expect(items[0]).toMatchObject({ kind: 'group', latest: '2026-12-20' });
    expect(unassignedReason(items[1]!, [{ last4: '1234' }])).toBe('No card ending in 4821.');
    expect(unassignedReason(items[0]!, [])).toBe("The receipt doesn't say which card.");
  });

  it('assigns a group: charges, subscription and the remembered card (AC8)', async () => {
    const sub = await t.repos.subscriptions.create({ ...netflix, cardId: null }, { origin: 'receipt', serviceKey: 'netflix' });
    await t.repos.charges.insert(charge({ cardId: null, subscriptionId: sub.id }));
    const [item] = await listUnassignedItems(t.repos);
    await assignItem(item!, 'travel', t.repos);
    expect(await t.repos.subscriptions.get(sub.id)).toMatchObject({ cardId: 'travel' });
    expect(await t.repos.charges.listUnassigned()).toHaveLength(0);
    expect(await t.repos.assignments.get('netflix')).toBe('travel');
  });

  it('dismiss deletes the fingerprints too, so the text can be shared again', async () => {
    const c = await t.repos.charges.insert(charge({ cardId: null }));
    await t.repos.charges.addFingerprint('a'.repeat(64), c.id);
    const [item] = await listUnassignedItems(t.repos);
    await dismissItem(item!, t.repos);
    expect(await t.repos.charges.findFingerprint('a'.repeat(64))).toBeUndefined();
  });

  it('dismiss deletes the charges and keeps the subscription', async () => {
    const sub = await t.repos.subscriptions.create({ ...netflix, cardId: null }, { origin: 'receipt', serviceKey: 'netflix' });
    await t.repos.charges.insert(charge({ cardId: null, subscriptionId: sub.id, chargedAt: '2026-11-20' }));
    await t.repos.charges.insert(charge({ cardId: null, subscriptionId: sub.id }));
    const [item] = await listUnassignedItems(t.repos);
    expect(await dismissItem(item!, t.repos)).toBe(2);
    expect(await listUnassignedItems(t.repos)).toEqual([]);
    expect(await t.repos.subscriptions.get(sub.id)).not.toBeNull();
  });

  it('shows "Its card was removed." after a card is deleted (AC18)', async () => {
    await t.repos.charges.insert(charge());
    expect(await countForCard('visa', t.repos)).toEqual({ subscriptions: 0, charges: 1 });
    await t.repos.cards.remove('visa');
    const [item] = await listUnassignedItems(t.repos);
    expect(unassignedReason(item!, [])).toBe('Its card was removed.');
  });
});

describe('fixing a charge (AC22)', () => {
  it('moves a charge, leaves its old subscription, joins the one on the new card and remembers the card', async () => {
    const onVisa = await t.repos.subscriptions.create(netflix, { origin: 'receipt', serviceKey: 'netflix' });
    const onTravel = await t.repos.subscriptions.create({ ...netflix, cardId: 'travel' }, { origin: 'receipt', serviceKey: 'netflix' });
    const c = await t.repos.charges.insert(charge({ subscriptionId: onVisa.id }));
    await moveCharge(c, 'travel', t.repos);
    expect(await t.repos.charges.get(c.id)).toMatchObject({ cardId: 'travel', subscriptionId: onTravel.id });
    expect(await t.repos.assignments.get('netflix')).toBe('travel');
  });

  it('deletes a charge', async () => {
    const c = await t.repos.charges.insert(charge());
    await deleteCharge(c.id, t.repos);
    expect(await t.repos.charges.get(c.id)).toBeNull();
  });
});

describe('subscriptions by hand (AC13, AC14, AC24)', () => {
  it('adds a manual subscription', async () => {
    const sub = await addSubscription(netflix, t.repos);
    expect(sub).toMatchObject({ origin: 'manual', serviceKey: 'netflix', cardId: 'visa' });
  });

  it('remembers a card changed in Edit for the service, and moves cardless charges with it', async () => {
    const sub = await addSubscription({ ...netflix, cardId: null }, t.repos);
    const c = await t.repos.charges.insert(charge({ cardId: null, subscriptionId: sub.id }));
    await updateSubscription(sub.id, { ...netflix, cardId: 'travel' }, t.repos);
    expect(await t.repos.assignments.get('netflix')).toBe('travel');
    expect(await t.repos.charges.get(c.id)).toMatchObject({ cardId: 'travel' });
  });

  it('keeps the charges as one-offs when a subscription is deleted', async () => {
    const sub = await addSubscription(netflix, t.repos);
    const c = await t.repos.charges.insert(charge({ subscriptionId: sub.id }));
    await deleteSubscription(sub.id, t.repos);
    expect(await t.repos.subscriptions.get(sub.id)).toBeNull();
    expect(await t.repos.charges.get(c.id)).toMatchObject({ subscriptionId: null });
  });

  it('loads what the form needs (N13)', async () => {
    const sub = await addSubscription(netflix, t.repos);
    await t.repos.charges.insert(charge({ subscriptionId: sub.id }));
    expect(await loadSubscriptionForm(sub.id, t.repos)).toMatchObject({ subscription: { id: sub.id }, chargeCount: 1 });
    expect(await loadSubscriptionForm('gone', t.repos)).toMatchObject({ subscription: null, chargeCount: 0 });
    expect((await loadSubscriptionForm(undefined, t.repos)).existing).toHaveLength(1);
  });
});

describe('writes go through the transaction queue (R3)', () => {
  it('dismiss, delete charge, add and delete subscription each run in one queued transaction', async () => {
    const spy = jest.spyOn(t.repos, 'transaction');
    const sub = await addSubscription(netflix, t.repos);
    expect(spy).toHaveBeenCalledTimes(1);
    const c = await t.repos.charges.insert(charge({ subscriptionId: sub.id }));
    await deleteCharge(c.id, t.repos);
    expect(spy).toHaveBeenCalledTimes(2);
    await t.repos.charges.insert(charge({ cardId: null }));
    const [item] = await listUnassignedItems(t.repos);
    await dismissItem(item!, t.repos);
    expect(spy).toHaveBeenCalledTimes(3);
    await deleteSubscription(sub.id, t.repos);
    expect(spy).toHaveBeenCalledTimes(4);
    spy.mockRestore();
  });

  it('rolls back a dismiss that fails part way, keeping the charge and its fingerprint', async () => {
    const c = await t.repos.charges.insert(charge({ cardId: null }));
    await t.repos.charges.addFingerprint('b'.repeat(64), c.id);
    const [item] = await listUnassignedItems(t.repos);
    const realRun = t.db.runAsync.bind(t.db);
    const spy = jest.spyOn(t.db, 'runAsync').mockImplementation(async (sql, params) => {
      if (/^DELETE FROM charges/.test(sql)) throw new Error('disk full');
      return realRun(sql, params);
    });
    await expect(dismissItem(item!, t.repos)).rejects.toThrow('disk full');
    spy.mockRestore();
    expect(await t.repos.charges.findFingerprint('b'.repeat(64))).toEqual({ chargeId: c.id });
    expect(await t.repos.charges.get(c.id)).not.toBeNull();
  });
});
