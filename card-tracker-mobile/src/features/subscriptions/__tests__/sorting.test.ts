import { sortActive, sortCancelled } from '../sorting';
import type { Subscription } from '../types';

const sub = (id: string, over: Partial<Subscription>): Subscription => ({
  id,
  cardId: null,
  serviceName: id,
  serviceKey: id.toLowerCase(),
  amountMinor: 100,
  currency: 'PHP',
  cycle: 'monthly',
  nextChargeDate: null,
  manageUrl: null,
  status: 'active',
  origin: 'manual',
  reminderLeadDays: null,
  createdAt: 't',
  updatedAt: 't',
  ...over,
});

describe('sortActive (5.1)', () => {
  it('puts dated subscriptions first, earliest first, then undated A to Z, and leaves out cancelled ones', () => {
    const list = [
      sub('zeta', {}),
      sub('Music', { nextChargeDate: '2027-01-05' }),
      sub('alpha', {}),
      sub('Cloud', { nextChargeDate: '2026-12-01' }),
      sub('Old', { status: 'cancelled', nextChargeDate: '2026-11-01' }),
      sub('books', { nextChargeDate: '2027-01-05' }),
    ];
    expect(sortActive(list).map((s) => s.id)).toEqual(['Cloud', 'books', 'Music', 'alpha', 'zeta']);
  });

  it('does not change the list it is given', () => {
    const list = [sub('b', {}), sub('a', {})];
    sortActive(list);
    expect(list.map((s) => s.id)).toEqual(['b', 'a']);
  });
});

describe('sortCancelled', () => {
  it('keeps cancelled subscriptions only, A to Z ignoring case', () => {
    const list = [sub('beta', { status: 'cancelled' }), sub('Alpha', { status: 'cancelled' }), sub('Active', {})];
    expect(sortCancelled(list).map((s) => s.id)).toEqual(['Alpha', 'beta']);
  });
});
