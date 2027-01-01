import { matchCard } from '../cardMatch';
import { canMergeInto, isSameCharge } from '../dedupe';
import { applyCharge, nextChargeAfter, repeatCycle } from '../subscriptionDetection';

const visa = { id: 'c1', brand: 'visa' as const, first4: '4111', last4: '1234' };
const master = { id: 'c2', brand: 'mastercard' as const, first4: null, last4: '9876' };
const otherVisa = { id: 'c3', brand: 'visa' as const, first4: null, last4: '1234' };

describe('matchCard (AC7)', () => {
  it('matches by the last 4, and by brand too when the text has one', () => {
    expect(matchCard({ last4: '9876' }, [visa, master], null)).toEqual({ cardId: 'c2', reason: 'last4', matchCount: 1 });
    expect(matchCard({ last4: '1234', brand: 'visa' }, [visa, master], null)).toEqual({
      cardId: 'c1',
      reason: 'last4-brand',
      matchCount: 1,
    });
  });

  it('does not match a card whose brand or first 4 disagree', () => {
    expect(matchCard({ last4: '9876', brand: 'visa' }, [visa, master], null).cardId).toBeNull();
    expect(matchCard({ last4: '1234', first4: '5500' }, [visa], null).reason).toBe('no-card');
  });

  it('sends two cards with the same last 4 to Unassigned', () => {
    expect(matchCard({ last4: '1234' }, [visa, otherVisa], null)).toEqual({ cardId: null, reason: 'ambiguous', matchCount: 2 });
    // A first 4 can't rule out a card saved without one, so this is still ambiguous.
    expect(matchCard({ last4: '1234', first4: '4111' }, [visa, otherVisa], null).reason).toBe('ambiguous');
    // When both cards have a first 4, it tells them apart.
    const otherWithFirst4 = { ...otherVisa, first4: '4000' };
    expect(matchCard({ last4: '1234', first4: '4111' }, [visa, otherWithFirst4], null)).toEqual({
      cardId: 'c1',
      reason: 'last4-brand',
      matchCount: 1,
    });
  });

  it('uses the remembered card only when the text has no digits (AC8)', () => {
    expect(matchCard({}, [visa, master], 'c2')).toEqual({ cardId: 'c2', reason: 'remembered', matchCount: 1 });
    expect(matchCard({}, [visa, master], null)).toEqual({ cardId: null, reason: 'no-digits', matchCount: 0 });
    expect(matchCard({}, [visa], 'gone')).toEqual({ cardId: null, reason: 'no-digits', matchCount: 0 });
    expect(matchCard({ last4: '0000' }, [visa, master], 'c2').reason).toBe('no-card');
  });
});

describe('isSameCharge (AC9)', () => {
  const base = { cardId: 'c1', serviceKey: 'netflix', amountMinor: 54900, currency: 'PHP', chargedAt: '2026-12-20' };
  it('is the same charge within ±2 days on the same card', () => {
    expect(isSameCharge(base, { ...base, chargedAt: '2026-12-22' })).toBe(true);
    expect(isSameCharge(base, { ...base, chargedAt: '2026-12-23' })).toBe(false);
    expect(isSameCharge(base, { ...base, cardId: 'c2' })).toBe(false);
    expect(isSameCharge(base, { ...base, amountMinor: 54901 })).toBe(false);
    expect(isSameCharge(base, { ...base, currency: 'USD' })).toBe(false);
    expect(isSameCharge({ ...base, cardId: null }, { ...base, cardId: null })).toBe(true);
  });
});

describe('subscription detection (AC10)', () => {
  it('finds monthly and yearly gaps', () => {
    expect(repeatCycle('2026-11-20', '2026-12-20')).toBe('monthly');
    expect(repeatCycle('2026-11-24', '2026-12-20')).toBe('monthly'); // 26 days
    expect(repeatCycle('2026-11-25', '2026-12-20')).toBeNull(); // 25 days
    expect(repeatCycle('2025-12-20', '2026-12-20')).toBe('yearly');
    expect(repeatCycle('2026-06-20', '2026-12-20')).toBeNull();
  });

  it('sets the next charge one cycle after the last', () => {
    expect(nextChargeAfter('2026-12-20', 'monthly')).toBe('2027-01-20');
  });

  it('takes the newest charge, and ignores an older one shared late', () => {
    const current = { amountMinor: 54900, currency: 'PHP', cycle: 'monthly' as const, nextChargeDate: '2027-01-20', latestChargeAt: '2026-12-20' };
    const newer = applyCharge(current, { amountMinor: 61900, currency: 'PHP', chargedAt: '2027-01-20', cycle: 'monthly' });
    expect(newer).toMatchObject({ amountMinor: 61900, nextChargeDate: '2027-02-20', latestChargeAt: '2027-01-20' });
    expect(applyCharge(current, { amountMinor: 1, currency: 'PHP', chargedAt: '2026-11-20', cycle: 'monthly' })).toBe(current);
  });
});

describe('canMergeInto (Bank SMS repeat purchases, review S4)', () => {
  it('lets any copy merge into a charge that Bank SMS did not record', () => {
    expect(canMergeInto({ sources: ['shared-text'] }, 'sms-notification', 'messaging')).toBe(true);
  });

  it('lets a shared or pasted copy merge into a Bank SMS charge', () => {
    expect(canMergeInto({ sources: ['sms-notification'], smsOrigins: ['messaging'] }, 'shared-text')).toBe(true);
  });

  it('merges a second bank text only when it came from the other kind of app', () => {
    const saved = { sources: ['sms-notification'], smsOrigins: ['messaging'] };
    expect(canMergeInto(saved, 'sms-notification', 'bank-app')).toBe(true);
    // Two texts from the same kind of app are two purchases.
    expect(canMergeInto(saved, 'sms-notification', 'messaging')).toBe(false);
    expect(canMergeInto(saved, 'sms-notification')).toBe(false);
    expect(canMergeInto({ sources: ['sms-notification'] }, 'sms-notification', 'bank-app')).toBe(false);
  });
});
