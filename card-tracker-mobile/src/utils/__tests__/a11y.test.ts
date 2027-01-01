import { cardLabel, cardLabelA11y, getCardA11yLabel, getChargeA11yLabel, getSubscriptionA11yLabel } from '../a11y';

// Screen reader labels. Made-up cards and services only.
const card = {
  nickname: 'Everyday Visa',
  brand: 'visa' as const,
  type: 'credit' as const,
  bank: null,
  last4: '1234',
  expMonth: 8,
  expYear: 2027,
};
const today = new Date(2026, 11, 23);

describe('getCardA11yLabel', () => {
  it('reads the card, its expiry and its bank', () => {
    expect(getCardA11yLabel({ ...card, bank: 'Sample Bank' }, today, 'en-GB')).toBe(
      'Everyday Visa. Visa credit card ending in 1 2 3 4. Expires August 2027. Sample Bank.',
    );
  });

  it('says "Expired" for a past expiry and "Expires soon" near the end', () => {
    expect(getCardA11yLabel({ ...card, expMonth: 11, expYear: 2026 }, today, 'en-GB')).toBe(
      'Everyday Visa. Visa credit card ending in 1 2 3 4. Expired November 2026. Expired.',
    );
    expect(getCardA11yLabel({ ...card, expMonth: 1, expYear: 2027 }, today, 'en-GB')).toMatch(/Expires January 2027\. Expires soon\.$/);
  });

  it('uses the current date by default', () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 23) });
    expect(getCardA11yLabel({ ...card, expMonth: 11, expYear: 2026 }, undefined, 'en-GB')).toMatch(/Expired\.$/);
    jest.useRealTimers();
  });
});

describe('card labels', () => {
  it('names the card, or says it is unassigned', () => {
    expect(cardLabel(card)).toBe('Everyday Visa •••• 1234');
    expect(cardLabel(null)).toBe('Unassigned');
    expect(cardLabelA11y(card)).toBe('Everyday Visa, ending in 1 2 3 4');
    expect(cardLabelA11y(undefined)).toBe('No card assigned');
  });
});

describe('getSubscriptionA11yLabel', () => {
  const sub = {
    serviceName: 'Netflix',
    amountMinor: 54900,
    currency: 'PHP',
    cycle: 'monthly' as const,
    nextChargeDate: '2026-12-24',
    status: 'active' as const,
  };

  it('reads an active subscription with its amount, next charge and card', () => {
    expect(getSubscriptionA11yLabel(sub, card, { today, locale: 'en-GB' })).toBe(
      'Netflix, 549.00 Philippine pesos monthly, next charge tomorrow, 24 December 2026, on Everyday Visa ending in 1 2 3 4.',
    );
  });

  it('says when there is no amount, no date or no card', () => {
    expect(
      getSubscriptionA11yLabel({ ...sub, amountMinor: null, nextChargeDate: null }, null, { today }),
    ).toBe('Netflix, no next charge date, no card assigned.');
    expect(getSubscriptionA11yLabel({ ...sub, currency: null }, card, { today, showCard: false, locale: 'en-GB' })).toBe(
      'Netflix, next charge tomorrow, 24 December 2026.',
    );
  });

  it('reads the amount without a cycle when the cycle is unknown', () => {
    expect(getSubscriptionA11yLabel({ ...sub, cycle: null, nextChargeDate: null }, card, { showCard: false })).toBe(
      'Netflix, 549.00 Philippine pesos, no next charge date.',
    );
  });

  it('reads a cancelled subscription without its date or card', () => {
    expect(getSubscriptionA11yLabel({ ...sub, status: 'cancelled' }, card)).toBe(
      'Netflix, cancelled, 549.00 Philippine pesos monthly.',
    );
    expect(getSubscriptionA11yLabel({ ...sub, status: 'cancelled', amountMinor: null }, card)).toBe('Netflix, cancelled.');
  });
});

describe('getChargeA11yLabel', () => {
  const charge = {
    merchant: 'Corner Bakery',
    amountMinor: 12000,
    currency: 'PHP',
    chargedAt: '2026-12-20',
    subscriptionId: 'sub-1',
    sources: ['shared-text' as const],
  };

  it('can leave out the merchant and say the card (or Unassigned)', () => {
    expect(getChargeA11yLabel(charge, { showMerchant: false, locale: 'en-GB', card })).toBe(
      '120.00 Philippine pesos, 20 December 2026, subscription charge, on Everyday Visa ending in 1 2 3 4, from shared text.',
    );
    expect(getChargeA11yLabel({ ...charge, sources: [] }, { locale: 'en-GB', card: null })).toBe(
      'Corner Bakery, 120.00 Philippine pesos, 20 December 2026, subscription charge, Unassigned.',
    );
  });
});
