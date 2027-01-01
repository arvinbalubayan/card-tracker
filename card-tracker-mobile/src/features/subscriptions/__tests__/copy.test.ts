import { deleteCardBody } from '../../cards/screens/CardDetailScreen';
import { dismissCopy } from '../../unassigned/screens/UnassignedScreen';
import type { Charge, Subscription } from '../types';

const card = { nickname: 'Everyday Visa', last4: '1234' };
const first = '"Everyday Visa" (•••• 1234) will be removed from this phone.';

describe('Card delete dialog (5.10, AC18)', () => {
  it.each([
    [{ subscriptions: 2, charges: 14 }, `${first} Its 2 subscriptions and 14 charges will move to Unassigned, so you can put them on another card. This can't be undone.`],
    [{ subscriptions: 1, charges: 0 }, `${first} Its 1 subscription will move to Unassigned, so you can put them on another card. This can't be undone.`],
    [{ subscriptions: 0, charges: 1 }, `${first} Its 1 charge will move to Unassigned, so you can put them on another card. This can't be undone.`],
    [{ subscriptions: 0, charges: 0 }, `${first} This can't be undone.`],
    [null, `${first} Any subscriptions and charges on it will move to Unassigned. This can't be undone.`],
  ])('%j', (counts, body) => {
    expect(deleteCardBody(card, counts)).toBe(body);
  });
});

describe('Dismiss dialog (5.9)', () => {
  const charge = { id: 'c', merchant: 'Netflix', amountMinor: 54900, currency: 'PHP', chargedAt: '2026-12-20' } as Charge;
  it('names a single charge', () => {
    expect(dismissCopy({ kind: 'charge', key: 'charge:c', charge, latest: '2026-12-20' })).toEqual({
      title: 'Dismiss this charge?',
      body: expect.stringMatching(/^Netflix, ₱549\.00 on .*2026, will be deleted from this phone\.$/),
    });
  });

  it('counts a group', () => {
    const subscription = { id: 's', serviceName: 'Spotify' } as Subscription;
    const charges = Array.from({ length: 6 }, (_, i) => ({ ...charge, id: `c${i}` }));
    expect(dismissCopy({ kind: 'group', key: 'group:s', subscription, charges, latest: '2026-12-20' })).toEqual({
      title: 'Dismiss 6 Spotify charges?',
      body: "They'll be deleted from this phone. The Spotify subscription stays in your list.",
    });
  });
});
